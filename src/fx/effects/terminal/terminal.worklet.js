// terminal — bit + sample-rate crusher with a morphing anti-alias "model". self-contained worklet + exported core.
// rate: 100 hz…20 khz (exp) · bits: 2…16 (fractional) · model: 1.0…5.0 · mix: wet by 50 %, width above.
// models (pre-filter before the sample & hold, cutoffs relative to the reduced nyquist fN = rate/2):
//   1 raw zoh · 2 one-pole rc @0.6 fN · 3 butterworth lp @0.9 fN · 4 resonant lp q4 @fN · 5 resonant bp q6 @fN/2
//   (over a −8 db dry floor) + post reconstruction lp @fN
// adjacent models crossfade/interpolate continuously, so the gray encoder travels seamlessly.

const CTRL = 16 // filter coefficients refresh every 16 samples (params themselves smooth per sample)
const TWO_PI = Math.PI * 2
const LOG_RANGE = Math.log(20000 / 100)

function soft(x) {
  const a = x < 0 ? -x : x
  if (a <= 0.8) return x
  const y = 0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2)
  return x < 0 ? -y : y
}

function makeChannel() {
  return {
    lp1: 0, // one-pole state
    s1: 0, // pre svf
    s2: 0,
    q1: 0, // post svf
    q2: 0,
    phase: 0,
    held: 0,
    // coefficients
    g1: 0,
    a1: 0,
    a2: 0,
    a3: 0,
    k: 1,
    b1: 0,
    b2: 0,
    b3: 0,
    inc: 0,
  }
}

export class TerminalCore {
  /** @param {number} sr  @param {number[]} [p] initial 0..1 params [rate, bits, model, mix] */
  constructor(sr, p) {
    this.sr = sr
    this.k = 1 - Math.exp(-1 / (0.012 * sr))
    const q = p && p.length === 4 ? p : [0.909, 0.157, 1, 0.3]
    this.target = Float64Array.from(q)
    this.cur = Float64Array.from(q) // init at targets: no startup chirp (fw 1.7.0 fix)
    this.ch = [makeChannel(), makeChannel()]
    this.ctl = 0
    // crossfade weights (shared)
    this.wRaw = 1
    this.w1 = 0
    this.wLp = 0
    this.wBp = 0
    this.wPost = 0
    this.res = 0
    this.offPrev = 0
    // telemetry
    this.fsR = 0
    this.ticks = 0
    this.peak = 0
    this.ring = 0
    this.envIn = 0
    this.envOut = 0
    this.envK = 1 - Math.exp(-1 / (0.05 * sr))
    this.hist = new Float32Array(16)
    this.hi = 0
    this.cRate = this.cur[0]
    this.cModel = this.cur[2]
    this.cMix = this.cur[3]
    this.coefs()
  }

  setTargets(rate, bits, model, mix) {
    const t = this.target
    t[0] = rate
    t[1] = bits
    t[2] = model
    t[3] = mix
  }

