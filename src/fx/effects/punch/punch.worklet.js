// punch — the OP–1 field "hard hitting low pass filter", our own model (docs/research/fx-b.md §3).
// rounds = number of one-pole stages (1..24, fractional values crossfade two counts), punch = inverting
// feedback around the cascade (critical gain 1/cos(π/n)^n → self-oscillates above ~87% for any n),
// power = wet. zero-delay feedback: linear prediction of the cascade output, tanh on the loop input,
// gentle cubic saturation per stage (the "crunch" at high rounds). all state bounded by construction.
// self-contained (no imports): the core class is exported so node can unit-test it.

const MAXN = 24
const CTRL = 16 // control-rate block (samples)

const expMap = (p, lo, hi) => lo * Math.pow(hi / lo, p)

/** fast tanh, |err| < 0.025, exact ±1 beyond ±3 */
function tanhA(x) {
  if (x > 3) return 1
  if (x < -3) return -1
  const x2 = x * x
  return (x * (27 + x2)) / (27 + 9 * x2)
}

/** soft limiter: linear to 0.7, saturates to ±1 */
function limit(x) {
  if (x > 0.7) return 0.7 + 0.3 * tanhA((x - 0.7) / 0.3)
  if (x < -0.7) return -0.7 - 0.3 * tanhA((-x - 0.7) / 0.3)
  return x
}

/** critical loop gain of n analog one-poles in inverting feedback (n ≥ 3 can self-oscillate) */
function critical(n) {
  if (n >= 3) return 1 / Math.pow(Math.cos(Math.PI / n), n)
  return n <= 2 ? 4 : 4 + 4 * (n - 2) // below 3 poles there is no oscillation; keep k continuous
}

export class PunchCore {
  constructor(sr) {
    this.sr = sr
    this.st = [new Float64Array(MAXN + 1), new Float64Array(MAXN + 1)]
    // smoothed params (0..1): freq, punch, rounds, power
    this.p = new Float64Array(4)
    this.tg = new Float64Array([0.5, 0.48, 0.17, 0.8])
    this.fresh = true
    this.sm = 1 - Math.exp(-1 / (0.015 * sr)) // ~15 ms per-sample smoothing
    // control-rate coefficients
    this.G = 0.5
    this.A = 1 // whole stages
    this.B = 2 // stages computed (A + 1 unless at max)
    this.a = 0 // crossfade to stage A+1
    this.GA = 0.5
    this.GB = 0.25
    this.kf = 0 // k = punch * kf
    this.lastB = 1
    this.ctr = 0
    // meters
    this.outEnv = 0
    this.fbEnv = 0
    this.fast = 0
    this.slow = 0
    this.onset = 0
    this.armed = true
    this.rAtk = 1 - Math.exp(-1 / (0.005 * sr))
    this.rRel = 1 - Math.exp(-1 / (0.18 * sr))
    this.fAtk = 1 - Math.exp(-1 / (0.0005 * sr))
    this.fRel = 1 - Math.exp(-1 / (0.015 * sr))
    this.sAtk = 1 - Math.exp(-1 / (0.03 * sr))
    this.sRel = 1 - Math.exp(-1 / (0.25 * sr))
    this.onDecay = Math.exp(-CTRL / (0.14 * sr))
  }

  /** set target params (0..1) */
  set(f, pu, r, pw) {
    const t = this.tg
    t[0] = f
    t[1] = pu
    t[2] = r
    t[3] = pw
    if (this.fresh) {
      this.p.set(t)
      this.fresh = false
      this.control()
    }
  }

  /** control-rate: cutoff, stage count and loop gain from the smoothed params */
  control() {
    const p = this.p
    const sr = this.sr
    const fc = Math.min(expMap(p[0], 30, 16000), 0.4 * sr)
    const g = Math.tan((Math.PI * fc) / sr)
    const G = g / (1 + g)
    this.G = G
    const nf = 1 + 23 * p[2]
    let A = Math.floor(nf)
    let a = nf - A
    if (A >= MAXN) {
      A = MAXN
      a = 0
    }
    const B = A < MAXN ? A + 1 : MAXN
    // a stage coming online starts from its neighbour's state (no click)
    if (B > this.lastB) {
      for (let c = 0; c < 2; c++) for (let i = this.lastB; i < B; i++) this.st[c][i] = this.st[c][i - 1]
    }
    this.lastB = B
    this.A = A
    this.B = B
    this.a = a
    this.GA = Math.pow(G, A)
    this.GB = Math.pow(G, B)
    // critical gain for the fractional count; tame the resonance at the edges of the audio band
    const kc = critical(nf)
    const fres = nf >= 3 ? fc * Math.tan(Math.PI / nf) : fc * 2
    // (no ultrasonic whine near nyquist, no infrasonic wobble below ~25 hz)
    const top = 0.3 * sr
    let tame = 1.15
    if (fres > top) tame = Math.max(0.8, 1.15 - (0.35 * (fres - top)) / (0.15 * sr))
    else if (fres < 32) tame = Math.max(0.8, 1.15 - (0.35 * (32 - fres)) / 16)
    this.kf = kc * tame
  }

