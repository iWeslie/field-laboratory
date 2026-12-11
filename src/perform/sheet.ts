// building blocks shared by the director and the macros: a cue sheet, a narrator that keeps the ticker
// terse, display labels and small song queries.
import type {
  AutomationPoint,
  ButtonId,
  DeviceAction,
  DrumEngineId,
  DrumVoice,
  EncoderColor,
  MasterParam,
  PerformanceCue,
  Song,
  SynthEngineId,
  Track,
} from '../core/types'
import { DRUM_NOTES } from '../midi/op1map'
import { engineFilterEncoder, releaseEncoderFor } from '../audio/mapping'

export type Idx = 0 | 1 | 2 | 3
export const TRACK_IDS: readonly Idx[] = [0, 1, 2, 3]
export type Tone = 'info' | 'accent' | 'warn'

export const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
export const clamp = (v: number, lo: number, hi: number): number =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo
const r3 = (v: number): number => Math.round(v * 1000) / 1000

/** seconds per 16th at the song tempo (guards against a broken bpm) */
export function stepSeconds(song: Song): number {
  const bpm = Number.isFinite(song.bpm) && song.bpm > 0 ? song.bpm : 120
  return 60 / bpm / 4
}

export function songBars(song: Song): number {
  return Number.isFinite(song.bars) && song.bars > 0 ? Math.floor(song.bars) : 0
}

// ---------------------------------------------------------------- cue sheet

interface Entry {
  step: number
  order: number
  action: DeviceAction
}

/** collects cues in any order; `cues()` returns them clamped to [0, length] and stably sorted by step */
export class CueSheet {
  private entries: Entry[] = []
  private n = 0

  constructor(readonly length: number) {}

  /** `first` puts the cue ahead of everything else already at that step (state resets, initial focus) */
  add(step: number, action: DeviceAction, first = false): void {
    if (!Number.isFinite(step)) return
    const s = r3(Math.min(this.length, Math.max(0, step)))
    const n = this.n++
    this.entries.push({ step: s, order: first ? n - 1e9 : n, action })
  }

  /** a key press: down now, up after `hold` steps */
  press(step: number, button: ButtonId, hold = 0.5): void {
    this.add(step, { type: 'button', button, down: true })
    this.add(step + hold, { type: 'button', button, down: false })
  }

  twist(step: number, encoder: EncoderColor, value: number, seconds: number, page: EncoderAction['page']): void {
    const duration = r3(clamp(seconds, 0.04, 30))
    this.add(step, { type: 'encoder', encoder, value: r3(clamp01(value)), duration, page })
  }

  master(step: number, param: MasterParam, value: number): void {
    this.add(step, { type: 'master', param, value: r3(clamp01(value)) })
  }

  volume(step: number, track: Idx, value: number): void {
    this.add(step, { type: 'volume', track, value: r3(clamp01(value)) })
  }

  pan(step: number, track: Idx, value: number): void {
    this.add(step, { type: 'pan', track, value: r3(clamp(value, -1, 1)) })
  }

  actions(): DeviceAction[] {
    return this.entries.map((e) => e.action)
  }

  cues(): PerformanceCue[] {
    return [...this.entries]
      .sort((a, b) => a.step - b.step || a.order - b.order)
      .map((e) => ({ step: e.step, action: e.action }))
  }
}

type EncoderAction = Extract<DeviceAction, { type: 'encoder' }>

// ---------------------------------------------------------------- narrator

interface Line {
  step: number
  text: string
  tone: Tone
  prio: number
  forced: boolean
}

/** collects candidate lines, then keeps the most important ones: at most `budget` lines and never two
 *  closer than `minGap` steps (two accent lines — "tape stop." then "drop." — may sit a beat apart).
 *  forced lines (intro, fin.) always survive. */
export class Narrator {
  private lines: Line[] = []

  say(step: number, text: string, prio: number, tone: Tone = 'info'): void {
    if (Number.isFinite(step) && text) this.lines.push({ step, text, tone, prio, forced: false })
  }

  force(step: number, text: string, tone: Tone = 'info'): void {
    if (Number.isFinite(step) && text) this.lines.push({ step, text, tone, prio: Infinity, forced: true })
  }

  pick(budget: number, minGap: number): Line[] {
    const kept: Line[] = this.lines.filter((l) => l.forced)
    const rest = this.lines.filter((l) => !l.forced).sort((a, b) => b.prio - a.prio || a.step - b.step)
    for (const l of rest) {
      if (kept.length >= budget) break
      const tooClose = (k: Line): boolean => {
        const gap = k.tone === 'accent' && l.tone === 'accent' ? Math.min(minGap, 4) : minGap
        return Math.abs(k.step - l.step) < gap
      }
      if (kept.some(tooClose)) continue
      kept.push(l)
    }
    return kept.sort((a, b) => a.step - b.step)
  }

