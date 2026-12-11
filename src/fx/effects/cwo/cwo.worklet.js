// cwo — frequency-shifting delay in the spirit of sonic charge's echobode: a bode shifter sits INSIDE the
// feedback loop, so every repeat is shifted again. no anti-reflection filter (down-shift folds back up past 0 hz),
// delay never reaches zero (~1 sample ≈ 0.02 ms), feedback doubles as wet/dry (at 0 only the processed signal).
// self-contained audioworklet module: no imports. CwoCore is exported for node tests.

// niemitalo's iir hilbert pair: two chains of y = a²(x + y[n-2]) − x[n-2]; path i gets one extra sample of delay.
// 90° ± 0.7° from ~40 hz to 0.48·fs.
const AI = [0.6923878, 0.9360654322959, 0.988229522686, 0.9987488452737].map((a) => a * a)
const AQ = [0.4021921162426, 0.856171088242, 0.9722909545651, 0.9952884791278].map((a) => a * a)

const TBL_N = 4096
const SINE = new Float64Array(TBL_N + 1)
for (let i = 0; i <= TBL_N; i++) SINE[i] = Math.sin((i / TBL_N) * Math.PI * 2)

// four 2nd-order allpasses in z^-2; state per stage (x1, x2, y1, y2) from offset o
function chain(st, o, x, A) {
  for (let k = 0; k < 4; k++, o += 4) {
    const y = A[k] * (x + st[o + 3]) - st[o + 1]
    st[o + 1] = st[o]
    st[o] = x
    st[o + 3] = st[o + 2]
    st[o + 2] = y
    x = y
  }
  return x
}

// padé tanh, exact enough for |x| ≤ 3, hard ±1 beyond
function sat(x) {
  if (x > 3) return 1
  if (x < -3) return -1
  const x2 = x * x
  return (x * (27 + x2)) / (27 + 9 * x2)
}

const unit = (v) => (v > 1 ? 1 : v < 0 || !(v === v) ? 0 : v)

// soft ceiling above ±0.85, bounded at ±1
function ceil(v) {
  return v > 0 ? 0.85 + 0.15 * sat((v - 0.85) / 0.15) : -0.85 - 0.15 * sat((-v - 0.85) / 0.15)
}

/** param mappings (p = 0..1, the 00–99 readout / 99) — shared with the ui through the exported helpers */
export const cwoFreqHz = (p) => Math.pow(5001, p) - 1
export const cwoDelayMs = (p) => 0.02 * Math.pow(50000, p)
export const cwoFeedbackGain = (p) => 0.97 * Math.pow(p, 0.8)
export const cwoDryGain = (p) => 0.75 * Math.min(1, 2 * p)

export class CwoCore {
  constructor(sampleRate, maxSec = 1.05) {
    this.sr = sampleRate
    let size = 1
    while (size < sampleRate * maxSec + 8) size <<= 1
    this.size = size
    this.mask = size - 1
    this.buf = [new Float32Array(size), new Float32Array(size)]
    this.w = 0
    // hilbert state per channel: [i chain 4×(x1,x2,y1,y2), q chain 4×(x1,x2,y1,y2), i delay]
    this.hs = [new Float64Array(33), new Float64Array(33)]
    this.ph = 0
    this.dcx = new Float64Array(2)
    this.dcy = new Float64Array(2)
    // loop low-pass (2-pole butterworth at 0.4·fs, zero at nyquist): near nyquist the hilbert pair is in phase,
    // not in quadrature, so the shifter gains up to √2 there and an up-shift would otherwise ring at fs/2
    const wc = Math.tan(Math.PI * 0.4)
    const q = Math.SQRT1_2
    const nrm = 1 / (1 + wc / q + wc * wc)
    this.lb0 = wc * wc * nrm
    this.lb1 = 2 * this.lb0
    this.la1 = 2 * (wc * wc - 1) * nrm
    this.la2 = (1 - wc / q + wc * wc) * nrm
    this.lz = new Float64Array(4)
    this.env = 0
    this.gr = 1
    // smoothing coefficients
    this.kFast = 1 - Math.exp(-1 / (0.015 * sampleRate))
    this.kDelay = 1 - Math.exp(-1 / (0.05 * sampleRate))
    this.kAtk = 1 - Math.exp(-1 / (0.01 * sampleRate))
    this.kRel = 1 - Math.exp(-1 / (0.3 * sampleRate))
    this.dcR = 1 - (2 * Math.PI * 8) / sampleRate
    this.maxD = size - 4
    // targets + smoothed values
    this.tF = 0
    this.tD = 1
    this.tG = 0
    this.tDry = 0
    this.tS = 0
    this.f = 0
    this.d = 1
    this.g = 0
    this.dry = 0
    this.s = 0
    this.wetRms = 0
    this._q = 0
    this.setParams(0.3, 0.78, 0.48, 0.3, true)
  }

