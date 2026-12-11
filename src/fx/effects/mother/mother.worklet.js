// mother — the field's reverb. predelay → 4 allpass diffusers per side → 8-line householder fdn with a colour
// low-pass in every loop and slow length modulation → gate (keyed by the dry input) → equal-power dry/wet.
// self-contained audio worklet module (no imports). the dsp core is exported so node can test it.

const BASE = [1031, 1327, 1523, 1811, 2053, 2399, 2741, 3163] // line lengths @ 48 khz, × size
const AP_L = [142, 107, 379, 277]
const AP_R = [149, 113, 367, 283] // slightly detuned against the left side
const LFO_HZ = [0.1, 0.63, 0.33, 0.87, 0.21, 0.49, 0.77, 0.38]
const AP_G = 0.7
const CHUNK = 16 // derived coefficients are recomputed every 16 samples, delays ramp per sample
const THRESH = 0.0056 // gate opens above −45 dbfs
const TAU = Math.PI * 2
const IN_GAIN = 0.6
const OUT_GAIN = 2.4

const pow2 = (n) => {
  let p = 1
  while (p < n) p <<= 1
  return p
}

/** smooth bounded clip: identity below t, approaches ±c */
export function softClip(x, t, c) {
  if (x > t) return t + ((c - t) * (x - t)) / (c - t + (x - t))
  if (x < -t) return -t - ((c - t) * (-x - t)) / (c - t + (-x - t))
  return x
}

export class MotherCore {
  /** @param {number} fs */
  constructor(fs) {
    this.fs = fs
    this.r = fs / 48000
    // raw param targets (0..1) and their smoothed values
    this.tgt = new Float64Array([0.4, 0, 0.6, 0.35]) // distance, gate, color, mix
    this.cur = new Float64Array(this.tgt)
    this.kParam = 1 - Math.exp(-CHUNK / (0.015 * fs)) // ~15 ms
    this.kDist = 1 - Math.exp(-CHUNK / (0.08 * fs)) // the room glides a little slower
    // predelay
    this.pm = pow2(Math.ceil(0.09 * fs) + 8) - 1
    this.preL = new Float32Array(this.pm + 1)
    this.preR = new Float32Array(this.pm + 1)
    this.pw = 0
    this.pd = 2
    // diffusers: 8 equal-size rings, shared write index (0..3 left, 4..7 right)
    this.as = pow2(Math.ceil(400 * 2 * this.r) + 8)
    this.am = this.as - 1
    this.apBuf = new Float32Array(8 * this.as)
    this.apBase = new Float64Array([...AP_L, ...AP_R].map((v) => v * this.r))
    this.apD = new Float64Array(8)
    this.aw = 0
    // fdn lines
    this.ls = pow2(Math.ceil(3163 * 2 * this.r + 0.0015 * fs) + 8)
    this.lm = this.ls - 1
    this.lnBuf = new Float32Array(8 * this.ls)
    this.lnBase = new Float64Array(BASE.map((v) => v * this.r))
    this.dl = new Float64Array(8)
    this.dlStep = new Float64Array(8)
    this.gn = new Float64Array(8)
    this.lp = new Float64Array(8)
    this.ph = new Float64Array(LFO_HZ.map((_, i) => (i / 8) * TAU))
    this.phInc = new Float64Array(LFO_HZ.map((f) => (TAU * f) / fs))
    this.lw = 0
    // output stages
    this.shL = 0
    this.shR = 0
    this.doorL = 0
    this.doorR = 0
    this.env = 0
    this.hold = 0
    this.gg = 1
    this.dryG = 1
    this.wetG = 0
    this.atk = 1 - Math.exp(-1 / (0.001 * fs))
    this.rel = 1 - Math.exp(-1 / (0.02 * fs)) // falls ~35 db in ~80 ms
    this.openStep = 1 / (0.002 * fs)
    this.closeStep = 1 / (0.02 * fs)
    this.flip = 1e-18
    this.apStep = new Float64Array(8)
    this.pdStep = 0
    this.dryStep = 0
    this.wetStep = 0
    // telemetry for tests / probes
    this.t60 = 1
    this.predelayMs = 2
    this.prime()
  }

