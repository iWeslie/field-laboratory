// shared drawing kit for effect screens (logical canvas 320×160). follows the field's effect-screen grammar
// (docs/research/fx-a.md §0, research/fx-b.md §0): four corners = four encoders —
//   top-left blue (needle gauge or value) · bottom-left ochre · top-right gray · bottom-right orange ladder.
// labels are thin uppercase in the encoder colour, values are thin monoline numerals 00–99.
import type { FxParams } from '../core/types'
import { drawText, textWidth } from '../device/screens/type'
import type { FxDef, FxScreenState } from './types'

export const FX_W = 320
export const FX_H = 160
/** y below which the host draws the encoder bars */
export const FX_CONTENT_BOTTOM = 146

/** the guide's screen palette: the exact vector fills of the 1.7.0 user guide's effect pages (sRGB, the same set
 *  docs/research/screens.md lists for the device screens). primaries are the encoder colours as the guide prints
 *  them: muted blue, earth ochre, slate gray, brick orange. */
export const FX_PAL = {
  bg: '#0a0b09',
  blue: '#3d5978',
  ochre: '#7e5f3c',
  gray: '#566064',
  orange: '#dc3c2a',
  /** highlight (a touched value glows toward it) */
  white: '#c9cbba',
  // secondary tones from the same pages
  blueDim: '#3d5978',
  blueBright: '#4c7497',
  blueDark: '#283b51',
  ochreDim: '#7e5f3c',
  grayLabel: '#566064',
  value: '#999c9a',
  cream: '#c9cbba',
  red: '#dc3c2a',
  deepRed: '#b9282b',
  maroon: '#271b1f',
  slate: '#11181b',
  tunnel: '#1b2022',
  wall: '#343839',
  violetGray: '#615f6c',
  brownGray: '#554e43',
  teal: '#183f41',
  salmon: '#e57b78',
  plum: '#482b3b',
  navy: '#0c1218',
  tick: '#323838',
} as const

/** encoder colour by index (blue · ochre · gray · orange) */
export const ENC_COLORS = [FX_PAL.blue, FX_PAL.ochre, FX_PAL.gray, FX_PAL.orange] as const

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const TAU = Math.PI * 2

/** 0..1 → "00".."99" */
export function two(v: number): string {
  return String(Math.min(99, Math.max(0, Math.round(clamp01(v) * 99)))).padStart(2, '0')
}

// ---------------------------------------------------------------- text
// every screen letter goes through the one monoline face (src/device/screens/type.ts)

/** uppercase label in an encoder colour: the field's medium-weight geometric capitals. size ≈ a font size (ink cap
 *  height 0.7 × size), y = the ink's base line */
export function fxLabel(
  g: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  color: string,
  size = 10,
  align: CanvasTextAlign = 'left',
): void {
  const cap = size * 0.7
  drawText(g, s, x, y - cap, cap, color, { align })
}

/** thin monoline numerals. (x, y) = ink top (left / right / centre by align), h = ink height px, weight = pen px.
 *  returns the ink width */
export function fxDigits(
  g: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  h: number,
  color: string,
  align: 'left' | 'right' | 'center' = 'left',
  weight?: number,
): number {
  return drawText(g, s, x, y, h, color, { align, lw: weight, figures: true })
}

/** ink width of fxDigits() / fxLabel() text */
export function fxTextWidth(s: string, cap: number, figures = false): number {
  return textWidth(s, cap, { figures })
}

// ---------------------------------------------------------------- widgets

/** the guide's corner grid (logical px, measured off the effect pages pp. 23–28): label caps 7.6 tall with their
 *  ink tops at 14.8 / 87.2, big values 24.1 tall at 29.2 / 101.7, the left column centred on x 37, the right
 *  column flush to x 302.3, ladders ending at 141.6 */
export const FX_GRID = {
  labelCap: 7.6,
  valueCap: 24.1,
  top: 14.8,
  topValue: 29.2,
  bottom: 87.2,
  bottomValue: 101.7,
  left: 37,
  right: 302.3,
  ladderBottom: 141.6,
} as const