  /** params 0..1: freq, delay, feedback, sideband. snap = jump without smoothing */
  setParams(freq, delay, feedback, sideband, snap = false) {
    this.tF = cwoFreqHz(unit(freq))
    this.tD = Math.min(this.maxD, Math.max(1, (cwoDelayMs(unit(delay)) / 1000) * this.sr))
    this.tG = cwoFeedbackGain(unit(feedback))
    this.tDry = cwoDryGain(unit(feedback))
    this.tS = unit(sideband)
    if (snap) {
      this.f = this.tF
      this.d = this.tD
      this.g = this.tG
      this.dry = this.tDry
      this.s = this.tS
    }
  }

  // one channel of the hilbert pair; returns i (one sample later), writes q into this._q
  _hil(st, x) {
    const i = st[32]
    st[32] = chain(st, 0, x, AI)
    this._q = chain(st, 16, x, AQ)
    return i
  }

  /** process n frames. inR may equal inL (mono in). outputs are written, never read */
  process(inL, inR, outL, outR, n) {
    const sr = this.sr
    const mask = this.mask
    const kF = this.kFast
    const kD = this.kDelay
    let f = this.f
    let d = this.d
    let g = this.g
    let dry = this.dry
    let s = this.s
    let ph = this.ph
    let env = this.env
    let w = this.w
    let wetAcc = 0
    for (let i = 0; i < n; i++) {
      f += (this.tF - f) * kF
      g += (this.tG - g) * kF
      dry += (this.tDry - dry) * kF
      s += (this.tS - s) * kF
      // delay glides like tape: one-pole + slew limit (never reverses)
      let dd = (this.tD - d) * kD
      if (dd > 0.9) dd = 0.9
      else if (dd < -1.5) dd = -1.5
      d += dd
      ph += f / sr
      if (ph >= 1) ph -= Math.floor(ph)
      let outPow = 0
      for (let ch = 0; ch < 2; ch++) {
        const buf = this.buf[ch]
        const x = ch === 0 ? inL[i] : inR[i]
        // fractional read (linear below 2 samples, 4-point hermite above)
        const rp = w - d
        const ip = Math.floor(rp)
        const fr = rp - ip
        let rd
        if (d < 2) {
          rd = buf[ip & mask] * (1 - fr) + buf[(ip + 1) & mask] * fr
        } else {
          const xm = buf[(ip - 1) & mask]
          const x0 = buf[ip & mask]
          const x1 = buf[(ip + 1) & mask]
          const x2 = buf[(ip + 2) & mask]
          const c1 = 0.5 * (x1 - xm)
          const c2 = xm - 2.5 * x0 + 2 * x1 - 0.5 * x2
          const c3 = 0.5 * (x2 - xm) + 1.5 * (x0 - x1)
          rd = ((c3 * fr + c2) * fr + c1) * fr + x0
        }
        // bode shifter: quadrature oscillator (r channel a quarter cycle ahead)
        // tiny dc keeps the allpass states out of the subnormal range in silence
        const I = this._hil(this.hs[ch], rd + 1e-25)
        const Q = this._q
        let tp = (ph + (ch === 0 ? 0 : 0.25)) * TBL_N
        if (tp >= TBL_N) tp -= TBL_N
        const ti = tp | 0
        const tf = tp - ti
        const sn = SINE[ti] + (SINE[ti + 1] - SINE[ti]) * tf
        let cp = ti + 1024
        if (cp >= TBL_N) cp -= TBL_N
        const cs = SINE[cp] + (SINE[cp + 1] - SINE[cp]) * tf
        const dn = I * cs - Q * sn
        const up = I * cs + Q * sn
        const y = sat((1 - s) * dn + s * up)
        // feedback write: band-limited, dc-blocked, flushed
        const lz = this.lz
        const o2 = ch * 2
        const vin = x + g * y
        const v = this.lb0 * vin + lz[o2]
        lz[o2] = this.lb1 * vin - this.la1 * v + lz[o2 + 1]
        lz[o2 + 1] = this.lb0 * vin - this.la2 * v
        const hp = v - this.dcx[ch] + this.dcR * this.dcy[ch]
        this.dcx[ch] = v
        this.dcy[ch] = hp > -1e-20 && hp < 1e-20 ? 0 : hp
        buf[w] = sat(this.dcy[ch])
        const o = y + dry * x
        outPow += o * o
        wetAcc += y * y
        if (ch === 0) outL[i] = o
        else outR[i] = o
      }
      // slow 2:1 leveller on the output ("pumping"), threshold ≈ −10 dbfs rms
      const p = outPow * 0.5
      env += (p - env) * (p > env ? this.kAtk : this.kRel)
      if (env < 1e-24) env = 0
      const gr = env > 0.1 ? Math.sqrt(Math.sqrt(0.1 / env)) : 1
      // final soft ceiling
      let l = outL[i] * gr
      let r = outR[i] * gr
      if (l > 0.85 || l < -0.85) l = ceil(l)
      if (r > 0.85 || r < -0.85) r = ceil(r)
      outL[i] = l
      outR[i] = r
      this.gr = gr
      w = (w + 1) & mask
    }
    this.f = f
    this.d = d
    this.g = g
    this.dry = dry
    this.s = s
    this.ph = ph
    this.env = env
    this.w = w
    this.wetRms += (Math.sqrt(wetAcc / (2 * Math.max(1, n))) - this.wetRms) * 0.3
  }
}

