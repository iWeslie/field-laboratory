// the short "moments" a renderer layers over (or swaps for) the current view, read from the device store each
// frame: a held mode key (the help / mode bubble), a count-in before a recording, a browser walk when the show
// swaps an engine or an effect, an UNDO (tape + ←), the armed deck (shift + ●). everything appears and disappears within one frame.
import type { ButtonId, DeviceMode, ScreenView } from '../../core/types'
import { DRUM_LIST, FX_LIST, SYNTH_LIST, listName, presetList, startWalk, type BrowserWalk } from './browser'
import type { Frame } from './draw'
import { isDrumEngine } from './engines'
import { fxIdFor } from './fx'
import { setArmed, useDeviceModel } from '../model'
import { useTape } from '../tape/store'

const MODE_KEYS: readonly (ButtonId & DeviceMode)[] = ['synth', 'drum', 'tape', 'mixer']
/** a press shorter than this is a mode switch, not a hold (the show's implied presses last 150 ms) */
const HOLD_MS = 200
const UNDO_MS = 900

/** an UNDO the app performed (or a harness asked for); the pill shows over the tape screen for a moment */
let undoAt = -1e12
export function noteUndo(at: number = typeof performance !== 'undefined' ? performance.now() : 0): void {
  undoAt = at
}

/** the device itself swapped the engine / effect (its own browser, a preset load): no show-style walk */
let localSwapAt = -1e12
export function noteLocalSwap(at: number = typeof performance !== 'undefined' ? performance.now() : 0): void {
  localSwapAt = at
}

export interface Moments {
  heldSince: Record<string, number>
  narration: string
  narrationAt: number
  narrationPrimed: boolean
  focus: number
  engine: string
  fx: string
  view: ScreenView | ''
  walk: BrowserWalk | null
  walkView: ScreenView | ''
  primed: boolean
}

export function createMoments(): Moments {
  return {
    heldSince: {},
    narration: '',
    narrationAt: -1e12,
    narrationPrimed: false,
    focus: -1,
    engine: '',
    fx: '',
    view: '',
    walk: null,
    walkView: '',
    primed: false,
  }
}

/** the mode key held long enough for its bubble, or null */
export function heldMode(mo: Moments, f: Frame): DeviceMode | null {
  let best: DeviceMode | null = null
  let since = Infinity
  for (const k of MODE_KEYS) {
    if (f.s.buttons[k]) {
      if (mo.heldSince[k] === undefined) mo.heldSince[k] = f.now
      if (f.now - mo.heldSince[k] >= HOLD_MS && mo.heldSince[k] < since) {
        since = mo.heldSince[k]
        best = k
      }
    } else delete mo.heldSince[k]
  }
  return best
}

/** beats left in a count-in (the tape session narrates "4." "3." … on each click), 0 = none */
export function countIn(mo: Moments, f: Frame): number {
  // the device's own count-in (shift + ●, ▶): counting up 1 … 4 [FW 1.6.9]
  const local = useTape.getState().countIn
  if (local) {
    const beat = Math.floor((f.now - local.at) / local.beatMs) + 1
    if (beat >= 1 && beat <= local.beats) return beat
  }
  const text = f.s.lastNarration ?? ''
  if (!mo.narrationPrimed) {
    // whatever was said before this screen existed is history
    mo.narration = text
    mo.narrationPrimed = true
  }
  if (text !== mo.narration) {
    mo.narration = text
    mo.narrationAt = f.now
  }
  if (f.s.recording || f.s.playing) return 0
  const m = /^(\d{1,2})\.$/.exec(text.trim())
  if (!m) return 0
  const beatMs = 60000 / (f.s.bpm > 0 ? f.s.bpm : 120)
  return f.now - mo.narrationAt < beatMs * 1.25 ? Number(m[1]) : 0
}

/** the deck shows red while the tape is armed (shift + ●, manual p.41). the input layer (device/dispatch.ts)
 *  arms and disarms it in the device model: ■ and the start of a recording disarm. undo is tape + ← (manual
 *  p.40), shown by noteUndo() from the dispatcher — shift + ← is the beat-marker jump, not undo */
export function shiftGestures(_mo: Moments, f: Frame): boolean {
  const armed = useDeviceModel.getState().tape.armed
  if (armed && f.s.recording) setArmed(false)
  return armed && !f.s.recording
}

export function undoShowing(f: Frame): boolean {
  return f.now - undoAt >= 0 && f.now - undoAt < UNDO_MS
}

function indexIn(list: readonly string[], id: string): number {
  return list.indexOf(listName(id))
}

/** start / end browser walks on engine and effect swaps; returns the walk to draw instead of the view */
export function browserWalk(mo: Moments, f: Frame, view: ScreenView): BrowserWalk | null {
  const focus = f.s.focus
  const engine = f.engine
  const onSound = view === 'synth' || view === 'drum'
  const onFx = view === 'fx' && f.s.mode !== 'mixer'
  const fx = onFx ? fxIdFor(f, false) : mo.fx
  const local = f.now - localSwapAt < 1500
  if (mo.primed && !local && focus === mo.focus && view === mo.view) {
    if (onSound && engine && mo.engine && engine !== mo.engine) {
      const drum = isDrumEngine(engine)
      const list = drum ? DRUM_LIST : SYNTH_LIST
      const to = indexIn(list, engine)
      if (to >= 0) {
        const from = Math.max(0, indexIn(list, mo.engine))
        const mode = drum ? 'drum' : 'synth'
        mo.walk = startWalk(
          { icon: mode, slot: focus + 1, left: { items: list, sel: from, off: 0 }, right: presetList(mode) },
          from,
          to,
          f.now,
        )
        mo.walkView = view
      }
    } else if (onFx && fx && mo.fx && fx !== mo.fx && fx !== 'none') {
      const to = indexIn(FX_LIST, fx)
      if (to >= 0) {
        const from = Math.max(0, indexIn(FX_LIST, mo.fx))
        mo.walk = startWalk(
          { icon: 'fx', slot: 0, left: { items: FX_LIST, sel: from, off: 0 }, right: null },
          from,
          to,
          f.now,
        )
        mo.walkView = view
      }
    }
  }
  mo.focus = focus
  mo.engine = engine
  if (onFx) mo.fx = fx
  mo.view = view
  mo.primed = true
  // a screen change cuts the browser away
  if (mo.walk && mo.walkView !== view) mo.walk = null
  return mo.walk
}
