// pure routing decisions for the monotimbral op–1 field: which notes / cues / automation reach the device,
// and as what. no web midi, no store — midi.ts feeds these with the current routing + settings.
import type {
  AutomationTarget,
  DrumVoice,
  EncoderColor,
  EncoderPage,
  MidiRouting,
  ScreenView,
  TrackKind,
} from '../core/types'
import { MIXER_CC, PAGE_CC_BASE, pageEncoderCC } from './op1map'

export type RouteMode = MidiRouting['mode']

/** max simultaneous device notes (spec sheet: 6 voices) */
export const DEVICE_POLYPHONY = 6
/** melodic notes are folded into this range before they reach the device */
export const NOTE_FLOOR = 24
export const NOTE_CEIL = 108

// ---------------------------------------------------------------- notes

/** does a note of `track` reach the device? focus/record: only the routed track · tape: none · all: all */
export function noteReachesDevice(mode: RouteMode, routedTrack: number, track: number): boolean {
  switch (mode) {
    case 'focus':
    case 'record':
      return track === routedTrack
    case 'all':
      return true
    default:
      return false
  }
}

/** move a pitch by octaves until it sits inside [lo, hi] */
export function foldPitch(pitch: number, lo = NOTE_FLOOR, hi = NOTE_CEIL): number {
  let p = Math.round(Number.isFinite(pitch) ? pitch : 60)
  while (p < lo) p += 12
  while (p > hi) p -= 12
  return p
}

export interface NoteLike {
  kind: TrackKind
  pitch: number
  drum?: DrumVoice
}

/** the device note for a scheduled note: drums -> the kit key, melodic -> transposed + octave, folded */
export function deviceNoteNumber(
  n: NoteLike,
  octave: number,
  transpose: number,
  drumNote: (v: DrumVoice) => number,
): number {
  if (n.drum) return drumNote(n.drum)
  if (n.kind === 'drums') return Math.max(0, Math.min(127, Math.round(n.pitch)))
  return foldPitch(n.pitch + (transpose || 0) + 12 * (octave || 0))
}

/** note-off time: a hair before the note's end so back-to-back notes never overlap */
export function noteOffTime(perfMs: number, durationMs: number): number {
  const d = Number.isFinite(durationMs) ? durationMs : 0
  return perfMs + Math.max(10, d - 2)
}

export interface HeldLike {
  on: number
  velocity: number
}

/**
 * voice cap: with `max` notes already sounding at the incoming note's start, pick who goes.
 * the quietest of (held + incoming) is dropped; on a tie the newest one goes.
 * returns 'incoming' (do not send it), the index into `held` to cut, or null (room left).
 */
export function pickVoiceToDrop(
  held: HeldLike[],
  incoming: HeldLike,
  max = DEVICE_POLYPHONY,
): number | 'incoming' | null {
  if (held.length < max) return null
  let victim: number | 'incoming' = 'incoming'
  let vVel = incoming.velocity
  let vOn = incoming.on
  held.forEach((h, i) => {
    if (h.velocity < vVel || (h.velocity === vVel && h.on > vOn)) {
      victim = i
      vVel = h.velocity
      vOn = h.on
    }
  })
  return victim
}

// ---------------------------------------------------------------- encoders + pages

/** the parameter page an encoder twist lands on, from what the screen shows */
export function pageForView(view: ScreenView | null | undefined): EncoderPage {
  switch (view) {
    case 'envelope':
      return 'envelope'
    case 'fx':
      return 'fx'
    case 'lfo':
      return 'lfo'
    case 'master':
      return 'masterFx'
    default:
      return 'engine'
  }
}

/** cc for an encoder twist; null when the twist has no midi equivalent: eq orange (eq has 3 bands) and the
 *  whole engine page while a drum kit has focus (cc 46–49 there set the selected drum key's pitch / sample
 *  points and its play mode, not a sweepable tone: a sweep would retune the kit). */
