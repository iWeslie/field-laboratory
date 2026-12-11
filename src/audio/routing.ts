// monotimbral routing for the preview (see docs/ARCHITECTURE.md): the OP–1 field plays one track with its own
// sound, the preview plays the rest. focus switches are remembered by time, so notes scheduled ahead on either
// side of a switch land on the right side even though the midi sink flips routing.track at schedule time.
import type { EncoderPage, ScreenView } from '../core/types'
import { useApp } from '../state/store'

type Idx = 0 | 1 | 2 | 3

/** a switch is forgotten this long after it happened (routing.track has caught up by then) */
const KEEP_MS = 2000

/** a usable midi output to the device is connected */
export function deviceLive(): boolean {
  const m = useApp.getState().midi
  return m.status === 'ready' && !!m.activeOutputId
}

/** the real device is playing its own 4-track tape (routing 'tape' with a live output) */
export function tapeOnDevice(): boolean {
  return useApp.getState().routing.mode === 'tape' && deviceLive()
}

/** the page an encoder twist lands on when the cue names none (same rule as the midi sink) */
export function pageForView(view: ScreenView | null): EncoderPage {
  switch (view) {
    case 'envelope':
    case 'fx':
    case 'lfo':
      return view
    case 'master':
      return 'masterFx'
    default:
      return 'engine'
  }
}

interface Switch {
  at: number
  track: Idx
  /** the track the device played before this switch */
  prev: Idx
}

export class FocusPlan {
  private plan: Switch[] = []

  clear(): void {
    this.plan = []
  }

  /** does the real device play `track` at perfMs (so the preview must stay out of it)?
   *  'focus' / 'record' only: in 'tape' the preview renders silently (scope), in 'all' it follows previewAudio. */
  owns(track: number, perfMs: number): boolean {
    if (!deviceLive()) return false
    const r = useApp.getState().routing
    if (r.mode !== 'focus' && r.mode !== 'record') return false
    return track === this.trackAt(perfMs, r.track)
  }

  /** remember a focus switch at perfMs. must run before the midi sink flips routing.track (boot adds the
   *  preview sink first), so `current` is still the track the device plays up to the switch. */
  add(track: Idx, perfMs: number, current: Idx): void {
    // resolve prev first: trackAt prunes (replaces) the plan
    const prev = this.trackAt(perfMs, current)
    const plan = this.plan
    let i = plan.length
    while (i > 0 && plan[i - 1].at > perfMs) i--
    plan.splice(i, 0, { at: perfMs, track, prev })
  }

  /** the track the device plays at perfMs */
  trackAt(perfMs: number, fallback: Idx): Idx {
    const now = performance.now()
    if (this.plan.length && this.plan[0].at <= now - KEEP_MS) this.plan = this.plan.filter((e) => e.at > now - KEEP_MS)
    const plan = this.plan
    if (!plan.length) return fallback
    let cur: Idx | null = null
    // a switch owns notes that start on its own boundary
    for (const e of plan) if (e.at <= perfMs + 1) cur = e.track
    return cur ?? plan[0].prev
  }
}
