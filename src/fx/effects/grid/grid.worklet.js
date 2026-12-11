// grid — the field's "three dimensional feedback plate": a raster delay. the delay memory is read as
// rows × rowLen (docs/research/fx-a.md §4.3, son wu's model, [inferred]):
//   x size → row length 1 … 181 ms, smoothed 120 ms so turning it bends pitch (tape-like stretch)
//   y size → rows 1 … 16, switched instantly with a 3 ms crossfade: cuts the loop, no pitch change
//   z feedback → g = 1.08·z^0.7 through tanh, self-oscillates near the top; the l/r pair is rotated by
//                0.2π·z each pass (the "3-d" part); dc blocker + gentle lowpass in the loop
//   mix → equal-power dry/wet
// seam dips: every row start dips the delay input (not the loop) → audio-rate am grit at small x.
// self-contained audio worklet module; the dsp core is exported for node tests.

const LN2 = Math.LN2
const HALF_PI = Math.PI / 2
const TAU = Math.PI * 2
const DIP = 0.15 // fraction of a row the seam dip lasts

function sat(x) {
  if (x > 3) return 1
  if (x < -3) return -1
  const x2 = x * x
  return (x * (27 + x2)) / (27 + 9 * x2)
}

// output ceiling: transparent below 0.8, soft knee into ±1
function ceil(x) {
  const a = x < 0 ? -x : x
  if (a <= 0.8) return x
  const y = 0.8 + 0.2 * sat((a - 0.8) * 5)
  return x < 0 ? -y : y
}

// 4-point hermite read at fractional delay d (samples) behind write index w
function readH(buf, mask, w, d) {
  const pos = w - d
  const ip = Math.floor(pos)
  const f = pos - ip
  const x0 = buf[(ip - 1) & mask]
  const x1 = buf[ip & mask]
  const x2 = buf[(ip + 1) & mask]
  const x3 = buf[(ip + 2) & mask]
  const c1 = 0.5 * (x2 - x0)
  const c2 = x0 - 2.5 * x1 + 2 * x2 - 0.5 * x3
  const c3 = 0.5 * (x3 - x0) + 1.5 * (x1 - x2)
  return ((c3 * f + c2) * f + c1) * f + x1
}

/** seam dip: 1 except for a raised-cosine notch at the start of every row */
function dip(u) {
  return u < DIP ? 0.5 + 0.5 * Math.cos((TAU * u) / DIP) : 1
}

export class GridCore {
  /** @param {number} sr */
  constructor(sr) {
    this.sr = sr
    this.maxD = Math.floor(2.5 * sr)
    let size = 1
    while (size < this.maxD + 8) size <<= 1
    this.mask = size - 1
    this.bufL = new Float32Array(size)
    this.bufR = new Float32Array(size)
    this.w = 0
    this.init = false
    this.k15 = 1 - Math.exp(-1 / (0.015 * sr))
    this.k120 = 1 - Math.exp(-1 / (0.12 * sr))
    this.fadeStep = 1 / (0.003 * sr)
    // smoothed state
    this.rowLen = sr * 0.01 // samples (left; right is ×1.06)
    this.rows = 8
    this.rowsOld = 8
    this.fade = 1
    this.g = 0
    this.cr = 1
    this.sr_ = 0 // rotation sin (smoothed)
    this.mix = 0.3
    this.segL = 0 // running row phase (rows), left
    this.segR = 0
    this.row = 0 // current row index of the left raster scan
    // loop filters
    this.dcxL = 0
    this.dcyL = 0
    this.dcxR = 0
    this.dcyR = 0
    this.lpL = 0
    this.lpR = 0
    this.dcR = 1 - (TAU * 25) / sr
    this.kLp = 1 - Math.exp((-TAU * 9000) / sr)
    // meters
    this.inEnv = 0
    this.wetEnv = 0
    this.envAtt = 1 - Math.exp(-1 / (0.004 * sr))
    this.envRel = 1 - Math.exp(-1 / (0.2 * sr))
  }

