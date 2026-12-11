// grid screen, drawn after the 1.7.0 guide (p. 25): the slate floor raster and maroon back wall, the long low blue
// slab (x size), the taller ochre box (y size) with its dot and arrow out along the wall, the small light cube where
// the signal enters, the red output dot with its arrow towards the viewer, the z bar. left side swapped like the
// field: y (ochre) top-left, x (blue) bottom-left. 12-bar mix ladder.
// motion as filmed on the device (docs/research/anim-effects.md §0, §3): everything jumps with the encoder detent
// (no easing); a turned value lights white, holds 0.6 s after the last detent and fades back over 0.3 s; the old
// digits linger one frame, and so do the old slab and box when x or y step (C 1:59.5–2:01, 8:00.0–8:00.1). an audio
// onset lights one cell of the slab's front face (the read head, C 7:55–8:01.6): it holds 1.3 s, fades over 0.2 s.
// the z bar stands on its bottom dot and grows with feedback (C: 17 px at 42 → 34 px at 99, the z letter riding up
// at a quarter of the top's travel). wall and labels never move; idle is still.
import type { FxDef, FxScreenState } from '../../types'
import {
  clamp01,
  fxCornerLadder,
  fxDigits,
  fxLabel,
  fxTextWidth,
  FX_GRID,
  FX_LABEL_SIZE,
  FX_PAL,
  mix,
  two,
} from '../../ui'
import { drawText } from '../../../device/screens/type'
import { arrow3, box, C, dot, FLOOR, line, PEN, px, py, room, type RoomCache } from './room'

/** fxLabel size for the axis letters' 10.7 caps */
const AXIS = 10.7 / 0.7

/** a turned value: white for HOLD after the last detent, then back to gray over FADE (filmed: 0.6 s, 0.3 s) */
const HOLD = 0.6
const FADE = 0.3
/** the old digits stay one camera frame */
const GHOST = 1 / 30
/** read head: hold, fade (filmed: 1.2–1.4 s hold, 0.2 s fade); the lit cell is one floor cell long */
const DOT_HOLD = 1.3
const DOT_FADE = 0.2

interface Readout {
  shown: string
  prev: string
  changedAt: number
  /** seconds since the last change of the value (drives the white hold) */
  lastMove: number
}

interface GridMem {
  room?: RoomCache
  r: Readout[]
  last: number[]
  /** onset detector: fast + slow envelope followers */
  fast: number
  slow: number
  onsetAt: number
  /** read head: spawn time (−∞ = none) and position along the slab 0..1 */
  headAt: number
  headPos: number
  /** the slab / box as last drawn, the one before, and when they changed (one-frame ghost) */
  shape: number[]
  prevShape: number[]
  shapeAt: number
}

function memOf(s: FxScreenState): GridMem {
  let m = s.mem.grid as GridMem | undefined
  if (!m) {
    const r = s.params.map((v) => ({ shown: two(v), prev: '', changedAt: -1e9, lastMove: -1e9 }))
    m = {
      r,
      last: [...s.params],
      fast: 0,
      slow: 0,
      onsetAt: -1e9,
      headAt: -1e9,
      headPos: 0,
      shape: [],
      prevShape: [],
      shapeAt: -1e9,
    }
    s.mem.grid = m
  }
  return m
}

/** slab footprint for x size: v length 2 … the full wall (12 from x ≈ 0.48, the guide's 5.47 × 12), u width 2.4 … the
 *  whole floor at 99 (filmed, C 8:00.4) */
export const slabU = (x: number): number => 2.4 + 9.55 * Math.pow(clamp01(x), 1.546)
export const slabV = (x: number): number => Math.min(FLOOR, 2 + 20.8 * clamp01(x))
/** the guide's slab stands 18.3–18.8 px tall: from a hair under the floor (h −0.15) to h 2.3 */
const SLAB_H = 2.3
const SLAB_B = -0.15
/** the ochre box's floor edges sit a hair under the floor too */
const BOX_B = -0.07

