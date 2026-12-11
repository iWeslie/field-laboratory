// fazer — the field's hidden phaser. 8 first-order allpass stages per channel, sine lfo (r +90°),
// feedback from the last stage back to the input through tanh, classic 50/50 notch mix.
// self-contained audio worklet module: the dsp core is exported for node tests.
// params (0..1): freq · fb · speed · depth.  mappings [inferred, docs/research/fx-a.md §3.3]:
//   centre = 80·60^freq hz (80 hz … 4.8 khz) · rate = 0.02·500^speed hz (0.02 … 10 hz)
//   sweep = ±4·depth octaves · feedback = 0.95·fb (tanh in the loop) · output = 0.5·(dry + allpass)

const STAGES = 8
const LOG2_80 = Math.log2(80)
const LOG2_60 = Math.log2(60)
const LN500 = Math.log(500)
const LN2 = Math.LN2
const TAU = Math.PI * 2
const DENORM = 1e-18

// tanh-ish soft clip, exact enough and cheap (pade 3/2), saturates at ±1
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

export class FazerCore {
  /** @param {number} sr sample rate · @param {number} width input stereo width kept (0 = mono sum, 1 = full) */
  constructor(sr, width = 0.25) {
    this.sr = sr
    this.width = width
    // allpass states: [ch*STAGES + i]
    this.zx = new Float64Array(STAGES * 2)
    this.zy = new Float64Array(STAGES * 2)
    this.last = new Float64Array(2)
    // smoothed params (start at targets on first block)
    this.p = new Float64Array(4)
    this.init = false
    this.kp = 1 - Math.exp(-1 / (0.015 * sr))
    this.phase = 0
    this.env = 0
    this.outEnv = 0
    this.envAtt = 1 - Math.exp(-1 / (0.005 * sr))
    this.envRel = 1 - Math.exp(-1 / (0.18 * sr))
    this.fcL = 1000
    this.fcR = 1000
    this.rate = 0.5
    this.nyq = Math.min(18000, sr * 0.45)
  }

  reset() {
    this.zx.fill(0)
    this.zy.fill(0)
    this.last.fill(0)
    this.env = 0
    this.outEnv = 0
  }

