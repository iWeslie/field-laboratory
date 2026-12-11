// parity B7: the sequencers on the virtual device. the dispatcher calls these at its `B7` plug-in points; each
// returns true when it took the gesture.
//   sequencer          on / off for the live mode's selected sequencer [M p.47]; on shows its screen
//   shift + sequencer  the sequencer browser: blue scrolls, a blue tap or the sequencer key enables [M p.47]
//   keys               into the live sequencer while it is on (each type's own meaning, see the engine files)
//   encoders           on the sequencer screen: that sequencer's four knobs, shift = the shifted four [M pp.48–51]
//   ●                  on the sequencer screen: clear (hold [M p.50], endless *(og)*)
//   shift + ←          on the endless screen: take the last step off *(og)*
// synth and drum mode keep separate sequencers and memory (store.ts); the clock is runtime.ts.
import type { ButtonId, DeviceAction, DeviceMode, ScreenView } from '../../core/types'
import { ENCODERS } from '../../core/types'
import type { Gesture } from '../input'
import * as M from '../model'
import { browserOpen as presetBrowserOpen } from '../presets'
import { type BrowserSpec, type ListState, drawBrowser, follow } from '../screens/browser'
import { setSeqScreenSource } from '../screens/seq/index'
import { applyDeviceAction, useDevice } from '../state'
import { SEQ_IDS, type Engine, type SeqId } from './common'
import {
  afterGesture,
  bindSeqHost,
  knobCtx,
  liveEngine,
  liveMode,
  selectedEngine,
  seqKey,
  seqPos,
  seqStop,
  tick,
  wireSeqRuntime,
  type SeqHost,
} from './runtime'
import { sets, type SeqMode } from './store'
import { keyVelocity } from '../io/velocity'

export {
  liveEngine,
  liveMode,
  selectedEngine,
  seqPos,
  seqStats,
  noteOf,
  seqKey,
  prepareTrack,
  setExternalClock,
} from './runtime'
export { sets as seqSets, resetSeqMemory, onSeqChange } from './store'
export type { SeqId } from './common'

/** what a mode starts with the first time its sequencer key is pressed */
export const DEFAULT_SEQ: Record<SeqMode, SeqId> = { synth: 'pattern', drum: 'finger' }

interface Host extends SeqHost {
  act(a: DeviceAction): void
}

let host: Host = { act: () => {}, prepare: () => {} }

// ---------------------------------------------------------------- the browser (p.47)

interface Open {
  mode: SeqMode
  list: ListState
  acc: number
}

let open: Open | null = null

export function seqBrowserOpen(): boolean {
  return !!open
}

/** test / harness view */
export function seqBrowserState(): { mode: SeqMode; sel: SeqId } | null {
  return open ? { mode: open.mode, sel: SEQ_IDS[open.list.sel] } : null
}

function openBrowser(mode: SeqMode): void {
  const cur = M.useDeviceModel.getState()[mode].sequencer as SeqId | null
  const list: ListState = {
    items: SEQ_IDS.map((s) => s.toUpperCase()),
    sel: Math.max(0, SEQ_IDS.indexOf(cur ?? DEFAULT_SEQ[mode])),
    off: 0,
  }
  follow(list)
  open = { mode, list, acc: 0 }
}

/** the cursor's sequencer is selected and enabled, its screen comes up */
function confirm(): void {
  if (!open) return
  const { mode, list } = open
  open = null
  M.setSequencer(mode, SEQ_IDS[list.sel], true)
  showSeq(true)
  tick()
}

function drawSeqBrowser(ctx: CanvasRenderingContext2D): boolean {
  if (!open) return false
  const spec: BrowserSpec = { icon: 'seq', slot: 0, left: open.list, right: null }
  drawBrowser(ctx, spec)
  return true
}

// ---------------------------------------------------------------- the screen

function showSeq(on: boolean): void {
  const s = useDevice.getState()
  if (on) {
    if (s.view !== 'sequencer') host.act({ type: 'screen', view: 'sequencer' })
    // the knobs stand where the sequencer's settings are
    const k = screenEngine()?.e.knobs4(false)
    if (k) useDevice.setState({ encoders: { blue: k[0], green: k[1], white: k[2], orange: k[3] } })
  } else if (s.view === 'sequencer') host.act({ type: 'screen', view: s.mode as ScreenView })
}

