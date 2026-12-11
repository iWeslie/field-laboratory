// live control of the recreated effects inside the preview engine: one effect slot per track (the patch fx,
// T3 in synth/drum mode) and one on the master bus (mixer → T3, after the master eq). works before the audio
// context exists (state is kept and applied when audio.ensure() builds the graph).
//   - getFx() reads the live state: params mid-ramp are the values heard right now.
//   - onFxChange() fires on every change (this api, show cues, song loads) with the state the slot is heading
//     to; a change scheduled ahead on the audio clock (show cues) is announced when it is heard.
//   - a track's engine-page gray knob (encoders.white) sets how much of the track's own voices enter its effect;
//     an external source (connectExternalSource) always enters at full amount.
import type { FxId, FxParams } from '../core/types'
import { defaultFxParams } from '../fx/registry'
import type { FxProbe } from '../fx/types'
import { fxHost as host } from './engine'
import { type FxSlotState, type FxTarget, isFxTarget, subscribeFx } from './fxhub'

export type { FxSlotState, FxTarget } from './fxhub'

const valid = (target: FxTarget): boolean => {
  if (isFxTarget(target)) return true
  console.warn('[fx] unknown slot', target)
  return false
}

/** swap the effect in a slot (params default to the effect's defaults) */
export function setFx(target: FxTarget, id: FxId, params?: FxParams): void {
  if (valid(target)) host.fxSet(target, id, params ?? defaultFxParams(id))
}

/** change params live; rampSec smooths (default ~0.03) */
export function setFxParams(target: FxTarget, params: FxParams, rampSec?: number): void {
  if (valid(target) && Array.isArray(params)) host.fxSetParams(target, params, rampSec)
}

/** current slot state (also valid before the audio context exists) */
export function getFx(target: FxTarget): FxSlotState {
  if (!isFxTarget(target)) return { id: 'none', params: [0.5, 0.5, 0.5, 0.5], bypass: false }
  return host.fxState(target)
}

export function setFxBypass(target: FxTarget, on: boolean): void {
  if (valid(target)) host.fxSetBypass(target, !!on)
}

/** the running instance's probe() for screens, null when nothing runs. pass the effect the screen draws as
 *  `id`: during a swap (show cue, bench hop) the slot can still hold another effect, whose probe keys differ */
export function fxProbe(target: FxTarget, id?: FxId): FxProbe | null {
  if (!isFxTarget(target)) return null
  if (id !== undefined && host.fxState(target).id !== id) return null
  return host.fxProbe(target)
}

/** smoothed 0..1 level of the signal entering the slot */
export function fxInputLevel(target: FxTarget): number {
  return isFxTarget(target) ? host.fxLevel(target) : 0
}

/** feed an external source (mic, audio file) into a track channel's input (before its fx). null disconnects */
export function connectExternalSource(node: AudioNode | null, track: 0 | 1 | 2 | 3): void {
  if (track === 0 || track === 1 || track === 2 || track === 3) host.fxConnectExternal(node, track)
}

/** subscribe to slot changes (from the show, the bench or song loads). returns unsubscribe */
export function onFxChange(cb: (target: FxTarget, state: FxSlotState) => void): () => void {
  return subscribeFx(cb)
}