  /**
   * process one block. inL/inR may be the same array (mono). targets: [freq, fb, speed, depth] 0..1.
   * @param {Float32Array} inL @param {Float32Array} inR @param {Float32Array} outL @param {Float32Array} outR
   * @param {number} n @param {ArrayLike<number>} targets
   */
  process(inL, inR, outL, outR, n, targets) {
    const p = this.p
    if (!this.init) {
      for (let k = 0; k < 4; k++) p[k] = targets[k]
      this.init = true
    }
    const kp = this.kp
    const zx = this.zx
    const zy = this.zy
    const sr = this.sr
    const piOverSr = Math.PI / sr
    const nyq = this.nyq
    const wHalf = this.width * 0.5
    const t0 = targets[0],
      t1 = targets[1],
      t2 = targets[2],
      t3 = targets[3]
    let ph = this.phase
    let env = this.env
    let oenv = this.outEnv
    let lastL = this.last[0]
    let lastR = this.last[1]
    let fcL = this.fcL,
      fcR = this.fcR,
      rate = this.rate
    for (let i = 0; i < n; i++) {
      // per-sample param smoothing (~15 ms)
      p[0] += (t0 - p[0]) * kp
      p[1] += (t1 - p[1]) * kp
      p[2] += (t2 - p[2]) * kp
      p[3] += (t3 - p[3]) * kp
      const fb = 0.95 * p[1]
      rate = 0.02 * Math.exp(p[2] * LN500)
      const depthOct = 4 * p[3]
      // input: reduce stereo width (the field seems to sum towards mono on a track)
      const a = inL[i]
      const b = inR[i]
      const mid = 0.5 * (a + b)
      const side = (a - b) * wHalf
      const xL = mid + side
      const xR = mid - side
      // envelope follower: a light 'lock' that lifts the centre with the input [inferred]
      const ax = mid < 0 ? -mid : mid
      env += (ax - env) * (ax > env ? this.envAtt : this.envRel)
      const lock = 0.6 * (env > 0.5 ? 1 : env * 2)
      // lfo
      ph += rate / sr
      if (ph >= 1) ph -= 1
      const s = Math.sin(TAU * ph)
      const c = Math.cos(TAU * ph) // r is +90°: sin(x + π/2) = cos(x)
      const centreOct = LOG2_80 + p[0] * LOG2_60 + lock
      fcL = Math.exp((centreOct + depthOct * s) * LN2)
      fcR = Math.exp((centreOct + depthOct * c) * LN2)
      if (fcL < 20) fcL = 20
      else if (fcL > nyq) fcL = nyq
      if (fcR < 20) fcR = 20
      else if (fcR > nyq) fcR = nyq
      const tl = Math.tan(fcL * piOverSr)
      const tr = Math.tan(fcR * piOverSr)
      const aL = (tl - 1) / (tl + 1)
      const aR = (tr - 1) / (tr + 1)
      // left cascade
      let u = xL + fb * sat(lastL)
      for (let k = 0; k < STAGES; k++) {
        const y = aL * u + zx[k] - aL * zy[k]
        zx[k] = u
        zy[k] = y + DENORM - DENORM
        u = y
      }
      lastL = u
      let oL = 0.5 * (xL + u)
      // right cascade
      u = xR + fb * sat(lastR)
      for (let k = STAGES; k < STAGES * 2; k++) {
        const y = aR * u + zx[k] - aR * zy[k]
        zx[k] = u
        zy[k] = y + DENORM - DENORM
        u = y
      }
      lastR = u
      let oR = 0.5 * (xR + u)
      // resonance gain compensation + soft ceiling
      const comp = 1 - 0.3 * fb
      oL = ceil(oL * comp)
      oR = ceil(oR * comp)
      outL[i] = oL
      outR[i] = oR
      const ao = (oL < 0 ? -oL : oL) + (oR < 0 ? -oR : oR)
      oenv += (0.5 * ao - oenv) * (ao * 0.5 > oenv ? this.envAtt : this.envRel)
    }
    // flush denormals in the slow states
    if (Math.abs(lastL) < 1e-20) lastL = 0
    if (Math.abs(lastR) < 1e-20) lastR = 0
    this.last[0] = lastL
    this.last[1] = lastR
    this.phase = ph
    this.env = env < 1e-9 ? 0 : env
    this.outEnv = oenv < 1e-9 ? 0 : oenv
    this.fcL = fcL
    this.fcR = fcR
    this.rate = rate
  }
}

if (typeof registerProcessor === 'function') {
  class FazerProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return ['freq', 'fb', 'speed', 'depth'].map((name) => ({
        name,
        defaultValue: 0.5,
        minValue: 0,
        maxValue: 1,
        automationRate: 'k-rate',
      }))
    }
    constructor(options) {
      super()
      const o = (options && options.processorOptions) || {}
      this.core = new FazerCore(sampleRate, typeof o.width === 'number' ? o.width : 0.25)
      this.targets = new Float64Array(4)
      this.alive = true
      this.count = 0
      // probe: [time, lfo phase, rate hz, fc l, fc r, in env, out env, feedback]
      this.msg = new Float32Array(8)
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
      t[0] = parameters.freq[0]
      t[1] = parameters.fb[0]
      t[2] = parameters.speed[0]
      t[3] = parameters.depth[0]
      if (inL) this.core.process(inL, inR, outL, outR, n, t)
      else {
        // no input connected: run the core on silence so the tail rings out
        outL.fill(0)
        this.core.process(outL, outL, outL, outR, n, t)
      }
      this.count += n
      if (this.count >= 1024) {
        this.count = 0
        const c = this.core
        const m = this.msg
        m[0] = currentTime
        m[1] = c.phase
        m[2] = c.rate
        m[3] = c.fcL
        m[4] = c.fcR
        m[5] = c.env
        m[6] = c.outEnv
        m[7] = c.p[1]
        this.port.postMessage(m)
      }
      return true
    }
  }
  registerProcessor('fl-fazer-phaser', FazerProcessor)
}
