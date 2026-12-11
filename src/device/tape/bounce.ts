// the tape as a render plan (parity B13): what the transport + the tape player would play over a span of the tape,
// as timed events (pure, node-tested), for audio/render.ts to play offline.
//   · song takes: the lane's notes exactly as the transport plays an edited tape (song.ts laneNotes: moved to their
//     take, clipped to it, scaled by the layer's level), swing and the velocity scale as the transport applies them
//   · the song's automation lanes, evaluated every half step and sent when they move (scheduler.ts does the same)
//   · recorded takes: the stretch of each audio layer inside the span, at the buffer's own tempo
// times are seconds from the span start at the tape's own tempo (tape speed 100 %: a tape track holds the tape as it
// was recorded, whatever speed it is played back at later).
import type { AutomationLane, AutomationPoint, Song } from '../../core/types'
import { AUTOMATION_EPSILON, laneValue, stepSeconds, swingDelay } from '../../audio/timeline'
import type { PlanAudio, PlanAutomation, PlanNote, RenderPlan } from '../../audio/render'
import { laneNotes } from './song'
import { EPS, end, type Lane, type Take } from './takes'

export interface SpanOpts {
  /** the song whose notes song layers read (the tape's source) */
  song: Song | null
  /** lanes by track (index = track) */
  lanes: readonly (Lane | null | undefined)[]
  /** tape steps [from, to) */
  from: number
  to: number
  bpm: number
  /** the transport's velocity scale (settings.velocityScale) */
  velScale?: number
  /** tracks to plan (default all four) */
  tracks?: readonly number[]
  /** seconds per step of a recorded buffer (tape/buffers.ts), undefined = gone */
  bufferStepSec?: (id: string) => number | undefined
  /** the song's automation lanes too (default true) */
  automation?: boolean
}

const KINDS = ['drums', 'bass', 'chords', 'lead'] as const

/** the plan of a tape span */
export function planSpan(o: SpanOpts): RenderPlan {
  const stepSec = stepSeconds(o.bpm)
  const from = Math.max(0, o.from)
  const to = Math.max(from, o.to)
  const sec = (to - from) * stepSec
  const tracks = (o.tracks ?? [0, 1, 2, 3]).filter((t) => t >= 0 && t <= 3)
  const swing = o.song?.swing || 0
  const scale = Number.isFinite(o.velScale) && (o.velScale as number) > 0 ? (o.velScale as number) : 1
  const notes: PlanNote[] = []
  const audio: PlanAudio[] = []
  for (const t of tracks) {
    const lane = o.lanes[t]
    if (!lane || !lane.length) continue
    const kind = o.song?.tracks?.[t]?.kind ?? KINDS[t]
    if (o.song) {
      for (const n of laneNotes(o.song, lane)) {
        if (n.step < from - EPS || n.step >= to - EPS || !Number.isFinite(n.pitch)) continue
        const at = (n.step - from) * stepSec + swingDelay(n.step, swing, stepSec)
        const velocity = Math.max(1, Math.min(127, Math.round((n.velocity || 100) * scale)))
        const note: PlanNote = {
          track: t as PlanNote['track'],
          kind,
          pitch: n.pitch,
          velocity,
          at,
          dur: Math.max(0.01, (n.length || 0) * stepSec),
        }
        if (n.drum) note.drum = n.drum
        notes.push(note)
      }
    }
    for (const take of lane) audio.push(...takeAudio(take, t as PlanAudio['track'], from, to, stepSec, o.bufferStepSec))
  }
  notes.sort((a, b) => a.at - b.at)
  const automation =
    o.automation === false || !o.song ? [] : planAutomation(o.song.automation, tracks, from, to, stepSec)
  return { sec, stepSec, notes, automation, audio }
}

/** the audio layers of a take inside [from, to) */
function takeAudio(
  take: Take,
  track: PlanAudio['track'],
  from: number,
  to: number,
  stepSec: number,
  bufStep?: (id: string) => number | undefined,
): PlanAudio[] {
  const a = Math.max(from, take.start)
  const b = Math.min(to, end(take))
  if (b - a < EPS) return []
  const out: PlanAudio[] = []
  for (const l of take.layers) {
    if (l.kind !== 'audio') continue
    const bs = bufStep?.(l.buf)
    if (!bs || !(bs > 0)) continue
    out.push({
      track,
      buf: l.buf,
      at: (a - from) * stepSec,
      offset: (l.from + (a - take.start)) * bs,
      dur: (b - a) * stepSec,
      gain: l.gain,
      rate: bs / stepSec,
    })
  }
  return out
}

/** the lanes of the planned tracks (and the master's) at every half step, when they move */
export function planAutomation(
  lanes: readonly AutomationLane[] | undefined,
  tracks: readonly number[],
  from: number,
  to: number,
  stepSec: number,
): PlanAutomation[] {
  const out: PlanAutomation[] = []
  if (!Array.isArray(lanes)) return out
  for (const lane of lanes) {
    if (!lane || !lane.target || !Array.isArray(lane.points) || !lane.points.length) continue
    if (lane.trackIndex >= 0 && !tracks.includes(lane.trackIndex)) continue
    const pts = (lane.points as AutomationPoint[])
      .filter((p) => Number.isFinite(p.step) && Number.isFinite(p.value))
      .sort((x, y) => x.step - y.step)
    if (!pts.length) continue
    let last: number | undefined
    // from the half step at or before the span start, so the span begins with the lane's value there
    for (let h = Math.floor(from * 2) / 2; h < to - EPS; h += 0.5) {
      const v = laneValue(pts, h)
      if (last !== undefined && Math.abs(v - last) <= AUTOMATION_EPSILON) continue
      last = v
      out.push({ track: lane.trackIndex, target: lane.target, value: v, at: Math.max(0, (h - from) * stepSec) })
    }
  }
  return out.sort((a, b) => a.at - b.at)
}

/** where the tape's material ends (steps): the last take end on the given lanes */
export function contentEnd(lanes: readonly (Lane | null | undefined)[]): number {
  let e = 0
  for (const lane of lanes) for (const t of lane ?? []) e = Math.max(e, end(t))
  return e
}

/** does a set of takes hold notes (song layers) that must be rendered to become audio? */
export function holdsNotes(takes: readonly Take[] | null | undefined): boolean {
  return !!takes?.some((t) => t.layers.some((l) => l.kind === 'song'))
}

/** the steps of plan time `sec` (tests: where a note lands) */
export function stepAt(plan: RenderPlan, sec: number): number {
  return sec / plan.stepSec
}
