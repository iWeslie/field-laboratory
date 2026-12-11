// the drum sampler's recordings (parity B10): our own drum hits, synthesized sample by sample in plain js (no
// audio context, node-testable), laid end to end — 24 parts of SLICE_SEC, one per key in the kit order. the left
// channel is take A, the right take B (a variation of the same hit: a little other tuning, decay and noise), so
// stereo plays both wide and the stacked channel modes give two sounds per key [M p.36]. each kit's recipe colours
// the whole recording (tuning, decay, drive, bit crush, tone, a small room, hiss). nothing here is te's.
import { getSample, USER_PREFIX } from '../../audio/samples'
import { KEYS, SAMPLER_SOURCES, SLICE_SEC, SOURCE_VOICES, type SourceRecipe, type SourceVoice } from './kits'

export interface Recording {
  sampleRate: number
  left: Float32Array
  right: Float32Array
}

const TAU = Math.PI * 2

/** small seeded random (mulberry32) */
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** a biquad band-pass / high-pass / low-pass, rbj cookbook */
class Biquad {
  private b0 = 1
  private b1 = 0
  private b2 = 0
  private a1 = 0
  private a2 = 0
  private x1 = 0
  private x2 = 0
  private y1 = 0
  private y2 = 0
  constructor(type: 'bp' | 'hp' | 'lp', f: number, q: number, sr: number) {
    const w = (TAU * Math.min(f, sr * 0.45)) / sr
    const al = Math.sin(w) / (2 * q)
    const c = Math.cos(w)
    const a0 = 1 + al
    if (type === 'bp') {
      this.b0 = al / a0
      this.b1 = 0
      this.b2 = -al / a0
    } else if (type === 'hp') {
      this.b0 = (1 + c) / 2 / a0
      this.b1 = -(1 + c) / a0
      this.b2 = (1 + c) / 2 / a0
    } else {
      this.b0 = (1 - c) / 2 / a0
      this.b1 = (1 - c) / a0
      this.b2 = (1 - c) / 2 / a0
    }
    this.a1 = (-2 * c) / a0
    this.a2 = (1 - al) / a0
  }
  run(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2
    this.x2 = this.x1
    this.x1 = x
    this.y2 = this.y1
    this.y1 = y
    return y
  }
}

interface Take {
  /** pitch multiplier */
  tune: number
  /** decay multiplier */
  decay: number
  rnd: () => number
}

const env = (t: number, d: number): number => Math.exp(-t / Math.max(0.001, d))
const click = (t: number): number => (t < 0.002 ? 1 - t / 0.002 : 0)