  /** set raw params 0..1 (distance, gate, color, mix) */
  set(d, gate, color, mix) {
    this.tgt[0] = d
    this.tgt[1] = gate
    this.tgt[2] = color
    this.tgt[3] = mix
  }

  /** jump smoothed state to the targets (used at start so nothing glides in) */
  prime() {
    this.cur.set(this.tgt)
    this.derive(1, true)
  }

  /** recompute per-chunk coefficients; delays ramp towards their targets over `m` samples */
  derive(m, snap) {
    const c = this.cur
    const t = this.tgt
    c[0] += (t[0] - c[0]) * this.kDist
    for (let k = 1; k < 4; k++) c[k] += (t[k] - c[k]) * this.kParam
    const d = c[0]
    const fs = this.fs
    const size = 0.3 + 1.7 * d
    const t60 = 0.3 * Math.pow(33, d)
    this.t60 = t60
    this.predelayMs = 2 + 80 * d * d
    const pdT = (this.predelayMs * fs) / 1000
    this.pdStep = snap ? 0 : (pdT - this.pd) / m
    if (snap) this.pd = pdT
    for (let q = 0; q < 8; q++) {
      const tgt = this.apBase[q] * size
      this.apStep[q] = snap ? 0 : (tgt - this.apD[q]) / m
      if (snap) this.apD[q] = tgt
    }
    const depth = ((0.3 + 0.7 * d) * fs) / 1000
    for (let i = 0; i < 8; i++) {
      this.ph[i] += this.phInc[i] * m
      if (this.ph[i] > TAU) this.ph[i] -= TAU
      const tgt = this.lnBase[i] * size + depth * Math.sin(this.ph[i]) + 2
      this.dlStep[i] = snap ? 0 : (tgt - this.dl[i]) / m
      if (snap) this.dl[i] = tgt
      // loop gain from the length the line is heading to
      this.gn[i] = Math.pow(10, (-3 * tgt) / (fs * t60))
    }
    const col = c[2]
    this.aCol = 1 - Math.exp((-TAU * 250 * Math.pow(72, col)) / fs)
    this.shK = Math.min(1, Math.max(0, (col - 0.8) / 0.2)) * 0.413 // up to +3 db shelf
    this.aSh = 1 - Math.exp((-TAU * 3000) / fs)
    const gate = c[1]
    this.gateOn = gate > 0.005
    this.holdN = Math.round(((1200 * (1 - gate) * (1 - gate) + 40) * fs) / 1000)
    // the door shuts hard at the top of the range and eases the tail out lower down (20 → 300 ms)
    this.closeStep = 1 / ((0.02 + 0.28 * (1 - gate) * (1 - gate)) * fs)
    this.aDoor = 1 - Math.exp((-TAU * 18000 * Math.pow(0.3, gate)) / fs)
    const mix = c[3]
    const dT = Math.cos(mix * Math.PI * 0.5)
    const wT = Math.sin(mix * Math.PI * 0.5)
    this.dryStep = snap ? 0 : (dT - this.dryG) / m
    this.wetStep = snap ? 0 : (wT - this.wetG) / m
    if (snap) {
      this.dryG = dT
      this.wetG = wT
    }
    // keep the tail level roughly constant as the decay grows
    let gs = 0
    for (let i = 0; i < 8; i++) gs += this.gn[i] * this.gn[i]
    this.inG = IN_GAIN * Math.sqrt(Math.max(0.02, 1 - gs / 8))
  }

