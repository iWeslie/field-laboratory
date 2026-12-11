// phone — granular pitch shifter with signal-driven glitch. self-contained audio worklet + exported dsp core.
// tone: grain pitch (-12…+24 st, unison at 1/3) · gsm: grain length (4…120 ms) · baud: glitch · telemetry: dry/wet.
// two hann voices per channel on one shared grain clock (offset ½ grain → windows always sum to 1).
// glitch decisions hash the signal itself, so identical l/r input glitches identically (stereo glitch needs panning).

const WIN_N = 2048
const LN2_12 = Math.LN2 / 12
const G_MIN = 0.004
const G_LOG = Math.log(0.12 / 0.004)
const MU = 255
const MU_LOG = Math.log1p(MU)

// hann table (sin² over one grain), one guard point
const WIN = new Float32Array(WIN_N + 1)
for (let i = 0; i <= WIN_N; i++) WIN[i] = Math.sin((Math.PI * i) / WIN_N) ** 2

function mix32(h) {
  h ^= h >>> 16
  h = Math.imul(h, 0x7feb352d)
  h ^= h >>> 15
  h = Math.imul(h, 0x846ca68b)
  h ^= h >>> 16
  return h >>> 0
}

// smooth clip: linear to ±0.8, tanh knee to ±1
function soft(x) {
  const a = x < 0 ? -x : x
  if (a <= 0.8) return x
  const y = 0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2)
  return x < 0 ? -y : y
}

function makeVoice() {
  return { pos: 0, prev: -1, hop: 1, hopSt: 0 }
}

function makeChannel(size) {
  return { buf: new Float32Array(size), v: [makeVoice(), makeVoice()], repeat: 0 }
}

export class PhoneCore {
  /** @param {number} sr  @param {number[]} [p] initial 0..1 params [tone, gsm, baud, telemetry] */
  constructor(sr, p) {
    this.sr = sr
    this.k = 1 - Math.exp(-1 / (0.015 * sr)) // ~15 ms smoothing
    const q = p && p.length === 4 ? p : [2 / 3, 0.59, 0.12, 0.48]
    this.target = Float64Array.from(q)
    this.cur = Float64Array.from(q) // start at targets: no sweep on load
    // ring buffer ≥ 2.7 s (2^17 @ 48 khz): room for 120 ms grains at +36 st with 6-grain jitter
    this.size = 1 << (sr > 96000 ? 19 : sr > 48000 ? 18 : 17)
    this.mask = this.size - 1
    this.ch = [makeChannel(this.size), makeChannel(this.size)]
    this.w = 0 // absolute write index
    this.phase = 0 // shared grain clock 0..1
    this.lastTone = -1
    this.lastGsm = -1
    this.semisNow = 0
    this.ratioNow = 1
    this.gNow = 1
    this.holdPh = 0
    this.heldL = 0
    this.heldR = 0
    // telemetry
    this.grains = 0
    this.glitches = 0
    this.semis = 0
    this.lastHop = 0
    this.gLen = 0
    this.holdN = 1
    this.envIn = 0
    this.envOut = 0
    this.envK = 1 - Math.exp(-1 / (0.05 * sr))
  }

  setTargets(tone, gsm, baud, telemetry) {
    const t = this.target
    t[0] = tone
    t[1] = gsm
    t[2] = baud
    t[3] = telemetry
  }