if (typeof registerProcessor === 'function') {
  const P = ['freq', 'delay', 'feedback', 'sideband']
  class CwoProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return P.map((name, i) => ({
        name,
        defaultValue: [0.3, 0.78, 0.48, 0.3][i],
        minValue: 0,
        maxValue: 1,
        automationRate: 'k-rate',
      }))
    }
    constructor(opts) {
      super()
      this.core = new CwoCore(sampleRate)
      const p = opts && opts.processorOptions && opts.processorOptions.params
      if (p) this.core.setParams(p[0], p[1], p[2], p[3], true)
      this.alive = true
      this.silent = new Float32Array(128)
      this.port.onmessage = (e) => {
        if (e.data === 'dispose') this.alive = false
      }
    }
    process(inputs, outputs, params) {
      if (!this.alive) return false
      const out = outputs[0]
      const inp = inputs[0]
      const n = out[0].length
      if (this.silent.length < n) this.silent = new Float32Array(n)
      const l = inp && inp.length > 0 ? inp[0] : this.silent
      const r = inp && inp.length > 1 ? inp[1] : l
      this.core.setParams(params.freq[0], params.delay[0], params.feedback[0], params.sideband[0])
      this.core.process(l, r, out[0], out.length > 1 ? out[1] : out[0], n)
      return true
    }
  }
  registerProcessor('fl-cwo-shift', CwoProcessor)
}
