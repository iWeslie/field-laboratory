// shared composition context handed to every part generator, plus small helpers.
import type { Chord, NoteEvent, ScaleId, Section, SectionName, StyleId, StylePreset, TrackKind } from '../core/types'
import { Rng } from './rng'
import {
  chordPcs,
  melodyScale,
  mod,
  parentScale,
  parseQualityName,
  parseRootName,
  scalePcs,
  type Quality,
} from './theory'

/** one chord in time with everything the parts need to play over it */
export interface Harm {
  step: number
  length: number
  /** root pitch class */
  root: number
  quality: Quality | null
  /** chord tone pitch classes, root first */
  tones: number[]
  /** voiced pitches (song.chords[i].pitches) */
  pitches: number[]
  /** pitch classes a melody may use over this chord */
  scale: number[]
}

export interface Ctx {
  styleId: StyleId
  style: StylePreset
  key: number
  scale: ScaleId
  /** pitch classes of the song scale */
  scalePcs: number[]
  bars: number
  bpm: number
  swing: number
  /** 0..1 */
  energy: number
  /** 0..1 */
  complexity: number
  sections: Section[]
  harmony: Harm[]
  /** track kinds T1..T4 (from the style, or from an existing song) */
  kinds: [TrackKind, TrackKind, TrackKind, TrackKind]
}

/** randomness for one part: `id` fixes its identity (groove, motif), `vary` its bar-to-bar detail */
export interface PartRng {
  id: Rng
  vary: Rng
  /** extra variation 0..1 (mutations) */
  amount: number
}

export const STEPS_PER_BAR = 16

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** midi velocity int 1..127 */
export function vel(v: number): number {
  return clamp(Math.round(Number.isFinite(v) ? v : 64), 1, 127)
}

/** round to 1/1000 step so floats stay readable in exports */
export function q(v: number): number {
  return Math.round(v * 1000) / 1000
}

/** append a note with sanitised values; skips anything out of the song */
export function push(out: NoteEvent[], ctx: Ctx, step: number, length: number, pitch: number, velocity: number): void {
  const total = ctx.bars * STEPS_PER_BAR
  if (!(step >= 0) || step >= total) return
  const len = Math.min(Math.max(0.05, length), total - step)
  if (!(len > 0)) return
  out.push({
    step: q(step),
    length: Math.max(0.05, q(len)),
    pitch: clamp(Math.round(pitch), 0, 127),
    velocity: vel(velocity),
  })
}

/** sort by step, then pitch, and drop exact duplicates */
export function finalize(notes: NoteEvent[]): NoteEvent[] {
  notes.sort((a, b) => a.step - b.step || a.pitch - b.pitch)
  const out: NoteEvent[] = []
  for (const n of notes) {
    const last = out[out.length - 1]
    if (last && last.step === n.step && last.pitch === n.pitch && last.drum === n.drum) {
      last.velocity = Math.max(last.velocity, n.velocity)
      last.length = Math.max(last.length, n.length)
      continue
    }
    out.push(n)
  }
  // a pitch never overlaps itself (keeps note on/off pairs unambiguous over midi)
  const lastByPitch = new Map<string, NoteEvent>()
  for (const n of out) {
    const k = `${n.pitch}:${n.drum ?? ''}`
    const prev = lastByPitch.get(k)
    if (prev && prev.step + prev.length > n.step - 0.02) prev.length = Math.max(0.05, q(n.step - prev.step - 0.02))
    lastByPitch.set(k, n)
  }
  return out
}

/** harmony slot sounding at `step` */
export function harmAt(ctx: Ctx, step: number): Harm {
  const h = ctx.harmony
  let lo = 0
  let hi = h.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (h[mid].step <= step) lo = mid
    else hi = mid - 1
  }
  return h[lo]
}

/** index of the section containing `bar` */
export function sectionIndexAt(ctx: Ctx, bar: number): number {
  const s = ctx.sections
  for (let i = 0; i < s.length; i++) if (bar >= s[i].startBar && bar < s[i].endBar) return i
  return s.length - 1
}

export function isActive(section: Section, track: number): boolean {
  return section.activeTracks.includes(track)
}

/** does the song end on the drums' one big downbeat (kick + crash on the last bar of a drum outro)? */
export function endsOnDownbeat(ctx: Ctx): boolean {
  const last = ctx.sections[ctx.sections.length - 1]
  return !!last && last.name === 'outro' && isActive(last, 0) && ctx.styleId !== 'ambient'
}

/** effective density 0..1 from section energy and the global energy knob */
export function density(ctx: Ctx, section: Section): number {
  return clamp(section.energy * 0.75 + ctx.energy * 0.35 - 0.08, 0, 1)
}

/** name of the section that follows section i (or null at the end) */
export function nextSectionName(ctx: Ctx, i: number): SectionName | null {
  return ctx.sections[i + 1]?.name ?? null
}

/** build harmony slots from voiced chords (used when re-rolling parts of an existing song) */
export function harmonyFromChords(chords: Chord[], key: number, scale: ScaleId, bars: number): Harm[] {
  const pcs = scalePcs(key, parentScale(scale))
  const out: Harm[] = []
  for (const c of chords) {
    const quality = parseQualityName(c.name)
    const fromPitches = [...new Set(c.pitches.map((p) => mod(p, 12)))]
    const root = parseRootName(c.name) ?? (c.pitches.length ? mod(Math.min(...c.pitches), 12) : key)
    const tones = quality ? chordPcs(root, quality) : [root, ...fromPitches.filter((p) => p !== root)]
    out.push({
      step: c.step,
      length: c.length,
      root,
      quality,
      tones,
      pitches: c.pitches.slice(),
      scale: melodyScale(key, scale, root, tones),
    })
  }
  if (out.length === 0) {
    // a song without chords still needs something to play over: the tonic for the whole song
    const tones = [mod(key, 12), pcs[2], mod(key + 7, 12)]
    out.push({
      step: 0,
      length: bars * STEPS_PER_BAR,
      root: mod(key, 12),
      quality: null,
      tones,
      pitches: tones.map((t) => 48 + t),
      scale: scalePcs(key, scale),
    })
  }
  out.sort((a, b) => a.step - b.step)
  return out
}

/** keep only notes inside sections where `track` plays, and stop them before a section it sits out */
export function clipToSections(ctx: Ctx, track: number, notes: NoteEvent[]): NoteEvent[] {
  const out: NoteEvent[] = []
  for (const n of notes) {
    const si = sectionIndexAt(ctx, Math.floor(n.step / STEPS_PER_BAR))
    const sec = ctx.sections[si]
    if (!sec || !isActive(sec, track)) continue
    // find where this track's run of active sections ends
    let j = si
    while (j + 1 < ctx.sections.length && isActive(ctx.sections[j + 1], track)) j++
    const limit = ctx.sections[j].endBar * STEPS_PER_BAR
    if (n.step + n.length > limit) n.length = Math.max(0.05, q(limit - n.step - 0.01))
    out.push(n)
  }
  return out
}
