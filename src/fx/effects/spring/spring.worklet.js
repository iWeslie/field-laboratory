// spring — the field's "mathematic reverb". one dispersive spring per side (after välimäki/parker/abel 2010):
// a delay loop with a chain of stretched first-order allpasses (the chirps), loop gain + low-pass for damping,
// a post tone filter with width, and a send-style mix: dry stays at unity, wet is added through tanh, so it gets
// louder and breaks up when pushed. self-contained audio worklet module; the dsp core is exported for node tests.
// the coil delay (≥ 30 ms) is longer than a render block, so the chain runs stage-major over the whole block.

const MMAX = 88 // 24 + 2·32 turns
const BLOCK = 128 // max samples per inner pass (longer calls are split)
const IN_GAIN = 0.5
const WET_GAIN = 2
const TAU = Math.PI * 2

const pow2 = (n) => {
  let p = 1
  while (p < n) p <<= 1
  return p
}

function softClip(x, t, c) {
  if (x > t) return t + ((c - t) * (x - t)) / (c - t + (x - t))
  if (x < -t) return -t - ((c - t) * (-x - t)) / (c - t + (-x - t))
  return x
}

/** one coil: delay → stretched allpass chain (tap crossfade when the turn count changes) → damping lp → back in */
export class SpringSide {
  constructor(fs, K, a, dScale) {
    this.K = K
    this.a = a
    this.dScale = dScale
    this.mask = pow2(Math.ceil(0.1 * fs) + 8) - 1
    this.buf = new Float32Array(this.mask + 1)
    this.w = 0
    this.D = 0.04 * fs
    this.st = new Float64Array(MMAX * K) // last K inner states per stage, oldest first
    this.wb = new Float64Array(BLOCK + K)
    this.wc = new Float64Array(BLOCK + K)
    this.y = new Float64Array(BLOCK)
    this.yLo = new Float64Array(BLOCK)
    this.M = 56
    this.Mn = 56
    this.xk = 1
    this.xStep = 1 / (0.012 * fs)
    this.lp = 0
    this.hpR = Math.exp((-TAU * 90) / fs) // spring tanks barely pass the lows
    this.hpX = 0
    this.hpY = 0
  }

  /** stages [from, to) over y[0..n) in place: A(z^K) = (a + z^-K) / (1 + a z^-K). two stages per pass */
  chain(y, n, from, to) {
    const st = this.st,
      wb = this.wb,
      wc = this.wc,
      K = this.K,
      a = this.a
    let s = from
    for (; s + 1 < to; s += 2) {
      const o = s * K
      for (let q = 0; q < K; q++) {
        wb[q] = st[o + q]
        wc[q] = st[o + K + q]
      }
      for (let k = 0; k < n; k++) {
        const o1 = wb[k]
        const w1 = y[k] - a * o1
        wb[k + K] = w1
        const y1 = a * w1 + o1
        const o2 = wc[k]
        const w2 = y1 - a * o2
        wc[k + K] = w2
        y[k] = a * w2 + o2
      }
      for (let q = 0; q < K; q++) {
        st[o + q] = wb[n + q]
        st[o + K + q] = wc[n + q]
      }
    }
    if (s < to) {
      const o = s * K
      for (let q = 0; q < K; q++) wb[q] = st[o + q]
      for (let k = 0; k < n; k++) {
        const old = wb[k]
        const w = y[k] - a * old
        y[k] = a * w + old
        wb[k + K] = w
      }
      for (let q = 0; q < K; q++) st[o + q] = wb[n + q]
    }
  }

