// nitro instruments, measured off the guide (p. 26, 10 px/pt): the LOWS / HIGHS gauges in the windshield corners
// with their maroon glows, the FREQ FOLLOW cluster (L gauge · ladder · H gauge in an open stadium bezel) and the
// 2×4 lamp grid.
import { drawText } from '../../../device/screens/type'
import { clamp01, FX_PAL, TAU } from '../../ui'

const D2R = Math.PI / 180
const TICK = FX_PAL.value // #999c9a
const BLUE = FX_PAL.blue // #3d5978
const RED = FX_PAL.red // #dc3c2a
const DIM = FX_PAL.slate // #11181b

/** the dark-maroon glow that bleeds in from a screen edge behind each big gauge (a half ellipse 33.95 × 35.3) */
export function edgeGlow(g: CanvasRenderingContext2D, side: 'left' | 'right'): void {
  const x = side === 'left' ? 10.2 : 309.5
  g.fillStyle = '#1e0f0c'
  g.beginPath()
  g.ellipse(
    x,
    side === 'left' ? 47.5 : 47.8,
    33.95,
    35.3,
    0,
    side === 'left' ? -Math.PI / 2 : Math.PI / 2,
    side === 'left' ? Math.PI / 2 : (3 * Math.PI) / 2,
  )
  g.fill()
}

// big gauge: 19 tick places 5.144° apart about (cx, 79.05), outer radius 31.8 — ±2,4,6 long (to 27.2), the odd ones
// and ±8 short (to 28.8), the end stops longest (to 24.3), a centre tick under the 12 o'clock mark; two marks from
// r 14.4 to 34.2: the guide's tall blue bar (1.15) and red needle (1.2)
const GY = 79.05
const GR = 31.8
const GSTEP = 5.144
const GSPAN = 9 * GSTEP

/** gauge angle (radians, canvas) of a 0..1 value */
const gAngle = (v: number): number => (-90 + (clamp01(v) * 2 - 1) * GSPAN) * D2R

function mark(g: CanvasRenderingContext2D, cx: number, v: number, color: string, w: number): void {
  const a = gAngle(v)
  g.strokeStyle = color
  g.lineWidth = w
  g.beginPath()
  g.moveTo(cx + Math.cos(a) * 14.4, GY + Math.sin(a) * 14.4)
  g.lineTo(cx + Math.cos(a) * 34.2, GY + Math.sin(a) * 34.2)
  g.stroke()
}

export interface BigGauge {
  cx: number
  label: string
  labelColor: string
  /** 'left' = LOWS (label flush left at 22.4), 'right' = HIGHS (flush right at 297.8) */
  side: 'left' | 'right'
  /** the blue bar and the red needle, 0..1 across the arc */
  blue: number
  red: number
  /** which mark sits on top (the encoder's own) */
  top: 'blue' | 'red'
}

export function bigGauge(g: CanvasRenderingContext2D, o: BigGauge): void {
  const { cx } = o
  g.save()
  g.lineCap = 'butt'
  g.strokeStyle = TICK
  g.lineWidth = 1
  g.beginPath()
  for (let i = -9; i <= 9; i++) {
    const a = (-90 + i * GSTEP) * D2R
    const k = Math.abs(i)
    const r0 = k === 9 ? 24.8 : k === 0 ? 26.6 : k % 2 === 0 && k < 8 ? 27.2 : 28.8
    g.moveTo(cx + Math.cos(a) * r0, GY + Math.sin(a) * r0)
    g.lineTo(cx + Math.cos(a) * GR, GY + Math.sin(a) * GR)
  }
  g.stroke()
  if (o.top === 'blue') {
    mark(g, cx, o.red, RED, 1.2)
    mark(g, cx, o.blue, BLUE, 1.15)
  } else {
    mark(g, cx, o.blue, BLUE, 1.15)
    mark(g, cx, o.red, RED, 1.2)
  }
  g.restore()
  // the guide's corner words: caps 10.5 tall, ink 27.6 … 38.1
  if (o.side === 'left') drawText(g, o.label, 22.4, 27.6, 10.55, o.labelColor, { lw: 0.95 })
  else drawText(g, o.label, 297.8, 27.7, 10.4, o.labelColor, { align: 'right', lw: 0.95, track: 0.37 })
}

