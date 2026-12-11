// delay — the field's "solid state" delay as a bucket brigade: a fixed-size bucket line per range, clocked at a
// variable rate. range = buffer length in doublings (62.5 · 125 · 250 · 500 · 1000 ms), speed = clock rate
// (00 → full range, slow clock, dark + crushed; 99 → range/8, full rate, clean), feedback = repeats (never
// self-oscillates), level = send into the line. dry always passes. changing speed bends the pitch like tape.
// self-contained audioworklet module: no imports. BbdCore is exported for node tests.

export const DELAY_RANGES_MS = [62.5, 125, 250, 500, 1000]
export const delayRangeIndex = (p) =>
  Math.min(DELAY_RANGES_MS.length - 1, Math.max(0, Math.floor(p * DELAY_RANGES_MS.length)))
/** clock rate relative to the sample rate: 1/8 … 1 */
export const delayClock = (p) => Math.pow(2, 3 * p) / 8
/** delay time in ms for range p + speed p */
export const delayTimeMs = (range, speed) => DELAY_RANGES_MS[delayRangeIndex(range)] / Math.pow(2, 3 * speed)
export const delayFeedback = (p) => 0.93 * Math.pow(p, 0.9)
/** send into the line (the field's level ladder; gentler than p² so 50 is clearly audible) */
export const delaySend = (p) => p * Math.sqrt(p)

const unit = (v) => (v > 1 ? 1 : v < 0 || !(v === v) ? 0 : v)

function sat(x) {
  if (x > 3) return 1
  if (x < -3) return -1
  const x2 = x * x
  return (x * (27 + x2)) / (27 + 9 * x2)
}

// soft ceiling above ±0.85, bounded at ±1 (the reconstruction filter rings over the clipped buckets)
function ceil(v) {
  if (v <= 0.85 && v >= -0.85) return v
  return v > 0 ? 0.85 + 0.15 * sat((v - 0.85) / 0.15) : -0.85 - 0.15 * sat((-v - 0.85) / 0.15)
}

// 2-pole tpt state-variable low-pass (stable under fast cutoff modulation)
class Lp2 {
  constructor() {
    this.ic1 = 0
    this.ic2 = 0
    this.a1 = 1
    this.a2 = 0
    this.a3 = 0
  }
  tune(fc, sr) {
    const g = Math.tan((Math.PI * Math.min(fc, sr * 0.49)) / sr)
    const k = 1.35
    this.a1 = 1 / (1 + g * (g + k))
    this.a2 = g * this.a1
    this.a3 = g * this.a2
  }
  run(x) {
    const v3 = x - this.ic2
    const v1 = this.a1 * this.ic1 + this.a2 * v3
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3
    this.ic1 = 2 * v1 - this.ic1
    this.ic2 = 2 * v2 - this.ic2
    if (this.ic1 > -1e-20 && this.ic1 < 1e-20) this.ic1 = 0
    if (this.ic2 > -1e-20 && this.ic2 < 1e-20) this.ic2 = 0
    return v2
  }
}

export class BbdCore {
  /** stereo = two bucket lines (master); otherwise the input is summed to one line and the wet is mono (track) */
  constructor(sampleRate, stereo = false) {
    this.sr = sampleRate
    this.stereo = stereo
    this.maxN = Math.ceil((sampleRate * 1.0) / 8) + 8
    this.lines = [new Float32Array(this.maxN), new Float32Array(this.maxN)]
    this.pre = [new Lp2(), new Lp2()]
    this.post = [new Lp2(), new Lp2()]
    this.post2 = [new Lp2(), new Lp2()]
    this.hold = new Float64Array(2)
    this.wet = new Float64Array(2)
    this.i = 0
    this.acc = 0
    this.N = this.cells(2)
    this.pendingN = this.N
    this.duck = 1
    this.kSmooth = 1 - Math.exp(-1 / (0.02 * sampleRate))
    this.kDuck = 1 - Math.exp(-1 / (0.004 * sampleRate))
    this.tR = delayClock(0.48)
    this.r = this.tR
    this.tFb = 0
    this.fb = 0
    this.tSend = 0
    this.send = 0
    this.tunedR = -1
    this.wetRms = 0
    this.setParams(0.5, 0.48, 0.48, 0.5, true)
  }

  cells(idx) {
    return Math.max(8, Math.min(this.maxN, Math.round(((DELAY_RANGES_MS[idx] / 1000) * this.sr) / 8)))
  }