/** font-size for fxLabel() that gives the grid's 7.6 label caps */
export const FX_LABEL_SIZE = FX_GRID.labelCap / 0.7

/** vertical ladder of bars lit from the bottom (the orange encoder's usual readout). bar = bar height px
 *  (default 0.42 of the pitch; the corner ladders use the guide's 1.3) */
export function fxLadder(
  g: CanvasRenderingContext2D,
  v: number,
  x: number,
  y: number,
  w: number,
  h: number,
  bars = 10,
  on: string = FX_PAL.red,
  off: string = FX_PAL.value,
  bar?: number,
): void {
  const lit = Math.round(clamp01(v) * bars)
  const pitch = h / bars
  const bh = bar ?? Math.max(1, pitch * 0.42)
  for (let i = 0; i < bars; i++) {
    const by = y + h - (i + 1) * pitch + (pitch - bh) / 2
    g.fillStyle = i < lit ? on : off
    g.fillRect(x, by, w, bh)
  }
}

/** the corner ladder as the guide draws it: 9.6 wide bars 1.3 tall, centred on cx, bottom bar ending at
 *  y 141.6; ten bars on a 4.28 pitch, twelve on 4.39 */
export function fxCornerLadder(
  g: CanvasRenderingContext2D,
  v: number,
  cx: number,
  bars = 10,
  on: string = FX_PAL.red,
  off: string = FX_PAL.value,
): void {
  const pitch = bars >= 12 ? 4.39 : 4.28
  const bh = 1.3
  const h = pitch * (bars - 1) + bh
  fxLadder(g, v, cx - 4.8, FX_GRID.ladderBottom - h - (pitch - bh) / 2, 9.6, h + (pitch - bh), bars, on, off, bh)
}

/** semicircular needle gauge as the guide draws it: 11 flat-ended gray ticks (r 0.77–1 of r, 1.25 wide) over
 *  150°, a 1.35 needle out to r in `color` from a 2.2 hub. the blue encoder's usual readout */
export function fxGauge(
  g: CanvasRenderingContext2D,
  v: number,
  cx: number,
  cy: number,
  r: number,
  color: string = FX_PAL.blue,
  ticks = 11,
  sweep = 150,
): void {
  const a0 = (-90 - sweep / 2) * (Math.PI / 180)
  const a1 = (-90 + sweep / 2) * (Math.PI / 180)
  const k = r / 21
  g.save()
  g.strokeStyle = FX_PAL.value
  g.lineWidth = 1.25 * k
  g.lineCap = 'butt'
  g.beginPath()
  for (let i = 0; i < ticks; i++) {
    const a = lerp(a0, a1, i / (ticks - 1))
    const r0 = r * 0.77
    g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0)
    g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
  }
  g.stroke()
  const a = lerp(a0, a1, clamp01(v))
  g.strokeStyle = color
  g.lineWidth = 1.35 * k
  g.beginPath()
  g.moveTo(cx, cy)
  g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
  g.stroke()
  g.fillStyle = color
  g.beginPath()
  g.arc(cx, cy, 2.2 * k, 0, TAU)
  g.fill()
  g.restore()
}

/** a corner readout: a label (ink top at y) over a big thin two-digit value 14.4 below it. align 'center' centres
 *  both on x (the guide's left column), 'right' sets both flush to x. touched (0..1) brightens the value */
export function fxReadout(
  g: CanvasRenderingContext2D,
  label: string,
  value: string,
  x: number,
  y: number,
  color: string,
  opts: { align?: 'left' | 'right' | 'center'; size?: number; touched?: number } = {},
): void {
  const align = opts.align ?? 'left'
  fxLabel(g, label, x, y + FX_GRID.labelCap, color, FX_LABEL_SIZE, align)
  const glow = opts.touched ?? 0
  fxDigits(
    g,
    value,
    x,
    y + (FX_GRID.topValue - FX_GRID.top),
    opts.size ?? FX_GRID.valueCap,
    glow > 0.05 ? mix(FX_PAL.value, FX_PAL.white, glow) : FX_PAL.value,
    align,
  )
}

