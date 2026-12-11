// the recreated effects in the show: where an effect page rests (the song's own params), each effect's
// showcase gestures (FxDef.showcase) turned into encoder twists that land home again, and the one big
// characteristic move per effect the macros lean on. pure: no cue sheet, no state.
import { ENCODERS } from '../core/types'
import type { EncoderColor, EncoderPage, FxParams, Song } from '../core/types'
import { getFxDef, resolveFxParams } from '../fx/registry'
import type { FxDef, FxGesture, RealFxId } from '../fx/types'
import type { Dice } from './prng'
import { clamp01, type Idx } from './sheet'

/** the two pages that hold an effect's four params: a sound's patch fx (T3) and the master fx (mixer → T3) */
export type FxPage = 'fx' | 'masterFx'

const STEPS_PER_BEAT = 4
/** steps kept after a gesture to bring its knobs home */
export const HOMING_STEPS = 2
/** a gesture squeezed below this share of its own length loses its shape: pick a shorter one */
const MIN_SCALE = 0.45

/** the effect a track runs (null: none / unknown) */
export function trackFxDef(song: Song, t: Idx): FxDef | null {
  return getFxDef(song.tracks?.[t]?.fx)
}

/** the song's master effect (null: none / unknown) */
export function masterFxDef(song: Song): FxDef | null {
  return getFxDef(song.masterFx?.id)
}

/** where a track's fx page rests: its stored params, else the effect's defaults (null without an effect) */
export function fxHome(song: Song, t: Idx): FxParams | null {
  const def = trackFxDef(song, t)
  return def ? resolveFxParams(def.id, song.tracks[t].fxParams) : null
}

/** where the master fx page rests (null without a master effect) */
export function masterHome(song: Song): FxParams | null {
  const def = masterFxDef(song)
  return def ? resolveFxParams(def.id, song.masterFx?.params) : null
}

/** resting value of one encoder on an effect page, null when that page has no real effect behind it */
export function pageHome(song: Song, page: EncoderPage, t: Idx, e: EncoderColor): number | null {
  const home = page === 'fx' ? fxHome(song, t) : page === 'masterFx' ? masterHome(song) : null
  return home ? home[ENCODERS.indexOf(e)] : null
}

const lengthOf = (g: FxGesture): number => Math.max(1, g.beats) * STEPS_PER_BEAT

/** a showcase gesture that fits `room` steps (with its homing); else the shortest one if it can be squeezed */
export function pickGesture(def: FxDef | null, room: number, r: Dice): FxGesture | null {
  const all = (def?.showcase ?? []).filter((g) => Array.isArray(g.moves) && g.moves.length > 0)
  if (!all.length || room < 4 + HOMING_STEPS) return null
  const fits = all.filter((g) => lengthOf(g) + HOMING_STEPS <= room)
  if (fits.length) return r.pick(fits)
  const shortest = all.reduce((a, g) => (lengthOf(g) < lengthOf(a) ? g : a))
  return (room - HOMING_STEPS) / lengthOf(shortest) >= MIN_SCALE ? shortest : null
}

export interface Twist {
  step: number
  encoder: EncoderColor
  value: number
  seconds: number
}

export interface GesturePlan {
  twists: Twist[]
  /** step where the last knob is home again */
  end: number
  /** encoders the gesture moved */
  touched: EncoderColor[]
}

/**
 * a gesture as twists from step `at`, inside `room` steps, ending with every knob it moved back at `home`.
 * a move back to the effect's default goes back to the song's own value instead (gestures are written
 * around the defaults). time is squeezed when the room is short.
 */
export function gestureTwists(
  def: FxDef,
  g: FxGesture,
  home: FxParams,
  at: number,
  room: number,
  stepSec: number,
): GesturePlan {
  const len = lengthOf(g)
  const scale = Math.min(1, Math.max(0.05, (room - HOMING_STEPS) / len))
  const sec = Number.isFinite(stepSec) && stepSec > 0 ? stepSec : 0.125
  const moves = [...g.moves]
    .filter((m) => m && m.index >= 0 && m.index <= 3 && Number.isFinite(m.atBeat) && Number.isFinite(m.to))
    .sort((a, b) => a.atBeat - b.atBeat || a.index - b.index)
  const cur = home.slice()
  const touched = new Set<EncoderColor>()
  const twists: Twist[] = []
  for (const m of moves) {
    const atBeat = Math.min(Math.max(0, m.atBeat), g.beats)
    const beats = Math.max(0, Math.min(Number.isFinite(m.beats) ? m.beats : 1, g.beats - atBeat))
    const back = Math.abs(m.to - def.params[m.index].default) < 0.015
    const value = clamp01(back ? home[m.index] : m.to)
    const e = ENCODERS[m.index]
    twists.push({
      step: at + atBeat * STEPS_PER_BEAT * scale,
      encoder: e,
      value,
      seconds: Math.max(0.04, beats * STEPS_PER_BEAT * scale * sec),
    })
    cur[m.index] = value
    touched.add(e)
  }
  let end = at + len * scale
  const homing = Math.min(HOMING_STEPS - 0.5, Math.max(0.5, at + room - end - 0.5))
  let homed = false
  ENCODERS.forEach((e, i) => {
    if (!touched.has(e) || Math.abs(cur[i] - home[i]) < 0.004) return
    twists.push({ step: end, encoder: e, value: clamp01(home[i]), seconds: homing * sec })
    homed = true
  })
  if (homed) end += homing
  return { twists, end, touched: [...touched] }
}

// ---------------------------------------------------------------- macro moves

/** the move that makes each effect "open up" (feedback, wet, resonance…): param index + where it peaks */
const WASH: Record<RealFxId, { index: 0 | 1 | 2 | 3; peak: number }> = {
  cwo: { index: 2, peak: 0.76 },
  delay: { index: 2, peak: 0.82 },
  fazer: { index: 2, peak: 0.85 },
  grid: { index: 2, peak: 0.85 },
  mother: { index: 3, peak: 0.62 },
  nitro: { index: 2, peak: 0.78 },
  phone: { index: 3, peak: 0.85 },
  punch: { index: 1, peak: 0.72 },
  spring: { index: 3, peak: 0.6 },
  terminal: { index: 3, peak: 0.55 },
}

/** the effect's wash knob, its peak and its home (null without an effect). `avoid` keeps off a knob another
 *  cue already owns (the master fx1 riser sends cc 70 = master fx blue) */
export function washMove(
  def: FxDef | null,
  home: FxParams | null,
  avoid?: EncoderColor,
): { encoder: EncoderColor; peak: number; home: number } | null {
  if (!def || !home) return null
  const w = WASH[def.id]
  if (!w) return null
  let index = w.index
  if (avoid && ENCODERS[index] === avoid) index = index === 3 ? 2 : 3
  const base = clamp01(home[index])
  const peak = base < w.peak - 0.05 ? w.peak : clamp01(base + 0.15)
  return { encoder: ENCODERS[index], peak: Math.round(peak * 1000) / 1000, home: base }
}