  /** x → ret (wet, pre-tone) for n ≤ BLOCK samples. tv (optional) gets the loop signal entering the coil */
  block(x, off, ret, n, dTarget, M, g, cDamp, tv) {
    const b = this.buf,
      m = this.mask,
      y = this.y
    // 1. read the delayed block (the delay ramps per sample towards its target)
    const dStep = (dTarget * this.dScale - this.D) / n
    let D = this.D
    for (let k = 0; k < n; k++) {
      D += dStep
      const rp = this.w + k - D
      const i0 = Math.floor(rp)
      const v0 = b[i0 & m]
      y[k] = v0 + (b[(i0 + 1) & m] - v0) * (rp - i0)
    }
    this.D = D
    // 2. the chirps
    if (this.xk >= 1 && M !== this.M) {
      this.Mn = M
      this.xk = 0
    }
    if (this.xk >= 1) this.chain(y, n, 0, this.M)
    else {
      const up = this.Mn > this.M
      const lo = up ? this.M : this.Mn
      const hi = up ? this.Mn : this.M
      const yLo = this.yLo
      this.chain(y, n, 0, lo)
      for (let k = 0; k < n; k++) yLo[k] = y[k]
      this.chain(y, n, lo, hi)
      let xk = this.xk
      const xs = this.xStep
      for (let k = 0; k < n; k++) {
        const yOld = up ? yLo[k] : y[k]
        const yNew = up ? y[k] : yLo[k]
        y[k] = yOld + (yNew - yOld) * (xk < 1 ? xk : 1)
        xk += xs
      }
      this.xk = xk
      if (xk >= 1) {
        if (!up) this.st.fill(0, this.Mn * this.K, this.M * this.K)
        this.M = this.Mn
        this.xk = 1
      }
    }
    // 3. damping, input, write back
    let lp = this.lp,
      hx = this.hpX,
      hy = this.hpY,
      w = this.w
    const hpR = this.hpR
    for (let k = 0; k < n; k++) {
      lp += (y[k] - lp) * cDamp
      ret[k] = lp
      const xi = x[off + k]
      hy = hpR * (hy + xi - hx)
      hx = xi
      let v = hy * IN_GAIN + g * lp
      if (v > 1.5 || v < -1.5) v = softClip(v, 1.5, 2)
      b[w] = v
      w = (w + 1) & m
      if (tv) tv[off + k] = v
    }
    this.lp = Math.abs(lp) < 1e-20 ? 0 : lp
    this.hpX = hx
    this.hpY = Math.abs(hy) < 1e-20 ? 0 : hy
    this.w = w
  }
}

export class SpringCore {
  /** @param {number} fs @param {boolean} master */
  constructor(fs, master = false) {
    this.fs = fs
    this.master = !!master
    const K = Math.max(2, Math.round((3 * fs) / 48000)) // chirp band tops out near 8 khz at any rate
    this.L = new SpringSide(fs, K, 0.62, 1)
    this.R = new SpringSide(fs, K, 0.6, 1.07)
    this.tgt = new Float64Array([0.5, 0.4, 0.4, 0.3]) // tone, turns, damping, mix
    this.cur = new Float64Array(this.tgt)
    this.retL = new Float64Array(BLOCK)
    this.retR = new Float64Array(BLOCK)
    this.s1L = this.s2L = this.s1R = this.s2R = 0 // tone svf states
    this.send = 0
    this.drive = 0 // decaying peak of the wet going into tanh (clip meter)
    this.dRel = Math.exp(-1 / (0.15 * fs))
    this.derive(BLOCK, true)
  }

  set(tone, turns, damping, mix) {
    this.tgt[0] = tone
    this.tgt[1] = turns
    this.tgt[2] = damping
    this.tgt[3] = mix
  }

  prime() {
    this.derive(BLOCK, true)
  }

  /** smoothed params (~15 ms) → coefficients for the next n samples */
  derive(n, snap) {
    const c = this.cur,
      fs = this.fs
    const k = snap ? 1 : 1 - Math.exp(-n / (0.015 * fs))
    for (let i = 0; i < 4; i++) c[i] += (this.tgt[i] - c[i]) * k
    const tone = c[0],
      tn = c[1],
      damp = c[2],
      mix = c[3]
    const turnsF = 8 + 24 * tn
    this.turns = Math.round(turnsF)
    this.M = 24 + 2 * this.turns
    this.delayMs = 14 + 2 * turnsF
    this.dS = (this.delayMs * fs) / 1000
    if (snap) {
      for (const s of [this.L, this.R]) {
        s.D = this.dS * s.dScale
        s.M = s.Mn = this.M
        s.xk = 1
      }
    }
    // loop gain from damping, capped so the tail never rings past ~2.8 s (long coils would otherwise)
    this.g = Math.min(0.88 - 0.38 * damp, Math.pow(10, (-3 * this.delayMs) / 2800))
    this.cDamp = 1 - Math.exp((-TAU * 1500 * Math.pow(6, 1 - damp)) / fs)
    // tone: 2-pole svf low-pass 1.8 → 12 khz, and width (wider on the master)
    const fc = 1800 * Math.pow(12000 / 1800, tone)
    const gg = Math.tan((Math.PI * Math.min(fc, fs * 0.45)) / fs)
    this.a1 = 1 / (1 + gg * (gg + 1.6))
    this.a2 = gg * this.a1
    this.a3 = gg * this.a2
    this.width = this.master ? 0.7 + 0.8 * tone : 0.5 + 0.6 * tone
    this.sendT = 1.6 * mix
    if (snap) this.send = this.sendT
  }

