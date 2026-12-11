// op–1 style encoder knob control: top view, line-drawn ring + ticks, colored cap, 270° sweep.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { EncoderColor } from '../../core/types'
import { centerOf, startRotaryDrag, type RotaryDrag } from '../rotary'
import './encoder.css'

export interface EncoderProps {
  color: EncoderColor
  /** 0..1 */
  value: number
  onChange?: (v: number) => void
  label?: ReactNode
  /** formatted value shown under the knob */
  display?: ReactNode
  size?: number
}

// ---------------------------------------------------------------- encoder / track colors
/** cap fill per encoder: the field's blue · ochre · gray · orange (tokens.css --op-*) */
export const ENCODER_FILL: Record<EncoderColor, string> = {
  blue: 'var(--op-blue)',
  green: 'var(--op-green)',
  white: 'var(--op-white)',
  orange: 'var(--op-orange)',
}

/** concrete hex values for canvas drawing (mirror tokens.css --op-*: blue, ochre, gray, orange) */
export const ENCODER_HEX: Record<EncoderColor, string> = {
  blue: '#3a7bff',
  green: '#d19a4a',
  white: '#a8a5a0',
  orange: '#ff5b1f',
}

/** mark color for each hue. the gray reads on light and dark grounds alike (`dark` kept for the signature) */
export function encoderMark(color: EncoderColor, _dark = false): string {
  return ENCODER_FILL[color]
}

// ---------------------------------------------------------------- geometry
const SWEEP = 270
const START = -135
const TICKS = 25
const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

function polar(r: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180
  return [50 + r * Math.cos(a), 50 + r * Math.sin(a)]
}

/** static outer ticks: 25 over the sweep, ends + centre longer */
function ticksPath(): string {
  let d = ''
  for (let i = 0; i < TICKS; i++) {
    const deg = START + (SWEEP * i) / (TICKS - 1)
    const major = i === 0 || i === TICKS - 1 || i === (TICKS - 1) / 2
    const [x1, y1] = polar(major ? 43.5 : 45.5, deg)
    const [x2, y2] = polar(49, deg)
    d += `M${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}`
  }
  return d
}

/** knurl lines around the off-white shaft, rotate with the knob */
function knurlPath(): string {
  let d = ''
  for (let i = 0; i < 40; i++) {
    const deg = (360 * i) / 40
    const [x1, y1] = polar(26.5, deg)
    const [x2, y2] = polar(30, deg)
    d += `M${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}`
  }
  return d
}

const TICKS_D = ticksPath()
const KNURL_D = knurlPath()

// ---------------------------------------------------------------- wheel ownership
// a knob only takes the wheel once the pointer has rested on it (or it is grabbed / focused), and never while
// the page is still scrolling past it (trackpad momentum), so scrolling the page over a knob keeps scrolling.
const WHEEL_DWELL_MS = 300
const WHEEL_GESTURE_MS = 350
let pageScrollAt = -Infinity
let scrollWatchers = 0
const onPageWheel = (e: WheelEvent) => {
  if (!e.defaultPrevented) pageScrollAt = performance.now()
}
function watchPageScroll(): () => void {
  if (scrollWatchers++ === 0) window.addEventListener('wheel', onPageWheel, { passive: true })
  return () => {
    if (--scrollWatchers === 0) window.removeEventListener('wheel', onPageWheel)
  }
}