  // filter coefficients + model weights from the smoothed params
  coefs() {
    const c = this.cur
    const sr = this.sr
    const fsR = 100 * Math.exp(LOG_RANGE * c[0])
    const m = 1 + 4 * c[2]
    const w = Math.max(0, 2 * c[3] - 1)
    this.fsR = fsR
    // model weights
    let wRaw = 0,
      w1 = 0,
      wLp = 0,
      wBp = 0,
      wPost = 0
    let fcRel = 0.9,
      Q = 0.7071
    if (m < 2) {
      w1 = m - 1
      wRaw = 1 - w1
    } else if (m < 3) {
      wLp = m - 2
      w1 = 1 - wLp
    } else if (m < 4) {
      const t = m - 3
      wLp = 1
      fcRel = 0.9 + 0.1 * t
      Q = 0.7071 + (4 - 0.7071) * t
    } else {
      const t = m - 4
      wBp = t
      wLp = 1 - t
      wPost = t
      fcRel = Math.exp(Math.log(0.5) * t)
      Q = 4 + 2 * t
    }
    this.res = m <= 3 ? 0 : m >= 5 ? 1 : (m - 3) / 2
    this.wRaw = wRaw
    this.w1 = w1
    this.wLp = wLp
    this.wBp = wBp
    this.wPost = wPost
    const lim = 0.45 * sr
    for (let ci = 0; ci < 2; ci++) {
      const ch = this.ch[ci]
      const f = ci === 0 ? fsR : fsR * (1 + 0.004 * w) // r: detuned clock → width/doubling above 50 % mix
      const fN = f * 0.5
      ch.inc = f / sr
      ch.g1 = 1 - Math.exp((-TWO_PI * Math.min(lim, 0.6 * fN)) / sr)
      const g = Math.tan((Math.PI * Math.min(lim, fcRel * fN)) / sr)
      const k = 1 / Q
      ch.k = k
      ch.a1 = 1 / (1 + g * (g + k))
      ch.a2 = g * ch.a1
      ch.a3 = g * ch.a2
      const gp = Math.tan((Math.PI * Math.min(lim, fN)) / sr)
      const kp = Math.SQRT2
      ch.b1 = 1 / (1 + gp * (gp + kp))
      ch.b2 = gp * ch.b1
      ch.b3 = gp * ch.b2
    }
  }

  /** process n frames. inL/inR may be the same array; outL/outR must be distinct */
  process(inL, inR, outL, outR, n) {
    const cur = this.cur
    const tg = this.target
    const k = this.k
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 4; j++) {
        const d = tg[j] - cur[j]
        cur[j] = d > 1e-9 || d < -1e-9 ? cur[j] + d * k : tg[j]
      }
      if (++this.ctl >= CTRL) {
        this.ctl = 0
        // rate, model and mix shape the filters; skip the trig while they rest
        if (cur[0] !== this.cRate || cur[2] !== this.cModel || cur[3] !== this.cMix) {
          this.cRate = cur[0]
          this.cModel = cur[2]
          this.cMix = cur[3]
          this.coefs()
        }
      }
      const bits = 2 + 14 * cur[1]
      const mix = cur[3]
      const wet = mix >= 0.5 ? 1 : 2 * mix
      const wide = mix > 0.5 ? 2 * mix - 1 : 0
      const off = 0.5 * wide
      const dOff = off - this.offPrev
      this.offPrev = off
      const wRaw = this.wRaw,
        w1 = this.w1,
        wLp = this.wLp,
        wBp = this.wBp,
        wPost = this.wPost
      for (let c = 0; c < 2; c++) {
        const ch = this.ch[c]
        let x = c === 0 ? inL[i] : inR[i]
        if (x - x !== 0) x = 0 // nan/inf guard: keeps the filter states finite
        // pre-filter (anti-alias archetypes)
        ch.lp1 += ch.g1 * (x - ch.lp1)
        const v3 = x - ch.s2
        const v1 = ch.a1 * ch.s1 + ch.a2 * v3
        const v2 = ch.s2 + ch.a2 * ch.s1 + ch.a3 * v3
        ch.s1 = 2 * v1 - ch.s1
        ch.s2 = 2 * v2 - ch.s2
        const bp = v1 * ch.k * 2 + 0.4 * x // resonant band (peak ×2.4) over a −8 db floor so lows stay audible
        const xf = wRaw * x + w1 * ch.lp1 + wLp * v2 + wBp * bp
        // sample & hold at the reduced rate, fractional-bit quantiser (r: half-lsb offset with width)
        ch.phase += ch.inc + (c === 1 ? dOff : 0)
        if (ch.phase >= 1) {
          ch.phase -= Math.floor(ch.phase)
          const L = Math.exp((bits - 1) * Math.LN2)
          const o = c === 1 ? wide * 0.5 : 0
          ch.held = (Math.round(soft(xf) * L + o) - o) / L
          if (c === 0) {
            this.ticks++
            const a = ch.held < 0 ? -ch.held : ch.held
            if (a > this.peak) this.peak = a
            this.hist[this.hi] = ch.held
            this.hi = (this.hi + 1) & 15
          }
        } else if (ch.phase < 0) ch.phase += 1
        let y = ch.held
        // post reconstruction lp (model 5)
        if (wPost > 0) {
          const u3 = y - ch.q2
          const u1 = ch.b1 * ch.q1 + ch.b2 * u3
          const u2 = ch.q2 + ch.b2 * ch.q1 + ch.b3 * u3
          ch.q1 = 2 * u1 - ch.q1
          ch.q2 = 2 * u2 - ch.q2
          y += (u2 - y) * wPost
        }
        const out = soft(x + (y - x) * wet)
        if (c === 0) {
          outL[i] = out
          const ai = x < 0 ? -x : x
          const ao = out < 0 ? -out : out
          const ar = (bp < 0 ? -bp : bp) * this.res
          this.envIn += (ai - this.envIn) * this.envK
          this.envOut += (ao - this.envOut) * this.envK
          this.ring += (ar - this.ring) * this.envK
        } else outR[i] = out
      }
    }
    // denormal guard
    for (let c = 0; c < 2; c++) {
      const ch = this.ch[c]
      if (Math.abs(ch.s1) < 1e-20) ch.s1 = 0
      if (Math.abs(ch.s2) < 1e-20) ch.s2 = 0
      if (Math.abs(ch.q1) < 1e-20) ch.q1 = 0
      if (Math.abs(ch.q2) < 1e-20) ch.q2 = 0
      if (Math.abs(ch.lp1) < 1e-20) ch.lp1 = 0
    }
    if (this.envIn < 1e-12) this.envIn = 0
    if (this.envOut < 1e-12) this.envOut = 0
    if (this.ring < 1e-12) this.ring = 0
  }

  /** fill a Float32Array(TERMINAL_TELEMETRY.length + 16) with live numbers; resets the peak */
  telemetry(out) {
    out[0] = this.fsR
    out[1] = 2 + 14 * this.cur[1]
    out[2] = 1 + 4 * this.cur[2]
    out[3] = Math.min(1, this.peak)
    out[4] = Math.min(1, this.ring * 3)
    out[5] = Math.min(1, this.envIn * 2.2)
    out[6] = Math.min(1, this.envOut * 2.2)
    out[7] = this.ticks % 1000000
    for (let i = 0; i < 16; i++) out[8 + i] = this.hist[(this.hi + i) & 15]
    this.peak = 0
    return out
  }
}

