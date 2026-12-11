// shared atoms for the oled screens, after the field's screen grammar (docs/research/screens.md §1):
// thin uppercase labels in the encoder colour, monoline numerals, tag pills, value bubbles, the cream
// parameter pop-up with its isometric knob, flow-diagram blocks, mini keyboards. our own drawings.
import { TAU, clamp } from './draw'
import { drawText, pen, textWidth } from './type'

type Ctx = CanvasRenderingContext2D

/** screen palette: the device screens' encoder primaries (brighter than the effect pages' print, fx/ui FX_PAL) + the
 *  manual's tones */
export const K = {
  bg: '#0a0b08',
  blue: '#4d6d8b',
  ochre: '#91724d',
  gray: '#697377',
  orange: '#e55337',
  red: '#e55337',
  deepRed: '#bc3837',
  cream: '#c9cbba', // the manual's cream (sampled from the guide's screen prints)
  white: '#d3d4c6',
  value: '#a9acaa',
  /** manual secondaries */
  blueMid: '#4c7497',
  navy: '#283b51',
  navyDim: '#1b2836',
  ochreDim: '#7e5f3c',
  slate: '#566064',
  slateDark: '#343839',
  dimFill: '#2e2e2c',
  maroon: '#482b3b',
  maroonDark: '#271b1f',
  plum: '#583848',
  pack: '#37342e',
  lane: '#201d19',
  warm: '#554e43',
  grid: '#11181b',
  divider: '#101820',
  tick: '#404848',
  label: '#697377',
  faint: '#2a2e30',
} as const

/** encoder colours in order blue · ochre · gray · orange */
export const ENC = [K.blue, K.ochre, K.gray, K.orange] as const
/** the manual's darker fills for the same four (knob caps, tag blocks) */
export const ENC_FILL = [K.navy, K.ochreDim, K.slate, K.red] as const

// ---------------------------------------------------------------- text

/** label in the screen's monoline capitals (type.ts). size ≈ a font size: the inked cap height is 0.7 × size and
 *  y is the ink's base line. weight 200 draws a lighter pen, 500 a heavier one */
export function lbl(
  ctx: Ctx,
  s: string,
  x: number,
  y: number,
  color: string,
  size = 7,
  align: CanvasTextAlign = 'left',
  weight = 300,
): void {
  const cap = size * 0.7
  const lw = pen(cap) * (weight <= 200 ? 0.8 : weight >= 500 ? 1.2 : 1)
  drawText(ctx, s, x, y - cap, cap, color, { align, lw })
}

/** ink width of a label drawn with lbl() */
export function lblWidth(s: string, size = 7): number {
  return textWidth(s, size * 0.7)
}

/** monoline numerals: ink top at y, h = ink height, weight = pen width px. returns the ink width */
export function num(
  ctx: Ctx,
  s: string,
  x: number,
  y: number,
  h: number,
  color: string,
  align: 'left' | 'right' | 'center' = 'left',
  weight = 1,
): number {
  return drawText(ctx, s, x, y, h, color, { align, lw: weight, figures: true })
}

/** 0..1 → '00'..'99' */
export function two(v: number): string {
  const n = Math.round(clamp(v) * 99)
  return n < 10 ? '0' + n : String(n)
}

// ---------------------------------------------------------------- shapes

export function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + k, y)
  ctx.arcTo(x + w, y, x + w, y + h, k)
  ctx.arcTo(x + w, y + h, x, y + h, k)
  ctx.arcTo(x, y + h, x, y, k)
  ctx.arcTo(x, y, x + w, y, k)
  ctx.closePath()
}

export function fillRR(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  rr(ctx, x, y, w, h, r)
  ctx.fillStyle = fill
  ctx.fill()
}

export function strokeRR(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  stroke: string,
  lw = 1,
): void {
  rr(ctx, x, y, w, h, r)
  ctx.strokeStyle = stroke
  ctx.lineWidth = lw
  ctx.stroke()
}

