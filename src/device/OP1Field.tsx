// live line-art op–1 field. one svg drawn on te's 17 × 6 control grid (our own art, see layout.ts), three looks:
// 'line' = te user-guide drawing on paper, 'solid' = flat product render, 'dark' = stage.
// every control subscribes to its own slice of the device store; meters run in a rAF loop on refs.
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react'
import { centerOf, startRotaryDrag, type RotaryDrag } from '../ui/rotary'
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactElement } from 'react'
import type { ButtonId, DeviceMode, DeviceVisualState, EncoderColor } from '../core/types'
import { audio } from '../audio/engine'
import {
  BLACK_BTN_R,
  BLACK_DISC_R,
  BLACK_STRIP,
  BLANK_KEY,
  BODY,
  BUTTONS,
  BUTTON_BY_ID,
  CALLOUTS,
  CALLOUT_R,
  CALLOUT_VIEWBOX,
  CAP_R,
  CELL_R,
  ENC_CAP_R,
  ENC_RING_R,
  ENC_SHAFT_R,
  ENCODER_GEOMS,
  FIELD_TAG,
  KEYS,
  MIC_HOLE,
  PLATE,
  POWER_NUB,
  SCREEN,
  SCREEN_CELL,
  SPEAKER,
  SPEAKER_GRID,
  STRIP_MARK,
  VIEWBOX,
  VOLUME,
  VU,
  WHITE_INSET,
  cell,
  center,
  keyNoteName,
  type ButtonGeom,
  type Callout,
  type EncoderGeom,
  type KeyGeom,
  type Rect,
} from './layout'
import { Glyph } from './glyphs'
import { OP1Screen } from './Screen'
import { activeTrackKey, syntheticLevel, useDevice, useDeviceAnim } from './state'
import { createDeviceController, type DeviceController } from './controller'
import { registerSurface } from './input'
import { ledOverride } from './leds' // B17
import { ENCODER_LABEL } from '../core/types'
import { togglePower, usePower } from './power'
import './op1field.css'

export interface OP1FieldProps {
  className?: string
  /** 'line' = te guide line drawing on paper (default), 'solid' = shaded product render, 'dark' = stage/show mode */
  variant?: 'line' | 'solid' | 'dark'
  /** draw the live oled screen inside the device */
  showScreen?: boolean
  /** allow clicking keys/buttons and dragging encoders */
  interactive?: boolean
  onKey?: (keyIndex: number, down: boolean) => void
  onButton?: (id: ButtonId, down: boolean) => void
  onEncoder?: (color: EncoderColor, value: number) => void
  /** pulse-highlight these controls (guide callouts) */
  highlight?: ButtonId[]
  /** show te-guide style numbered callout labels */
  callouts?: boolean
}

type TrackIndex = 0 | 1 | 2 | 3

/** track / encoder colors: T1 blue · T2 ochre · T3 gray · T4 orange */
const TRACK_VARS = ['var(--op-blue)', 'var(--op-green)', 'var(--op-white)', 'var(--op-orange)']
const MODE_OF: Partial<Record<ButtonId, DeviceMode>> = { synth: 'synth', drum: 'drum', tape: 'tape', mixer: 'mixer' }
const T_INDEX: Partial<Record<ButtonId, TrackIndex>> = { t1: 0, t2: 1, t3: 2, t4: 3 }
const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
const r2 = (v: number): number => Math.round(v * 100) / 100

// ---------------------------------------------------------------- controller shared by every control
// the same controller as the 3d device (device/controller.ts): gestures go through device/input.ts, the device's
// behaviour lives in device/dispatch.ts.

type Ctl = DeviceController

function useController(propsRef: { current: OP1FieldProps }): Ctl {
  return useMemo<Ctl>(() => createDeviceController(() => propsRef.current), [propsRef])
}

// ---------------------------------------------------------------- static face

/** the 13 × 13 grille rounded off at the corners (149 holes); dots grouped in square rings from the centre (for the pulse) */
const SPEAKER_RINGS: string[] = (() => {
  const { n, pitch, r, cut } = SPEAKER_GRID
  const mid = (n - 1) / 2
  const { cx, cy } = center(SPEAKER)
  const rings: string[] = Array.from({ length: mid + 1 }, () => '')
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const di = Math.abs(i - mid)
      const dj = Math.abs(j - mid)
      if (di * di + dj * dj > cut) continue // round the corners
      const x = cx + (i - mid) * pitch
      const y = cy + (j - mid) * pitch
      rings[Math.max(di, dj)] += `M${r2(x - r)} ${r2(y)}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`
    }
  }
  return rings
})()
const SPEAKER_ALL = SPEAKER_RINGS.join('')
/** one level-meter led */
const VU_SEG_H = (VU.y2 - VU.y1) / VU.segments
const VU_LED_W = 1.3