  /** process n frames. inL/inR may be null (silence). writes outL/outR */
  process(inL, inR, outL, outR, n) {
    const p = this.p
    const tg = this.tg
    const sm = this.sm
    const s0 = this.st[0]
    const s1 = this.st[1]
    for (let j = 0; j < n; j++) {
      p[0] += (tg[0] - p[0]) * sm
      p[1] += (tg[1] - p[1]) * sm
      p[2] += (tg[2] - p[2]) * sm
      p[3] += (tg[3] - p[3]) * sm
      if (++this.ctr >= CTRL) {
        this.ctr = 0
        this.control()
        this.onset *= this.onDecay
        if (this.onset < 1e-4) this.onset = 0
      }
      const k = p[1] * this.kf
      const w = p[3]
      const xl = inL ? inL[j] : 0
      const xr = inR ? inR[j] : xl
      const yl = this.tick(s0, xl, k)
      const yr = this.tick(s1, xr, k)
      const mk = 1 + 0.5 * k
      const ol = limit((1 - w) * xl + w * yl * mk)
      const or = limit((1 - w) * xr + w * yr * mk)
      outL[j] = ol
      outR[j] = or
      // meters: output level, loop energy, input onsets
      const ao = Math.max(Math.abs(ol), Math.abs(or))
      this.outEnv += (ao - this.outEnv) * (ao > this.outEnv ? this.rAtk : this.rRel)
      const af = k * Math.max(Math.abs(yl), Math.abs(yr))
      this.fbEnv += (af - this.fbEnv) * (af > this.fbEnv ? this.rAtk : this.rRel)
      const ai = Math.max(Math.abs(xl), Math.abs(xr))
      this.fast += (ai - this.fast) * (ai > this.fast ? this.fAtk : this.fRel)
      this.slow += (ai - this.slow) * (ai > this.slow ? this.sAtk : this.sRel)
      if (this.armed && this.fast > this.slow * 1.8 + 0.02) {
        this.onset = 1
        this.armed = false
      } else if (!this.armed && this.fast < this.slow * 1.15) this.armed = true
    }
    // flush denormals in the slow meters
    if (this.outEnv < 1e-9) this.outEnv = 0
    if (this.fbEnv < 1e-9) this.fbEnv = 0
    if (this.slow < 1e-9) this.slow = this.fast = 0
  }

  /** one sample through the n-stage zdf cascade of one channel */
  tick(s, x, k) {
    const G = this.G
    const bs = 1 - G
    const A = this.A
    const a = this.a
    // linear prediction: y = gy*u + sy
    let acc = 0
    for (let i = 0; i < A; i++) acc = acc * G + bs * s[i]
    const B = this.B
    const sigB = B > A ? acc * G + bs * s[A] : acc
    const gy = (1 - a) * this.GA + a * this.GB
    const sy = (1 - a) * acc + a * sigB
    const yEst = (gy * x + sy) / (1 + k * gy)
    // nonlinear loop input, then the cascade with soft per-stage saturation
    let v = tanhA(x - k * yEst)
    let yA = 0
    for (let i = 0; i < B; i++) {
      let u = v > 1 ? 1 : v < -1 ? -1 : v
      u -= 0.1 * u * u * u
      const si = s[i]
      const d = G * (u - si)
      const y = d + si
      const ns = y + d
      s[i] = ns > -1e-20 && ns < 1e-20 ? 0 : ns
      v = y
      if (i === A - 1) yA = y
    }
    return (1 - a) * yA + a * v
  }

  /** telemetry: output level, loop energy, onset pulse */
  meters() {
    return [this.outEnv, this.fbEnv, this.onset]
  }
}

if (typeof registerProcessor === 'function') {
  class PunchProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return ['freq', 'punch', 'rounds', 'power'].map((name) => ({
        name,
        defaultValue: 0.5,
        minValue: 0,
        maxValue: 1,
        automationRate: 'k-rate',
      }))
    }
    constructor() {
      super()
      this.core = new PunchCore(sampleRate)
      this.alive = true
      this.port.onmessage = (e) => {
        if (e.data === 'stop') this.alive = false
      }
    }
    process(inputs, outputs, parameters) {
      if (!this.alive) return false
      const inp = inputs[0]
      const out = outputs[0]
      const n = out[0].length
      const inL = inp && inp.length > 0 ? inp[0] : null
      const inR = inp && inp.length > 1 ? inp[1] : inL
      const c = this.core
      c.set(parameters.freq[0], parameters.punch[0], parameters.rounds[0], parameters.power[0])
      c.process(inL, inR, out[0], out.length > 1 ? out[1] : out[0], n)
      // telemetry outputs (mono each): out level · loop energy · onset
      if (outputs[1] && outputs[1][0]) outputs[1][0].fill(c.outEnv)
      if (outputs[2] && outputs[2][0]) outputs[2][0].fill(c.fbEnv)
      if (outputs[3] && outputs[3][0]) outputs[3][0].fill(c.onset)
      return true
    }
  }
  registerProcessor('fl-punch-filter', PunchProcessor)
}