/** one hit into out[0..n) */
function hit(voice: SourceVoice, out: Float32Array, n: number, sr: number, k: Take): void {
  const { tune, decay: ds, rnd } = k
  const noise = (): number => rnd() * 2 - 1
  let ph = 0
  let ph2 = 0
  const tone = (type: 'bp' | 'hp' | 'lp', f: number, q: number): Biquad => new Biquad(type, f * tune, q, sr)
  switch (voice) {
    case 'kick':
    case 'kick2': {
      const deep = voice === 'kick2'
      const f1 = (deep ? 42 : 50) * tune
      const f0 = deep ? f1 * 2.6 : f1 * 3.3
      const hp = new Biquad('hp', 1800, 0.7, sr)
      for (let i = 0; i < n; i++) {
        const t = i / sr
        ph += (TAU * (f1 + (f0 - f1) * env(t, deep ? 0.03 : 0.022))) / sr
        out[i] += Math.sin(ph) * env(t, (deep ? 0.36 : 0.17) * ds) + hp.run(noise()) * 0.5 * click(t * 0.5)
      }
      return
    }
    case 'snare':
    case 'snare2':
    case 'snap': {
      const tight = voice !== 'snare'
      const body = (tight ? 230 : 185) * tune
      const f = voice === 'snap' ? tone('bp', 2400, 1.4) : tone(tight ? 'bp' : 'hp', tight ? 3600 : 1400, 0.8)
      for (let i = 0; i < n; i++) {
        const t = i / sr
        ph += (TAU * body * (1 + 0.3 * env(t, 0.01))) / sr
        ph2 += (TAU * body * 1.7) / sr
        const b =
          voice === 'snap' ? 0 : (Math.sin(ph) * 0.6 + Math.sin(ph2) * 0.25) * env(t, (tight ? 0.04 : 0.06) * ds)
        out[i] += b + f.run(noise()) * 1.4 * env(t, (tight ? 0.07 : 0.12) * ds)
      }
      return
    }
    case 'rim':
    case 'clave': {
      const f1 = (voice === 'rim' ? 1750 : 2500) * tune
      const bp = new Biquad('bp', f1, 3, sr)
      for (let i = 0; i < n; i++) {
        const t = i / sr
        ph += (TAU * f1) / sr
        ph2 += (TAU * f1 * 0.3) / sr
        const s = Math.sin(ph) + (voice === 'rim' ? Math.sign(Math.sin(ph2)) * 0.5 : 0)
        out[i] += bp.run(s) * 2.2 * env(t, (voice === 'rim' ? 0.012 : 0.03) * ds)
      }
      return
    }
    case 'clap': {
      const bp = tone('bp', 1150, 1.2)
      for (let i = 0; i < n; i++) {
        const t = i / sr
        let e = 0
        for (let b = 0; b < 3; b++) {
          const u = t - b * 0.011
          if (u >= 0 && u < 0.011) e = Math.max(e, env(u, 0.003))
        }
        if (t >= 0.033) e = Math.max(e, 0.85 * env(t - 0.033, 0.06 * ds))
        out[i] += bp.run(noise()) * 2.2 * e
      }
      return
    }
    case 'hatClosed':
    case 'hatOpen':
    case 'ride':
    case 'crash': {
      // six detuned squares through a high-pass, plus noise (the cymbal grain)
      const metal = [205.3, 304.4, 369.6, 522.7, 540, 800].map((f) => f * tune * (voice === 'ride' ? 2.1 : 1.4))
      const phs = new Float64Array(6)
      const hp = new Biquad('hp', voice === 'ride' ? 4200 : 6800, 0.8, sr)
      const d = voice === 'hatClosed' ? 0.03 : voice === 'hatOpen' ? 0.22 : voice === 'ride' ? 0.6 : 0.9
      const mix = voice === 'crash' ? 0.7 : voice === 'ride' ? 0.25 : 0.5
      for (let i = 0; i < n; i++) {
        const t = i / sr
        let m = 0
        for (let j = 0; j < 6; j++) {
          phs[j] += metal[j] / sr
          m += phs[j] % 1 < 0.5 ? 1 : -1
        }
        out[i] += hp.run(m * (1 - mix) * 0.3 + noise() * mix) * env(t, d * ds) * (voice === 'ride' ? 0.7 : 1)
      }
      return
    }
    case 'tomLow':
    case 'tomMid':
    case 'tomHigh':
    case 'conga': {
      const f1 = (voice === 'tomLow' ? 95 : voice === 'tomMid' ? 120 : voice === 'tomHigh' ? 150 : 210) * tune
      for (let i = 0; i < n; i++) {
        const t = i / sr
        ph += (TAU * f1 * (1 + 0.6 * env(t, voice === 'conga' ? 0.01 : 0.03))) / sr
        out[i] += Math.sin(ph) * env(t, (voice === 'conga' ? 0.16 : 0.24) * ds)
      }
      return
    }
    case 'shaker': {
      const bp = tone('bp', 6500, 1.5)
      for (let i = 0; i < n; i++) {
        const t = i / sr
        const e = t < 0.012 ? t / 0.012 : env(t - 0.012, 0.035 * ds)
        out[i] += bp.run(noise()) * 2 * e
      }
      return
    }
    case 'cowbell':
    case 'perc': {
      const f1 = (voice === 'cowbell' ? 560 : 540) * tune
      const f2 = voice === 'cowbell' ? f1 * 1.48 : f1 * 1.5
      const bp = new Biquad('bp', f1 * 1.2, 2, sr)
      for (let i = 0; i < n; i++) {
        const t = i / sr
        ph += f1 / sr
        ph2 += f2 / sr
        const s = (ph % 1 < 0.5 ? 1 : -1) + (ph2 % 1 < 0.5 ? 1 : -1)
        out[i] += bp.run(s) * 1.4 * env(t, (voice === 'cowbell' ? 0.12 : 0.08) * ds)
      }
      return
    }
    case 'fx': {
      // a noise swell rising through a band-pass, cut at the part's end
      for (let i = 0; i < n; i++) {
        const t = i / sr
        const u = t / (SLICE_SEC * 0.9)
        const bp = u < 1 ? 1 : 0
        ph += (TAU * (300 + 6000 * u * u) * tune) / sr
        out[i] += bp * (noise() * 0.6 + Math.sin(ph) * 0.3) * Math.min(1, u * u * 1.6)
      }
      return
    }
    case 'zap':
    case 'blip': {
      const f0 = (voice === 'zap' ? 2400 : 1500) * tune
      for (let i = 0; i < n; i++) {
        const t = i / sr
        const f = voice === 'zap' ? 80 + f0 * env(t, 0.025) : f0
        ph += (TAU * f) / sr
        out[i] +=
          (voice === 'zap' ? Math.sign(Math.sin(ph)) * 0.5 : Math.sin(ph)) *
          env(t, (voice === 'zap' ? 0.12 : 0.05) * ds)
      }
      return
    }
    case 'lowPerc': {
      const f1 = 70 * tune
      for (let i = 0; i < n; i++) {
        const t = i / sr
        ph += (TAU * f1 * (1 + env(t, 0.015))) / sr
        ph2 += (TAU * f1 * 2.3) / sr
        out[i] += Math.sin(ph + 1.5 * Math.sin(ph2) * env(t, 0.05)) * env(t, 0.18 * ds)
      }
      return
    }
    default: {
      const lp = tone('lp', 3000, 0.7)
      for (let i = 0; i < n; i++) out[i] += lp.run(noise()) * env(i / sr, 0.3 * ds)
    }
  }
}

