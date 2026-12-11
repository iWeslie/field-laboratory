// the node-testable part of the mixer, master and tempo pages (parity B8): tap tempo, bpm / speed / sync knob
// scales, the metronome's click plan, nudge, the sound path's warnings. no audio, no stores.
import type { SyncMode } from '../model'

export const BPM_MIN = 40
export const BPM_MAX = 240
/** a full knob turn (delta 1) moves the bpm this much; shift = fine */
export const BPM_PER_TURN = 100
export const BPM_FINE_PER_TURN = 10
/** taps further apart than this start a new tap tempo */
export const TAP_GAP_MS = 2000
/** taps averaged */
export const TAP_KEEP = 5
/** ← / → held on the tempo page: the tempo leans this much while held (a dj nudge) */
export const NUDGE = 0.04

/** the sync modes the ochre knob steps through (shift + ochre in po sync: the 1/16 pulse) [M pp.52–53] */
export const SYNC_ORDER: readonly SyncMode[] = ['free', 'beat', 'midi', 'po']

export const METRONOME_SOUNDS = ['click', 'wood', 'beep', 'cow'] as const

export const clampBpm = (b: number): number => (Number.isFinite(b) ? Math.min(BPM_MAX, Math.max(BPM_MIN, b)) : 120)
/** one decimal, like the device's fine bpm */
export const roundBpm = (b: number): number => Math.round(clampBpm(b) * 10) / 10

/** blue on the tempo page: coarse turns land on whole bpm, shift turns move by tenths */
export function turnBpm(bpm: number, delta: number, fine: boolean): number {
  if (!Number.isFinite(delta) || delta === 0) return roundBpm(bpm)
  if (fine) return roundBpm(bpm + delta * BPM_FINE_PER_TURN)
  return clampBpm(Math.round(bpm + delta * BPM_PER_TURN))
}

/** the tempo of a run of taps (ms timestamps, oldest first): the mean interval of the last TAP_KEEP taps; null
 *  until two taps of one run */
export function tapTempo(taps: readonly number[]): number | null {
  const run: number[] = []
  for (const t of taps) {
    if (run.length && t - run[run.length - 1] > TAP_GAP_MS) run.length = 0
    run.push(t)
  }
  const last = run.slice(-TAP_KEEP)
  if (last.length < 2) return null
  const mean = (last[last.length - 1] - last[0]) / (last.length - 1)
  if (!(mean > 0)) return null
  return roundBpm(60000 / mean)
}

/** keep the taps of the current run only (bounded) */
export function pushTap(taps: readonly number[], at: number): number[] {
  const out = taps.length && at - taps[taps.length - 1] > TAP_GAP_MS ? [] : [...taps]
  out.push(at)
  return out.slice(-TAP_KEEP)
}

/** the knob position the tempo screen shows for a sync mode */
export function syncKnob(m: SyncMode): number {
  const i = m === 'sixteenth' ? 3 : Math.max(0, SYNC_ORDER.indexOf(m))
  return (i + 0.5) / SYNC_ORDER.length
}

/** ochre steps through the modes; 1/16 counts as po sync */
export function stepSync(m: SyncMode, n: number): SyncMode {
  const i = m === 'sixteenth' ? 3 : Math.max(0, SYNC_ORDER.indexOf(m))
  const j = Math.max(0, Math.min(SYNC_ORDER.length - 1, i + Math.round(n)))
  if (j === i) return m
  return SYNC_ORDER[j]
}

/** po sync splits the output: left = pulses, right = audio [M p.53] */
export const splitsOutput = (m: SyncMode): boolean => m === 'po' || m === 'sixteenth'

/** what a 16th step makes the metronome do: null = nothing, 'beat' / 'bar' = a click (accent on the bar) */
export function clickAt(step: number): 'bar' | 'beat' | null {
  const s = Math.round(step)
  if (Math.abs(step - s) > 1e-6) return null
  if (s % 16 === 0) return 'bar'
  if (s % 4 === 0) return 'beat'
  return null
}

/** po sync pulses: one per 8th (two per beat, the pocket operators' sync), 1/16 sync: one per step */
export function pulseAt(step: number, mode: SyncMode): boolean {
  const s = Math.round(step)
  if (Math.abs(step - s) > 1e-6) return false
  if (mode === 'sixteenth') return true
  if (mode === 'po') return s % 2 === 0
  return false
}

/** the click's gain for a metronome level 0..1 */
export const clickGain = (level: number): number => 0.5 * Math.pow(Math.min(1, Math.max(0, level)), 2)

/** the tempo while ← / → is held on the tempo page */
export const nudged = (bpm: number, dir: -1 | 0 | 1): number => bpm * (1 + NUDGE * dir)

/** knob ↔ tape speed on the tempo page (the tape page's gray range) */
export const SPEED_MIN = 0.25
export const SPEED_MAX = 2
export const speedKnob = (sp: number): number =>
  (Math.min(SPEED_MAX, Math.max(SPEED_MIN, sp)) - SPEED_MIN) / (SPEED_MAX - SPEED_MIN)

/** the bpm knob's drawn position */
export const bpmKnob = (bpm: number): number => (clampBpm(bpm) - BPM_MIN) / (BPM_MAX - BPM_MIN)

/** the stages of the sound path screen (shift + mixer [M p.46]) and what silences each */
export interface PathLevels {
  /** the patch volume of the live sound (play mode page), 0..1 */
  sound: number
  /** the live sound's tape track level (mixer T1), 0..1 */
  track: number
  trackMuted: boolean
  /** all three eq bands switched off, or every band killed */
  eqSilent: boolean
  /** master out left / right */
  left: number
  right: number
}

export type PathStage = 'sound' | 'track' | 'eq' | 'master'

/** stages whose level is at zero: the sound path shows a warning by them [M p.46] */
export function pathWarnings(p: PathLevels): PathStage[] {
  const out: PathStage[] = []
  if (p.sound <= 0.001) out.push('sound')
  if (p.track <= 0.001 || p.trackMuted) out.push('track')
  if (p.eqSilent) out.push('eq')
  if (p.left <= 0.001 && p.right <= 0.001) out.push('master')
  return out
}

/** a bpm as the tempo page prints it: whole numbers plain, else one decimal */
export function bpmLabel(bpm: number): string {
  const b = roundBpm(bpm)
  return Math.abs(b - Math.round(b)) < 0.05 ? String(Math.round(b)) : b.toFixed(1)
}