  /**
   * process n samples. tL/tR/tG (optional) receive the gated wet signal and the gate gain.
   * @param {Float32Array} inL @param {Float32Array} inR @param {Float32Array} outL @param {Float32Array} outR
   */
  process(inL, inR, outL, outR, n, tL, tR, tG) {
    const preL = this.preL,
      preR = this.preR,
      pm = this.pm
    const apBuf = this.apBuf,
      am = this.am,
      as = this.as,
      apD = this.apD
    const lnBuf = this.lnBuf,
      lm = this.lm,
      ls = this.ls,
      dl = this.dl,
      dlStep = this.dlStep,
      gn = this.gn,
      lp = this.lp
    let pw = this.pw,
      aw = this.aw,
      lw = this.lw
    let env = this.env,
      hold = this.hold,
      gg = this.gg
    let shL = this.shL,
      shR = this.shR,
      doorL = this.doorL,
      doorR = this.doorR,
      flip = this.flip
    let pd = this.pd,
      dryG = this.dryG,
      wetG = this.wetG
    let i = 0
    while (i < n) {
      const m = Math.min(CHUNK, n - i)
      this.pd = pd
      this.dryG = dryG
      this.wetG = wetG
      this.derive(m, false)
      const apStep = this.apStep
      const atk = this.atk,
        rel = this.rel,
        gateOn = this.gateOn,
        holdN = this.holdN
      const openStep = this.openStep,
        closeStep = this.closeStep,
        pdStep = this.pdStep
      const aCol = this.aCol,
        shK = this.shK,
        aSh = this.aSh,
        aDoor = this.aDoor,
        inG = this.inG
      const dryStep = this.dryStep,
        wetStep = this.wetStep
      for (let k = 0; k < m; k++, i++) {
        const xl = inL[i],
          xr = inR[i]
        // gate: envelope of the dry input, hold, then a 20–300 ms close
        const ax = xl < 0 ? -xl : xl
        const ay = xr < 0 ? -xr : xr
        const a = ax > ay ? ax : ay
        env += (a - env) * (a > env ? atk : rel)
        if (gateOn) {
          if (env > THRESH) hold = holdN
          else if (hold > 0) hold--
          if (hold > 0) gg = gg + openStep > 1 ? 1 : gg + openStep
          else gg = gg - closeStep < 0 ? 0 : gg - closeStep
        } else if (gg < 1) gg = gg + openStep > 1 ? 1 : gg + openStep
        // predelay (linear read)
        preL[pw] = xl
        preR[pw] = xr
        pd += pdStep
        const prp = pw - pd
        const p0 = Math.floor(prp)
        const pf = prp - p0
        let sl = preL[p0 & pm]
        sl += (preL[(p0 + 1) & pm] - sl) * pf
        let sr = preR[p0 & pm]
        sr += (preR[(p0 + 1) & pm] - sr) * pf
        pw = (pw + 1) & pm
        // diffusion: 4 schroeder allpasses per side
        for (let q = 0; q < 8; q++) {
          apD[q] += apStep[q]
          const rp = aw - apD[q]
          const r0 = Math.floor(rp)
          const rf = rp - r0
          const b = q * as
          const z0 = apBuf[b + (r0 & am)]
          const z = z0 + (apBuf[b + ((r0 + 1) & am)] - z0) * rf
          const x = q < 4 ? sl : sr
          const v = x + AP_G * z
          apBuf[b + aw] = v
          if (q < 4) sl = z - AP_G * v
          else sr = z - AP_G * v
        }
        aw = (aw + 1) & am
        // fdn: hermite reads, colour low-pass
        let sum = 0
        for (let j = 0; j < 8; j++) {
          dl[j] += dlStep[j]
          const rp = lw - dl[j]
          const r0 = Math.floor(rp)
          const f = rp - r0
          const b = j * ls
          const xm = lnBuf[b + ((r0 - 1) & lm)]
          const x0 = lnBuf[b + (r0 & lm)]
          const x1 = lnBuf[b + ((r0 + 1) & lm)]
          const x2 = lnBuf[b + ((r0 + 2) & lm)]
          const c1 = 0.5 * (x1 - xm)
          const c2 = xm - 2.5 * x0 + 2 * x1 - 0.5 * x2
          const c3 = 0.5 * (x2 - xm) + 1.5 * (x0 - x1)
          const y = ((c3 * f + c2) * f + c1) * f + x0
          const l = lp[j] + (y - lp[j]) * aCol
          lp[j] = l
          sum += l * gn[j]
        }
        let wl = lp[0] - lp[2] + lp[4] - lp[6]
        let wr = lp[1] + lp[3] - lp[5] - lp[7]
        // householder feedback + input (left → even lines, right → odd lines)
        const h = sum * 0.25
        const il = sl * inG + flip
        const ir = sr * inG + flip
        flip = -flip
        for (let j = 0; j < 8; j++) {
          const w = lp[j] * gn[j] - h + ((j & 1) === 0 ? il : ir)
          lnBuf[j * ls + lw] = w > 3 || w < -3 ? softClip(w, 3, 4) : w
        }
        lw = (lw + 1) & lm
        // wet tilt (+3 db shelf at the bright end), door low-pass, gate, safety clip
        shL += (wl - shL) * aSh
        shR += (wr - shR) * aSh
        wl += (wl - shL) * shK
        wr += (wr - shR) * shK
        doorL += (wl - doorL) * aDoor
        doorR += (wr - doorR) * aDoor
        wl = softClip(doorL * gg * OUT_GAIN, 0.9, 1.25)
        wr = softClip(doorR * gg * OUT_GAIN, 0.9, 1.25)
        dryG += dryStep
        wetG += wetStep
        outL[i] = xl * dryG + wl * wetG
        outR[i] = xr * dryG + wr * wetG
        if (tL) tL[i] = wl
        if (tR) tR[i] = wr
        if (tG) tG[i] = gg
      }
    }
    this.pw = pw
    this.aw = aw
    this.lw = lw
    this.env = env
    this.hold = hold
    this.gg = gg
    this.shL = shL
    this.shR = shR
    this.doorL = doorL
    this.doorR = doorR
    this.flip = flip
    this.pd = pd
    this.dryG = dryG
    this.wetG = wetG
  }
}

