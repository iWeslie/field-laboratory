// preview synth voices, loosely modelled on the OP–1 field engines. each builder wires oscillators /
// filters for one note and returns the node that feeds the voice amp (adsr lives in voice.ts).
// per-voice character comes from the track encoders at note-on: green (ochre) = engine character,
// orange = envelope length. blue (tone) and gray (fx mix) act on the track bus.
import type { EncoderValues, SynthEngineId, TrackKind } from '../core/types'
import { type Kit, clamp01, mtof, velAmp } from './dsp'
import { ENGINE_TRIM, buildEngine, hasEngine } from './engines'
import { type SoundSpec, adsrOf, volumeGain } from './sound'
import { type Env, Voice, VoiceBuilder } from './voice'

export interface SynthNote {
  /** hz */
  f: number
  /** 0..1 */
  vel: number
  enc: EncoderValues
  kind: TrackKind
  when: number
}

type Build = (b: VoiceBuilder, n: SynthNote) => AudioNode

const hz = (f: number) => Math.max(20, Math.min(18000, f))

/** classic filter envelope: jump to `peak`, settle to `base` */
function fenv(param: AudioParam, base: number, peak: number, t: number, tc: number): void {
  param.setValueAtTime(hz(peak), t)
  param.setTargetAtTime(hz(base), t + 0.002, Math.max(0.005, tc))
}

// ---------------------------------------------------------------- engines

/** 2-op fm: sine carrier, sine modulator with a decaying index */
const fm: Build = (b, n) => {
  const ratio = n.kind === 'arp' ? 3 : n.kind === 'bass' || n.kind === 'pad' ? 1 : 2
  const car = b.osc('sine', n.f)
  const mod = b.osc('sine', n.f * ratio)
  const depth = b.gain(0)
  const idx = n.f * (0.6 + n.enc.green * 4.5) * (0.4 + n.vel * 0.8)
  const slow = n.kind === 'pad' || n.kind === 'chords'
  depth.gain.setValueAtTime(idx, n.when)
  depth.gain.setTargetAtTime(idx * (slow ? 0.45 : 0.15), n.when + 0.002, slow ? 0.9 : 0.16)
  mod.connect(depth).connect(car.frequency)
  return car
}

/** two pulses with different duty, slightly detuned: pwm-like movement */
const pulse: Build = (b, n) => {
  const duty = 0.5 - n.enc.green * 0.38
  const mix = b.gain(0.5)
  b.osc(b.kit.pulse(duty), n.f).connect(mix)
  b.osc(b.kit.pulse(duty * 0.75 + 0.05), n.f, 7).connect(mix)
  const lp = b.filter('lowpass', n.f * 3, 0.9)
  fenv(lp.frequency, n.f * 2.5 + 300, n.f * (5 + n.vel * 14), n.when, 0.25)
  mix.connect(lp)
  return lp
}

/** plucked string: saw + octave triangle through a closing lowpass, with a noise pick */
const string: Build = (b, n) => {
  const lp = b.filter('lowpass', n.f * 2, 0.8 + n.enc.green * 5)
  fenv(lp.frequency, n.f * 1.3, n.f * (8 + n.vel * 24), n.when, 0.08 + n.enc.orange * 0.25)
  b.osc('sawtooth', n.f).connect(lp)
  const tg = b.gain(0.35)
  b.osc('triangle', n.f * 2, -4)
    .connect(tg)
    .connect(lp)
  const pick = b.gain(0)
  pick.gain.setValueAtTime(0.45 * n.vel, n.when)
  pick.gain.setTargetAtTime(0, n.when, 0.004)
  b.noise().connect(pick).connect(lp)
  return lp
}

/** stepped chip voice: narrow pulse with an octave blip + a bitcrushed triangle sub */
const digital: Build = (b, n) => {
  const sq = b.osc(b.kit.pulse(n.enc.green > 0.5 ? 0.125 : 0.25), n.f)
  sq.frequency.setValueAtTime(hz(n.f * 2), n.when)
  sq.frequency.setValueAtTime(n.f, n.when + 0.018)
  const mix = b.gain(0.45)
  sq.connect(mix)
  const crush = b.shaper(b.kit.crush(5 - Math.round(n.enc.green * 2)))
  b.osc('triangle', n.f / 2)
    .connect(crush)
    .connect(mix)
  return mix
}

