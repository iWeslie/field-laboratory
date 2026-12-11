// shared canvas helpers for the oled screen. everything draws in a 320 × 160 logical space on black.
import type { DeviceVisualState, EncoderColor, EncoderValues, Song } from '../../core/types'
import type { DeviceAnimState } from '../anim'
import type { SongInfo } from './song'

export const W = 320
export const H = 160
/** content stops above the encoder strip */
export const CONTENT_BOTTOM = 146

/** the field oled palette */
export const PAL = {
  blue: '#3a7bff',
  ochre: '#d19a4a',
  gray: '#a8a5a0',
  orange: '#ff5b1f',
  white: '#f4f4f2',
  red: '#ff3b1f',
  green: '#2bd36f',
  dim: '#262626',
  dim2: '#3a3a3a',
  mid: '#6b6b6b',
} as const

export const TRACK_HEX = [PAL.blue, PAL.ochre, PAL.gray, PAL.orange]
export const ENC_HEX: Record<EncoderColor, string> = {
  blue: PAL.blue,
  green: PAL.ochre,
  white: PAL.gray,
  orange: PAL.orange,
}

export const FONT = '"Inter Tight Variable", "Inter Tight", "Helvetica Neue", Helvetica, Arial, sans-serif'

/** everything a view needs for one frame (read once per frame, no react) */
export interface Frame {
  /** seconds */
  t: number
  /** seconds since the previous frame (clamped) */
  dt: number
  /** performance.now() ms */
  now: number
  s: DeviceVisualState
  anim: DeviceAnimState
  /** encoder values following the knob animation */
  enc: EncoderValues
  /** smoothed master level 0..1 */
  level: number
  /** smoothed per-track meters 0..1 */
  levels: Float32Array
  /** 256 master samples -1..1 */
  wave: Float32Array
  /** 64 log bands 0..1 */
  spec: Float32Array
  song: Song | null
  info: SongInfo | null
  /** audible step (float) */
  step: number
  /** per-key hit glow 0..1 (decays) */
  hits: Float32Array
  /** seconds since the last key went down */
  sinceKey: number
  /** knob values 0..1 of the page the screen being painted shows (blue · ochre · gray · orange) */
  pv: Float32Array
  /** 0..1 recency of each of those knobs' last move */
  pt: Float32Array
  /** keys that went down this frame (key index 0..23) + their velocity 0..1; count in `onsets` */
  onsets: number
  onsetKeys: Int8Array
  onsetVel: Float32Array
  /** engine of the focused track (cue overrides, song, or a default) */
  engine: string
}

export const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v)
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const easeOut = (p: number): number => 1 - Math.pow(1 - clamp(p), 3)
export const easeInOut = (p: number): number => {
  const x = clamp(p)
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}
export const TAU = Math.PI * 2

export interface TextOpts {
  size?: number
  color?: string
  align?: CanvasTextAlign
  weight?: number
  baseline?: CanvasTextBaseline
  alpha?: number
}

export function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, o: TextOpts = {}): number {
  ctx.font = `${o.weight ?? 300} ${o.size ?? 9}px ${FONT}`
  ctx.textAlign = o.align ?? 'left'
  ctx.textBaseline = o.baseline ?? 'alphabetic'
  ctx.fillStyle = o.color ?? PAL.white
  const a = ctx.globalAlpha
  if (o.alpha !== undefined) ctx.globalAlpha = a * o.alpha
  ctx.fillText(s, x, y)
  ctx.globalAlpha = a
  return ctx.measureText(s).width
}

export function line(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  w = 1,
): void {
  ctx.strokeStyle = color
  ctx.lineWidth = w
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
}

export function circle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill?: string | null,
  stroke?: string | null,
  w = 1,
): void {
  if (r <= 0) return
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill()
  }
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = w
    ctx.stroke()
  }
}

export function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

/** the small top line most views share: title left, info right */
export function header(
  ctx: CanvasRenderingContext2D,
  left: string,
  right?: string,
  rightColor: string = PAL.gray,
): void {
  text(ctx, left, 10, 15, { size: 10, color: PAL.white })
  if (right) text(ctx, right, W - 10, 15, { size: 9, color: rightColor, align: 'right' })
}

/** polyline through y values spread over [x0, x1] */
export function polyline(
  ctx: CanvasRenderingContext2D,
  ys: ArrayLike<number>,
  x0: number,
  x1: number,
  color: string,
  w = 1,
): void {
  const n = ys.length
  if (n < 2) return
  ctx.strokeStyle = color
  ctx.lineWidth = w
  ctx.lineJoin = 'round'
  ctx.beginPath()
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / (n - 1)
    if (i === 0) ctx.moveTo(x, ys[i])
    else ctx.lineTo(x, ys[i])
  }
  ctx.stroke()
}

/** track label like "T2" */
export function trackLabel(t: number): string {
  return 'T' + (t + 1)
}

/** lowercase display name for an engine / fx id */
export function displayName(id: string | null | undefined, fallback: string): string {
  const s = (id ?? '').trim().toLowerCase()
  if (!s) return fallback
  if (s === 'drwave') return 'dr wave'
  return s
}

/** integrators and scratch kept across frames by one screen instance */
export interface ScreenMemory {
  /** tape reel angle (rad) + smoothed speed */
  reel: number
  reelSpeed: number
  /** free-running phase, faster with level */
  phase: number
  /** slow rotation accumulator (cube, orbits) */
  spin: number
  /** lfo phase 0..1 */
  lfo: number
  /** mixer meter peak hold */
  peaks: Float32Array
  peakAt: Float32Array
  /** per-screen scratch for the views (particles, trails, physics), keyed by view */
  ext: Record<string, unknown>
}

export function createMemory(): ScreenMemory {
  return {
    reel: 0,
    reelSpeed: 0,
    phase: 0,
    spin: 0,
    lfo: 0,
    peaks: new Float32Array(4),
    peakAt: new Float32Array(4),
    ext: {},
  }
}

/** a view's scratch object, created once per screen */
export function scratch<T>(m: ScreenMemory, key: string, init: () => T): T {
  let v = m.ext[key] as T | undefined
  if (v === undefined) {
    v = init()
    m.ext[key] = v
  }
  return v
}