// ---------------------------------------------------------------- FREQ FOLLOW cluster

/** 225° mini gauge: 16 ticks every 15° from 7:30 round to 3 o'clock (r 12.3–15.3), needle r 5.6–16.4 */
function miniGauge(g: CanvasRenderingContext2D, cx: number, v: number, color: string): void {
  const cy = 119.1
  g.save()
  g.lineCap = 'butt'
  g.strokeStyle = '#4f585c'
  g.lineWidth = 0.95
  g.beginPath()
  for (let i = 0; i < 16; i++) {
    const a = (135 + i * 15) * D2R
    g.moveTo(cx + Math.cos(a) * 12.3, cy + Math.sin(a) * 12.3)
    g.lineTo(cx + Math.cos(a) * 15.3, cy + Math.sin(a) * 15.3)
  }
  g.stroke()
  const a = (135 + 225 * clamp01(v)) * D2R
  g.strokeStyle = color
  g.lineWidth = 1.05
  g.beginPath()
  g.moveTo(cx + Math.cos(a) * 5.6, cy + Math.sin(a) * 5.6)
  g.lineTo(cx + Math.cos(a) * 16.4, cy + Math.sin(a) * 16.4)
  g.stroke()
  g.restore()
}

export interface FollowState {
  /** L / H needles 0..1 round their 225° dials */
  l: number
  h: number
  /** ladder: lit bars from the bottom, 0..10 */
  bars: number
  /** the lamp dot beside each dial */
  lLit: boolean
  hLit: boolean
}

export function followCluster(g: CanvasRenderingContext2D, f: FollowState): void {
  // the bezel: a stadium whose round ends are cut flat at y 134.7 by its bottom run
  g.save()
  g.strokeStyle = DIM
  g.lineWidth = 1.3
  g.lineJoin = 'round'
  g.beginPath()
  g.arc(31.2, 119.2, 19.6, 127.7 * D2R, 270 * D2R)
  g.lineTo(73.0, 99.6)
  g.arc(73.0, 119.2, 19.6, -90 * D2R, 52.3 * D2R)
  g.closePath()
  g.stroke()
  g.restore()
  miniGauge(g, 30.1, f.l, BLUE)
  miniGauge(g, 73.4, f.h, RED)
  drawText(g, 'L', 30.65, 125.4, 3.7, BLUE, { align: 'center', lw: 0.8 })
  drawText(g, 'H', 74.3, 125.4, 3.7, RED, { align: 'center', lw: 0.85 })
  g.fillStyle = f.lLit ? RED : '#251a1f'
  g.beginPath()
  g.arc(43.75, 123.5, 1.45, 0, TAU)
  g.fill()
  g.fillStyle = f.hLit ? RED : '#251a1f'
  g.beginPath()
  g.arc(86.45, 123.5, 1.45, 0, TAU)
  g.fill()
  // ten bars, 6.1 × 1.25 on a 3.125 pitch, lit red from the bottom
  const lit = Math.max(0, Math.min(10, Math.round(f.bars)))
  for (let k = 0; k < 10; k++) {
    g.fillStyle = 9 - k < lit ? RED : TICK
    g.fillRect(49.1, 102.9 + 3.125 * k - 0.625, 6.1, 1.25)
  }
  // the caption, printed nearly black: caps 7.5 tall spread over x 18.9 … 85.8
  drawText(g, 'FREQ FOLLOW', 52.35, 137.25, 7.5, DIM, { align: 'center', track: 0.3, lw: 0.95 })
}

/** 2×4 indicator lamps (5.35 × 5.45 on 6.41 / 6.75 pitches); each entry is a fill or null for unlit */
export function lampGrid(g: CanvasRenderingContext2D, lamps: (string | null)[]): void {
  for (let i = 0; i < 8; i++) {
    g.fillStyle = lamps[i] ?? DIM
    g.fillRect(98.03 + (i % 2) * 6.41, 113.51 + Math.floor(i / 2) * 6.75, 5.35, 5.45)
  }
}