/** dimension: three detuned saws (supersaw-ish) */
const dimension: Build = (b, n) => {
  const spread = 6 + n.enc.green * 22
  const mix = b.gain(0.36)
  for (const d of [-spread, 0, spread]) b.osc('sawtooth', n.f, d).connect(mix)
  const lp = b.filter('lowpass', n.f * 4, 0.6)
  const pad = n.kind === 'pad' || n.kind === 'chords'
  fenv(lp.frequency, n.f * 4 + 500, n.f * (6 + n.vel * 10) + 900, n.when, pad ? 0.8 : 0.25)
  mix.connect(lp)
  return lp
}

/** wavetable family, picked by green */
const DR_TABLES: ((h: number) => number)[] = [
  (h) => (h === 1 ? 1 : h === 2 ? 0.3 : h === 3 ? 0.12 : 0),
  (h) => (h % 2 ? 1 / (h * h) : 0),
  (h) => 1 / h,
  (h) => Math.exp(-((h - 6) ** 2) / 8) + 0.3 / h,
  (h) => (h % 2 ? 1 / h : 0),
  (h) => (h <= 16 ? (h % 3 === 0 ? 0.8 : 0.25) / Math.sqrt(h) : 0),
]
const drwave: Build = (b, n) => {
  const i = Math.round(clamp01(n.enc.green) * (DR_TABLES.length - 1))
  const o = b.osc(b.kit.wave(`dr:${i}`, DR_TABLES[i]), n.f)
  const lp = b.filter('lowpass', n.f * 3, 1.2)
  fenv(lp.frequency, n.f * 3 + 300, n.f * (4 + n.vel * 12) + 600, n.when, 0.3)
  o.connect(lp)
  return lp
}

/** phase-distortion-ish: resonant zap over a saw + sine body */
const phase: Build = (b, n) => {
  const lp = b.filter('lowpass', n.f * 2, 3 + n.enc.green * 7)
  fenv(lp.frequency, n.f * 1.5, n.f * (10 + n.vel * 20), n.when, 0.05 + n.enc.orange * 0.2)
  b.osc('sawtooth', n.f).connect(lp)
  const mix = b.gain(0.5)
  lp.connect(mix)
  const body = b.gain(0.45)
  b.osc('sine', n.f).connect(body).connect(mix)
  return mix
}

/** stacked detuned sines / triangle / saw: a soft cluster pad */
const cluster: Build = (b, n) => {
  const d = 5 + n.enc.green * 18
  const mix = b.gain(0.28)
  b.osc('sine', n.f, -d).connect(mix)
  b.osc('sine', n.f, d).connect(mix)
  b.osc('triangle', n.f * 2, d * 0.5).connect(mix)
  const sg = b.gain(0.25)
  b.osc('sawtooth', n.f, -d * 1.5)
    .connect(sg)
    .connect(mix)
  const lp = b.filter('lowpass', n.f * 3 + 900, 0.5)
  mix.connect(lp)
  return lp
}

/** dna: triangle core + pitched, breathy noise */
const dna: Build = (b, n) => {
  const mix = b.gain(0.6)
  b.osc('triangle', n.f).connect(mix)
  const bp = b.filter('bandpass', n.f * 2, 3 + n.enc.green * 12)
  const ng = b.gain(1 + n.enc.green * 2)
  b.noise().connect(bp).connect(ng).connect(mix)
  const lp = b.filter('lowpass', n.f * 4, 0.7)
  fenv(lp.frequency, n.f * 3 + 500, n.f * 8 + 1500, n.when, 0.4)
  mix.connect(lp)
  return lp
}

/** voltage: analog mono saw + sub square into a resonant lowpass */
const voltage: Build = (b, n) => {
  const lp = b.filter('lowpass', n.f * 2, 1 + n.enc.green * 11)
  fenv(lp.frequency, n.f * 1.4 + 60, n.f * (3 + n.vel * 12) + 200, n.when, n.kind === 'bass' ? 0.09 : 0.2)
  b.osc('sawtooth', n.f).connect(lp)
  const sg = b.gain(0.35)
  b.osc('square', n.f / 2)
    .connect(sg)
    .connect(lp)
  return lp
}

