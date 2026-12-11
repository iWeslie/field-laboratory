// shift on the effect pages (parity B17). the field guide says shift + an encoder "usually allows for fine tuning"
// [M p.8], and the original OP–1's reference says it outright for the effects: hold shift while turning for fine
// tuning of the effect's parameters [OG §18.2]. neither guide gives any of the ten effects a second layer or an
// encoder-tap function, so: shift + turn on a sound's effect page (T3) or the master effect page = the same
// parameter at a tenth of the travel, heard; taps stay as they are (nothing, as on the device).
import type { DeviceAction, EncoderColor } from '../core/types'
import { ENCODERS } from '../core/types'
import { getFx } from '../audio/fxapi'
import type { Gesture } from './input'
import * as M from './model'
import * as P from './presets'
import { applyDeviceAction, useDevice } from './state'

type Turn = Extract<Gesture, { kind: 'turn' }>

/** shift = a tenth of the knob's travel */
export const FINE = 0.1

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

/** where a fine turn lands from `base` */
export function fineValue(base: number, delta: number): number {
  return clamp01(base + delta * FINE)
}

/** before the dispatcher's own page handling: true = taken. `soundMode` is the focused sound's mode */
export function turn(g: Turn, page: string, soundMode: 'synth' | 'drum', toSinks: (a: DeviceAction) => void): boolean {
  if (!g.shift || (page !== 'fx' && page !== 'masterFx')) return false
  const i = ENCODERS.indexOf(g.color as EncoderColor)
  const duration = g.dragging ? 0.03 : 0.12
  const s = useDevice.getState()
  if (page === 'fx') {
    const slot = getFx(s.focus)
    if (slot.id === 'none') return false
    const value = fineValue(slot.params[i] ?? 0.5, g.delta)
    applyDeviceAction({ type: 'encoder', encoder: g.color, value, duration, shift: true })
    P.pageTurn(soundMode, 'fx', i, value, s.focus as M.TrackIndex)
    toSinks({ type: 'encoder', encoder: g.color, value, duration, page: 'fx', track: s.focus })
    return true
  }
  const m = getFx('master')
  if (m.id === 'none') return false
  const value = fineValue(m.params[i] ?? 0.5, g.delta)
  applyDeviceAction({ type: 'encoder', encoder: g.color, value, duration, shift: true })
  toSinks({ type: 'encoder', encoder: g.color, value, duration, page: 'masterFx' })
  return true
}
