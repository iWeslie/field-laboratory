// small runtime helpers shared by live.ts and session.ts: guarded reads of the transport / midi singletons
// and firing device actions right now through the same paths the transport uses.
import { audio } from '../audio/engine'
import { transport } from '../audio/transport'
import { bus } from '../core/bus'
import type { DeviceAction } from '../core/types'
import { useDevice } from '../device/state'
import { midi } from '../midi/midi'

export function isPlaying(): boolean {
  try {
    return !!transport?.playing
  } catch {
    return false
  }
}

/** current audible step, 0 when unknown */
export function position(): number {
  try {
    const p = transport?.position()
    return typeof p === 'number' && Number.isFinite(p) ? Math.max(0, p) : 0
  } catch {
    return 0
  }
}

export function midiSupported(): boolean {
  try {
    return !!midi?.supported
  } catch {
    return false
  }
}

export function midiConnected(): boolean {
  try {
    return !!midi?.supported && !!midi.connected
  } catch {
    return false
  }
}

/** fire actions immediately: preview synth, midi out and the visual bridge (bus) */
export function fireNow(actions: DeviceAction[]): void {
  if (!actions.length) return
  const now = performance.now()
  for (const a of actions) {
    for (const sink of [audio?.sink, midi?.sink]) {
      try {
        sink?.cue?.(a, now)
      } catch (err) {
        console.warn('[perform] sink rejected action', a.type, err)
      }
    }
    bus.emit('device:action', a)
  }
}

/** fire a reset (mixer / master back home) without dragging the virtual screen to the master page */
export function restoreNow(actions: DeviceAction[]): void {
  if (!actions.length) return
  let view: ReturnType<typeof useDevice.getState>['view'] | null = null
  try {
    view = useDevice.getState().view
  } catch {
    view = null
  }
  fireNow(view ? [...actions, { type: 'screen', view }] : actions)
}

/** a narration line on the device ticker, now */
export function narrateNow(text: string, tone: 'info' | 'accent' | 'warn' = 'info'): void {
  bus.emit('device:action', { type: 'narrate', text, tone })
}
