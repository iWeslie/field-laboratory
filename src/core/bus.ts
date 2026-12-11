// tiny typed event bus. high-frequency events (notes, cues, midi traffic) go through here
// instead of react state so the ui can animate without re-rendering the whole tree.
import type { DeviceAction, DrumVoice, MidiLogEntry } from './types'

export interface BusEvents {
  /** a performance cue fired (already time-aligned to audible output) */
  'device:action': DeviceAction
  /** a note is sounding now (preview synth and/or device) */
  note: { track: 0 | 1 | 2 | 3; pitch: number; velocity: number; drum?: DrumVoice; on: boolean }
  /** transport advanced to a new 16th step (time-aligned to audible output) */
  'transport:step': { step: number; bar: number; beat: number }
  /** transport started / stopped */
  'transport:state': { playing: boolean; step: number }
  /** raw midi traffic for the monitor */
  'midi:in': MidiLogEntry
  'midi:out': MidiLogEntry
  /** B14: every incoming message (clock ticks too, echoes left out), unthrottled, with its arrival time (perf ms) */
  'midi:raw': { data: number[]; t: number }
  /** physical op–1 interaction detected on midi input (encoder turn, key press) */
  'device:input': DeviceAction
}

type Handler<T> = (payload: T) => void

class Bus {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- one map holds every event's handlers
  private handlers = new Map<keyof BusEvents, Set<Handler<any>>>()

  on<K extends keyof BusEvents>(event: K, handler: Handler<BusEvents[K]>): () => void {
    let set = this.handlers.get(event)
    if (!set) {
      set = new Set()
      this.handlers.set(event, set)
    }
    set.add(handler)
    return () => set!.delete(handler)
  }

  emit<K extends keyof BusEvents>(event: K, payload: BusEvents[K]): void {
    const set = this.handlers.get(event)
    if (!set) return
    for (const h of set) {
      try {
        h(payload)
      } catch (err) {
        console.error(`[bus] ${String(event)} handler failed`, err)
      }
    }
  }
}

export const bus = new Bus()
