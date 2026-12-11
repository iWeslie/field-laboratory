// parity B16: the power switch on the right side [M pp.4–5]. down = off: everything is saved (tape/save.ts), held
// keys let go, the tape stops (a recording ends on the tape), the sound stops (the preview's context is suspended),
// the screen goes dark and the device takes no input. up = on: the boot (logo + firmware version, [M p.5]), then the
// tape screen with everything as it was — the save is read back from IndexedDB, as after a page load. input waits for
// the boot to finish, like the field's. the switch is drawn on both devices (svg nub, 3d slab) and slides with it.
import { create } from 'zustand'
import { audio } from '../audio/engine'
import { transport } from '../audio/transport'
import { input } from './input'
import { applyDeviceAction } from './state'
import { BOOT_MS } from './screens/views'
import { setPowerSource } from './screens/render'
import * as P from './tape/player'
import { saveNow, restoreSaved } from './tape/save'
import { dropHead } from './tape/gestures'

export interface PowerState {
  on: boolean
  /** performance.now() of the last switch up (the boot plays from here); -1 = the page load's own boot */
  bootAt: number
}

export const usePower = create<PowerState>()(() => ({ on: true, bootAt: -1 }))

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0)

/** the device takes input: switched on and done booting */
export function powerReady(): boolean {
  const p = usePower.getState()
  return p.on && (p.bootAt < 0 || now() - p.bootAt >= BOOT_MS)
}

export function isOn(): boolean {
  return usePower.getState().on
}

let suspendTimer: ReturnType<typeof setTimeout> | null = null

/** switch down */
export function powerOff(): void {
  if (!usePower.getState().on) return
  // let go of everything first (note offs, a held ● ends its take), then the tape
  input.releaseAll()
  dropHead()
  try {
    P.stopRun()
    if (transport.playing) transport.stop()
  } catch {
    /* no transport */
  }
  applyDeviceAction({ type: 'transport', state: 'stop' })
  usePower.setState({ on: false })
  void saveNow()
  // the sound stops once the note offs have gone out
  if (suspendTimer) clearTimeout(suspendTimer)
  suspendTimer = setTimeout(() => {
    suspendTimer = null
    if (!usePower.getState().on) void audio.ctx?.suspend().catch(() => undefined)
  }, 120)
}

/** switch up: boot, then everything back as it was saved */
export function powerOn(): void {
  if (usePower.getState().on) return
  if (suspendTimer) clearTimeout(suspendTimer)
  suspendTimer = null
  usePower.setState({ on: true, bootAt: now() })
  // the context resumes inside the switch's gesture
  void audio.ensure().catch(() => undefined)
  // the field arrives at the tape screen [M p.5]
  applyDeviceAction({ type: 'mode', mode: 'tape' })
  void restoreSaved()
}

export function togglePower(): void {
  if (usePower.getState().on) powerOff()
  else powerOn()
}

// the screen: dark while off, the boot from the switch's moment
setPowerSource(() => usePower.getState())
