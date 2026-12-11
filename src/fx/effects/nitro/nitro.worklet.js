// nitro — the OP–1 field "dual resonant turbo filter", our own model (docs/research/fx-b.md §1).
// per channel at 2× oversampling: 4-pole high-pass ladder (lows) → 4-pole low-pass ladder (highs), one shared
// resonance (q) with a saturating loop (bounded "sine generator" at full q), and an envelope follower that
// pushes both cutoffs up by up to 5 octaves (freq follow). zero-delay ladders (linear prediction + tanh).
// self-contained (no imports): the core class is exported so node can unit-test it.

const CTRL = 8 // control-rate block (base-rate samples)
const HB_J = 10 // halfband: 4·J−1 taps, ~60 db stopband from ~0.3·fs₂

const D = 2.5 // loop saturator headroom: u = D·tanh(x/D)
const ID = 1 / D

const expMap = (p, lo, hi) => lo * Math.pow(hi / lo, p)

/** high-pass base cutoff: research curve 16 hz…5 khz, opening to ~6 hz in the last 15% (no sub loss at min) */
function hpBase(p) {
  const f = expMap(p, 16, 5000)
  if (p >= 0.15) return f
  const u = (0.15 - p) / 0.15
  return f * Math.pow(2, -1.4 * u * u)
}

/** low-pass base cutoff: research curve 40 hz…18 khz, opening to ~32 khz in the top 15% ("slight hf loss") */
function lpBase(p) {
  const f = expMap(p, 40, 18000)
  if (p <= 0.85) return f
  const u = (p - 0.85) / 0.15
  return f * Math.pow(2, 0.83 * u * u)
}

/** loop-gain trim by cutoff: full below 11 khz / above 32 hz, just under critical at the extremes */
function tame(f) {
  if (f > 11000) return Math.max(0.9, 1 - (0.1 * (f - 11000)) / 5000)
  if (f < 32) return Math.max(0.9, 1 - (0.1 * (32 - f)) / 12)
  return 1
}

/** fast tanh, |err| < 0.025, exact ±1 beyond ±3 */
function tanhA(x) {
  if (x > 3) return 1
  if (x < -3) return -1
  const x2 = x * x
  return (x * (27 + x2)) / (27 + 9 * x2)
}

function besselI0(x) {
  let s = 1
  let t = 1
  for (let k = 1; k < 30; k++) {
    t *= (x / (2 * k)) * (x / (2 * k))
    s += t
  }
  return s
}

/** odd taps c[j] = h[2j+1] of a kaiser-windowed halfband low-pass (h[0] = 0.5, dc gain 1) */
function halfbandTaps(J, beta) {
  const c = new Float64Array(J)
  const K = 2 * J
  let sum = 0
  for (let j = 0; j < J; j++) {
    const k = 2 * j + 1
    const w = besselI0(beta * Math.sqrt(1 - (k / K) * (k / K))) / besselI0(beta)
    c[j] = ((0.5 * Math.sin((Math.PI * k) / 2)) / ((Math.PI * k) / 2)) * w
    sum += c[j]
  }
  for (let j = 0; j < J; j++) c[j] *= 0.25 / sum
  return c
}

/** 2× polyphase halfband up/down sampler for one channel (linear phase, 2J−1 samples latency in total) */
export class Halfband {
  constructor(c) {
    this.c = c
    this.J = c.length
    this.L = 2 * this.J
    this.x = new Float64Array(2 * this.L) // input history (doubled ring)
    this.ye = new Float64Array(2 * this.L) // even oversampled outputs
    this.yo = new Float64Array(2 * this.L) // odd oversampled outputs
    this.pu = 0
    this.pd = 0
    this.e = 0
    this.o = 0
  }
  /** push one base-rate sample; sets this.e / this.o (the two oversampled samples) */
  up(v) {
    const L = this.L
    const J = this.J
    const c = this.c
    const b = this.x
    const p = (this.pu = (this.pu + 1) % L)
    b[p] = v
    b[p + L] = v
    const m = p + L - J
    let acc = 0
    for (let j = 0; j < J; j++) acc += c[j] * (b[m - j] + b[m + 1 + j])
    this.e = b[m]
    this.o = 2 * acc
  }
  /** push two oversampled samples; returns one base-rate sample */
  down(a, o) {
    const L = this.L
    const J = this.J
    const c = this.c
    const p = (this.pd = (this.pd + 1) % L)
    const ye = this.ye
    const yo = this.yo
    ye[p] = a
    ye[p + L] = a
    yo[p] = o
    yo[p + L] = o
    const m = p + L - J
    let acc = 0
    for (let j = 0; j < J; j++) acc += c[j] * (yo[m - j] + yo[m + 1 + j])
    return 0.5 * ye[m + 1] + acc
  }
}