  // new grain for voice vi of channel c. G = grain length (samples), ratio = smoothed base pitch ratio
  grain(c, vi, G, ratio, gl) {
    const ch = this.ch[c]
    const v = ch.v[vi]
    const w = this.w
    const buf = ch.buf
    const MASK = this.mask
    const qa = Math.round(buf[w & MASK] * 4096) | 0
    const qb = Math.round(buf[(w - 17) & MASK] * 4096) | 0
    const h = mix32(Math.imul(this.grains + 1, 0x9e3779b1) ^ mix32(qa + 0x51ed27) ^ Math.imul(qb, 0x27d4eb2f))
    const h2r = mix32(h ^ 0x68e31da4)
    const h1 = (h & 0xffff) / 65536
    const h2 = (h >>> 16) / 65536
    const h3 = (h2r & 0xffff) / 65536
    const h4 = (h2r >>> 16) / 65536
    // modem-ish sample-and-hold pitch hops above 60 %
    let st = 0
    if (gl > 0.6) st = Math.round((h3 - 0.5) * 24 * ((gl - 0.6) / 0.4))
    const hop = st === 0 ? 1 : Math.exp(st * LN2_12)
    const r = ratio * hop
    const minBack = Math.max(0, r * 1.15 - 1) * G + 64
    const maxBack = this.size - (r + 1) * G - 512
    // packet repeat: a run of grains replaying the previous start (both voices → a loop of one grain)
    if (vi === 0) {
      if (ch.repeat > 0) ch.repeat--
      else if (gl > 0 && h1 < gl ** 1.5) {
        ch.repeat = 1 + Math.floor(h4 * 4 * gl)
        if (c === 0) this.glitches++
      }
    }
    let start
    if (ch.repeat > 0 && v.prev >= 0) start = v.prev
    else start = w - minBack - h2 * gl * G * 6 // s&h position jitter
    const back = w - start
    if (back < minBack || back > maxBack) start = w - minBack
    v.pos = start
    v.prev = start
    v.hop = hop
    v.hopSt = st
    if (c === 0 && vi === 0) this.lastHop = st
    if (st !== 0 && c === 0) this.glitches++
  }

  /** process n frames. inL/inR may be the same array; outL/outR must be distinct */
  process(inL, inR, outL, outR, n) {
    const cur = this.cur
    const tg = this.target
    const k = this.k
    const sr = this.sr
    const chL = this.ch[0]
    const chR = this.ch[1]
    const bL = chL.buf
    const bR = chR.buf
    const MASK = this.mask
    for (let i = 0; i < n; i++) {
      // per-sample smoothing
      for (let j = 0; j < 4; j++) {
        const d = tg[j] - cur[j]
        cur[j] = d > 1e-9 || d < -1e-9 ? cur[j] + d * k : tg[j]
      }
      // derived values only recomputed while a param is still moving
      if (cur[0] !== this.lastTone) {
        this.lastTone = cur[0]
        this.semisNow = -12 + 36 * cur[0]
        this.ratioNow = Math.exp(this.semisNow * LN2_12)
      }
      if (cur[1] !== this.lastGsm) {
        this.lastGsm = cur[1]
        this.gNow = Math.exp(G_LOG * cur[1]) * G_MIN * sr
      }
      const semis = this.semisNow
      const ratio = this.ratioNow
      const G = this.gNow
      const gl = cur[2]
      const wet = cur[3]
      let xl = inL[i]
      let xr = inR[i]
      if (xl - xl !== 0) xl = 0 // nan/inf guard: never let them into the ring
      if (xr - xr !== 0) xr = 0
      const w = this.w
      bL[w & MASK] = xl
      bR[w & MASK] = xr
      // shared grain clock
      const prev = this.phase
      let ph = prev + 1 / G
      let wrap0 = false
      if (ph >= 1) {
        ph -= 1
        wrap0 = true
      }
      const wrap1 = !wrap0 && prev < 0.5 && ph >= 0.5
      this.phase = ph
      if (wrap0) {
        this.grain(0, 0, G, ratio, gl)
        this.grain(1, 0, G, ratio, gl)
        this.grains++
      } else if (wrap1) {
        this.grain(0, 1, G, ratio, gl)
        this.grain(1, 1, G, ratio, gl)
        this.grains++
      }
      const ph1 = ph < 0.5 ? ph + 0.5 : ph - 0.5
      const w0 = WIN[(ph * WIN_N) | 0]
      const w1 = WIN[(ph1 * WIN_N) | 0]
      let yl = 0
      let yr = 0
      // 2 voices × 2 channels, linear interpolation, reader clamped behind the writer
      for (let c = 0; c < 2; c++) {
        const ch = c === 0 ? chL : chR
        const buf = c === 0 ? bL : bR
        let acc = 0
        for (let vi = 0; vi < 2; vi++) {
          const v = ch.v[vi]
          let pos = v.pos
          if (pos > w - 1) pos = w - 1
          const ip = Math.floor(pos)
          const fr = pos - ip
          const a = buf[ip & MASK]
          const s = a + (buf[(ip + 1) & MASK] - a) * fr
          acc += (vi === 0 ? w0 : w1) * s
          v.pos = pos + ratio * v.hop
        }
        if (c === 0) yl = acc
        else yr = acc
      }
      // baud colour: data-rate hold (shared phase so mono stays mono) + 8-bit µ-law "gsm codec" above 50 %,
      // applied once per held sample (the hold is ≥ 4.9 samples long whenever µ-law is active)
      const holdN = 1 + gl * gl * gl * 31
      this.holdPh += 1 / holdN
      if (this.holdPh >= 1) {
        this.holdPh -= 1
        const mu = gl <= 0.5 ? 0 : gl >= 0.8 ? 1 : (gl - 0.5) / 0.3
        this.heldL = mu > 0 ? yl + (mulaw(yl) - yl) * mu : yl
        this.heldR = mu > 0 ? yr + (mulaw(yr) - yr) * mu : yr
      }
      if (holdN > 1.0001) {
        yl = this.heldL
        yr = this.heldR
      }
      const ol = soft(xl + (yl - xl) * wet)
      const or = soft(xr + (yr - xr) * wet)
      outL[i] = ol
      outR[i] = or
      this.w = w + 1
      const ai = xl < 0 ? -xl : xl
      const ao = ol < 0 ? -ol : ol
      this.envIn += (ai - this.envIn) * this.envK
      this.envOut += (ao - this.envOut) * this.envK
      this.semis = semis
      this.gLen = G
      this.holdN = holdN
    }
    if (this.envIn < 1e-12) this.envIn = 0
    if (this.envOut < 1e-12) this.envOut = 0
  }

