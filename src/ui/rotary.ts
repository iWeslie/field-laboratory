// logic pro / garageband style knob dragging ("circular relative"): the value follows the pointer's ANGLE around
// the knob centre, so drawing an arc from lower-left over the top to lower-right sweeps the whole range.
// the knob never jumps to the click point — only the change in angle counts. close to the centre, where the
// angle is unstable, it falls back to plain vertical dragging. shift = fine.

/** degrees of pointer rotation for the full 0..1 range (the knob's 270° travel, 7 o'clock → 5 o'clock) */
export const ROTARY_SWEEP = 270
/** px radius around the centre where vertical dragging takes over */
const DEADZONE = 10
/** px of vertical travel for the full range in the deadzone fallback */
const VERTICAL_SPAN = 200

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

/** angle of (x, y) around (cx, cy) in degrees: 0 at 12 o'clock, clockwise positive (-180..180] */
export function pointerAngle(cx: number, cy: number, x: number, y: number): number {
  return (Math.atan2(x - cx, cy - y) * 180) / Math.PI
}

/** wrap a degree difference into -180..180 so crossing 6 o'clock never jumps a full turn */
function wrapDelta(d: number): number {
  let w = ((((d + 180) % 360) + 360) % 360) - 180
  if (w === -180) w = 180
  return w
}

export interface RotaryDrag {
  /** feed a pointer position (client coordinates); returns the new value 0..1 */
  move(x: number, y: number, fine?: boolean): number
  /** the knob centre moved (scroll / resize while dragging) */
  setCenter(cx: number, cy: number): void
  readonly value: number
}

/**
 * start a drag. cx/cy = knob centre in client coordinates (e.g. from getBoundingClientRect), x/y = pointer down.
 * sweep = pointer degrees for the full range (smaller = faster).
 */
export function startRotaryDrag(o: {
  cx: number
  cy: number
  x: number
  y: number
  value: number
  sweep?: number
}): RotaryDrag {
  let cx = o.cx
  let cy = o.cy
  let value = clamp01(o.value)
  let lastA = pointerAngle(cx, cy, o.x, o.y)
  let lastY = o.y
  const sweep = o.sweep ?? ROTARY_SWEEP
  return {
    get value() {
      return value
    },
    setCenter(nx, ny) {
      cx = nx
      cy = ny
    },
    move(x, y, fine = false) {
      const k = fine ? 0.2 : 1
      const r = Math.hypot(x - cx, y - cy)
      const a = pointerAngle(cx, cy, x, y)
      if (r < DEADZONE) {
        value = clamp01(value + ((lastY - y) / VERTICAL_SPAN) * k)
      } else {
        value = clamp01(value + (wrapDelta(a - lastA) / sweep) * k)
      }
      lastA = a
      lastY = y
      return value
    },
  }
}

/** centre of an element's box in client coordinates */
export function centerOf(el: Element): { cx: number; cy: number } {
  const r = el.getBoundingClientRect()
  return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }
}