export class NitroCore {
  constructor(sr) {
    this.sr = sr
    const taps = halfbandTaps(HB_J, 6)
    this.hb = [new Halfband(taps), new Halfband(taps)]
    // ladder states: [hp0..3, lp0..3] per channel
    this.st = [new Float64Array(8), new Float64Array(8)]
    // smoothed params: lows, follow, q, highs
    this.p = new Float64Array(4)
    this.tg = new Float64Array([0.12, 0.4, 0.5, 0.62])
    this.fresh = true
    this.sm = 1 - Math.exp(-1 / (0.015 * sr))
    // envelope follower (3 ms / 120 ms on max |l|,|r|)
    this.env = 0
    this.envN = 0
    this.eAtk = 1 - Math.exp(-1 / (0.003 * sr))
    this.eRel = 1 - Math.exp(-1 / (0.12 * sr))
    // control-rate coefficients
    this.fhp = 16
    this.flp = 18000
    this.Gh = 0
    this.Gl = 0.5
    this.kh = 0
    this.kl = 0
    this.cih = 1
    this.cil = 1
    this.gout = 1
    this.ctr = 0
    // output meter
    this.outEnv = 0
    this.oAtk = 1 - Math.exp(-1 / (0.004 * sr))
    this.oRel = 1 - Math.exp(-1 / (0.2 * sr))
  }

  set(lows, follow, q, highs) {
    const t = this.tg
    t[0] = lows
    t[1] = follow
    t[2] = q
    t[3] = highs
    if (this.fresh) {
      this.p.set(t)
      this.fresh = false
      this.control()
    }
  }

  control() {
    const p = this.p
    const sr = this.sr
    const e = this.env
    this.envN = e > 1e-6 ? Math.min(1, Math.max(0, (8.685889638 * Math.log(e) + 48) / 48)) : 0
    const oct = p[1] * 5 * this.envN
    const up = Math.pow(2, oct)
    this.fhp = Math.min(hpBase(p[0]) * up, 0.45 * sr)
    this.flp = Math.min(lpBase(p[3]) * up, 0.9 * sr) // the ladders run at 2·sr
    const fs2 = 2 * sr
    const gh = Math.tan((Math.PI * this.fhp) / fs2)
    const gl = Math.tan((Math.PI * this.flp) / fs2)
    this.Gh = gh / (1 + gh)
    this.Gl = gl / (1 + gl)
    const r = p[2]
    const k = 4.25 * Math.pow(r, 1.3)
    // per-ladder loop gain: no self-oscillation in the infrasonic or near-ultrasonic band
    this.kh = k * tame(this.fhp)
    this.kl = k * tame(this.flp)
    this.cih = 1 + this.kh // passband make-up into each ladder
    this.cil = 1 + this.kl
    this.gout = 1 / (1 + 0.45 * r)
  }