  /** samples per row for a 0..1 x size */
  rowLenFor(x) {
    return this.sr * 0.001 * Math.exp(7.5 * x * LN2)
  }

  /**
   * @param {Float32Array} inL @param {Float32Array} inR @param {Float32Array} outL @param {Float32Array} outR
   * @param {number} n @param {ArrayLike<number>} t targets [x, y, z, mix] 0..1
   */
  process(inL, inR, outL, outR, n, t) {
    const rowTarget = this.rowLenFor(t[0])
    const rowsTarget = 1 + Math.round(15 * (t[1] < 0 ? 0 : t[1] > 1 ? 1 : t[1]))
    const z = t[2] < 0 ? 0 : t[2] > 1 ? 1 : t[2]
    const gTarget = 1.08 * Math.pow(z, 0.7)
    const th = 0.2 * Math.PI * z
    const cTarget = Math.cos(th)
    const sTarget = Math.sin(th)
    const mTarget = t[3]
    if (!this.init) {
      this.init = true
      this.rowLen = rowTarget
      this.rows = this.rowsOld = rowsTarget
      this.g = gTarget
      this.cr = cTarget
      this.sr_ = sTarget
      this.mix = mTarget
    }
    if (rowsTarget !== this.rows) {
      // instant cut: crossfade from the old read point to the new one
      this.rowsOld = this.fade < 1 ? this.rowsOld : this.rows
      this.rows = rowsTarget
      this.fade = 0
    }
    const bufL = this.bufL,
      bufR = this.bufR,
      mask = this.mask,
      maxD = this.maxD
    const k15 = this.k15,
      k120 = this.k120
    const rows = this.rows,
      rowsOld = this.rowsOld
    let w = this.w
    let rowLen = this.rowLen,
      g = this.g,
      cr = this.cr,
      sn = this.sr_,
      mix = this.mix,
      fade = this.fade
    let segL = this.segL,
      segR = this.segR,
      row = this.row
    let dcxL = this.dcxL,
      dcyL = this.dcyL,
      dcxR = this.dcxR,
      dcyR = this.dcyR,
      lpL = this.lpL,
      lpR = this.lpR
    let inEnv = this.inEnv,
      wetEnv = this.wetEnv
    const dcR = this.dcR,
      kLp = this.kLp,
      att = this.envAtt,
      rel = this.envRel
    for (let i = 0; i < n; i++) {
      rowLen += (rowTarget - rowLen) * k120
      g += (gTarget - g) * k15
      cr += (cTarget - cr) * k15
      sn += (sTarget - sn) * k15
      mix += (mTarget - mix) * k15
      const rowLenR = rowLen * 1.06
      let dL = rows * rowLen
      let dR = rows * rowLenR
      if (dL > maxD) dL = maxD
      if (dR > maxD) dR = maxD
      // read the loop (crossfading after a y cut)
      let wL = readH(bufL, mask, w, dL)
      let wR = readH(bufR, mask, w, dR)
      if (fade < 1) {
        let oL = rowsOld * rowLen
        let oR = rowsOld * rowLenR
        if (oL > maxD) oL = maxD
        if (oR > maxD) oR = maxD
        const a = 0.5 - 0.5 * Math.cos(Math.PI * fade)
        const pL = readH(bufL, mask, w, oL)
        const pR = readH(bufR, mask, w, oR)
        wL = pL + (wL - pL) * a
        wR = pR + (wR - pR) * a
        fade += this.fadeStep
      }
      // seam dips on the input only
      segL += 1 / rowLen
      if (segL >= 1) {
        segL -= Math.floor(segL)
        row = row + 1 >= rows ? 0 : row + 1
      }
      segR += 1 / rowLenR
      if (segR >= 1) segR -= Math.floor(segR)
      const xL = inL[i]
      const xR = inR[i]
      const iL = xL * dip(segL)
      const iR = xR * dip(segR)
      // loop: saturate, rotate the l/r pair, dc-block, darken a touch, feed back
      const sL = sat(wL)
      const sR = sat(wR)
      const rL = cr * sL - sn * sR
      const rR = sn * sL + cr * sR
      dcyL = rL - dcxL + dcR * dcyL
      dcxL = rL
      dcyR = rR - dcxR + dcR * dcyR
      dcxR = rR
      lpL += (dcyL - lpL) * kLp
      lpR += (dcyR - lpR) * kLp
      bufL[w & mask] = iL + g * lpL
      bufR[w & mask] = iR + g * lpR
      w = (w + 1) & mask
      // equal-power mix, soft ceiling
      const cd = Math.cos(HALF_PI * mix)
      const cw = Math.sin(HALF_PI * mix)
      outL[i] = ceil(cd * xL + cw * sL)
      outR[i] = ceil(cd * xR + cw * sR)
      const ai = (xL < 0 ? -xL : xL) + (xR < 0 ? -xR : xR)
      inEnv += (0.5 * ai - inEnv) * (0.5 * ai > inEnv ? att : rel)
      const aw = (sL < 0 ? -sL : sL) + (sR < 0 ? -sR : sR)
      wetEnv += (0.5 * aw - wetEnv) * (0.5 * aw > wetEnv ? att : rel)
    }
    // denormal guards on the slow states
    if (Math.abs(dcyL) < 1e-20) dcyL = 0
    if (Math.abs(dcyR) < 1e-20) dcyR = 0
    if (Math.abs(lpL) < 1e-20) lpL = 0
    if (Math.abs(lpR) < 1e-20) lpR = 0
    this.w = w
    this.rowLen = rowLen
    this.g = g
    this.cr = cr
    this.sr_ = sn
    this.mix = mix
    this.fade = fade > 1 ? 1 : fade
    this.segL = segL
    this.segR = segR
    this.row = row >= rows ? 0 : row
    this.dcxL = dcxL
    this.dcyL = dcyL
    this.dcxR = dcxR
    this.dcyR = dcyR
    this.lpL = lpL
    this.lpR = lpR
    this.inEnv = inEnv < 1e-9 ? 0 : inEnv
    this.wetEnv = wetEnv < 1e-9 ? 0 : wetEnv
  }
}