/** the input cell at the slab's back-left corner (the guide's: 1.14 × 1.55 × 1.64) */
const CUBE = { u0: 0.31, u1: 1.45, v0: -0.18, v1: 1.37, h: 1.64 } as const

/** the slab: every edge, except its floor edge along the wall, which the guide starts behind the input cube */
function drawSlab(g: CanvasRenderingContext2D, uw: number, vl: number): void {
  const b = SLAB_B
  const tp = SLAB_H
  g.save()
  g.strokeStyle = C.slab
  g.lineWidth = PEN.box
  g.lineJoin = 'round'
  g.lineCap = 'round'
  g.beginPath()
  line(g, 0, 0, tp, uw, 0, tp)
  line(g, uw, 0, tp, uw, vl, tp)
  line(g, uw, vl, tp, 0, vl, tp)
  line(g, 0, vl, tp, 0, 0, tp)
  line(g, 0, 0, b, uw, 0, b)
  line(g, uw, 0, b, uw, vl, b)
  line(g, uw, vl, b, 0, vl, b)
  for (const [u, v] of [
    [0, 0],
    [uw, 0],
    [uw, vl],
    [0, vl],
  ])
    line(g, u, v, b, u, v, tp)
  g.stroke()
  // the floor edge along the wall starts behind the input cube (the guide begins it at the cube's back corner)
  if (vl > CUBE.v1) {
    g.beginPath()
    line(g, 0, CUBE.v1 + 0.3, b, 0, vl, b)
    g.stroke()
  }
  g.restore()
}

/** the ochre box: its floor edges are dropped where they run inside the slab's footprint (the slab's own edges
 *  show there), and its back-left post starts at the slab's top where the two coincide — as the guide draws it */
function drawBox(g: CanvasRenderingContext2D, yu: number, yv: number, yh: number, uw: number, vl: number): void {
  const b = BOX_B
  g.save()
  g.strokeStyle = C.ochre
  g.lineWidth = PEN.box
  g.lineJoin = 'round'
  g.lineCap = 'round'
  g.beginPath()
  line(g, 0, 0, yh, yu, 0, yh)
  line(g, yu, 0, yh, yu, yv, yh)
  line(g, yu, yv, yh, 0, yv, yh)
  line(g, 0, yv, yh, 0, 0, yh)
  // floor edges: front (u = yu) always; left (v = 0) and right (v = yv) only beyond the slab; back (u = 0) only
  // past the slab's end
  line(g, yu, 0, b, yu, yv, b)
  const u0 = Math.min(uw, yu)
  if (u0 < yu) line(g, u0, 0, b, yu, 0, b)
  const r0 = yv <= vl ? u0 : 0
  if (r0 < yu) line(g, r0, yv, b, yu, yv, b)
  if (yv > vl) line(g, 0, vl, b, 0, yv, b)
  // posts
  line(g, yu, 0, b, yu, 0, yh)
  line(g, yu, yv, b, yu, yv, yh)
  line(g, 0, yv, b, 0, yv, yh)
  const lp = Math.min(yh, SLAB_H)
  if (lp < yh) line(g, 0, 0, lp, 0, 0, yh)
  g.stroke()
  g.restore()
}

/** ochre box for y size (the guide at 48: 7.61 × 6.44 × 4.69; at 0 a small cube in the back-left corner) */
export const boxU = (y: number): number => Math.min(11.5, 1.4 + 12.95 * clamp01(y))
export const boxV = (y: number): number => Math.min(FLOOR, 1 + 11.33 * clamp01(y))
export const boxH = (y: number): number => Math.min(7.6, 0.9 + 7.9 * clamp01(y))