export const TERMINAL_TELEMETRY = ['rate', 'bits', 'model', 'peak', 'ring', 'in', 'out', 'ticks']

if (typeof registerProcessor === 'function') {
  class TerminalProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [
        { name: 'rate', defaultValue: 0.909, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        { name: 'bits', defaultValue: 0.157, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        { name: 'model', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        { name: 'mix', defaultValue: 0.3, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      ]
    }
    constructor(opts) {
      super()
      const p = opts && opts.processorOptions ? opts.processorOptions.params : undefined
      this.core = new TerminalCore(sampleRate, p)
      this.alive = true
      this.tick = 0
      this.every = Math.round(sampleRate / 40)
      this.tele = new Float32Array(TERMINAL_TELEMETRY.length + 16)
      this.zero = new Float32Array(128)
      this.spare = new Float32Array(128)
      this.port.onmessage = (e) => {
        if (e.data === 'dispose') this.alive = false
      }
    }
    process(inputs, outputs, params) {
      const out = outputs[0]
      if (!out || out.length === 0) return this.alive
      const n = out[0].length
      if (this.zero.length < n) {
        this.zero = new Float32Array(n)
        this.spare = new Float32Array(n)
      }
      const inp = inputs[0]
      const inL = inp && inp.length > 0 ? inp[0] : this.zero
      const inR = inp && inp.length > 1 ? inp[1] : inL
      this.core.setTargets(params.rate[0], params.bits[0], params.model[0], params.mix[0])
      this.core.process(inL, inR, out[0], out.length > 1 ? out[1] : this.spare, n)
      this.tick += n
      if (this.tick >= this.every) {
        this.tick = 0
        this.port.postMessage(this.core.telemetry(this.tele))
      }
      return this.alive
    }
  }
  registerProcessor('fl-terminal-crush', TerminalProcessor)
}
