// output safety stage for every recreated effect (see src/fx/runtime.ts): scrubs nan / inf, removes dc and
// soft-clips to about -1 dbfs, so a runaway feedback loop can never blast the speakers.
// plain js, self-contained: loaded with audioWorklet.addModule and imported by node tests.

/** knee where the clipper starts to bend (-3 dbfs) and the ceiling it approaches (-1 dbfs) */
export const SAFETY_KNEE = 0.708
export const SAFETY_CEIL = 0.891

/** samples of silence + fade-in after a nan / inf blow-up (state is reset meanwhile) */
const RECOVER = 2048

export class SafetyCore {
  /** @param {number} sampleRate */
  constructor(sampleRate) {
    // one-pole dc blocker at ~8 hz
    this.r = 1 - (2 * Math.PI * 8) / sampleRate
    this.x1 = [0, 0]
    this.y1 = [0, 0]
    /** samples left in the recovery fade */
    this.recover = 0
    /** blow-ups seen (for tests / debugging) */
    this.faults = 0
  }

  /** soft clip: linear up to the knee, tanh-shaped towards the ceiling above it */
  static clip(x) {
    const a = x < 0 ? -x : x
    if (a <= SAFETY_KNEE) return x
    const room = SAFETY_CEIL - SAFETY_KNEE
    const y = SAFETY_KNEE + room * Math.tanh((a - SAFETY_KNEE) / room)
    return x < 0 ? -y : y
  }

  /**
   * process one block. `inp` may hold 0, 1 or 2 channels; `out` holds 1 or 2.
   * @param {Float32Array[]} inp
   * @param {Float32Array[]} out
   */
  process(inp, out) {
    const n = out[0].length
    const nIn = inp.length
    // blow-up check first: one bad sample poisons the whole block
    for (let c = 0; c < nIn; c++) {
      const ch = inp[c]
      for (let i = 0; i < n; i++) {
        const v = ch[i]
        if (!(v > -1e4 && v < 1e4)) {
          this.faults++
          this.recover = RECOVER
          this.x1[0] = this.x1[1] = this.y1[0] = this.y1[1] = 0
          for (let k = 0; k < out.length; k++) out[k].fill(0)
          return
        }
      }
    }
    for (let c = 0; c < out.length; c++) {
      const o = out[c]
      if (nIn === 0) {
        o.fill(0)
        continue
      }
      const ch = inp[c < nIn ? c : nIn - 1]
      const k = c < 2 ? c : 1
      let x1 = this.x1[k]
      let y1 = this.y1[k]
      let rec = this.recover
      const r = this.r
      for (let i = 0; i < n; i++) {
        const x = ch[i]
        let y = x - x1 + r * y1
        x1 = x
        if (y > -1e-15 && y < 1e-15) y = 0
        y1 = y
        let s = SafetyCore.clip(y)
        if (rec > 0) {
          // silent first half, then a linear fade back in
          const g = rec > RECOVER / 2 ? 0 : 1 - (2 * rec) / RECOVER
          s *= g
          rec--
        }
        o[i] = s
      }
      this.x1[k] = x1
      this.y1[k] = y1
      if (c === out.length - 1) this.recover = rec
    }
  }
}

if (typeof registerProcessor === 'function') {
  class SafetyProcessor extends AudioWorkletProcessor {
    constructor() {
      super()
      this.core = new SafetyCore(sampleRate)
      this.alive = true
      this.port.onmessage = (e) => {
        if (e.data === 'dispose') this.alive = false
      }
    }

    process(inputs, outputs) {
      const out = outputs[0]
      if (out && out.length) this.core.process(inputs[0] || [], out)
      return this.alive
    }
  }
  registerProcessor('fl-core-safety', SafetyProcessor)
}