function ticks(count: number, r1: number, rOut: number, from = 0, sweep = 360): string {
  let d = ''
  for (let i = 0; i < count; i++) {
    const a = ((from + (sweep * i) / count - 90) * Math.PI) / 180
    d += `M${r2(Math.cos(a) * r1)} ${r2(Math.sin(a) * r1)}L${r2(Math.cos(a) * rOut)} ${r2(Math.sin(a) * rOut)}`
  }
  return d
}
/** knurling (drawn on the stage look only: the guide drawing and the product render show smooth knobs) */
const KNURL_D = ticks(36, ENC_SHAFT_R - 2.4, ENC_SHAFT_R)
const VOLUME_KNURL_D = ticks(36, VOLUME.r - 2.2, VOLUME.r)

/** every cell of the key plate; cells share their edges like the guide drawing (buttons draw their own caps on top) */
const CELLS: Rect[] = [
  SPEAKER,
  cell(3, 1, 2, 1), // volume knob + blank key share one cell
  ...BUTTONS.filter((b) => b.id !== 'shot').map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h })),
  ...ENCODER_GEOMS.map((e) => e.cell),
  ...BLACK_STRIP,
  ...KEYS.filter((k) => !k.black).map((k) => ({ x: k.x, y: k.y, w: k.w, h: k.h })),
]

/** the power nub: open against the body (the body is drawn over it), rounded outside */
const NUB_D = (() => {
  const { x, y, w, h, r } = POWER_NUB
  return `M${r2(x - 0.25)} ${y}H${r2(x + w - r)}A${r} ${r} 0 0 1 ${r2(x + w)} ${r2(y + r)}V${r2(y + h - r)}A${r} ${r} 0 0 1 ${r2(x + w - r)} ${r2(y + h)}H${r2(x - 0.25)}`
})()

/** gradient ids for the solid render (one set per instance) */
function gradIds(uid: string): Record<'alu' | 'cap' | 'shaft' | 'key' | 'black', string> {
  const base = 'op1' + uid.replace(/[^a-zA-Z0-9]/g, '')
  return { alu: base + 'alu', cap: base + 'cap', shaft: base + 'shaft', key: base + 'key', black: base + 'black' }
}

/** soft studio light from the upper left, as on te's product render (only the solid look uses these) */
function Gradients({ ids }: { ids: ReturnType<typeof gradIds> }): ReactElement {
  return (
    <defs>
      <linearGradient id={ids.alu} x1="0" y1="0" x2="1" y2="0.3">
        <stop offset="0" stopColor="#dcdcdc" />
        <stop offset="0.5" stopColor="#c6c6c6" />
        <stop offset="0.9" stopColor="#a4a4a4" />
        <stop offset="1" stopColor="#9a9a9a" />
      </linearGradient>
      <radialGradient id={ids.cap} cx="0.42" cy="0.36" r="0.68">
        <stop offset="0" stopColor="#f1eeeb" />
        <stop offset="0.7" stopColor="#e7e3e0" />
        <stop offset="1" stopColor="#dcd7d3" />
      </radialGradient>
      <radialGradient id={ids.shaft} cx="0.4" cy="0.34" r="0.7">
        <stop offset="0" stopColor="#f4f1ee" />
        <stop offset="1" stopColor="#dcd6d2" />
      </radialGradient>
      <linearGradient id={ids.key} x1="0" y1="0" x2="1" y2="0.3">
        <stop offset="0" stopColor="#efece9" />
        <stop offset="0.6" stopColor="#e4e0dd" />
        <stop offset="1" stopColor="#d6d1cd" />
      </linearGradient>
      <radialGradient id={ids.black} cx="0.4" cy="0.32" r="0.72">
        <stop offset="0" stopColor="#262629" />
        <stop offset="1" stopColor="#121214" />
      </radialGradient>
    </defs>
  )
}

// B16: the power switch slides along its slot: up (on) where the guide draws it, down (off) toward the front
const NUB_TRAVEL = 7

function PowerNub(): ReactElement {
  const on = usePower((p) => p.on)
  return (
    <path
      className={'op1-nub' + (on ? '' : ' is-off')}
      d={NUB_D}
      transform={on ? undefined : `translate(0 ${NUB_TRAVEL})`}
    />
  )
}

/** the switch's hit area (over everything, so the body never takes the click) */
function PowerHit(): ReactElement {
  const on = usePower((p) => p.on)
  const { x, y, w, h } = POWER_NUB
  return (
    <rect
      className="op1-hit op1-ctl op1-power"
      x={x - 6}
      y={y - 6}
      width={w + 12}
      height={h + NUB_TRAVEL + 12}
      role="switch"
      aria-checked={on}
      aria-label="power switch"
      tabIndex={-1}
      onPointerDown={(e) => {
        e.stopPropagation()
        e.preventDefault()
        togglePower()
      }}
    />
  )
}