export interface CornerOpts {
  /** how the blue (top-left) corner is drawn */
  blue?: 'gauge' | 'value' | 'none'
  /** orange (bottom-right): ladder (default) or value */
  orange?: 'ladder' | 'value' | 'none'
  /** 10 (default) or 12: a twelve-bar ladder stands taller with its label raised to y 74.5 */
  ladderBars?: number
  /** hide a corner entirely (the effect draws it inside its scene) */
  hide?: (0 | 1 | 2 | 3)[]
  /** swap blue/ochre vertical positions (grid) */
  swapLeft?: boolean
}

/** the standard four-corner parameter frame on the guide's grid (FX_GRID). call first, then draw the
 *  illustration in the middle (~x 70–250) */
export function fxCorners(g: CanvasRenderingContext2D, def: FxDef, s: FxScreenState, o: CornerOpts = {}): void {
  const G = FX_GRID
  const hide = new Set(o.hide ?? [])
  const p = s.params
  const blueY = o.swapLeft ? G.bottom : G.top
  const ochreY = o.swapLeft ? G.top : G.bottom
  if (!hide.has(0)) {
    const mode = o.blue ?? 'value'
    if (mode === 'gauge') {
      fxLabel(g, def.params[0].label, G.left, blueY + G.labelCap, FX_PAL.blue, FX_LABEL_SIZE, 'center')
      fxGauge(g, p[0], G.left, blueY + 35.6, 21, FX_PAL.blue)
    } else if (mode === 'value') {
      fxReadout(g, def.params[0].label, two(p[0]), G.left, blueY, FX_PAL.blue, {
        align: 'center',
        touched: s.touched[0],
      })
    }
  }
  if (!hide.has(1))
    fxReadout(g, def.params[1].label, two(p[1]), G.left, ochreY, FX_PAL.ochre, {
      align: 'center',
      touched: s.touched[1],
    })
  if (!hide.has(2))
    fxReadout(g, def.params[2].label, two(p[2]), G.right, G.top, FX_PAL.gray, { align: 'right', touched: s.touched[2] })
  if (!hide.has(3)) {
    const mode = o.orange ?? 'ladder'
    if (mode === 'ladder') {
      const bars = o.ladderBars ?? 10
      const ly = bars >= 12 ? 74.5 : G.bottom
      const label = def.params[3].label
      fxLabel(g, label, G.right, ly + G.labelCap, FX_PAL.orange, FX_LABEL_SIZE, 'right')
      fxCornerLadder(g, p[3], G.right - fxTextWidth(label, G.labelCap) / 2, bars)
    } else if (mode === 'value') {
      fxReadout(g, def.params[3].label, two(p[3]), G.right, G.bottom, FX_PAL.orange, {
        align: 'right',
        touched: s.touched[3],
      })
    }
  }
}

/** when an encoder was just turned, show its full readout (label + formatted value) centred at the bottom */
export function fxTouchedHint(g: CanvasRenderingContext2D, def: FxDef, s: FxScreenState): void {
  let best = -1
  let bv = 0.15
  s.touched.forEach((v, i) => {
    if (v > bv) {
      bv = v
      best = i
    }
  })
  if (best < 0) return
  const pd = def.params[best]
  g.save()
  g.globalAlpha = Math.min(1, bv * 1.6)
  fxLabel(g, `${pd.label} ${pd.format(s.params[best], s.bpm)}`, FX_W / 2, 140, ENC_COLORS[best], 9, 'center')
  g.restore()
}

/** mix two #rrggbb colours */
export function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  const k = clamp01(t)
  const ch = (sh: number) => Math.round(lerp((pa >> sh) & 255, (pb >> sh) & 255, k))
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`
}

/** convenience: params as a mutable copy */
export const cloneParams = (p: FxParams): FxParams => [p[0], p[1], p[2], p[3]]