  /** process n samples; tL/tR receive the loop signal entering each coil, tD the wet drive (clip meter) */
  process(inL, inR, outL, outR, n, tL, tR, tD) {
    for (let off = 0; off < n; off += BLOCK) this.run(inL, inR, outL, outR, off, Math.min(BLOCK, n - off), tL, tR, tD)
  }

  run(inL, inR, outL, outR, off, n, tL, tR, tD) {
    this.derive(n, false)
    const rl = this.retL,
      rr = this.retR
    this.L.block(inL, off, rl, n, this.dS, this.M, this.g, this.cDamp, tL)
    this.R.block(inR, off, rr, n, this.dS, this.M, this.g, this.cDamp, tR)
    const a1 = this.a1,
      a2 = this.a2,
      a3 = this.a3,
      width = this.width,
      dRel = this.dRel
    let s1L = this.s1L,
      s2L = this.s2L,
      s1R = this.s1R,
      s2R = this.s2R
    let send = this.send,
      drive = this.drive
    const sendStep = (this.sendT - send) / n
    for (let k = 0; k < n; k++) {
      // tone (tpt svf, low-pass out)
      let v3 = rl[k] - s2L
      let v1 = a1 * s1L + a2 * v3
      let v2 = s2L + a2 * s1L + a3 * v3
      s1L = 2 * v1 - s1L
      s2L = 2 * v2 - s2L
      const wl = v2
      v3 = rr[k] - s2R
      v1 = a1 * s1R + a2 * v3
      v2 = s2R + a2 * s1R + a3 * v3
      s1R = 2 * v1 - s1R
      s2R = 2 * v2 - s2R
      const wr = v2
      const mid = 0.5 * (wl + wr)
      const side = 0.5 * (wl - wr) * width
      send += sendStep
      const dl = (mid + side) * send * WET_GAIN
      const dr = (mid - side) * send * WET_GAIN
      const al = dl < 0 ? -dl : dl
      const ar = dr < 0 ? -dr : dr
      const pk = al > ar ? al : ar
      drive = pk > drive ? pk : drive * dRel
      const i = off + k
      outL[i] = inL[i] + Math.tanh(dl)
      outR[i] = inR[i] + Math.tanh(dr)
      if (tD) tD[i] = drive
    }
    this.s1L = Math.abs(s1L) < 1e-20 ? 0 : s1L
    this.s2L = Math.abs(s2L) < 1e-20 ? 0 : s2L
    this.s1R = Math.abs(s1R) < 1e-20 ? 0 : s1R
    this.s2R = Math.abs(s2R) < 1e-20 ? 0 : s2R
    this.send = send
    this.drive = drive
  }
}

if (typeof registerProcessor === 'function') {
  const NAMES = ['tone', 'turns', 'damping', 'mix']
  const DEFAULTS = [0.5, 0.4, 0.4, 0.3]
  class SpringProcessor extends AudioWorkletProcessor {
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
      const o = (options && options.processorOptions) || {}
      this.core = new SpringCore(sampleRate, !!o.master)
      const init = (options && options.parameterData) || {}
      this.core.set(
        init.tone ?? DEFAULTS[0],
        init.turns ?? DEFAULTS[1],
        init.damping ?? DEFAULTS[2],
        init.mix ?? DEFAULTS[3],
      )
      this.core.prime()
      this.zero = new Float32Array(BLOCK)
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
      this.core.set(parameters.tone[0], parameters.turns[0], parameters.damping[0], parameters.mix[0])
      const t1 = outputs[1],
        t2 = outputs[2],
        t3 = outputs[3]
      this.core.process(inL, inR, out[0], out.length > 1 ? out[1] : out[0], n, t1 && t1[0], t2 && t2[0], t3 && t3[0])
      return true
    }
  }
  registerProcessor('fl-spring-coil', SpringProcessor)
}