const Face = memo(function Face(): ReactElement {
  const glass = SCREEN_CELL
  return (
    <g className="op1-face">
      <PowerNub />
      <rect className="op1-body" x={BODY.x} y={BODY.y} width={BODY.w} height={BODY.h} rx={BODY.r} />
      <rect className="op1-plate" x={PLATE.x} y={PLATE.y} width={PLATE.w} height={PLATE.h} rx={PLATE.r} />
      {CELLS.map((r) => (
        <rect key={`${r.x},${r.y},${r.w}`} className="op1-cell" x={r.x} y={r.y} width={r.w} height={r.h} rx={CELL_R} />
      ))}
      {/* speaker grille */}
      <path className="op1-dots" d={SPEAKER_ALL} />
      {/* screen glass: the whole block */}
      <rect className="op1-glass" x={glass.x} y={glass.y} width={glass.w} height={glass.h} rx={CELL_R} />
      {/* encoder recesses */}
      {ENCODER_GEOMS.map((e) => (
        <circle key={e.color} className="op1-recess" cx={e.cx} cy={e.cy} r={ENC_RING_R} />
      ))}
      {/* volume knob */}
      <g transform={`translate(${VOLUME.cx} ${VOLUME.cy})`}>
        <circle className="op1-vol-under" cy={1.4} r={VOLUME.r} />
        <circle className="op1-vol" r={VOLUME.r} />
        <path className="op1-knurl op1-vol-knurl" d={VOLUME_KNURL_D} />
      </g>
      {/* right strip: mic pinhole, level meter slot with its crosshair, our mark, field tag */}
      <circle className="op1-hole" cx={MIC_HOLE.cx} cy={MIC_HOLE.cy} r={MIC_HOLE.r} />
      <rect className="op1-vu-slot" x={VU.x - VU.w / 2} y={VU.y1} width={VU.w} height={VU.y2 - VU.y1} rx={VU.w / 2} />
      <path
        className="op1-vu-leds"
        d={`M${VU.x} ${VU.y1 + 0.55}V${VU.y2 - 0.5}`}
        style={{ strokeDasharray: `${r2(VU_SEG_H - 1.05)} 1.05`, strokeWidth: VU_LED_W }}
      />
      <path className="op1-vu-cross" d={`M${VU.x1} ${VU.cross}H${VU.x2}`} />
      <text className="op1-strip-text" transform={`translate(${STRIP_MARK.x} ${STRIP_MARK.y}) rotate(-90)`}>
        field lab
      </text>
      <rect
        className="op1-tag"
        x={FIELD_TAG.x}
        y={FIELD_TAG.y}
        width={FIELD_TAG.w}
        height={FIELD_TAG.h}
        rx={FIELD_TAG.r}
      />
      <text className="op1-tag-text" x={r2(FIELD_TAG.x + FIELD_TAG.w / 2)} y={r2(FIELD_TAG.y + FIELD_TAG.h / 2 + 0.3)}>
        field
      </text>
    </g>
  )
})

// ---------------------------------------------------------------- buttons

const DOWN = 1
const CURRENT = 2
const MUTED = 4
const RUN = 8

function buttonFlags(id: ButtonId, s: DeviceVisualState): number {
  let f = s.buttons[id] ? DOWN : 0
  const t = T_INDEX[id]
  if (t !== undefined) {
    if (activeTrackKey(s) === t) f |= CURRENT
    if (s.mode === 'mixer' && s.muted[t]) f |= MUTED
    return f
  }
  if (MODE_OF[id]) return s.mode === id ? f | CURRENT : f
  switch (id) {
    case 'metronome':
      return s.view === 'tempo' ? f | CURRENT : f
    case 'sequencer':
      return s.view === 'sequencer' ? f | CURRENT : f
    case 'play':
      return s.playing ? f | RUN : f
    case 'record':
      return s.recording ? f | RUN : f
    default:
      return f
  }
}

interface ControlProps {
  ctl: Ctl
  interactive: boolean
}

/** half the blank key's side */
const BQ = BLANK_KEY.size / 2

