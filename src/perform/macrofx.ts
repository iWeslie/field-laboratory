// the recreated effects inside the macros: where an effect page rests for a sound, and the short effect moves
// riser / stutter / wobble / reverse / spin lay on top of their tape and mixer tricks. pure: cue lists only,
// steps relative to the moment the macro fires.
import { ENCODERS } from '../core/types'
import type { EncoderColor, EncoderPage, FxParams, PerformanceCue, Song } from '../core/types'
import type { RealFxId } from '../fx/types'
import { fxHome, masterFxDef, masterHome, trackFxDef, washMove } from './fxmoves'
import { clamp01, stepSeconds, type Idx } from './sheet'
import { PAGE_BASE } from './stage'

type Cues = PerformanceCue[]

const r3 = (v: number): number => Math.round(v * 1000) / 1000

const twist = (
  step: number,
  encoder: EncoderColor,
  value: number,
  duration: number,
  page: EncoderPage,
): PerformanceCue => ({
  step,
  action: { type: 'encoder', encoder, value: r3(clamp01(value)), duration: r3(Math.max(0.04, duration)), page },
})

/** where the live sound's fx page rests: its effect's params, else the page's assumed resting value */
export function fxRest(song: Song, focus: Idx): FxParams {
  return fxHome(song, focus) ?? [PAGE_BASE.fx, PAGE_BASE.fx, PAGE_BASE.fx, PAGE_BASE.fx]
}

/** riser: the live sound's effect opens up (its wash knob) over `steps`, home at `back` */
export function patchRise(song: Song, focus: Idx, steps: number, back: number): Cues {
  const sec = stepSeconds(song)
  const w = washMove(trackFxDef(song, focus), fxHome(song, focus))
  // no effect behind the page: the gray knob up and back, as the field's own fx page would
  const m = w ?? { encoder: 'white' as EncoderColor, peak: 0.9, home: PAGE_BASE.fx }
  return [twist(0, m.encoder, m.peak, steps * sec, 'fx'), twist(back, m.encoder, m.home, 0.1, 'fx')]
}

/** riser on the master: the master effect's wash knob climbs with fx1 (blue is fx1's own cc 70: kept off it) */
export function masterRise(song: Song, steps: number, back: number): Cues {
  const w = washMove(masterFxDef(song), masterHome(song), 'blue')
  if (!w) return []
  const sec = stepSeconds(song)
  return [
    twist(0.5, w.encoder, w.peak, (steps - 0.5) * sec, 'masterFx'),
    twist(back, w.encoder, w.home, 0.15, 'masterFx'),
  ]
}

/** the knob a warped tape drags along on modulation and delay effects, and how far per unit of speed change */
const WARP: Partial<Record<RealFxId, { index: 0 | 1 | 2 | 3; k: number }>> = {
  delay: { index: 1, k: 3 },
  cwo: { index: 0, k: 2.2 },
  fazer: { index: 2, k: -4 },
}

/** wobble: the live sound's delay clock / cwo shift / fazer rate follow the tape speed curve, home at the end */
export function warpWith(song: Song, focus: Idx, curve: readonly [number, number][]): Cues {
  const def = trackFxDef(song, focus)
  const home = fxHome(song, focus)
  const w = def ? WARP[def.id] : undefined
  if (!w || !home || curve.length < 2) return []
  const sec = stepSeconds(song)
  const e = ENCODERS[w.index]
  const out: Cues = []
  curve.forEach(([s, rate], i) => {
    const next = curve[i + 1]
    const last = !next
    const value = last ? home[w.index] : home[w.index] + (rate - 1) * w.k
    out.push(twist(s, e, value, last ? 0.12 : (next[0] - s) * sec * 0.8, 'fx'))
  })
  return out
}

/** reverse: delay feedback (or cwo's sideband to b) up while the beat runs backwards, so its echoes carry it */
export function reverseTail(song: Song, focus: Idx, steps: number): Cues {
  const def = trackFxDef(song, focus)
  const home = fxHome(song, focus)
  if (!def || !home) return []
  const sec = stepSeconds(song)
  const pick = def.id === 'delay' ? { index: 2, peak: 0.86 } : def.id === 'cwo' ? { index: 3, peak: 1 } : null
  if (!pick) return []
  const e = ENCODERS[pick.index]
  const base = home[pick.index]
  return [twist(0, e, Math.max(base, pick.peak), 0.1, 'fx'), twist(steps, e, base, 2 * sec, 'fx')]
}

/** spin targets: the effect page on screen (the live sound's fx, or the master fx) and where its knobs rest.
 *  null: spin the engine page as before */
export function spinPage(
  song: Song,
  focus: Idx,
  page: EncoderPage | undefined,
  drums: boolean,
): { page: 'fx' | 'masterFx'; home: FxParams } | null {
  if (page === 'masterFx') {
    const m = masterHome(song)
    if (m) return { page: 'masterFx', home: m }
  }
  // a drum kit's engine page is the active key's pitch / loop points: drums always spin their fx
  if (page === 'fx' || drums) return { page: 'fx', home: fxRest(song, focus) }
  return null
}