/** formant pad: two saws through vowel band-passes (vowel from green) */
const VOWELS: [number, number][] = [
  [800, 1150],
  [400, 1600],
  [450, 800],
  [300, 2300],
  [325, 700],
]
const vocoder: Build = (b, n) => {
  const [f1, f2] = VOWELS[Math.round(clamp01(n.enc.green) * (VOWELS.length - 1))]
  const pre = b.gain(0.5)
  b.osc('sawtooth', n.f).connect(pre)
  b.osc('sawtooth', n.f, 9).connect(pre)
  const mix = b.gain(2.4)
  pre.connect(b.filter('bandpass', f1, 7)).connect(mix)
  const g2 = b.gain(0.7)
  pre
    .connect(b.filter('bandpass', f2, 9))
    .connect(g2)
    .connect(mix)
  return mix
}

/** "sampled keys": fm electric piano with a bell-ish tine on the attack */
const sampler: Build = (b, n) => {
  const car = b.osc('sine', n.f)
  const mod = b.osc('sine', n.f)
  const depth = b.gain(0)
  const idx = n.f * (0.8 + n.vel * 1.6) * (0.6 + n.enc.green)
  depth.gain.setValueAtTime(idx, n.when)
  depth.gain.setTargetAtTime(idx * 0.08, n.when + 0.002, 0.22)
  mod.connect(depth).connect(car.frequency)
  const mix = b.gain(0.85)
  car.connect(mix)
  if (n.f * 7 < 16000) {
    const tg = b.gain(0)
    tg.gain.setValueAtTime(0.2 * n.vel, n.when)
    tg.gain.setTargetAtTime(0, n.when + 0.002, 0.03)
    b.osc('sine', n.f * 6.98)
      .connect(tg)
      .connect(mix)
  }
  return mix
}

/** amp (B17): the keys don't play it; the input does (audio/amp.ts, device/amp). a silent voice */
const amp: Build = (b) => b.gain(0)

const BUILD: Record<SynthEngineId, Build> = {
  amp,
  fm,
  pulse,
  string,
  digital,
  dimension,
  drwave,
  phase,
  cluster,
  dna,
  voltage,
  vocoder,
  sampler,
}

/** level trims so engines sit at similar loudness: calibrated on the k-weighted rms of one phrase per kind (lead,
 *  chords, bass, arp), correcting ~3/4 of each engine's offset so bright and soft engines keep a little of
 *  their own weight */
const ENGINE_GAIN: Record<SynthEngineId, number> = {
  amp: 1,
  fm: 0.59,
  pulse: 1.25,
  string: 0.69,
  digital: 1.1,
  dimension: 0.89,
  drwave: 0.82,
  phase: 0.88,
  cluster: 0.89,
  dna: 1,
  voltage: 0.58,
  vocoder: 1.44,
  sampler: 0.7,
}

export const DEFAULT_ENGINE: Record<TrackKind, SynthEngineId> = {
  drums: 'fm',
  bass: 'voltage',
  chords: 'sampler',
  pad: 'cluster',
  lead: 'pulse',
  arp: 'digital',
}

/** kind-aware envelopes: basses tight, pads slow, leads bright and short. peaks are staged against the drum kit
 *  (drums.ts DrumKit.play) so harmony and melody sit a few db under the drums, not 20 db */
const KIND_ENV: Record<TrackKind, Env> = {
  drums: { a: 0.001, d: 0.2, s: 0, r: 0.1, peak: 0.3 },
  bass: { a: 0.004, d: 0.3, s: 0.65, r: 0.07, peak: 0.66 },
  chords: { a: 0.012, d: 0.7, s: 0.45, r: 0.35, peak: 0.45 },
  pad: { a: 0.45, d: 1.4, s: 0.75, r: 1.1, peak: 0.38 },
  lead: { a: 0.006, d: 0.35, s: 0.6, r: 0.18, peak: 0.6 },
  arp: { a: 0.003, d: 0.2, s: 0.25, r: 0.12, peak: 0.6 },
}