const ButtonCap = memo(function ButtonCap({ b, ctl, interactive }: ControlProps & { b: ButtonGeom }): ReactElement {
  const flags = useDevice((s) => buttonFlags(b.id, s))
  const pointers = useRef(new Set<number>())
  const { cx, cy } = center(b)
  const t = T_INDEX[b.id]
  const square = b.glyph === 'blank'

  const cls = [
    'op1-btn',
    'op1-btn-' + b.id,
    t !== undefined ? 'op1-btn-t' : '',
    flags & DOWN ? 'is-down' : '',
    flags & CURRENT ? 'is-current' : '',
    flags & MUTED ? 'is-muted' : '',
    flags & RUN ? 'is-run' : '',
    interactive ? 'op1-ctl' : '',
  ].join(' ')

  const up = (e: PointerEvent<SVGGElement>): void => {
    if (!pointers.current.delete(e.pointerId)) return
    if (pointers.current.size === 0) ctl.button(b.id, false)
  }
  const handlers = interactive
    ? {
        onPointerDown: (e: PointerEvent<SVGGElement>) => {
          if (e.button === 2) {
            // right-click: latch the button down until right-clicked again (mouse chords: tape + ←, stop + ←)
            e.preventDefault()
            ctl.latch(b.id)
            return
          }
          if (e.button !== 0) return
          e.preventDefault()
          e.currentTarget.setPointerCapture?.(e.pointerId)
          const first = pointers.current.size === 0
          pointers.current.add(e.pointerId)
          if (first) ctl.button(b.id, true)
        },
        onPointerUp: up,
        onPointerCancel: up,
        onLostPointerCapture: up,
        onKeyDown: (e: KeyboardEvent<SVGGElement>) => {
          if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
            e.preventDefault()
            ctl.button(b.id, true)
          }
        },
        onKeyUp: (e: KeyboardEvent<SVGGElement>) => {
          if (e.key === 'Enter' || e.key === ' ') ctl.button(b.id, false)
        },
      }
    : {}

  return (
    <g
      className={cls}
      transform={`translate(${r2(cx)} ${r2(cy)})`}
      style={t !== undefined ? ({ '--op1-tc': TRACK_VARS[t] } as CSSProperties) : undefined}
      role={interactive ? 'button' : undefined}
      aria-label={interactive ? b.label || b.id : undefined}
      aria-pressed={interactive ? !!(flags & DOWN) : undefined}
      tabIndex={interactive ? -1 : undefined}
      {...handlers}
    >
      {square ? (
        <rect className="op1-under" x={-BQ} y={-BQ + 1.4} width={BQ * 2} height={BQ * 2} rx={BLANK_KEY.r} />
      ) : (
        <circle className="op1-under" cy={1.4} r={CAP_R} />
      )}
      <g className="op1-press">
        {square ? (
          <rect className="op1-cap" x={-BQ} y={-BQ} width={BQ * 2} height={BQ * 2} rx={BLANK_KEY.r} />
        ) : (
          <circle className="op1-cap" r={CAP_R} />
        )}
        <Glyph name={b.glyph} />
      </g>
      <circle className="op1-led" cy={19.6} r={1.5} />
      {interactive && <rect className="op1-hit" x={-b.w / 2} y={-b.h / 2} width={b.w} height={b.h} />}
    </g>
  )
})

// ---------------------------------------------------------------- keys

const Key = memo(function Key({ k, ctl, interactive }: ControlProps & { k: KeyGeom }): ReactElement {
  const vel = useDevice((s) => s.keys[k.index] ?? 0)
  const down = vel > 0
  const cls = [
    'op1-key',
    k.black ? 'op1-key-b' : 'op1-key-w',
    down ? 'is-down' : '',
    interactive ? 'op1-ctl op1-touch' : '',
  ].join(' ')
  const style = down ? ({ '--op1-vel': (0.55 + 0.45 * Math.min(1, vel / 127)).toFixed(2) } as CSSProperties) : undefined

  const handlers = interactive
    ? {
        onPointerDown: (e: PointerEvent<SVGGElement>) => {
          if (e.button !== 0) return
          e.preventDefault()
          // touch pointers are captured implicitly: release so sliding across keys glides
          const el = e.currentTarget
          if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId)
          ctl.keyPress(k.index, e.pointerId)
        },
        onPointerEnter: (e: PointerEvent<SVGGElement>) => {
          if (e.buttons & 1 && ctl.gliding(e.pointerId)) ctl.keyPress(k.index, e.pointerId)
        },
        onPointerLeave: (e: PointerEvent<SVGGElement>) => ctl.keyLeave(k.index, e.pointerId),
      }
    : {}
  const label = interactive ? `key ${keyNoteName(k.index)}` : undefined

  if (k.black) {
    return (
      <g
        className={cls}
        transform={`translate(${k.cx} ${k.cy})`}
        style={style}
        role={interactive ? 'button' : undefined}
        aria-label={label}
        {...handlers}
      >
        <circle className="op1-under" cy={1.4} r={BLACK_BTN_R} />
        <g className="op1-press">
          <circle className="op1-bbtn" r={BLACK_BTN_R} />
          <circle className="op1-disc" r={BLACK_DISC_R} />
        </g>
        {interactive && <circle className="op1-hit" r={BLACK_BTN_R + 3} />}
      </g>
    )
  }
  const w = k.w - WHITE_INSET * 2
  const h = k.h - WHITE_INSET * 2
  return (
    <g
      className={cls}
      transform={`translate(${k.x} ${k.y})`}
      style={style}
      role={interactive ? 'button' : undefined}
      aria-label={label}
      {...handlers}
    >
      <rect className="op1-under" x={WHITE_INSET} y={WHITE_INSET + 1.6} width={w} height={h} rx={w / 2} />
      <g className="op1-press">
        <rect className="op1-wkey" x={WHITE_INSET} y={WHITE_INSET} width={w} height={h} rx={w / 2} />
      </g>
      {interactive && <rect className="op1-hit" x={0} y={0} width={k.w} height={k.h} />}
    </g>
  )
})

// ---------------------------------------------------------------- encoders

const SWEEP_DEG = 270
const START_DEG = -135