  /** params 0..1: range, speed, feedback, level. snap = jump without smoothing */
  setParams(range, speed, feedback, level, snap = false) {
    this.pendingN = this.cells(delayRangeIndex(unit(range)))
    this.tR = delayClock(unit(speed))
    this.tFb = delayFeedback(unit(feedback))
    this.tSend = delaySend(unit(level))
    if (snap) {
      this.r = this.tR
      this.fb = this.tFb
      this.send = this.tSend
      if (this.pendingN !== this.N) this.resize()
    }
  }

  resize() {
    const n = this.pendingN
    if (n > this.N) {
      this.lines[0].fill(0, this.N, n)
      this.lines[1].fill(0, this.N, n)
    }
    this.N = n
    if (this.i >= n) this.i %= n
  }

  /** process n frames; inR may equal inL */
  process(inL, inR, outL, outR, n) {
    const sr = this.sr
    const k = this.kSmooth
    const chans = this.stereo ? 2 : 1
    let wetAcc = 0
    for (let s = 0; s < n; s++) {
      this.r += (this.tR - this.r) * k
      this.fb += (this.tFb - this.fb) * k
      this.send += (this.tSend - this.send) * k
      // range change: duck the wet, swap the line length while silent, fade back in
      const duckT = this.pendingN !== this.N ? 0 : 1
      this.duck += (duckT - this.duck) * this.kDuck
      if (duckT === 0 && this.duck < 0.003) this.resize()
      // anti-alias / reconstruction track the clock (re-tuned every 16 samples)
      if ((s & 15) === 0 && Math.abs(this.r - this.tunedR) > 1e-4) {
        const fc = 0.4 * this.r * sr
        for (let c = 0; c < 2; c++) {
          this.pre[c].tune(fc, sr)
          this.post[c].tune(fc, sr)
          this.post2[c].tune(fc * 1.15, sr)
        }
        this.tunedR = this.r
      }
      const xl = inL[s]
      const xr = inR[s]
      this.acc += this.r
      const tick = this.acc >= 1
      if (tick) this.acc -= 1
      for (let c = 0; c < chans; c++) {
        const x = chans === 2 ? (c === 0 ? xl : xr) : 0.5 * (xl + xr)
        const pre = this.pre[c].run(x)
        if (tick) {
          const line = this.lines[c]
          const out = line[this.i]
          let v = sat(this.send * pre + this.fb * this.wet[c])
          if (v > -1e-20 && v < 1e-20) v = 0
          line[this.i] = v
          this.hold[c] = out
        }
        this.wet[c] = ceil(this.post2[c].run(this.post[c].run(this.hold[c])))
      }
      if (tick) {
        this.i++
        if (this.i >= this.N) this.i = 0
      }
      const wl = this.wet[0] * this.duck
      const wr = (chans === 2 ? this.wet[1] : this.wet[0]) * this.duck
      outL[s] = xl + wl
      outR[s] = xr + wr
      wetAcc += wl * wl + wr * wr
    }
    this.wetRms += (Math.sqrt(wetAcc / (2 * Math.max(1, n))) - this.wetRms) * 0.3
  }

  /** current delay in ms (for probes) */
  delayMs() {
    return (this.N / (this.r * this.sr)) * 1000
  }
}

if (typeof registerProcessor === 'function') {
  const P = ['range', 'speed', 'feedback', 'level']
  class DelayProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return P.map((name, i) => ({
        name,
        defaultValue: [0.5, 0.48, 0.48, 0.5][i],
        minValue: 0,
        maxValue: 1,
        automationRate: 'k-rate',
      }))
    }
    constructor(opts) {
      super()
      const po = (opts && opts.processorOptions) || {}
      this.core = new BbdCore(sampleRate, !!po.stereo)
      if (po.params) this.core.setParams(po.params[0], po.params[1], po.params[2], po.params[3], true)
      this.alive = true
      this.silent = new Float32Array(128)
      this.port.onmessage = (e) => {
        if (e.data === 'dispose') this.alive = false
      }
    }
    process(inputs, outputs, params) {
      if (!this.alive) return false
      const out = outputs[0]
      const n = out[0].length
      if (this.silent.length < n) this.silent = new Float32Array(n)
      const inp = inputs[0]
      const l = inp && inp.length > 0 ? inp[0] : this.silent
      const r = inp && inp.length > 1 ? inp[1] : l
      this.core.setParams(params.range[0], params.speed[0], params.feedback[0], params.level[0])
      this.core.process(l, r, out[0], out.length > 1 ? out[1] : out[0], n)
      // second output: the wet alone (mono) for the screen probe
      const w = outputs[1]
      if (w && w[0]) {
        const o0 = out[0]
        const w0 = w[0]
        for (let i = 0; i < n; i++) w0[i] = o0[i] - l[i]
      }
      return true
    }
  }
  registerProcessor('fl-delay-bbd', DelayProcessor)
}