  /** write the chosen lines into the sheet */
  flush(sheet: CueSheet, budget: number, minGap: number): void {
    for (const l of this.pick(budget, minGap)) sheet.add(l.step, { type: 'narrate', text: l.text, tone: l.tone })
  }
}

// ---------------------------------------------------------------- labels

const ENGINE_DISPLAY: Partial<Record<SynthEngineId | DrumEngineId, string>> = { drwave: 'dr wave' }

export function engineLabel(engine: SynthEngineId | DrumEngineId): string {
  return ENGINE_DISPLAY[engine] ?? String(engine)
}

/** "t2" */
/** model code casing, like the device: "T1" */
export const tName = (t: Idx): string => `T${t + 1}`

/** the engine-page encoder that behaves most like a filter, per engine. one table, shared with the preview
 *  synth (audio/mapping), so a sweep the show twists is the knob the preview moves */
export function filterEncoder(track: Track): EncoderColor {
  return engineFilterEncoder(track.engine)
}

/** the envelope-page encoder that sets release: synth adsr → orange, drum envelope → gray */
export function releaseEncoder(track: Track): EncoderColor {
  return releaseEncoderFor(track.kind)
}

// ---------------------------------------------------------------- song queries

/** value of an automation lane at `step` (points sorted): the transport's own curve math, so twists follow
 *  exactly what the automation plays */
export { laneValue } from '../audio/timeline'

export function cleanPoints(points: AutomationPoint[] | undefined): AutomationPoint[] {
  return (points ?? [])
    .filter((p) => Number.isFinite(p.step) && Number.isFinite(p.value))
    .map((p) => ({ ...p, value: clamp01(p.value) }))
    .sort((a, b) => a.step - b.step)
}

/** per-track note timing, for quick "does t play between a and b" queries */
export class NoteIndex {
  private starts: number[][]
  /** running max of note ends, aligned with `starts` (catches long notes ringing into a range) */
  private reach: number[][]

  constructor(song: Song) {
    this.starts = []
    this.reach = []
    for (const t of TRACK_IDS) {
      const notes = (song.tracks?.[t]?.notes ?? [])
        .filter((n) => Number.isFinite(n.step))
        .map((n) => ({ s: n.step, e: n.step + (Number.isFinite(n.length) ? Math.max(0, n.length) : 0) }))
        .sort((a, b) => a.s - b.s)
      let max = -Infinity
      this.starts.push(notes.map((n) => n.s))
      this.reach.push(notes.map((n) => (max = Math.max(max, n.e))))
    }
  }

  get empty(): boolean {
    return this.starts.every((s) => s.length === 0)
  }

  /** number of notes of track t starting in [from, to) */
  count(t: Idx, from: number, to: number): number {
    const s = this.starts[t]
    return lowerBound(s, to) - lowerBound(s, from)
  }

  /** true when track t sounds anywhere in [from, to): a note starts there or rings into it */
  has(t: Idx, from: number, to: number): boolean {
    if (this.count(t, from, to) > 0) return true
    const i = lowerBound(this.starts[t], from)
    return i > 0 && this.reach[t][i - 1] > from
  }

  /** end of the last note of track t (0 when empty) */
  end(t: Idx): number {
    const r = this.reach[t]
    return r.length ? r[r.length - 1] : 0
  }
}

function lowerBound(xs: number[], v: number): number {
  let lo = 0
  let hi = xs.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (xs[mid] < v) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** device note for a drum voice as the song itself uses it, else a sane default inside the 53–76 window */
const FALLBACK_DRUM: Record<DrumVoice, number> = {
  kick: 53,
  kick2: 54,
  snare: 55,
  snare2: 56,
  rim: 57,
  clap: 58,
  tomLow: 59,
  tomHigh: 60,
  hatClosed: 61,
  hatOpen: 62,
  shaker: 63,
  ride: 64,
  crash: 65,
  perc: 66,
  fx: 67,
}

export function drumPitch(song: Song, voice: DrumVoice): number {
  const hit = song.tracks?.[0]?.notes?.find((n) => n.drum === voice && Number.isFinite(n.pitch))
  if (hit) return hit.pitch
  const mapped = DRUM_NOTES?.[voice]
  return Number.isFinite(mapped) ? mapped : FALLBACK_DRUM[voice]
}
