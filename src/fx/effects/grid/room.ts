// grid scene primitives: the 2:1 dimetric projection of the guide's room (p. 25), the guide's own fills, wireframe
// boxes, the chevron arrows, dots and the static room (floor raster + back wall) rendered once per screen scale.
import { FX_PAL, TAU } from '../../ui'

// projection after the guide's room: u runs down-right towards the viewer (steep), v up-right along the back wall
// (2:1), h up. origin = the wall's bottom-left corner at (99.7, 108.3). measured off the guide at 8 px/unit: the
// wall's top-left corner sits at (99.9, 49.6), its top-right at (172.5, 11.9), the floor's front corner at
// (149.2, 144.5) and its right corner at (222, 107)
export const K = 6.07
const OX = 99.7
const OY = 108.3
const UX = 4.14
const UY = 3.03
const VY = 3.12
const HK = 7.43
export const px = (u: number, v: number): number => OX + u * UX + v * K
export const py = (u: number, v: number, h: number): number => OY + u * UY - v * VY - h * HK

/** floor depth along v (the back wall's length) */
export const FLOOR = 12
/** wall height, h units (the guide's top edge) */
export const WALL_H = 7.92

// the guide's raster, counted off the page: the floor has 15 cells along v (0.8 each) and 11 along u (1.07 each,
// from u 0.18 to the front edge at 11.95) — square on screen, 5.5 px a side; the wall has the same 15 columns and
// rows every 0.807 h hung from its top edge (6 px tall cells)
const V_CELL = FLOOR / 15
const U_FRONT = 11.95
const U_CELL = 1.07
const U_BACK = U_FRONT - 11 * U_CELL
const H_CELL = 0.807

/** the guide's fills, exactly (sRGB bytes of the page's vectors) */
export const C = {
  floor: FX_PAL.slate,
  wall: FX_PAL.maroon,
  slab: FX_PAL.blueDark,
  ochre: FX_PAL.ochre,
  cube: FX_PAL.value,
  red: FX_PAL.red,
  zbar: FX_PAL.grayLabel,
  /** the read head: the slab's blue lit up (the field shows it as the brightest blue on the screen) */
  head: '#8fb4d2',
}

/** pen widths (logical px), measured perpendicular to the strokes at 8 px/unit */
export const PEN = { box: 1.3, cube: 1.0, wall: 1.0, floor: 0.95, arrow: 1.45 } as const

export function line(
  g: CanvasRenderingContext2D,
  u0: number,
  v0: number,
  h0: number,
  u1: number,
  v1: number,
  h1: number,
): void {
  g.moveTo(px(u0, v0), py(u0, v0, h0))
  g.lineTo(px(u1, v1), py(u1, v1, h1))
}

/** wireframe box, all 12 edges (the field draws hidden edges too) */
export function box(
  g: CanvasRenderingContext2D,
  u0: number,
  u1: number,
  v0: number,
  v1: number,
  h0: number,
  h1: number,
  color: string,
  lw: number,
  alpha = 1,
): void {
  g.save()
  g.globalAlpha *= alpha
  g.strokeStyle = color
  g.lineWidth = lw
  g.lineJoin = 'round'
  g.lineCap = 'round'
  g.beginPath()
  for (const h of [h0, h1]) {
    line(g, u0, v0, h, u1, v0, h)
    line(g, u1, v0, h, u1, v1, h)
    line(g, u1, v1, h, u0, v1, h)
    line(g, u0, v1, h, u0, v0, h)
  }
  line(g, u0, v0, h0, u0, v0, h1)
  line(g, u1, v0, h0, u1, v0, h1)
  line(g, u1, v1, h0, u1, v1, h1)
  line(g, u0, v1, h0, u0, v1, h1)
  g.stroke()
  g.restore()
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

function seg(g: Ctx2D, u0: number, v0: number, h0: number, u1: number, v1: number, h1: number): void {
  g.moveTo(px(u0, v0), py(u0, v0, h0))
  g.lineTo(px(u1, v1), py(u1, v1, h1))
}

/** the static room: floor raster, then the back wall over it */
function roomLines(g: Ctx2D): void {
  g.save()
  g.lineCap = 'butt'
  g.lineWidth = PEN.floor
  g.strokeStyle = C.floor
  g.beginPath()
  for (let i = 0; i <= 15; i++) seg(g, U_BACK, i * V_CELL, 0, U_FRONT, i * V_CELL, 0)
  for (let i = 0; i <= 11; i++) seg(g, U_BACK + i * U_CELL, 0, 0, U_BACK + i * U_CELL, FLOOR, 0)
  g.stroke()
  g.lineWidth = PEN.wall
  g.strokeStyle = C.wall
  g.beginPath()
  for (let i = 0; i <= 15; i++) seg(g, 0, i * V_CELL, 0, 0, i * V_CELL, WALL_H)
  for (let h = WALL_H; h > 0.2; h -= H_CELL) seg(g, 0, 0, h, 0, FLOOR, h)
  seg(g, 0, 0, 0, 0, FLOOR, 0)
  g.stroke()
  g.restore()
}

export interface RoomCache {
  scale: number
  base: OffscreenCanvas | HTMLCanvasElement
}

function bitmap(w: number, h: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

/** the room is ~60 hairlines: render it once per screen scale into a bitmap, then blit */
export function room(g: CanvasRenderingContext2D, mem: { room?: RoomCache }): void {
  const tr = g.getTransform()
  const scale = Math.round(Math.hypot(tr.a, tr.b) * 100) / 100
  if (!mem.room || mem.room.scale !== scale) {
    const b = bitmap(Math.max(1, Math.ceil(320 * scale)), Math.max(1, Math.ceil(160 * scale)))
    const c = b.getContext('2d') as Ctx2D | null
    if (c) {
      c.setTransform(scale, 0, 0, scale, 0, 0)
      roomLines(c)
    }
    mem.room = { scale, base: b }
  }
  g.drawImage(mem.room.base, 0, 0, 320, 160)
}

/** the guide's arrow: a shaft and an open chevron lying in the floor plane. (u, v, h) start → tip, the chevron's
 *  barbs go `back` units back along the shaft's axis and `side` units out along the other floor axis */
export function arrow3(
  g: CanvasRenderingContext2D,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  h: number,
  back: number,
  side: number,
  color: string,
  lw: number,
): void {
  const du = u1 - u0
  const dv = v1 - v0
  const alongU = Math.abs(du) >= Math.abs(dv)
  const s = alongU ? Math.sign(du) : Math.sign(dv)
  const bu = alongU ? u1 - s * back : u1
  const bv = alongU ? v1 : v1 - s * back
  g.save()
  g.strokeStyle = color
  g.lineWidth = lw
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.beginPath()
  g.moveTo(px(u0, v0), py(u0, v0, h))
  g.lineTo(px(u1, v1), py(u1, v1, h))
  const ax = alongU ? 0 : side
  const ay = alongU ? side : 0
  g.moveTo(px(bu + ax, bv + ay), py(bu + ax, bv + ay, h))
  g.lineTo(px(u1, v1), py(u1, v1, h))
  g.lineTo(px(bu - ax, bv - ay), py(bu - ax, bv - ay, h))
  g.stroke()
  g.restore()
}

export function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  g.fillStyle = color
  g.beginPath()
  g.arc(x, y, r, 0, TAU)
  g.fill()
}