// ---------------------------------------------------------------- component
export function Encoder({ color, value, onChange, label, display, size = 64 }: EncoderProps): ReactElement {
  const v = clamp01(value)
  const editable = !!onChange
  const ref = useRef<HTMLDivElement>(null)
  // 'drag' = no rotation easing, 'wheel' = very short easing, idle = smooth follow of external changes
  const [direct, setDirect] = useState<'drag' | 'wheel' | null>(null)
  // latest value + callback for native listeners and drags (props can lag a frame behind)
  const live = useRef({ v, onChange })
  const drag = useRef<{ id: number; rot: RotaryDrag } | null>(null)
  const wheelTimer = useRef(0)
  useLayoutEffect(() => {
    live.current.onChange = onChange
    if (!drag.current) live.current.v = v
  })

  const commit = (next: number) => {
    const c = clamp01(next)
    if (c === live.current.v) return
    live.current.v = c
    live.current.onChange?.(c)
  }

  // wheel needs a non-passive listener to keep the page from scrolling (only once the knob owns the wheel)
  useEffect(() => {
    const el = ref.current
    if (!el || !editable) return
    const unwatch = watchPageScroll()
    let enteredAt = Infinity
    const onEnter = () => {
      enteredAt = performance.now()
    }
    const onMove = () => {
      if (enteredAt === Infinity) enteredAt = performance.now()
    }
    const onLeave = () => {
      enteredAt = Infinity
    }
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || !e.cancelable) return // pinch-zoom / a scroll already under way
      const now = performance.now()
      const owns =
        !!drag.current ||
        el.contains(document.activeElement) ||
        (now - enteredAt >= WHEEL_DWELL_MS && now - pageScrollAt > WHEEL_GESTURE_MS)
      if (!owns) return
      e.preventDefault()
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
      commit(live.current.v - d * unit * (e.shiftKey ? 0.00025 : 0.0015))
      if (!drag.current) setDirect('wheel')
      window.clearTimeout(wheelTimer.current)
      wheelTimer.current = window.setTimeout(() => !drag.current && setDirect(null), 160)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('pointerenter', onEnter)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerleave', onLeave)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('pointerenter', onEnter)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
      unwatch()
      window.clearTimeout(wheelTimer.current)
    }
  }, [editable])

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!editable || e.button !== 0) return
    e.preventDefault()
    e.currentTarget.focus()
    e.currentTarget.setPointerCapture(e.pointerId)
    live.current.v = v
    // logic-style: the knob follows the pointer's angle around its centre (see ui/rotary.ts)
    const { cx, cy } = centerOf(e.currentTarget)
    drag.current = { id: e.pointerId, rot: startRotaryDrag({ cx, cy, x: e.clientX, y: e.clientY, value: v }) }
    setDirect('drag')
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    // circular drag around the knob, shift = 5x finer
    commit(d.rot.move(e.clientX, e.clientY, e.shiftKey))
  }

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    setDirect(null)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!editable) return
    const fine = e.shiftKey ? 1 / 256 : 1 / 64
    const map: Record<string, number> = {
      ArrowUp: fine,
      ArrowRight: fine,
      ArrowDown: -fine,
      ArrowLeft: -fine,
      PageUp: 0.1,
      PageDown: -0.1,
    }
    if (e.key in map) commit(live.current.v + map[e.key])
    else if (e.key === 'Home') commit(0)
    else if (e.key === 'End') commit(1)
    else return
    e.preventDefault()
  }

  // while dragging, show our own value even if the parent re-renders late (or not at all)
  const shown = direct === 'drag' ? live.current.v : v
  const deg = START + shown * SWEEP
  const valueText = display === undefined ? String(Math.round(shown * 100)) : display
  const ariaLabel = typeof label === 'string' ? label : `${color} encoder`

  return (
    <div className={'enc enc-' + color + (editable ? ' is-editable' : '') + (direct ? ' is-' + direct : '')}>
      <div
        ref={ref}
        className="enc-knob"
        style={{ width: size, height: size }}
        role="slider"
        tabIndex={editable ? 0 : -1}
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(shown * 100)}
        aria-valuetext={typeof valueText === 'string' || typeof valueText === 'number' ? String(valueText) : undefined}
        aria-readonly={editable ? undefined : true}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onDoubleClick={() => editable && commit(0.5)}
        onKeyDown={onKeyDown}
      >
        <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden>
          <path className="enc-ticks" d={TICKS_D} />
          <circle className="enc-ring" cx="50" cy="50" r="40" />
          {/* value arc: dash over a 270° circle starting bottom-left */}
          <circle
            className="enc-arc"
            cx="50"
            cy="50"
            r="40"
            pathLength={360}
            transform="rotate(135 50 50)"
            style={{ strokeDasharray: `${(shown * SWEEP).toFixed(2)} 360` }}
          />
          <g className="enc-rot" style={{ transform: `rotate(${deg.toFixed(2)}deg)` }}>
            <circle className="enc-shaft" cx="50" cy="50" r="30" />
            <path className="enc-knurl" d={KNURL_D} />
            <circle className="enc-cap" cx="50" cy="50" r="21" style={{ fill: ENCODER_FILL[color] }} />
            <line className="enc-pointer" x1="50" y1="41" x2="50" y2="20.5" />
          </g>
        </svg>
      </div>
      {label !== undefined && label !== null && <div className="enc-label">{label}</div>}
      {valueText !== null && <div className="enc-value tnum">{valueText}</div>}
    </div>
  )
}