const ENGINE_ENV: Partial<Record<SynthEngineId, Partial<Env>>> = {
  string: { a: 0.002, d: 1.3, s: 0, r: 0.25 },
  sampler: { a: 0.002, d: 1.2, s: 0.22 },
  digital: { a: 0.001 },
}

export function isSynthEngine(id: string | undefined): id is SynthEngineId {
  return !!id && id in BUILD
}

function envelope(kind: TrackKind, engine: SynthEngineId, enc: EncoderValues): Env {
  const e = { ...KIND_ENV[kind], ...ENGINE_ENV[engine] }
  // orange: envelope decay / release, 0.35x .. 2.8x around the default
  const scale = Math.pow(2, (clamp01(enc.orange) - 0.5) * 3)
  return { ...e, d: e.d * scale, r: e.r * scale }
}

export interface SynthRequest {
  track: number
  kind: TrackKind
  engine: string | undefined
  pitch: number
  velocity: number
  when: number
  /** seconds held */
  dur: number
  enc: EncoderValues
  /** the device's loaded sound on this track (B6): engine params, adsr, play mode. missing = the song's setup */
  sound?: SoundSpec | null
  /** the track's pitch-bend source (cents) */
  bend?: AudioNode | null
  /** portamento: start this many cents off the note and glide in with this time constant */
  glideFrom?: number
  glideTc?: number
}

/** a preset's voice: the engine's four named params + shifted layer, the envelope page's adsr, the play mode
 *  page's unison / portamento / volume (parity B6) */
function playSound(kit: Kit, out: AudioNode, r: SynthRequest, sound: SoundSpec): Voice {
  const engine = hasEngine(sound.engine) ? sound.engine : hasEngine(r.engine) ? r.engine! : DEFAULT_ENGINE[r.kind]
  const a = adsrOf(sound.env)
  const unison = sound.playMode === 'unison'
  const peak = KIND_ENV[r.kind].peak * velAmp(r.velocity) * (ENGINE_TRIM[engine] ?? 1) * volumeGain(sound.volume)
  const env: Env = { a: a.a, d: a.d, s: a.s, r: a.r, peak }
  const b = new VoiceBuilder(kit, r.when)
  b.bendSrc = r.bend ?? null
  const src = buildEngine(
    b,
    engine,
    {
      f: mtof(r.pitch),
      vel: clamp01(r.velocity / 127),
      when: r.when,
      p: sound.params,
      alt: sound.alt,
      sample: sound.sample,
    },
    unison ? 3 : 1,
  )
  const { amp, end } = b.adsr(env, r.when + Math.max(0.01, r.dur))
  src.connect(amp)
  amp.connect(out)
  const v = new Voice(b, amp, end, r.track, sound.playMode !== 'poly', env.r)
  if (r.glideFrom && Number.isFinite(r.glideFrom)) {
    v.glideTo(r.glideFrom, r.when, 0)
    v.glideTo(0, r.when + 0.001, Math.max(0.002, r.glideTc ?? 0.05))
  }
  return v
}

/** build + start one synth voice into `out` */
export function playSynth(kit: Kit, out: AudioNode, r: SynthRequest): Voice {
  if (r.sound) return playSound(kit, out, r, r.sound)
  const id: SynthEngineId = isSynthEngine(r.engine) ? r.engine : DEFAULT_ENGINE[r.kind]
  const env = envelope(r.kind, id, r.enc)
  env.peak *= velAmp(r.velocity) * ENGINE_GAIN[id]
  const b = new VoiceBuilder(kit, r.when)
  const src = BUILD[id](b, { f: mtof(r.pitch), vel: clamp01(r.velocity / 127), enc: r.enc, kind: r.kind, when: r.when })
  const { amp, end } = b.adsr(env, r.when + Math.max(0.01, r.dur))
  src.connect(amp)
  amp.connect(out)
  return new Voice(b, amp, end, r.track, r.kind === 'bass', env.r)
}
