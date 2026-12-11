// the device's own sound on a preview track (parity B5/B6): what a loaded preset asks of the preview synth — the
// engine, its four named parameters (+ the shifted layer), the adsr from the envelope page, and the play mode page
// (poly / mono / legato / unison, portamento, bend range, volume). a track without a sound plays the song's setup
// (legacy: the engine's params derived from the track encoders, kind-aware envelopes), which keeps the show as it
// was. pure helpers here (node-testable) + the per-context bank the preview engine keeps.
import type { EncoderValues, TrackKind } from '../core/types'
import { clamp01 } from './dsp'

export type Quad = [number, number, number, number]
export type PlayMode = 'poly' | 'mono' | 'legato' | 'unison'
export const PLAY_MODES: readonly PlayMode[] = ['poly', 'mono', 'legato', 'unison']

export interface SoundSpec {
  engine: string
  /** the engine page's four knobs (blue · ochre · gray · orange), 0..1 */
  params: Quad
  /** the engine page's shifted layer (sampler: direction · fine tune · loop fade · gain; dsynth: osc 2 + filter) */
  alt: Quad
  /** envelope page: attack · decay · sustain · release, 0..1 */
  env: Quad
  playMode: PlayMode
  /** 0..1 (glide time) */
  portamento: number
  /** 0..1 (see bendSemis) */
  bendRange: number
  /** 0..1 (patch volume; 0.8 = unity) */
  volume: number
  /** the sampler engine's user sample id (B11); missing = the built-in sample */
  sample?: string
}

export const NEUTRAL: Quad = [0.5, 0.5, 0.5, 0.5]
export const DEFAULT_ALT: Quad = [0, 0.5, 0.3, 0.5]

const q = (a: number, b: number, c: number, d: number): Quad => [clamp01(a), clamp01(b), clamp01(c), clamp01(d)]

// ---------------------------------------------------------------- value scales (shared with the screens)

/** attack seconds for knob 0..1 (0.1 → 5 ms, 0.5 → 0.5 s, 1 → 4 s) */
export const attackSec = (v: number): number => 0.001 + 4 * Math.pow(clamp01(v), 3)
export const decaySec = (v: number): number => 0.02 + 4 * Math.pow(clamp01(v), 2.5)
export const releaseSec = (v: number): number => 0.01 + 5 * Math.pow(clamp01(v), 3)
/** bend range in semitones ("3 NOTE" at 0.5) */
export const bendSemis = (v: number): number => Math.max(1, Math.round(clamp01(v) * clamp01(v) * 12))
/** portamento glide time constant, seconds (0 = off) */
export const portamentoSec = (v: number): number => (v <= 0.005 ? 0 : 0.004 + 0.6 * Math.pow(clamp01(v), 2))
/** the play mode page's numbers (manual p.22: PORTAMENTO 20, VOLUME 10) */
export const portamentoShown = (v: number): number => Math.round(clamp01(v) * 99)
export const volumeShown = (v: number): number => Math.round(clamp01(v) * 12.5)
/** patch volume gain (0.8 = unity, +2 dB at the top) */
export const volumeGain = (v: number): number => Math.pow(clamp01(v) / 0.8, 1.5)
export const playModeOf = (v: number): PlayMode => PLAY_MODES[Math.min(3, Math.floor(clamp01(v) * 4))]
export const playModeValue = (m: PlayMode): number => (Math.max(0, PLAY_MODES.indexOf(m)) + 0.5) / 4

export interface Adsr {
  a: number
  d: number
  s: number
  r: number
}

export function adsrOf(env: Quad): Adsr {
  return { a: attackSec(env[0]), d: decaySec(env[1]), s: clamp01(env[2]), r: releaseSec(env[3]) }
}

/** envelope knobs for a track kind (what the envelope page shows for a song's sound; matches the drawing) */
export const KIND_ENVELOPE: Record<TrackKind, Quad> = {
  drums: [0.06, 0.62, 0.36, 0.5],
  bass: [0.1, 0.42, 0.58, 0.28],
  chords: [0.32, 0.5, 0.62, 0.5],
  pad: [0.55, 0.55, 0.7, 0.68],
  lead: [0.14, 0.44, 0.52, 0.4],
  arp: [0.05, 0.34, 0.3, 0.24],
}

// ---------------------------------------------------------------- legacy (the song's own setup)

/** engine knobs that reproduce how a song's track sounded before B6: the ochre "character" knob of the track
 *  encoders lands on the engine's own character parameter, the rest sit where the old voices sat */