// the wheel belongs to the page. a knob only takes it over its own face (not the wider drag hit area),
// once the pointer has rested there briefly, it was grabbed or it has focus, and never while a page
// scroll is still gliding past under a resting pointer.
/** wheel zone radius in svg units: the knurled shaft plus a hair */
const WHEEL_R = ENC_SHAFT_R + 3
/** pointer must rest on a knob this long before the wheel turns it */
const WHEEL_DWELL_MS = 300
/** wheel events closer together than this belong to one gesture */
const WHEEL_GESTURE_MS = 350
/** px a pointer must travel on a knob before a drag turns it (a click is a tap) */
const TURN_SLOP_PX = 3

let pageWheelAt = -Infinity
let wheelWatchers = 0
// runs after the knobs (bubble, on window): anything not taken by a knob scrolled the page
const notePageWheel = (e: WheelEvent): void => {
  if (!e.defaultPrevented) pageWheelAt = performance.now()
}
function watchPageWheel(): () => void {
  if (wheelWatchers++ === 0) window.addEventListener('wheel', notePageWheel, { passive: true })
  return () => {
    if (--wheelWatchers === 0) window.removeEventListener('wheel', notePageWheel)
  }
}

const Knob = memo(function Knob({ g, ctl, interactive }: ControlProps & { g: EncoderGeom }): ReactElement {
  const value = useDevice((s) => s.encoders[g.color] ?? 0.5)
  const sweep = useDeviceAnim((s) => s.sweep[g.color] ?? 0.12)
  const ref = useRef<SVGGElement>(null)
  const wheelRef = useRef<SVGCircleElement>(null)
  const drag = useRef<{ id: number; rot: RotaryDrag; x: number; y: number; moving: boolean } | null>(null)
  const liveValue = useRef(value)
  /** when the pointer came to rest on this knob, 0 = not over it */
  const restAt = useRef(0)
  useLayoutEffect(() => {
    if (!drag.current) liveValue.current = value
  }, [value])

  // the caps carry no pointer (te's knobs are plain): it shows while the knob turns, then fades out
  const lastValue = useRef(value)
  useEffect(() => {
    const el = ref.current
    if (!el || value === lastValue.current) return
    lastValue.current = value
    el.classList.add('is-turning')
    const t = window.setTimeout(() => el.classList.remove('is-turning'), 900)
    return () => window.clearTimeout(t)
  }, [value])

  // wheel: non-passive, but scoped to the knob face and only preventDefault when the knob takes it
  useEffect(() => {
    const el = ref.current
    const face = wheelRef.current
    if (!el || !face || !interactive) return
    const unwatch = watchPageWheel()
    const onWheel = (e: WheelEvent): void => {
      if (e.ctrlKey || !e.cancelable) return // pinch / ctrl-zoom stays with the browser; never turn while the page scrolls
      const now = performance.now()
      if (now - pageWheelAt < WHEEL_GESTURE_MS) return // a page scroll is passing over the device
      const held = drag.current !== null || document.activeElement === el
      if (!held && (restAt.current === 0 || now - restAt.current < WHEEL_DWELL_MS)) return
      e.preventDefault()
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
      const next = clamp01(liveValue.current - d * unit * (e.altKey ? 0.00025 : 0.0015))
      liveValue.current = next
      ctl.encoder(g.color, next, true)
    }
    face.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      face.removeEventListener('wheel', onWheel)
      unwatch()
    }
  }, [interactive, ctl, g.color])

  const end = (e: PointerEvent<SVGGElement>): void => {
    if (drag.current?.id !== e.pointerId) return
    drag.current = null
    // a grab without a turn is an encoder tap (input.ts)
    ctl.encoderUp(g.color)
  }
  const handlers = interactive
    ? {
        onPointerEnter: () => {
          restAt.current = performance.now()
        },
        onPointerLeave: () => {
          restAt.current = 0
        },
        onPointerDown: (e: PointerEvent<SVGGElement>) => {
          if (e.button !== 0) return
          e.preventDefault()
          e.currentTarget.setPointerCapture?.(e.pointerId)
          // logic-style circular drag: the knob follows the pointer's angle around its centre (ui/rotary.ts)
          const { cx, cy } = centerOf(e.currentTarget)
          drag.current = {
            id: e.pointerId,
            rot: startRotaryDrag({ cx, cy, x: e.clientX, y: e.clientY, value: liveValue.current }),
            x: e.clientX,
            y: e.clientY,
            moving: false,
          }
          ctl.encoderDown(g.color)
          restAt.current = performance.now() - WHEEL_DWELL_MS // grabbed: the wheel is ours right away
        },
        onPointerMove: (e: PointerEvent<SVGGElement>) => {
          if (restAt.current === 0) restAt.current = performance.now() // enter can be missed after a scroll
          const d = drag.current
          if (!d || d.id !== e.pointerId) return
          // a click stays a tap: the knob turns once the pointer has travelled a little
          if (!d.moving && Math.hypot(e.clientX - d.x, e.clientY - d.y) < TURN_SLOP_PX) return
          d.moving = true
          // alt = 5× finer (shift is the device's shift)
          const next = clamp01(d.rot.move(e.clientX, e.clientY, e.altKey))
          if (next === liveValue.current) return
          liveValue.current = next
          ctl.encoder(g.color, next, true)
        },
        onPointerUp: end,
        onPointerCancel: end,
        onLostPointerCapture: end,
        onKeyDown: (e: KeyboardEvent<SVGGElement>) => {
          const fine = e.altKey ? 1 / 256 : 1 / 64
          const step: Record<string, number> = {
            ArrowUp: fine,
            ArrowRight: fine,
            ArrowDown: -fine,
            ArrowLeft: -fine,
            PageUp: 0.1,
            PageDown: -0.1,
          }
          let next: number
          if (e.key in step) next = liveValue.current + step[e.key]
          else if (e.key === 'Home') next = 0
          else if (e.key === 'End') next = 1
          else return
          e.preventDefault()
          liveValue.current = clamp01(next)
          ctl.encoder(g.color, liveValue.current, false)
        },
      }
    : {}

  const deg = START_DEG + clamp01(value) * SWEEP_DEG
  return (
    <g
      ref={ref}
      className={'op1-enc op1-enc-' + g.color + (interactive ? ' op1-ctl op1-touch' : '')}
      transform={`translate(${g.cx} ${g.cy})`}
      role={interactive ? 'slider' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? `${ENCODER_LABEL[g.color]} encoder` : undefined}
      aria-valuemin={interactive ? 0 : undefined}
      aria-valuemax={interactive ? 100 : undefined}
      aria-valuenow={interactive ? Math.round(clamp01(value) * 100) : undefined}
      {...handlers}
    >
      {interactive && <circle className="op1-hit" r={g.r} />}
      <circle className="op1-enc-glow op1-enc-glow-3" r={ENC_CAP_R + 9} />
      <circle className="op1-enc-glow op1-enc-glow-2" r={ENC_CAP_R + 5.5} />
      <circle className="op1-under" cy={1.8} r={ENC_SHAFT_R} />
      <g
        className="op1-enc-rot"
        style={{ transform: `rotate(${deg.toFixed(2)}deg)`, transitionDuration: `${Math.max(0, sweep).toFixed(3)}s` }}
      >
        <circle className="op1-shaft" r={ENC_SHAFT_R} />
        <path className="op1-knurl op1-enc-knurl" d={KNURL_D} />
        <circle className="op1-enc-cap" r={ENC_CAP_R} />
        <path className="op1-enc-ptr" d={`M0 ${-ENC_CAP_R + 2.2}V${-ENC_CAP_R + 6.6}`} />
      </g>
      {/* on top: the only element that listens to the wheel */}
      {interactive && <circle ref={wheelRef} className="op1-hit op1-wheel" r={WHEEL_R} />}
    </g>
  )
})

