// knob values per screen page: what each page's four knobs show when nobody turns them (from the song / the
// mixer state), merged with the twists the performance makes (anim.ts remembers them per page).
import type { ScreenView, TrackKind } from '../../core/types'
import { ENCODERS } from '../../core/types'
import { pageMoved, pageTouched, pageValueAt, seedPage, type ScreenPage } from '../anim'
import { screenPageFor } from '../state'
import type { Frame } from './draw'

/** envelope shapes per track kind (attack · decay · sustain · release; drums: attack · gain · release · timing) */
const ENV_BASE: Record<TrackKind, [number, number, number, number]> = {
  drums: [0.06, 0.62, 0.36, 0.5],
  bass: [0.1, 0.42, 0.58, 0.28],
  chords: [0.32, 0.5, 0.62, 0.5],
  pad: [0.55, 0.55, 0.7, 0.68],
  lead: [0.14, 0.44, 0.52, 0.4],
  arp: [0.05, 0.34, 0.3, 0.24],
}

const FIXED: Partial<Record<ScreenPage, [number, number, number, number]>> = {
  lfo: [0.42, 0.66, 0.5, 0.5],
  tape: [0.5, 0.5, 0.5, 0.62],
  out: [0.8, 0.8, 0.28, 0.24],
  tempo: [0.5, 0.2, 0.5, 0.62],
  seq: [0.4, 0.3, 0.75, 0.0],
  eq: [0.5, 0.5, 0.5, 0.82],
  masterFx: [0.5, 0.5, 0.5, 0.5],
  fx: [0.5, 0.5, 0.5, 0.5],
}

/** pages backed by live state: a twist shows for a while, then the live value takes over again (B8: the device's
 *  eq amount, master out and tempo; B9: the lfo's knobs come from the model through `modelBase`) */
const LIVE: Partial<Record<ScreenPage, true>> = {
  mixer: true,
  fx: true,
  masterFx: true,
  out: true,
  tempo: true,
  eq: true,
  lfo: true,
}

/** a knob's value from the device model (null: the page's own default) */
let modelBase: (page: ScreenPage, i: number, focus: number) => number | null = () => null

export function setPageBaseSource(f: (page: ScreenPage, i: number, focus: number) => number | null): void {
  modelBase = f
}

function base(f: Frame, page: ScreenPage, i: number): number {
  let m: number | null = null
  try {
    m = modelBase(page, i, f.s.focus)
  } catch {
    m = null
  }
  if (m !== null && Number.isFinite(m)) return m
  const t = f.song?.tracks?.[f.s.focus]
  switch (page) {
    case 'engine':
      return t?.encoders?.[ENCODERS[i]] ?? 0.5
    case 'envelope':
      return ENV_BASE[t?.kind ?? (f.s.focus === 0 ? 'drums' : 'lead')][i]
    case 'mixer':
      return f.s.levels[i]
    case 'eq': {
      const m = f.anim.master
      return i === 0 ? m.eqLow : i === 1 ? m.eqMid : i === 2 ? m.eqHigh : FIXED.eq![3]
    }
    default:
      return FIXED[page]?.[i] ?? 0.5
  }
}

/** the page a view shows (the master view depends on which master screen is up) */
export function pageOfView(f: Frame, view: ScreenView): ScreenPage {
  return screenPageFor(view, f.s.mode, f.anim.masterPage)
}

/** fill f.pv / f.pt for the page `view` shows */
export function fillPage(f: Frame, view: ScreenView): ScreenPage {
  const page = pageOfView(f, view)
  const sticky = !LIVE[page]
  for (let i = 0; i < 4; i++) {
    const c = ENCODERS[i]
    const b = base(f, page, i)
    seedPage(page, c, b, sticky, f.now)
    f.pv[i] = sticky && !pageMoved(page, c) ? b : pageValueAt(page, c, f.now)
    f.pt[i] = pageTouched(page, c, f.now)
  }
  return page
}