  /** fill a Float32Array(10) with live numbers for the screen */
  telemetry(out) {
    out[0] = this.semis + this.lastHop
    out[1] = this.phase
    out[2] = this.grains
    out[3] = this.glitches
    out[4] = this.ch[0].repeat > 0 || this.ch[1].repeat > 0 ? 1 : 0
    out[5] = this.lastHop
    out[6] = this.holdN
    out[7] = this.gLen / this.sr
    out[8] = Math.min(1, this.envIn * 2.2)
    out[9] = Math.min(1, this.envOut * 2.2)
    return out
  }
}

// 8-bit µ-law round trip
function mulaw(x) {
  const a = x < 0 ? -x : x
  const c = Math.log1p(MU * (a > 1 ? 1 : a)) / MU_LOG
  const q = Math.round(c * 127) / 127
  const y = (Math.pow(1 + MU, q) - 1) / MU
  return x < 0 ? -y : y
}

export const PHONE_TELEMETRY = [
  'semis',
  'grain',
  'grains',
  'glitches',
  'repeat',
  'hop',
  'hold',
  'grainSec',
  'in',
  'out',
]

if (typeof registerProcessor === 'function') {
  class PhoneProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [
        { name: 'tone', defaultValue: 2 / 3, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        { name: 'gsm', defaultValue: 0.59, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        { name: 'baud', defaultValue: 0.12, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        { name: 'telemetry', defaultValue: 0.48, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      ]
    }
    constructor(opts) {
      super()
      const p = opts && opts.processorOptions ? opts.processorOptions.params : undefined
      this.core = new PhoneCore(sampleRate, p)
      this.alive = true
      this.tick = 0
      this.every = Math.round(sampleRate / 40)
      this.tele = new Float32Array(PHONE_TELEMETRY.length)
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
      this.core.setTargets(params.tone[0], params.gsm[0], params.baud[0], params.telemetry[0])
      this.core.process(inL, inR, out[0], out.length > 1 ? out[1] : this.spare, n)
      this.tick += n
      if (this.tick >= this.every) {
        this.tick = 0
        this.port.postMessage(this.core.telemetry(this.tele))
      }
      return this.alive
    }
  }
  registerProcessor('fl-phone-grain', PhoneProcessor)
}