// ---------------------------------------------------------------- meters (speaker pulse + vu leds)

const Meters = memo(function Meters({ rootRef }: { rootRef: { current: HTMLDivElement | null } }): ReactElement {
  const rings = useRef<(SVGPathElement | null)[]>([])
  const segs = useRef<(SVGRectElement | null)[]>([])

  useEffect(() => {
    const root = rootRef.current
    let raf = 0
    let visible = true
    let level = 0
    let peak = 0
    let peakAt = 0
    const HIST = 64
    const hist = new Float32Array(HIST)
    let head = 0
    const ringOp = new Float32Array(rings.current.length).fill(-1)
    const segOp = new Float32Array(segs.current.length).fill(-1)
    const reduced =
      typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const read = (t: number): number => {
      let a = 0
      try {
        const lv = audio?.getLevels?.()
        if (lv) for (const x of lv) if (Number.isFinite(x) && x > a) a = x
      } catch {
        a = 0
      }
      // rms reads low: lift it perceptually, then let note hits carry when there is no preview audio
      return Math.min(1, Math.max(Math.sqrt(a) * 1.15, syntheticLevel(t)))
    }

    const frame = (t: number): void => {
      raf = 0
      const target = read(t)
      level += (target - level) * (target > level ? 0.55 : 0.12)
      if (level < 0.002) level = 0
      head = (head + 1) % HIST
      hist[head] = level

      // speaker: square rings light up from the centre outwards, a few frames apart
      for (let k = 0; k < rings.current.length; k++) {
        const el = rings.current[k]
        if (!el) continue
        const v = reduced ? level : hist[(head - k * 3 + HIST * 4) % HIST]
        const op = Math.round(Math.min(1, Math.max(0, v * 1.35 - k * 0.05)) * 40) / 40
        if (op !== ringOp[k]) {
          ringOp[k] = op
          el.style.opacity = String(op)
        }
      }

      // vu: lit from the bottom, with a short peak hold
      const n = segs.current.length
      const ovr = ledOverride(n) // B17: hold help = the battery level on the leds [M p.5]
      const lit = (ovr ?? level) * n
      if (ovr === null && (lit >= peak || t - peakAt > 700)) {
        peak = lit
        peakAt = t
      }
      for (let i = 0; i < n; i++) {
        const el = segs.current[i]
        if (!el) continue
        const on = i < Math.floor(lit) ? 1 : i < lit ? lit - i : 0
        const hold = ovr === null && Math.floor(peak) === i && peak > 0.5 ? 0.85 : 0
        const op = Math.round(Math.max(on, hold) * 20) / 20
        if (op !== segOp[i]) {
          segOp[i] = op
          el.style.opacity = String(op)
        }
      }
      schedule()
    }
    const schedule = (): void => {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame)
    }
    const stop = (): void => {
      if (raf) cancelAnimationFrame(raf)
      raf = 0
    }

    const io =
      root && typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(([entry]) => {
            visible = entry?.isIntersecting ?? true
            if (visible) schedule()
            else stop()
          })
        : null
    if (root) io?.observe(root)
    const onVis = (): void => (document.hidden ? stop() : schedule())
    document.addEventListener('visibilitychange', onVis)
    schedule()
    return () => {
      stop()
      io?.disconnect()
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [rootRef])

  return (
    <g className="op1-meters" aria-hidden>
      {SPEAKER_RINGS.map((d, k) => (
        <path
          key={k}
          ref={(el) => {
            rings.current[k] = el
          }}
          className="op1-lit"
          d={d}
        />
      ))}
      {Array.from({ length: VU.segments }, (_, i) => (
        <rect
          key={i}
          ref={(el) => {
            segs.current[i] = el
          }}
          className="op1-vu-seg"
          x={r2(VU.x - VU_LED_W / 2)}
          y={r2(VU.y2 - (i + 1) * VU_SEG_H + 0.55)}
          width={VU_LED_W}
          height={r2(VU_SEG_H - 1.05)}
          rx={0.3}
        />
      ))}
    </g>
  )
})

// ---------------------------------------------------------------- guide overlays

function Highlights({ ids }: { ids: ButtonId[] }): ReactElement {
  return (
    <g className="op1-hls" aria-hidden>
      {ids.map((id) => {
        const b = BUTTON_BY_ID[id]
        if (!b) return null
        const { cx, cy } = center(b)
        return b.glyph === 'blank' ? (
          <rect
            key={id}
            className="op1-hl"
            x={cx - BQ - 3.5}
            y={cy - BQ - 3.5}
            width={BQ * 2 + 7}
            height={BQ * 2 + 7}
            rx={BLANK_KEY.r + 3.5}
          />
        ) : (
          <circle key={id} className="op1-hl" cx={cx} cy={cy} r={CAP_R + 3.5} />
        )
      })}
    </g>
  )
}

/** the printed guide's labels: lowercase words, a straight hairline leader, a small dot on the part */
const LINE_H = CALLOUT_R * 1.2

function sideOf(c: Callout): NonNullable<Callout['side']> {
  if (c.side) return c.side
  if (Math.abs(c.ax - c.lx) > Math.abs(c.ay - c.ly)) return c.lx < c.ax ? 'left' : 'right'
  return c.ly < c.ay ? 'top' : 'bottom'
}

function CalloutLabel({ c }: { c: Callout }): ReactElement {
  const side = sideOf(c)
  const lines = c.label.split('\n')
  const gap = 3.2
  let x = c.lx
  let y0: number
  let anchor: 'middle' | 'end' | 'start' = 'middle'
  if (side === 'top') y0 = c.ly - gap - (lines.length - 1) * LINE_H
  else if (side === 'bottom') y0 = c.ly + gap + CALLOUT_R * 0.74
  else {
    anchor = side === 'left' ? 'end' : 'start'
    x = side === 'left' ? c.lx - gap : c.lx + gap
    y0 = c.ly + CALLOUT_R * 0.36 - ((lines.length - 1) * LINE_H) / 2
  }
  return (
    <text className="op1-co-t" x={x} y={r2(y0)} textAnchor={anchor}>
      {lines.map((l, i) => (
        <tspan key={i} x={x} y={r2(y0 + i * LINE_H)}>
          {l}
        </tspan>
      ))}
    </text>
  )
}

const Callouts = memo(function Callouts(): ReactElement {
  return (
    <g className="op1-callouts" aria-hidden>
      {CALLOUTS.map((c) => (
        <g key={c.n}>
          {c.span ? (
            <>
              <path
                className="op1-co-line"
                d={`M${c.lx} ${c.ly}V${c.ay}M${c.span[0]} ${c.ay}H${c.span[1]}${(c.drops ?? c.span).map((x) => `M${x} ${c.ay}V${ENC_TOP}`).join('')}`}
              />
              {(c.drops ?? c.span).map((x) => (
                <circle key={x} className="op1-co-dot" cx={x} cy={ENC_TOP} r={1.6} />
              ))}
            </>
          ) : (
            <>
              <path className="op1-co-line" d={`M${r2(c.lx)} ${r2(c.ly)}L${r2(c.ax)} ${r2(c.ay)}`} />
              <circle className="op1-co-dot" cx={c.ax} cy={c.ay} r={1.6} />
            </>
          )}
          <CalloutLabel c={c} />
        </g>
      ))}
    </g>
  )
})
/** where an encoder group's drops land: the top of the recess ring */
const ENC_TOP = r2(ENCODER_GEOMS[0].cy - ENC_RING_R)

// ---------------------------------------------------------------- component

/** hairline weight: te draws 0.5 units; never thinner than half a css pixel on small screens */
const STROKE_UNITS = 0.5
const STROKE_MIN_PX = 0.5

export function OP1Field(props: OP1FieldProps): ReactElement {
  const { className, variant = 'line', showScreen = false, interactive = false, highlight, callouts = false } = props
  const rootRef = useRef<HTMLDivElement>(null)
  const propsRef = useRef(props)
  useLayoutEffect(() => {
    propsRef.current = props
  })
  const ctl = useController(propsRef)
  const focus = useDevice((s) => s.focus)
  const keyTrack = useDeviceAnim((s) => s.keyTrack)
  const ids = gradIds(useId())

  // a playable device on the page: the computer's Shift is its shift, a click on it hands it the keyboard
  useEffect(() => {
    const el = rootRef.current
    if (!interactive || !el) return
    return registerSurface(el)
  }, [interactive])

  // a pointer that leaves the svg mid-press must still release its key
  useEffect(() => {
    if (!interactive) return
    const up = (e: globalThis.PointerEvent): void => ctl.keyRelease(e.pointerId)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    const blur = (): void => ctl.releaseAll()
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      window.removeEventListener('blur', blur)
      ctl.releaseAll()
    }
  }, [interactive, ctl])

  const vb = callouts ? CALLOUT_VIEWBOX : { x: 0, y: 0, w: VIEWBOX.w, h: VIEWBOX.h }

  // strokes are non-scaling (crisp at any zoom), so their css width follows the drawing's rendered size
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const apply = (width: number): void => {
      if (width <= 0) return
      const px = Math.max(STROKE_MIN_PX, (STROKE_UNITS * width) / vb.w)
      root.style.setProperty('--op1-sw', `${px.toFixed(3)}px`)
      root.style.setProperty('--op1-u', `${(width / vb.w).toFixed(4)}px`)
    }
    apply(root.getBoundingClientRect().width)
    if (typeof ResizeObserver !== 'function') return
    const ro = new ResizeObserver(([entry]) => apply(entry?.contentRect.width ?? 0))
    ro.observe(root)
    return () => ro.disconnect()
  }, [vb.w])

  const pct = (v: number): string => `${r2(v * 100)}%`
  const screenStyle: CSSProperties = {
    left: pct((SCREEN.x - vb.x) / vb.w),
    top: pct((SCREEN.y - vb.y) / vb.h),
    width: pct(SCREEN.w / vb.w),
    height: pct(SCREEN.h / vb.h),
  }
  const rootStyle = {
    '--op1-accent': TRACK_VARS[focus] ?? TRACK_VARS[0],
    '--op1-keyc': TRACK_VARS[keyTrack] ?? TRACK_VARS[0],
    '--op1-g-alu': `url(#${ids.alu})`,
    '--op1-g-cap': `url(#${ids.cap})`,
    '--op1-g-shaft': `url(#${ids.shaft})`,
    '--op1-g-key': `url(#${ids.key})`,
    '--op1-g-black': `url(#${ids.black})`,
  } as CSSProperties

  const cls = [
    'op1',
    'op1-' + variant,
    interactive ? 'is-interactive' : '',
    callouts ? 'has-callouts' : '',
    className ?? '',
  ].join(' ')

  return (
    <div ref={rootRef} className={cls} style={rootStyle}>
      <svg
        className="op1-svg"
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        style={{ aspectRatio: `${vb.w} / ${vb.h}` }}
        role={interactive ? 'group' : 'img'}
        aria-label="OP–1 field"
        onContextMenu={interactive ? (e) => e.preventDefault() : undefined}
      >
        {variant === 'solid' && <Gradients ids={ids} />}
        <Face />
        <Meters rootRef={rootRef} />
        {BUTTONS.map((b) => (
          <ButtonCap key={b.id} b={b} ctl={ctl} interactive={interactive} />
        ))}
        {ENCODER_GEOMS.map((g) => (
          <Knob key={g.color} g={g} ctl={ctl} interactive={interactive} />
        ))}
        {KEYS.map((k) => (
          <Key key={k.index} k={k} ctl={ctl} interactive={interactive} />
        ))}
        {interactive && <PowerHit />}
        {highlight && highlight.length > 0 && <Highlights ids={highlight} />}
        {callouts && <Callouts />}
      </svg>
      {showScreen && (
        <div className="op1-screen" style={screenStyle}>
          <OP1Screen />
        </div>
      )}
    </div>
  )
}