export function drawGrid(def: FxDef, g: CanvasRenderingContext2D, s: FxScreenState): void {
  void def
  const m = memOf(s)
  const [x, y, , mx] = s.params
  const t = s.t

  // encoder ages: a change this frame (or the host's touch, 1 while sweeping, then decaying over 1.5 s)
  for (let i = 0; i < 4; i++) {
    if (Math.abs(s.params[i] - m.last[i]) > 1e-6) m.r[i].lastMove = t
    m.last[i] = s.params[i]
    const tc = s.touched[i]
    if (tc >= 0.999) m.r[i].lastMove = t
    else if (tc > 0) m.r[i].lastMove = Math.max(m.r[i].lastMove, t - (1 - tc) * 1.5)
  }

  room(g, m)

  // x: the long low slab, then y: the ochre box over it
  const uw = slabU(x)
  const vl = slabV(x)
  const yu = boxU(y)
  const yv = boxV(y)
  const yh = boxH(y)
  const shape = [uw, vl, yu, yv, yh]
  if (m.shape.length && shape.some((v, i) => Math.abs(v - m.shape[i]) > 1e-6)) {
    m.prevShape = m.shape
    m.shapeAt = t
  }
  m.shape = shape
  if (t - m.shapeAt < GHOST && m.prevShape.length) {
    // the field's one-frame ghost of the old slab and box while x / y step
    const [pu, pv, pyu, pyv, pyh] = m.prevShape
    g.save()
    g.globalAlpha *= 0.35
    drawSlab(g, pu, pv)
    drawBox(g, pyu, pyv, pyh, pu, pv)
    g.restore()
  }
  drawSlab(g, uw, vl)
  readHead(g, s, m, uw, vl)
  drawBox(g, yu, yv, yh, uw, vl)

  // ochre dot on the box's top right edge, its arrow out along the wall
  const tu = 0.536 * yu
  arrow3(g, tu, yv, tu, yv + 6.33, yh, 0.79, 1.1, C.ochre, PEN.arrow)
  dot(g, px(tu, yv), py(tu, yv, yh), 3.1, C.ochre)

  // the input cell: the small light cube at the slab's back-left corner
  box(g, CUBE.u0, CUBE.u1, CUBE.v0, CUBE.v1, 0, CUBE.h, C.cube, PEN.cube)

  // output tap: red dot on the floor in front of the box, arrow towards the viewer (length by mix)
  const ru = 0.5 * yu
  const rv = Math.min(FLOOR - 0.3, yv * 1.18)
  arrow3(g, ru, rv, ru + 4 + 6.4 * clamp01(mx), rv, 0, 1.1, 0.71, C.red, PEN.arrow)
  dot(g, px(ru, rv), py(ru, rv, 0), 3.1, C.red)

  drawZ(g, s.params[2])
  drawReadouts(g, s, m)
}

/** onset → one cell of the slab's front face lights up where the scan is (x loop position), holds, fades */
function readHead(g: CanvasRenderingContext2D, s: FxScreenState, m: GridMem, uw: number, vl: number): void {
  const pr = s.probe
  const env = pr && typeof pr.inEnv === 'number' ? Math.min(1, pr.inEnv * 2.2) : s.level
  const dt = Math.max(0, Math.min(0.1, s.dt))
  m.fast += (env - m.fast) * (1 - Math.exp(-dt * 40))
  m.slow += (env - m.slow) * (1 - Math.exp(-dt * 2.5))
  const t = s.t
  if (m.fast > 0.08 && m.fast > m.slow * 1.45 + 0.03 && t - m.onsetAt > 0.3) {
    m.onsetAt = t
    m.headAt = t
    let pos: number
    if (pr && typeof pr.head === 'number' && typeof pr.rows === 'number') {
      const p = pr.head * pr.rows
      pos = p - Math.floor(p)
    } else {
      // no live scan: a stable pseudo-random spot per onset
      const k = Math.sin(t * 12.9898) * 43758.5453
      pos = k - Math.floor(k)
    }
    m.headPos = 0.12 + 0.76 * pos
  }
  const age = t - m.headAt
  if (age < 0 || age > DOT_HOLD + DOT_FADE) return
  // the lit cell: one floor cell of the slab's front face, its full height, in the slab's blue lit up
  const a = age < DOT_HOLD ? 1 : 1 - (age - DOT_HOLD) / DOT_FADE
  const cell = Math.min(0.8, vl * 0.5)
  const v0 = Math.max(0, Math.min(vl - cell, m.headPos * vl - cell / 2))
  const v1 = v0 + cell
  g.save()
  g.globalAlpha *= clamp01(a)
  g.fillStyle = C.head
  g.beginPath()
  g.moveTo(px(uw, v0), py(uw, v0, SLAB_B))
  g.lineTo(px(uw, v1), py(uw, v1, SLAB_B))
  g.lineTo(px(uw, v1), py(uw, v1, SLAB_H))
  g.lineTo(px(uw, v0), py(uw, v0, SLAB_H))
  g.closePath()
  g.fill()
  g.restore()
}