export function dot(ctx: Ctx, x: number, y: number, r: number, fill: string): void {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.fill()
}

export function ring(ctx: Ctx, x: number, y: number, r: number, stroke: string, lw = 1): void {
  ctx.strokeStyle = stroke
  ctx.lineWidth = lw
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.stroke()
}

export function seg(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, color: string, lw = 1): void {
  ctx.strokeStyle = color
  ctx.lineWidth = lw
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
}

const DASH = [3, 3]
const SOLID: number[] = []

export function dashed(
  ctx: Ctx,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  on = 3,
  off = 3,
  lw = 1,
): void {
  DASH[0] = on
  DASH[1] = off
  ctx.setLineDash(DASH)
  seg(ctx, x1, y1, x2, y2, color, lw)
  ctx.setLineDash(SOLID)
}

/** line with a small filled arrowhead at (x2, y2) */
export function arrow(
  ctx: Ctx,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  lw = 1,
  head = 3.2,
): void {
  const a = Math.atan2(y2 - y1, x2 - x1)
  seg(ctx, x1, y1, x2 - Math.cos(a) * head, y2 - Math.sin(a) * head, color, lw)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x2, y2)
  ctx.lineTo(x2 - Math.cos(a - 0.5) * head * 1.4, y2 - Math.sin(a - 0.5) * head * 1.4)
  ctx.lineTo(x2 - Math.cos(a + 0.5) * head * 1.4, y2 - Math.sin(a + 0.5) * head * 1.4)
  ctx.closePath()
  ctx.fill()
}

/** small rounded tag with centred text (HOLD, ERASE, SHIFT…) */
export function pill(
  ctx: Ctx,
  s: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  ink: string,
  size = 7,
): void {
  fillRR(ctx, x, y, w, h, 1.6, fill)
  lbl(ctx, s, x + w / 2, y + h / 2 + size * 0.36, ink, size, 'center')
}

/** value bubble: disc in the encoder colour, number inside, a tail pointing like a knob (0..1 over ~300°) */
export function bubble(ctx: Ctx, x: number, y: number, r: number, v: number, fill: string, ink: string): void {
  const a = (-90 - 150 + clamp(v) * 300) * (Math.PI / 180)
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.moveTo(x + Math.cos(a) * (r + 3.2), y + Math.sin(a) * (r + 3.2))
  ctx.lineTo(x + Math.cos(a - 0.42) * r * 0.92, y + Math.sin(a - 0.42) * r * 0.92)
  ctx.lineTo(x + Math.cos(a + 0.42) * r * 0.92, y + Math.sin(a + 0.42) * r * 0.92)
  ctx.closePath()
  ctx.fill()
  dot(ctx, x, y, r, fill)
  num(ctx, String(Math.round(clamp(v) * 99)), x, y - r * 0.4, r * 0.8, ink, 'center', 1.1)
}

/** the field's little isometric knob: cream base disc, gray body, cap in `cap`. (x, y) = base centre */
export function isoKnob(ctx: Ctx, x: number, y: number, s: number, cap: string, bright = 1, tall = 1): void {
  const bw = s * 1.15
  ctx.globalAlpha *= bright
  // base plate
  ctx.fillStyle = '#7d858a'
  ctx.beginPath()
  ctx.ellipse(x, y + s * 0.12, bw, bw * 0.42, 0, 0, TAU)
  ctx.fill()
  ctx.fillStyle = K.cream
  ctx.beginPath()
  ctx.ellipse(x, y, bw, bw * 0.42, 0, 0, TAU)
  ctx.fill()
  // body
  const w = s * 0.62
  const top = y - s * 1.25 * tall
  ctx.fillStyle = '#a3a6a6'
  ctx.fillRect(x - w, top, w * 2, y - top)
  ctx.beginPath()
  ctx.ellipse(x, y, w, w * 0.42, 0, 0, Math.PI)
  ctx.fill()
  ctx.fillStyle = '#c2c4c2'
  ctx.fillRect(x - w * 0.2, top, w * 0.55, y - top)
  // cap
  ctx.fillStyle = '#2b3138'
  ctx.beginPath()
  ctx.ellipse(x, top + 1, w * 0.92, w * 0.4, 0, 0, TAU)
  ctx.fill()
  ctx.fillStyle = cap
  ctx.beginPath()
  ctx.ellipse(x, top, w * 0.92, w * 0.4, 0, 0, TAU)
  ctx.fill()
  ctx.globalAlpha /= bright
}