export function encoderCueCC(page: EncoderPage, encoder: EncoderColor, drumFocus: boolean): number | null {
  if (page === 'engine' && drumFocus) return null
  return pageEncoderCC(page, encoder)
}

/** 0..1 -> 0..127 */
export function value01ToCC(v: number): number {
  const x = Number.isFinite(v) ? v : 0
  return Math.max(0, Math.min(127, Math.round(x * 127)))
}

/** -1..1 -> 0..127 (0 = centre 64) */
export function panToCC(v: number): number {
  const x = Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0
  return Math.max(0, Math.min(127, Math.round(((x + 1) / 2) * 127)))
}

/** a lowpass cutoff 0..1 as a master eq high cut: 1 = flat (64), 0 = fully cut (0) */
export function eqHighForFilter(v: number): number {
  const x = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1
  return Math.round(x * 64)
}

/** timed values for an encoder sweep from `from` to `to` (cc values) over durationMs, ≤ maxRate msgs/s.
 *  first value lands one interval after the start; repeated values are skipped; always ends on `to`. */
export function rampSteps(from: number, to: number, durationMs: number, maxRate = 30): { dt: number; value: number }[] {
  const a = Math.max(0, Math.min(127, Math.round(from)))
  const b = Math.max(0, Math.min(127, Math.round(to)))
  if (!(durationMs > 0) || a === b) return [{ dt: 0, value: b }]
  const count = Math.max(1, Math.min(Math.ceil((durationMs / 1000) * maxRate), Math.abs(b - a)))
  const out: { dt: number; value: number }[] = []
  let last = a
  for (let i = 1; i <= count; i++) {
    const value = Math.round(a + ((b - a) * i) / count)
    if (value === last) continue
    out.push({ dt: (durationMs * i) / count, value })
    last = value
  }
  return out
}

// ---------------------------------------------------------------- automation

export type AutomationRoute =
  | { kind: 'encoder'; encoder: EncoderColor; cc: number }
  | { kind: 'volume'; track: number; cc: number }
  | { kind: 'eqHigh'; cc: number }

/**
 * what an automation lane value turns into on the device:
 * - encoder lanes of the routed track (focus / record / all) -> engine page cc 46–49
 * - tape playback: volume lanes -> mixer cc 7 on that track's channel
 * - filter lanes of the master, or of the routed track while it plays live -> master eq high (cc 92)
 * - fx, tape speed, anything else -> nothing
 */
export function automationRoute(
  mode: RouteMode,
  routedTrack: number,
  trackIndex: number,
  target: AutomationTarget,
  drumFocus: boolean,
): AutomationRoute | null {
  const live = mode === 'focus' || mode === 'record' || mode === 'all'
  switch (target.kind) {
    case 'encoder': {
      if (!live || trackIndex !== routedTrack) return null
      const cc = encoderCueCC('engine', target.encoder, drumFocus)
      return cc === null ? null : { kind: 'encoder', encoder: target.encoder, cc }
    }
    case 'volume':
      if (mode !== 'tape' || trackIndex < 0 || trackIndex > 3) return null
      return { kind: 'volume', track: trackIndex, cc: MIXER_CC.volume }
    case 'filter':
      if (trackIndex === -1 || (live && trackIndex === routedTrack)) return { kind: 'eqHigh', cc: PAGE_CC_BASE.eq + 2 }
      return null
    default:
      return null
  }
}

// ---------------------------------------------------------------- ports

export interface PortLike {
  id: string
  isOp1: boolean
  state: 'connected' | 'disconnected'
}

/** the port to use: the saved choice if it is connected, else the first connected op–1 port, else null */
export function resolvePort(ports: PortLike[], preferredId: string | null): string | null {
  if (preferredId) {
    const chosen = ports.find((p) => p.id === preferredId && p.state === 'connected')
    if (chosen) return chosen.id
  }
  return ports.find((p) => p.isOp1 && p.state === 'connected')?.id ?? null
}
