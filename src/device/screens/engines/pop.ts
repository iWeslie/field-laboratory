// the parameter pop-up's timing on the engine pages (cluster, digital, dr wave, fm): measured on the device
// (iTeRleg7vPc 6:41.32–6:41.40) it fades in over ~2 frames (≈70 ms) as an encoder is touched, stays while the
// knob is in use and goes in one frame. the drawing itself is popup.ts.
import type { Frame } from '../draw'
import { lastTouched } from '../kit'

export interface PopState {
  /** encoder whose pop-up shows (-1 none) and when it appeared */
  idx: number
  at: number
}

export const newPop = (): PopState => ({ idx: -1, at: 0 })

/** update from the frame; returns the pop-up's opacity (0 = hidden) */
export function popAlpha(p: PopState, f: Frame): number {
  const t = lastTouched(f.pt)
  if (t < 0) {
    p.idx = -1
    return 0
  }
  if (p.idx !== t) {
    // a different knob swaps the pop-up in the same frame; a fresh touch fades it in
    if (p.idx < 0) p.at = f.now
    p.idx = t
  }
  const k = (f.now - p.at) / 70
  return k >= 1 ? 1 : 0.35 + 0.65 * k
}