setSeqScreenSource({
  live: () => {
    const mode = liveMode()
    const im = M.useDeviceModel.getState()[mode]
    if (!im.sequencer) return null
    const engine = selectedEngine(mode)
    if (!engine) return null
    return { id: engine.id, on: im.seqOn, drum: mode === 'drum', engine, pos: seqPos() }
  },
  browser: (ctx) => drawSeqBrowser(ctx),
})

// ---------------------------------------------------------------- the dispatcher's hooks

export function wireSeq(h: Host): void {
  host = h
  bindSeqHost(h)
  wireSeqRuntime()
}

/** the engine the sequencer screen edits: the live mode's selected one */
function screenEngine(): { e: Engine; mode: SeqMode } | null {
  const mode = liveMode()
  const e = selectedEngine(mode)
  return e ? { e, mode } : null
}

/** a press (before every other handler) */
export function press(g: Extract<Gesture, { kind: 'press' }>, _mode: DeviceMode, view: ScreenView): boolean {
  const id: ButtonId = g.id
  if (open) {
    if (id === 'sequencer' && !g.shift) {
      confirm()
      return true
    }
    // any other key leaves the browser and does its own thing
    open = null
    if (id === 'sequencer') return true
  }
  if (id === 'sequencer') {
    const mode = liveMode()
    if (g.shift) {
      openBrowser(mode)
      return true
    }
    // the sequencer key toggles the selected sequencer [M p.47]
    const im = M.useDeviceModel.getState()[mode]
    const on = !im.seqOn
    M.setSequencer(mode, im.sequencer ?? DEFAULT_SEQ[mode], on)
    showSeq(on)
    seqStop()
    return true
  }
  if (view !== 'sequencer') return false
  const se = screenEngine()
  if (!se) return false
  if (id === 'record' && !g.shift && !g.held.length) {
    if (!se.e.clear(knobCtx(se.e, se.mode))) return false
    afterGesture(se.e)
    return true
  }
  if (id === 'left' && g.shift) {
    if (!se.e.back(knobCtx(se.e, se.mode))) return false
    afterGesture(se.e)
    return true
  }
  return false
}

/** an encoder turn: the browser, else the sequencer screen's knobs */
export function turn(g: Extract<Gesture, { kind: 'turn' }>, page: string): boolean {
  if (open) {
    if (g.color === 'blue') {
      open.acc += g.delta
      const n = open.acc > 0 ? Math.floor(open.acc / 0.04) : Math.ceil(open.acc / 0.04)
      open.acc -= n * 0.04
      if (n) {
        open.list.sel = Math.max(0, Math.min(SEQ_IDS.length - 1, open.list.sel + n))
        follow(open.list)
      }
    }
    return true
  }
  if (page !== 'seq' || presetBrowserOpen()) return false
  const se = screenEngine()
  if (!se) return false
  const i = ENCODERS.indexOf(g.color)
  const v = se.e.turn(i, g.shift, g.delta, knobCtx(se.e, se.mode))
  applyDeviceAction({
    type: 'encoder',
    encoder: g.color,
    value: Math.max(0, Math.min(1, v)),
    duration: g.dragging ? 0.03 : 0.12,
    shift: g.shift || undefined,
  })
  afterGesture(se.e)
  return true
}

/** an encoder tap: the browser's confirm (blue) */
export function encoderTap(g: Extract<Gesture, { kind: 'encoderTap' }>, page: string): boolean {
  if (open) {
    if (g.color === 'blue') confirm()
    return true
  }
  if (page !== 'seq') return false
  const se = screenEngine()
  if (!se || !se.e.tap(ENCODERS.indexOf(g.color), g.shift, knobCtx(se.e, se.mode))) return false
  afterGesture(se.e)
  return true
}

/** a musical key: true when the live sequencer took it (the key then does not play the sound directly) */
export function key(g: Extract<Gesture, { kind: 'key' }>): boolean {
  return seqKey(g.index, g.down, g.shift, g.down ? keyVelocity() : 0) // B14: the key's velocity [FW 1.3.2]
}

/** the knob positions the sequencer page shows (for a fresh page) */
export function seqKnobs(shift: boolean): [number, number, number, number] | null {
  const se = screenEngine()
  return se ? se.e.knobs4(shift) : null
}