/** the kit's character over the whole take: drive, crush, tone, room, hiss */
function colour(x: Float32Array, sr: number, r: SourceRecipe, rnd: () => number): void {
  const lp = new Biquad('lp', 1500 + 16000 * r.tone * r.tone, 0.7, sr)
  const drive = 1 + r.drive * 5
  const norm = Math.tanh(drive)
  const bits = r.crush > 0 ? Math.round(16 - r.crush * 10) : 0
  const q = bits ? Math.pow(2, bits - 1) : 0
  // a small room: two damped combs
  const c1 = new Float32Array(Math.round(sr * 0.0297))
  const c2 = new Float32Array(Math.round(sr * 0.0371))
  let i1 = 0
  let i2 = 0
  let z1 = 0
  let z2 = 0
  for (let i = 0; i < x.length; i++) {
    let s = Math.tanh(x[i] * drive) / norm
    if (q) s = Math.round(s * q) / q
    s = lp.run(s)
    if (r.room > 0) {
      const o1 = c1[i1]
      const o2 = c2[i2]
      z1 = o1 * 0.6 + z1 * 0.4
      z2 = o2 * 0.6 + z2 * 0.4
      c1[i1] = s + z1 * 0.72
      c2[i2] = s + z2 * 0.7
      i1 = (i1 + 1) % c1.length
      i2 = (i2 + 1) % c2.length
      s += (o1 + o2) * 0.28 * r.room
    }
    if (r.hiss > 0) s += (rnd() * 2 - 1) * 0.004 * r.hiss
    x[i] = s * 0.8
  }
}

const cache = new Map<string, Recording>()

/** a sampler kit's recording (cached per kit and rate) */
export function renderRecording(source: string, sampleRate = 44100): Recording {
  // a kit sampled on the device (B11): its own recording
  if (source.startsWith(USER_PREFIX)) {
    const u = getSample(source)
    if (u) return { sampleRate: u.sampleRate, left: u.left, right: u.right }
  }
  const key = `${source}@${sampleRate}`
  const hitc = cache.get(key)
  if (hitc) return hitc
  const r = SAMPLER_SOURCES[source] ?? Object.values(SAMPLER_SOURCES)[0]
  const per = Math.round(SLICE_SEC * sampleRate)
  const len = per * KEYS
  const left = new Float32Array(len)
  const right = new Float32Array(len)
  const base = Math.pow(2, r.tune / 12)
  for (let side = 0; side < 2; side++) {
    const out = side ? right : left
    const rnd = rng(r.seed * 7 + side * 1013)
    for (let k = 0; k < KEYS; k++) {
      const voice = SOURCE_VOICES[k]
      // take B: a little higher or lower, a little longer or shorter
      const take: Take = {
        tune: base * (side ? Math.pow(2, (rnd() - 0.5) * 0.3) : 1),
        decay: r.decay * (side ? 0.85 + rnd() * 0.3 : 1),
        rnd,
      }
      // a few samples in, like a recording that starts just before the hit
      const lead = Math.round(sampleRate * 0.0008)
      const part = out.subarray(k * per, (k + 1) * per)
      hit(voice, part.subarray(lead), per - lead, sampleRate, take)
      // the kit's colour per part, and never ring into the next one
      colour(part, sampleRate, r, rnd)
      const tail = Math.round(sampleRate * 0.012)
      for (let i = 0; i < tail; i++) part[per - tail + i] *= 1 - (i + 1) / tail
    }
  }
  // the recording peaks at -1 dB
  let top = 0
  for (let i = 0; i < len; i++) top = Math.max(top, Math.abs(left[i]), Math.abs(right[i]))
  if (top > 0) {
    const g = 0.89 / top
    for (let i = 0; i < len; i++) {
      left[i] *= g
      right[i] *= g
    }
  }
  const rec = { sampleRate, left, right }
  cache.set(key, rec)
  return rec
}

/** peak per bin of the recording (the screen's waveform) */
export function recordingPeaks(rec: Recording, bins: number): Float32Array {
  const out = new Float32Array(bins)
  const n = rec.left.length
  for (let b = 0; b < bins; b++) {
    const a = Math.floor((b / bins) * n)
    const z = Math.floor(((b + 1) / bins) * n)
    let m = 0
    for (let i = a; i < z; i++) {
      const v = Math.max(Math.abs(rec.left[i]), Math.abs(rec.right[i]))
      if (v > m) m = v
    }
    out[b] = m
  }
  // normalise to the loudest part
  let top = 0
  for (let b = 0; b < bins; b++) top = Math.max(top, out[b])
  if (top > 0) for (let b = 0; b < bins; b++) out[b] /= top
  return out
}