/** the z bar: a gray stroke between two dots standing on its bottom dot, as long as the feedback is high (the guide
 *  at 48: dots at 75.2 / 105.3; filmed: outer length ∝ 5.5 + 0.29 · feedback). the z letter beside it rides up a
 *  quarter as far as the top dot */
function drawZ(g: CanvasRenderingContext2D, fb: number): void {
  const bx = 223.95
  const bot = 105.3
  const len = 9.69 + 0.511 * Math.round(clamp01(fb) * 99)
  const top = bot - (len - 4.1)
  g.save()
  g.lineCap = 'butt'
  g.strokeStyle = C.zbar
  g.lineWidth = 0.95
  g.beginPath()
  g.moveTo(bx, top)
  g.lineTo(bx, bot)
  g.stroke()
  g.restore()
  dot(g, bx, top, 2.05, C.zbar)
  dot(g, bx, bot, 2.05, C.zbar)
  // the z letter in the screen face, 11.3 caps beside the bar
  drawText(g, 'z', 235, 84.6 + 0.265 * (top - 75.2), 11.3, FX_PAL.value)
}

/** value colour for a readout: white while turning, held, then faded back (no glow at rest) */
function valueColor(r: Readout, t: number): string {
  const age = t - r.lastMove
  if (age < 0 || age > HOLD + FADE) return FX_PAL.value
  const k = age < HOLD ? 1 : 1 - (age - HOLD) / FADE
  return mix(FX_PAL.value, FX_PAL.white, k)
}

/** a big value with the field's one-frame ghost of the old digits */
function value(
  g: CanvasRenderingContext2D,
  r: Readout,
  v: number,
  t: number,
  x: number,
  y: number,
  align: 'left' | 'right',
): void {
  const sv = two(v)
  if (sv !== r.shown) {
    r.prev = r.shown
    r.shown = sv
    r.changedAt = t
  }
  const col = valueColor(r, t)
  if (r.prev && t - r.changedAt < GHOST) {
    g.save()
    g.globalAlpha *= 0.35
    fxDigits(g, r.prev, x, y, FX_GRID.valueCap, col, align)
    g.restore()
  }
  fxDigits(g, sv, x, y, FX_GRID.valueCap, col, align)
}

function drawReadouts(g: CanvasRenderingContext2D, s: FxScreenState, m: GridMem): void {
  const [x, y, z, mx] = s.params
  const t = s.t
  // swapped left side: y (ochre) on top, x (blue) below. the guide sets the axis letters larger (10.7 caps) with
  // the values 3 px in from them
  fxLabel(g, 'y', 14.7, 25.5, FX_PAL.ochre, AXIS)
  value(g, m.r[1], y, t, 17.7, 29.3, 'left')
  fxLabel(g, 'x', 14.7, 111.4, FX_PAL.blue, AXIS)
  value(g, m.r[0], x, t, 17.7, 117.9, 'left')
  fxLabel(g, 'feedback', FX_GRID.right, FX_GRID.top + FX_GRID.labelCap, FX_PAL.gray, FX_LABEL_SIZE, 'right')
  value(g, m.r[2], z, t, FX_GRID.right, FX_GRID.topValue, 'right')
  fxLabel(g, 'mix', FX_GRID.right, 74.5 + FX_GRID.labelCap, FX_PAL.orange, FX_LABEL_SIZE, 'right')
  fxCornerLadder(g, mx, FX_GRID.right - fxTextWidth('mix', FX_GRID.labelCap) / 2, 12)
}