if (typeof registerProcessor === 'function') {
  class GridProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return ['x', 'y', 'z', 'mix'].map((name) => ({
        name,
        defaultValue: 0.5,
        minValue: 0,
        maxValue: 1,
        automationRate: 'k-rate',
      }))
    }
    constructor() {
      super()
      this.core = new GridCore(sampleRate)
      this.targets = new Float64Array(4)
      this.alive = true
      this.count = 0
      // probe: [time, row phase 0..1, row index, rows, row length s, in env, wet env, loop gain, loop length s]
      this.msg = new Float32Array(9)
      this.port.onmessage = (e) => {
        if (e.data === 'stop') this.alive = false
      }
    }
    process(inputs, outputs, parameters) {
      if (!this.alive) return false
      const out = outputs[0]
      const outL = out[0]
      const outR = out[1] || out[0]
      const inp = inputs[0]
      const n = outL.length
      const inL = inp && inp.length > 0 ? inp[0] : null
      const inR = inp && inp.length > 1 ? inp[1] : inL
      const t = this.targets
      t[0] = parameters.x[0]
      t[1] = parameters.y[0]
      t[2] = parameters.z[0]
      t[3] = parameters.mix[0]
      if (inL) this.core.process(inL, inR, outL, outR, n, t)
      else {
        // nothing connected: keep the loop ringing on silence
        outL.fill(0)
        this.core.process(outL, outL, outL, outR, n, t)
      }
      this.count += n
      if (this.count >= 1024) {
        this.count = 0
        const c = this.core
        const m = this.msg
        m[0] = currentTime
        m[1] = c.segL
        m[2] = c.row
        m[3] = c.rows
        m[4] = c.rowLen / c.sr
        m[5] = c.inEnv
        m[6] = c.wetEnv
        m[7] = c.g
        m[8] = Math.min(c.rows * c.rowLen, c.maxD) / c.sr
        this.port.postMessage(m)
      }
      return true
    }
  }
  registerProcessor('fl-grid-raster', GridProcessor)
}
