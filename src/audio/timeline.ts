// pure scheduling math for the transport (no web apis, testable in node):
// step timing, swing, loop wrap, note / cue / automation lookup per scheduling chunk.
import type { AutomationLane, AutomationPoint, NoteEvent, PerformanceCue, Song } from '../core/types'

export const STEPS_PER_BAR = 16
/** odd 16ths are delayed by swing * stepDuration * SWING_FACTOR */
export const SWING_FACTOR = 0.66
/** automation is evaluated every half step and only emitted when it moved more than this */
export const AUTOMATION_EPSILON = 1 / 256
const EPS = 1e-6

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

export function clampBpm(bpm: number): number {
  return Number.isFinite(bpm) ? clamp(bpm, 20, 400) : 120
}

/** seconds per 16th */
export function stepSeconds(bpm: number): number {
  return 60 / clampBpm(bpm) / 4
}

/** swing delay (seconds) for an event at song step `step`: odd 16ths are pushed late, offsets inside the step kept */
export function swingDelay(step: number, swing: number, stepSec: number): number {
  const i = Math.floor(step + EPS)
  if ((i & 1) === 0 || !(swing > 0)) return 0
  return clamp(swing, 0, 0.75) * stepSec * SWING_FACTOR
}

// ---------------------------------------------------------------- song index

export interface IndexedNote {
  track: 0 | 1 | 2 | 3
  note: NoteEvent
}

export interface SongIndex {
  /** scheduling ends here (song length in steps) */
  endStep: number
  /** last note release in steps (>= endStep) */
  tailStep: number
  /** notes bucketed by integer start step, muted tracks excluded */
  notes: (IndexedNote[] | undefined)[]
  /** script cues bucketed by integer step */
  cues: (PerformanceCue[] | undefined)[]
  /** cues at or after endStep: fired when the song ends */
  lateCues: PerformanceCue[]
  /** lanes with points sorted by step */
  lanes: AutomationLane[]
}

function bucketPush<T>(arr: (T[] | undefined)[], i: number, v: T): void {
  const b = arr[i]
  if (b) b.push(v)
  else arr[i] = [v]
}

/** song length in steps (at least one bar) */
export function songSteps(song: Song): number {
  const bars = Number.isFinite(song.bars) ? Math.max(1, Math.round(song.bars)) : 1
  return bars * STEPS_PER_BAR
}

export function buildIndex(song: Song, cues: PerformanceCue[] = []): SongIndex {
  const endStep = songSteps(song)
  const notes: (IndexedNote[] | undefined)[] = new Array(endStep)
  const cueBuckets: (PerformanceCue[] | undefined)[] = new Array(endStep)
  const lateCues: PerformanceCue[] = []
  let tailStep = endStep
  const tracks = Array.isArray(song.tracks) ? song.tracks : []
  tracks.forEach((t, i) => {
    if (!t || t.muted || !Array.isArray(t.notes) || i > 3) return
    // tracks[i].index === i by contract; a missing / out-of-range index in old data falls back to the position
    const track = (t.index >= 0 && t.index <= 3 ? t.index : i) as IndexedNote['track']
    for (const n of t.notes) {
      if (!n || !Number.isFinite(n.step) || n.step < 0 || n.step >= endStep || !Number.isFinite(n.pitch)) continue
      bucketPush(notes, Math.floor(n.step + EPS), { track, note: n })
      const end = n.step + Math.max(0, n.length || 0)
      if (end > tailStep) tailStep = end
    }
  })
  // sort each bucket by start so events leave in time order
  for (const b of notes) if (b && b.length > 1) b.sort((a, c) => a.note.step - c.note.step)
  for (const c of cues) {
    if (!c || !c.action || !Number.isFinite(c.step)) continue
    if (c.step >= endStep) lateCues.push(c)
    else bucketPush(cueBuckets, Math.max(0, Math.floor(c.step + EPS)), c)
  }
  for (const b of cueBuckets) if (b && b.length > 1) b.sort((a, c) => a.step - c.step)
  lateCues.sort((a, c) => a.step - c.step)
  const lanes = (Array.isArray(song.automation) ? song.automation : [])
    .filter((l) => l && l.target && Array.isArray(l.points) && l.points.length > 0)
    .map((l) => ({
      ...l,
      points: l.points
        .filter((p) => Number.isFinite(p.step) && Number.isFinite(p.value))
        .sort((a, b) => a.step - b.step),
    }))
    .filter((l) => l.points.length > 0)
  return {
    endStep,
    tailStep: Math.min(tailStep, endStep + STEPS_PER_BAR * 8),
    notes,
    cues: cueBuckets,
    lateCues,
    lanes,
  }
}

// ---------------------------------------------------------------- automation

function curveAt(p: AutomationPoint, q: AutomationPoint, x: number): number {
  const span = q.step - p.step
  if (span <= 0) return q.value
  const t = clamp((x - p.step) / span, 0, 1)
  switch (p.curve) {
    case 'hold':
      return p.value
    case 'exp': {
      // slow start, fast finish (filter-sweep feel)
      const k = (Math.exp(3 * t) - 1) / (Math.exp(3) - 1)
      return p.value + (q.value - p.value) * k
    }
    default:
      return p.value + (q.value - p.value) * t
  }
}

/** value of a lane (points sorted) at a song step */
export function laneValue(points: AutomationPoint[], step: number): number {
  const n = points.length
  if (n === 0) return 0
  if (step <= points[0].step) return clamp(points[0].value, 0, 1)
  if (step >= points[n - 1].step) return clamp(points[n - 1].value, 0, 1)
  // binary search the segment
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (points[mid].step <= step) lo = mid
    else hi = mid
  }
  return clamp(curveAt(points[lo], points[hi], step), 0, 1)
}

// ---------------------------------------------------------------- loop

export interface StepRange {
  start: number
  end: number
}

/** bar range -> step range clamped to the song, null when empty */
export function loopRange(bars: [number, number] | null, endStep: number): StepRange | null {
  if (!bars) return null
  const a = Math.round(bars[0])
  const b = Math.round(bars[1])
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null
  const start = clamp(a * STEPS_PER_BAR, 0, endStep)
  const end = clamp(b * STEPS_PER_BAR, 0, endStep)
  return end - start >= 1 ? { start, end } : null
}