/** the cream parameter pop-up at the right edge: coloured title block, value box, isometric knob.
 *  `show` 0..1 fades it in (≈ 2 frames on the device, no slide); lines = one or two title lines */
export function popup(
  ctx: Ctx,
  lines: readonly string[],
  value: string,
  fill: string,
  cap: string,
  show: number,
  ink: string = K.cream,
): void {
  if (show <= 0.01) return
  // measured off the manual's fm / digital / dr wave pop-ups
  const w = 46.5
  const x = 262.5
  const y = 10.5
  const h = 138.5
  ctx.save()
  ctx.globalAlpha = Math.min(1, show / 0.56)
  fillRR(ctx, x, y, w, h, 4, K.cream)
  fillRR(ctx, x + 3, y + 3, w - 6, 41.5, 2.5, fill)
  // the title fits the block like the manual's (largest size up to 11 that fits 38 units)
  let size = 11
  for (const l of lines) while (size > 7 && lblWidth(l, size) > 38) size -= 0.5
  if (lines.length === 1) lbl(ctx, lines[0], x + w / 2, y + 28, ink, size, 'center')
  else {
    lbl(ctx, lines[0], x + w / 2, y + 22.5, ink, size, 'center')
    lbl(ctx, lines[1], x + w / 2, y + 35, ink, size, 'center')
  }
  fillRR(ctx, x + 3, y + 48.5, w - 6, 27.5, 2.5, '#0a0b08')
  num(ctx, value, x + w / 2, y + 54, 16, K.cream, 'center', 1.1)
  isoKnob(ctx, x + w / 2, y + 119, 14, cap, 1, 1.75)
  ctx.restore()
}

/** the encoder whose knob moved most recently (by touched value), -1 when none is fresh */
export function lastTouched(pt: ArrayLike<number>, min = 0.05): number {
  let best = -1
  let bv = min
  for (let i = 0; i < 4; i++) {
    if (pt[i] > bv) {
      bv = pt[i]
      best = i
    }
  }
  return best
}

// ---------------------------------------------------------------- misc

export function hash(n: number): number {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return v - Math.floor(v)
}

const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
/** midi note → 'D3' style name (middle c = C4) */
export function noteName(midi: number): string {
  const m = Math.round(midi)
  return NOTE[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1)
}

/** white-key layout of a piano octave: semitone → [isBlack, slot] (slot = white index or black position) */
export const KEY_BLACK = [false, true, false, true, false, false, true, false, true, false, true, false]
const WHITE_OF = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]

/** a mini keyboard of `octaves` octaves at (x, y) w × h. color(semitone index from the left) → fill or null */
export function keyboard(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  octaves: number,
  white: string,
  black: string,
  color?: (i: number) => string | null,
  gap = 0.8,
): void {
  const nW = octaves * 7
  const kw = w / nW
  for (let i = 0; i < octaves * 12; i++) {
    if (KEY_BLACK[i % 12]) continue
    const wi = Math.floor(i / 12) * 7 + WHITE_OF[i % 12]
    fillRR(ctx, x + wi * kw + gap / 2, y, kw - gap, h, 1, color?.(i) ?? white)
  }
  for (let i = 0; i < octaves * 12; i++) {
    if (!KEY_BLACK[i % 12]) continue
    const wi = Math.floor(i / 12) * 7 + WHITE_OF[i % 12]
    const bx = x + (wi + 1) * kw - kw * 0.32
    fillRR(ctx, bx, y, kw * 0.64, h * 0.6, 0.8, color?.(i) ?? black)
  }
}