  /** both ladders on one oversampled sample; st = [hp0..3, lp0..3] */
  ladders(st, x) {
    let k = this.kh
    const xi = x * this.cih
    // ---- high-pass ladder: stage hp = (1−G)(in − s)
    const Gh = this.Gh
    const Bh = 1 - Gh
    let acc = -Bh * st[0]
    acc = acc * Bh - Bh * st[1]
    acc = acc * Bh - Bh * st[2]
    acc = acc * Bh - Bh * st[3]
    const B4 = Bh * Bh * Bh * Bh
    let u = D * tanhA((xi - (k * (B4 * xi + acc)) / (1 + k * B4)) * ID)
    for (let i = 0; i < 4; i++) {
      const s = st[i]
      const v = Gh * (u - s)
      const lp = v + s
      st[i] = lp + v
      u -= lp
    }
    // ---- low-pass ladder: stage lp = G·in + (1−G)s
    const Gl = this.Gl
    const Bl = 1 - Gl
    k = this.kl
    const h = u * this.cil
    acc = Bl * st[4]
    acc = acc * Gl + Bl * st[5]
    acc = acc * Gl + Bl * st[6]
    acc = acc * Gl + Bl * st[7]
    const G4 = Gl * Gl * Gl * Gl
    let w = D * tanhA((h - (k * (G4 * h + acc)) / (1 + k * G4)) * ID)
    for (let i = 4; i < 8; i++) {
      const s = st[i]
      const v = Gl * (w - s)
      w = v + s
      st[i] = w + v
    }
    return w
  }

  process(inL, inR, outL, outR, n) {
    const p = this.p
    const tg = this.tg
    const sm = this.sm
    const h0 = this.hb[0]
    const h1 = this.hb[1]
    const s0 = this.st[0]
    const s1 = this.st[1]
    for (let j = 0; j < n; j++) {
      p[0] += (tg[0] - p[0]) * sm
      p[1] += (tg[1] - p[1]) * sm
      p[2] += (tg[2] - p[2]) * sm
      p[3] += (tg[3] - p[3]) * sm
      const xl = inL ? inL[j] : 0
      const xr = inR ? inR[j] : xl
      const a = Math.max(Math.abs(xl), Math.abs(xr))
      this.env += (a - this.env) * (a > this.env ? this.eAtk : this.eRel)
      if (++this.ctr >= CTRL) {
        this.ctr = 0
        this.control()
      }
      h0.up(xl)
      const l = h0.down(this.ladders(s0, h0.e), this.ladders(s0, h0.o))
      h1.up(xr)
      const r = h1.down(this.ladders(s1, h1.e), this.ladders(s1, h1.o))
      const g = this.gout
      const ol = soft(l * g)
      const or = soft(r * g)
      outL[j] = ol
      outR[j] = or
      const ao = Math.max(Math.abs(ol), Math.abs(or))
      this.outEnv += (ao - this.outEnv) * (ao > this.outEnv ? this.oAtk : this.oRel)
    }
    // denormal guard
    for (let i = 0; i < 8; i++) {
      if (Math.abs(s0[i]) < 1e-20) s0[i] = 0
      if (Math.abs(s1[i]) < 1e-20) s1[i] = 0
    }
    if (this.env < 1e-9) this.env = 0
    if (this.outEnv < 1e-9) this.outEnv = 0
  }
}

/** output soft clip: linear to 0.7, saturates to ±1 */
function soft(x) {
  if (x > 0.7) return 0.7 + 0.3 * tanhA((x - 0.7) / 0.3)
  if (x < -0.7) return -0.7 - 0.3 * tanhA((-x - 0.7) / 0.3)
  return x
}

if (typeof registerProcessor === 'function') {
  class NitroProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return ['lows', 'follow', 'q', 'highs'].map((name) => ({
        name,
        defaultValue: 0.5,
        minValue: 0,
        maxValue: 1,
        automationRate: 'k-rate',
      }))
    }
    constructor() {
      super()
      this.core = new NitroCore(sampleRate)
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
      c.set(parameters.lows[0], parameters.follow[0], parameters.q[0], parameters.highs[0])
      c.process(inL, inR, out[0], out.length > 1 ? out[1] : out[0], n)
      // telemetry outputs (mono each): envelope 0..1 · hp cutoff hz · lp cutoff hz · output level
      if (outputs[1] && outputs[1][0]) outputs[1][0].fill(c.envN)
      if (outputs[2] && outputs[2][0]) outputs[2][0].fill(c.fhp)
      if (outputs[3] && outputs[3][0]) outputs[3][0].fill(c.flp)
      if (outputs[4] && outputs[4][0]) outputs[4][0].fill(c.outEnv)
      return true
    }
  }
  registerProcessor('fl-nitro-filter', NitroProcessor)
}