export function legacyParams(engine: string | undefined, kind: TrackKind, enc: EncoderValues): Quad {
  const g = clamp01(enc.green)
  switch (engine) {
    case 'fm': {
      const ratio = kind === 'arp' ? 4 : kind === 'bass' || kind === 'pad' ? 1 : 3
      return q(0.08 + g * 0.55, (ratio + 0.5) / 8, 0.1, 0)
    }
    case 'pulse':
      return q(0.45, g * 0.85, 0.45, 0.1)
    case 'string':
      return q(0.35 + g * 0.4, 0.4 + clamp01(enc.orange) * 0.3, 0.25, 0.55)
    case 'digital':
      return q(0.2, 0.25, 0.15, 0.35 + g * 0.3)
    case 'dimension':
      return q(0.1, 0.15 + g * 0.6, 0.62, 0.15)
    case 'drwave':
      return q(g, 0.6, 0, 0.15)
    case 'phase':
      return q(0.1, 0.15, 0.55, 0.2 + g * 0.5)
    case 'cluster':
      return q(0.6, 0.2, 0.15 + g * 0.5, 0.3)
    case 'dna':
      return q(0.62, 0.3, 0.2, 0.25 + g * 0.5)
    case 'voltage':
      return q(0.05, 0.08, 0.35 + g * 0.3, 0.2)
    case 'vocoder':
      return q(0.15, g, 0.4, 0.85)
    case 'sampler':
      return q(0, 0.4, 0.6, 1)
    case 'dsynth':
      return q(0.3, 0.3, g * 0.6, 0.5)
    default:
      return [...NEUTRAL] as Quad
  }
}

/** a sound from the song's track setup (what the device plays for a slot seeded from the song) */
export function legacySpec(engine: string, kind: TrackKind, enc: EncoderValues): SoundSpec {
  return {
    engine,
    params: legacyParams(engine, kind, enc),
    alt: [...DEFAULT_ALT] as Quad,
    env: [...KIND_ENVELOPE[kind]] as Quad,
    playMode: 'poly',
    portamento: 0,
    bendRange: 0.5,
    volume: 0.8,
  }
}

// ---------------------------------------------------------------- the bank (per preview engine)

/** something a sounding voice updates live when its sound's knobs move */
export interface LiveVoice {
  readonly done: boolean
  update(params: Quad, alt: Quad, t: number): void
  /** move the pitch (cents relative to the played note) */
  glideTo(cents: number, t: number, tc: number): void
  release(t: number): void
  kill(t: number): void
}

interface TrackSound {
  spec: SoundSpec | null
  voices: Set<LiveVoice>
  /** the last pitch a voice started on (portamento source) */
  lastPitch: number | null
  /** mono / legato: keys held, in order, and the voice they share */
  stack: number[]
  mono: { voice: LiveVoice; pitch: number; base: number } | null
  bendAmount: number
}

export class SoundBank {
  private tracks: TrackSound[] = [0, 1, 2, 3].map(() => ({
    spec: null,
    voices: new Set<LiveVoice>(),
    lastPitch: null,
    stack: [],
    mono: null,
    bendAmount: 0,
  }))
  /** per-track pitch bend sources (cents), one per context */
  private bends: (ConstantSourceNode | null)[] = [null, null, null, null]
  private ctx: BaseAudioContext | null = null

  get(track: number): SoundSpec | null {
    return this.tracks[track]?.spec ?? null
  }

  /** a new sound (or null = the song's setup); voices of the track follow the new knobs at once */
  set(track: number, spec: SoundSpec | null, t: number): void {
    const ts = this.tracks[track]
    if (!ts) return
    ts.spec = spec
    if (!spec) return
    for (const v of [...ts.voices]) {
      if (v.done) ts.voices.delete(v)
      else v.update(spec.params, spec.alt, t)
    }
  }

  clearAll(): void {
    for (const ts of this.tracks) {
      ts.spec = null
      ts.stack = []
      ts.mono = null
    }
  }

  track(track: number): TrackSound | undefined {
    return this.tracks[track]
  }

  noteVoice(track: number, v: LiveVoice, pitch: number): void {
    const ts = this.tracks[track]
    if (!ts) return
    for (const o of ts.voices) if (o.done) ts.voices.delete(o)
    ts.voices.add(v)
    ts.lastPitch = pitch
  }

  /** the bend source of a track (created on the context the first time) */
  bendSource(ctx: BaseAudioContext, track: number): ConstantSourceNode | null {
    if (this.ctx !== ctx) {
      this.ctx = ctx
      this.bends = [null, null, null, null]
    }
    if (track < 0 || track > 3) return null
    let b = this.bends[track]
    if (!b) {
      b = ctx.createConstantSource()
      b.offset.value = this.cents(track)
      b.start()
      this.bends[track] = b
    }
    return b
  }

  private cents(track: number): number {
    const ts = this.tracks[track]
    if (!ts) return 0
    return ts.bendAmount * bendSemis(ts.spec?.bendRange ?? 0.5) * 100
  }

  /** pitch bend −1..1 (shift + ← / →): every voice of the track bends by the sound's bend range */
  bend(track: number, amount: number, t: number): void {
    const ts = this.tracks[track]
    if (!ts || !Number.isFinite(amount)) return
    ts.bendAmount = Math.max(-1, Math.min(1, amount))
    const b = this.bends[track]
    if (b) {
      b.offset.cancelScheduledValues(t)
      b.offset.setTargetAtTime(this.cents(track), t, 0.03)
    }
  }
}
