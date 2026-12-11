// track shells: engines, fx, lfo, mix and encoder starting points per style; part dispatch.
import type { EncoderValues, LfoId, NoteEvent, StyleId, Track, TrackKind } from '../core/types'
import { generateBass } from './bass'
import { generateComp } from './comp'
import { clamp, clipToSections, type Ctx, type PartRng } from './ctx'
import { generateDrums } from './drums'
import { generateLead } from './melody'
import type { Rng } from './rng'

export type TrackIndex = 0 | 1 | 2 | 3

const LFOS: Record<TrackKind, LfoId[]> = {
  drums: ['value', 'random'],
  bass: ['element', 'value'],
  chords: ['tremolo', 'element'],
  pad: ['element', 'tremolo'],
  lead: ['element', 'random', 'tremolo'],
  arp: ['random', 'element'],
}

const MIX: Record<TrackKind, { volume: number; pan: number }> = {
  drums: { volume: 0.82, pan: 0 },
  bass: { volume: 0.78, pan: 0 },
  chords: { volume: 0.62, pan: -0.18 },
  pad: { volume: 0.58, pan: -0.08 },
  lead: { volume: 0.7, pan: 0.16 },
  arp: { volume: 0.6, pan: 0.22 },
}

/** encoder starting points: [blue, ochre, gray, orange] around which the voice is set */
const ENC: Record<TrackKind, [number, number, number, number]> = {
  drums: [0.5, 0.5, 0.45, 0.4],
  bass: [0.35, 0.45, 0.6, 0.3],
  chords: [0.5, 0.4, 0.55, 0.35],
  pad: [0.6, 0.55, 0.7, 0.5],
  lead: [0.45, 0.5, 0.4, 0.55],
  arp: [0.55, 0.35, 0.3, 0.6],
}

/** names that read well on the op–1 screen and in spec tables */
const NAMES: Partial<Record<StyleId, [string, string, string, string]>> = {
  lofi: ['dusty kit', 'fm bass', 'keys', 'pulse lead'],
  boombap: ['break', 'sub', 'chops', 'hook'],
  synthwave: ['drum box', 'octave bass', 'pad', 'arp'],
  house: ['kit', 'bass', 'stabs', 'hook'],
  techno: ['kit', 'rumble bass', 'stab', 'acid'],
  ambient: ['shaker', 'drone', 'pad', 'bells'],
  citypop: ['kit', 'slap bass', 'rhodes', 'lead'],
  dnb: ['break', 'reese', 'pad', 'lead'],
  chiptune: ['noise kit', 'square bass', 'arps', 'lead'],
  glitch: ['kit', 'bass', 'clusters', 'arp'],
}

export function trackName(styleId: StyleId, i: TrackIndex, kind: TrackKind): string {
  return NAMES[styleId]?.[i] ?? kind
}

function encoders(kind: TrackKind, rng: Rng): EncoderValues {
  const base = ENC[kind]
  const j = () => rng.jitter() * 0.08
  return {
    blue: round2(clamp(base[0] + j(), 0, 1)),
    green: round2(clamp(base[1] + j(), 0, 1)),
    white: round2(clamp(base[2] + j(), 0, 1)),
    orange: round2(clamp(base[3] + j(), 0, 1)),
  }
}

function round2(v: number): number {
  return Math.round(v * 100) / 100
}

/** generate the notes of one track */
export function partNotes(ctx: Ctx, i: TrackIndex, r: PartRng): NoteEvent[] {
  const gen = i === 0 ? generateDrums : i === 1 ? generateBass : i === 2 ? generateComp : generateLead
  return clipToSections(ctx, i, gen(ctx, r))
}

/** a complete track for a fresh song */
export function makeTrack(ctx: Ctx, i: TrackIndex, id: string, notes: NoteEvent[], rng: Rng): Track {
  const kind = ctx.kinds[i]
  const mix = MIX[kind]
  return {
    id,
    index: i,
    name: trackName(ctx.styleId, i, kind),
    kind,
    engine: ctx.style.engines[i],
    fx: ctx.style.fx[i],
    lfo: rng.pick(LFOS[kind]),
    midiChannel: i + 1,
    volume: round2(clamp(mix.volume + rng.jitter() * 0.03, 0, 1)),
    pan: round2(clamp(mix.pan + rng.jitter() * 0.05, -1, 1)),
    muted: false,
    octave: 0,
    encoders: encoders(kind, rng),
    notes,
  }
}