if (typeof registerProcessor === 'function') {
  const NAMES = ['distance', 'gate', 'color', 'mix']
  const DEFAULTS = [0.4, 0, 0.6, 0.35]
  class MotherProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return NAMES.map((name, i) => ({
        name,
        defaultValue: DEFAULTS[i],
        minValue: 0,
        maxValue: 1,
        automationRate: 'k-rate',
      }))
    }
    constructor(options) {
      super()
      this.core = new MotherCore(sampleRate)
      const init = options && options.parameterData
      if (init) {
        this.core.set(
          init.distance ?? DEFAULTS[0],
          init.gate ?? DEFAULTS[1],
          init.color ?? DEFAULTS[2],
          init.mix ?? DEFAULTS[3],
        )
        this.core.prime()
      }
      this.zero = new Float32Array(128)
      this.alive = true
      this.port.onmessage = (e) => {
        if (e.data === 'stop') this.alive = false
      }
    }
    process(inputs, outputs, parameters) {
      if (!this.alive) return false
      const out = outputs[0]
      if (!out || out.length === 0) return true
      const n = out[0].length
      if (this.zero.length < n) this.zero = new Float32Array(n)
      const inp = inputs[0]
      const inL = inp && inp.length > 0 ? inp[0] : this.zero
      const inR = inp && inp.length > 1 ? inp[1] : inL
      this.core.set(parameters.distance[0], parameters.gate[0], parameters.color[0], parameters.mix[0])
      const t1 = outputs[1],
        t2 = outputs[2],
        t3 = outputs[3]
      this.core.process(inL, inR, out[0], out.length > 1 ? out[1] : out[0], n, t1 && t1[0], t2 && t2[0], t3 && t3[0])
      return true
    }
  }
  registerProcessor('fl-mother-fdn', MotherProcessor)
}
