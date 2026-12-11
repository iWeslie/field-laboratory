// change notifications for the effect slots (fxapi.onFxChange). the engine emits on every change (bench,
// show cues, song loads); a change scheduled ahead on the audio clock is announced when it is heard.
import type { FxId, FxParams } from '../core/types'

export type FxTarget = 0 | 1 | 2 | 3 | 'master'

export interface FxSlotState {
  id: FxId
  params: FxParams
  bypass: boolean
}

type Listener = (target: FxTarget, state: FxSlotState) => void

const listeners = new Set<Listener>()

export function subscribeFx(cb: Listener): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

function deliver(target: FxTarget, state: FxSlotState): void {
  for (const cb of [...listeners]) {
    try {
      cb(target, { id: state.id, params: [...state.params] as FxParams, bypass: state.bypass })
    } catch (err) {
      console.error('[fx] onFxChange listener failed', err)
    }
  }
}

/** notify listeners, now or after `delayMs` (a change scheduled ahead on the audio clock) */
export function emitFx(target: FxTarget, state: FxSlotState, delayMs = 0): void {
  if (!listeners.size) return
  const snap: FxSlotState = { id: state.id, params: [...state.params] as FxParams, bypass: state.bypass }
  if (delayMs > 15) setTimeout(() => deliver(target, snap), Math.min(delayMs, 5000))
  else deliver(target, snap)
}

/** slot index used by the engine: tracks 0..3, master 4 */
export const slotIndex = (target: FxTarget): number => (target === 'master' ? 4 : target)

export const isFxTarget = (t: unknown): t is FxTarget => t === 'master' || t === 0 || t === 1 || t === 2 || t === 3
