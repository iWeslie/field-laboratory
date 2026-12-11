// flow-diagram atoms for the lfo pages (T4): source / tag / dest / envelope / knob blocks and wires. all six
// field lfos are drawn as these diagrams (docs/research/screens.md §6). the footage (myC27d3JhVE 3:40, 10:10,
// 15:02) shows them fully static: no dots on the wires, no pulsing; only the numerals step with the encoder and
// the block being turned lights in its encoder colour.
import { TAU, clamp } from './draw'
import { mix } from '../../fx/ui'
import { K, dot, fillRR, lbl, num, pill, seg, strokeRR } from './kit'

type Ctx = CanvasRenderingContext2D

export const WIRE = '#3d3a33'
export const MAROON_WIRE = '#4a2c3c'
export const LABEL = '#2e3334'

/** dark rounded square (sources) */
export function block(ctx: Ctx, x: number, y: number, s: number, fill: string = K.slateDark): void {
  fillRR(ctx, x, y, s, s + 1, 3.5, fill)
}

/** slate destination block with a cream icon; dim = a fixed destination (dark block, black icon) */
export function destBlock(
  ctx: Ctx,
  x: number,
  y: number,
  s: number,
  icon: 'wave' | 'note' | 'speaker' | 'env' | 'fx',
  wobble = 0,
  dim = false,
): void {
  fillRR(ctx, x, y, s, s + 1, 4, dim ? '#343839' : K.slate)
  const cx = x + s / 2
  const cy = y + s / 2
  ctx.strokeStyle = dim ? '#0a0b08' : K.cream
  ctx.fillStyle = ctx.strokeStyle
  ctx.lineWidth = 1.2
  ctx.lineJoin = 'round'
  ctx.beginPath()
  switch (icon) {
    case 'wave': {
      // the manual's wave glyph (p.31 at 7×): a j-hook, then round-topped loops on straight sides, 1.3 px line
      const k = s / 38
      const X = (u: number): number => x + u * k
      const Y = (v: number): number => y + v * k * (1 + wobble * 0.3) - wobble * 0.3 * s * 0.5
      const r = 1.95 * k
      ctx.lineWidth = 1.3
      ctx.lineCap = 'round'
      ctx.moveTo(X(5.05), Y(23))
      for (let i = 0; i < 3; i++) {
        const bx = 7 + i * 7.8
        ctx.arc(X(bx), Y(23.85), r, Math.PI, 0, true)
        ctx.lineTo(X(bx + 1.95), Y(14.55))
        if (i === 2) {
          // the last hump runs on into a short tail to the right
          ctx.bezierCurveTo(X(bx + 1.95), Y(11.6), X(bx + 6.6), Y(11.6), X(bx + 7.6), Y(15))
          break
        }
        ctx.arc(X(bx + 3.9), Y(14.55), r, Math.PI, 0)
        ctx.lineTo(X(bx + 5.85), Y(23.85))
      }
      ctx.stroke()
      ctx.lineCap = 'butt'
      break
    }
    case 'note':
      ctx.ellipse(cx - 2.4, cy + 5.6, 2.5, 1.9, -0.4, 0, TAU)
      ctx.fill()
      seg(ctx, cx - 0.2, cy + 5.2, cx - 0.2, cy - 7.8, ctx.strokeStyle as string, 1.1)
      break
    case 'speaker':
      // the manual's speaker: a magnet box, a wide cone and two waves
      ctx.rect(cx - 13.6, cy - 4.3, 6, 8.6)
      ctx.moveTo(cx - 7.6, cy - 4.3)
      ctx.lineTo(cx - 1.2, cy - 8.3)
      ctx.lineTo(cx - 1.2, cy + 8.3)
      ctx.lineTo(cx - 7.6, cy + 4.3)
      ctx.stroke()
      for (let k = 1; k <= 2; k++) {
        ctx.beginPath()
        ctx.arc(cx + 0.5, cy, 1.8 + k * 3.4 + wobble * 1.5, -0.75, 0.75)
        ctx.stroke()
      }
      break
    case 'env':
      ctx.moveTo(cx - 10, cy + 6)
      ctx.lineTo(cx - 5, cy - 7)
      ctx.lineTo(cx + 1, cy)
      ctx.lineTo(cx + 10, cy + 5)
      ctx.stroke()
      break
    case 'fx':
      ctx.lineWidth = 1.3
      ctx.rect(cx - 12, cy - 8, 24, 16)
      ctx.stroke()
      lbl(ctx, 'FX', cx, cy + 4.6, ctx.strokeStyle as string, 12.5, 'center', 400)
      break
  }
}

/** a tag box with a clipped top-right corner, big thin numerals inside; hot = its encoder is being turned
 *  (the outline lights in the numeral's colour, like the device) */
export function tag(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  value: string,
  color: string,
  hot = 0,
  outline = '#3c3a33',
): void {
  const c = 6
  const glow = hot > 0.1 ? 1 : 0
  ctx.strokeStyle = glow ? color : outline
  ctx.lineWidth = glow ? 1.4 : 1
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x + w - c, y)
  ctx.lineTo(x + w, y + c)
  ctx.lineTo(x + w, y + h - c)
  ctx.lineTo(x + w - c, y + h)
  ctx.lineTo(x, y + h)
  ctx.closePath()
  ctx.stroke()
  num(ctx, value, x + w / 2 - 1, y + h / 2 - h * 0.22, h * 0.44, color, 'center', 1.2)
}

/** maroon-outlined envelope box: a red diagonal ramp or a rising curve */
export function envBox(ctx: Ctx, x: number, y: number, s: number, kind: 'ramp' | 'rise', amt = 1): void {
  strokeRR(ctx, x, y, s, s, 4.5, K.maroon, 1.2)
  ctx.strokeStyle = kind === 'ramp' ? K.red : K.maroon
  ctx.lineWidth = 1.3
  ctx.beginPath()
  if (kind === 'ramp') {
    ctx.moveTo(x + s * 0.22, y + s * 0.78)
    ctx.lineTo(x + s * 0.22 + s * 0.56, y + s * 0.78 - s * 0.56 * amt)
  } else {
    ctx.moveTo(x + s * 0.2, y + s * 0.78)
    ctx.quadraticCurveTo(x + s * 0.7, y + s * 0.78, x + s * 0.75, y + s * (0.78 - 0.56 * amt))
    ctx.lineTo(x + s * 0.75, y + s * 0.78)
  }
  ctx.stroke()
}

const CAP_CACHE = new Map<string, readonly [string, string]>()

/** a cap colour's side (darker) and rim light (lighter) */
function capTones(cap: string): readonly [string, string] {
  let t = CAP_CACHE.get(cap)
  if (!t) {
    t = [mix(cap, '#000000', 0.25), mix(cap, '#ffffff', 0.22)]
    CAP_CACHE.set(cap, t)
  }
  return t
}

/** the stubby knob of the lfo pages, seen steeply from above (measured off the manual's random / element pages:
 *  a wide cream base dish, a gray barrel lit on its left, the cap in the parameter's colour). cx, y = the box's
 *  centre line and top; s = box size */
function lfoKnob(ctx: Ctx, cx: number, y: number, s: number, cap: string): void {
  const k = s / 37.5
  const [side, rim] = capTones(cap)
  // base: a thick cream disc (top face ry 5, a 7-deep front wall, its lower edge a shade darker), p.31 at 7×
  const bw = 6.8 * k
  const top = y + 11 * k
  const bot = y + 26.6 * k
  ctx.fillStyle = '#b4b6a7'
  ctx.beginPath()
  ctx.ellipse(cx, y + 32 * k, 11.2 * k, 5 * k, 0, 0, TAU)
  ctx.fill()
  ctx.fillStyle = K.cream
  ctx.beginPath()
  ctx.ellipse(cx, y + 25 * k, 11.2 * k, 5 * k, 0, 0, TAU)
  ctx.rect(cx - 11.2 * k, y + 25 * k, 22.4 * k, 5.6 * k)
  ctx.ellipse(cx, y + 30.6 * k, 11.2 * k, 5 * k, 0, 0, Math.PI)
  ctx.fill()
  // the barrel's foot showing in the front wall, lighter
  ctx.fillStyle = '#bcbeb1'
  ctx.beginPath()
  ctx.rect(cx - bw, y + 29.5 * k, bw * 2, 5 * k)
  ctx.ellipse(cx, y + 34.5 * k, bw, 2.1 * k, 0, 0, Math.PI)
  ctx.fill()
  // its shadow, a blue-gray crescent under the barrel
  ctx.fillStyle = '#69757b'
  ctx.beginPath()
  ctx.rect(cx - bw, bot - 1 * k, bw * 2, 1 * k)
  ctx.ellipse(cx, bot, bw, 2.6 * k, 0, 0, Math.PI)
  ctx.fill()
  // barrel: gray with a rounded bottom; its cream top shows as a ring around the cap
  ctx.fillStyle = '#a4a7a5'
  ctx.beginPath()
  ctx.rect(cx - bw, top, bw * 2, bot - 1.6 * k - top)
  ctx.ellipse(cx, bot - 1.6 * k, bw, 2.4 * k, 0, 0, Math.PI)
  ctx.fill()
  ctx.fillStyle = K.cream
  ctx.beginPath()
  ctx.ellipse(cx, top, bw, 4.6 * k, 0, 0, TAU)
  ctx.fill()
  // cap: side band, face, rim light on the top-left
  const cy = y + 8.9 * k
  const rx = 6.3 * k
  const ry = 3.6 * k
  ctx.fillStyle = side
  ctx.beginPath()
  ctx.ellipse(cx, cy + 2.3 * k, rx, ry, 0, 0, Math.PI)
  ctx.rect(cx - rx, cy, rx * 2, 2.3 * k)
  ctx.fill()
  ctx.fillStyle = cap
  ctx.beginPath()
  ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = rim
  ctx.lineWidth = 0.8 * k
  ctx.beginPath()
  ctx.ellipse(cx, cy, rx - 0.45 * k, ry - 0.45 * k, 0, Math.PI * 0.95, Math.PI * 1.75)
  ctx.stroke()
}

/** maroon-outlined box with the knob (the parameter the lfo moves), optional SHIFT tag */
export function knobBox(ctx: Ctx, x: number, y: number, s: number, cap: string, shift: boolean): void {
  strokeRR(ctx, x, y, s, s + 1.5, 4.5, K.maroon, 1.2)
  lfoKnob(ctx, x + s / 2, y - (1.5 * s) / 37.5, s, cap)
  if (shift) pill(ctx, 'SHIFT', x + s / 2 - 11, y + s - 3.5, 22, 8.5, K.maroon, '#b9a9b2', 8)
}

/** dark disc source with a glyph (the speed numeral, or element's G) */
export function discBlock(
  ctx: Ctx,
  x: number,
  y: number,
  s: number,
  text: string,
  color: string,
  tilt = 0,
  glyph = false,
  fill: string = K.slateDark,
): void {
  block(ctx, x, y, s, fill)
  const cx = x + s / 2
  const cy = y + s / 2 + 0.5
  dot(ctx, cx, cy, s * 0.44, K.bg)
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(tilt)
  if (glyph)
    lbl(ctx, text, 0, text.length > 1 ? s * 0.12 : s * 0.19, color, text.length > 1 ? s * 0.3 : s * 0.5, 'center', 300)
  else num(ctx, text, 0, -s * 0.22, s * 0.44, color, 'center', 1.2)
  ctx.restore()
}

/** a polyline wire given as flat x,y pairs */
export function wire(ctx: Ctx, pts: readonly number[], color: string, lw = 1): void {
  ctx.strokeStyle = color
  ctx.lineWidth = lw
  ctx.beginPath()
  ctx.moveTo(pts[0], pts[1])
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1])
  ctx.stroke()
}

/** a small piano icon block (velocity, midi) */
export function pianoBlock(ctx: Ctx, x: number, y: number, s: number): void {
  block(ctx, x, y, s, '#36342e')
  const kx = x + s * 0.2
  const kw = (s * 0.6) / 4
  for (let k = 0; k < 4; k++) fillRR(ctx, kx + k * kw + 0.5, y + s * 0.28, kw - 1, s * 0.46, 0.8, K.cream)
  for (let k = 0; k < 3; k++) {
    ctx.fillStyle = '#16140f'
    ctx.fillRect(kx + (k + 1) * kw - kw * 0.28, y + s * 0.28, kw * 0.56, s * 0.27)
  }
}

/** clock face (tremolo speed): ticks and a hand */
export function clockBlock(ctx: Ctx, x: number, y: number, s: number, hand: number, color: string): void {
  block(ctx, x, y, s)
  const cx = x + s / 2
  const cy = y + s / 2
  const r = s * 0.4
  dot(ctx, cx, cy, r, K.bg)
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU
    seg(
      ctx,
      cx + Math.cos(a) * r * 0.62,
      cy + Math.sin(a) * r * 0.62,
      cx + Math.cos(a) * r * 0.82,
      cy + Math.sin(a) * r * 0.82,
      k === 2 ? K.blueMid : '#2f4a66',
      1,
    )
  }
  const a = hand * TAU - Math.PI / 2
  seg(ctx, cx, cy, cx + Math.cos(a) * r * 0.75, cy + Math.sin(a) * r * 0.75, color, 1.4)
  dot(ctx, cx, cy, 2, color)
}

/** the small ▼ + tag under a block (SHAPE, PARAM) */
export function downTag(ctx: Ctx, cx: number, y: number, text: string, fill: string, ink: string): void {
  ctx.fillStyle = fill === K.navy ? K.blueMid : fill
  ctx.beginPath()
  ctx.moveTo(cx - 4, y)
  ctx.lineTo(cx + 4, y)
  ctx.lineTo(cx, y + 7)
  ctx.closePath()
  ctx.fill()
  const w = Math.max(37, text.length * 6.6 + 4)
  pill(ctx, text, cx - w / 2, y + 10, w, 13, fill, ink, 10.2)
}

// ---------------------------------------------------------------- shared lfo state + value formats

export interface LfoState {
  phase: number
  /** lfo output -1..1 */
  out: number
}

export const DESTS = ['wave', 'env', 'fx', 'note'] as const
export const PARAMS = ['GAIN', 'PITCH', 'CUTOFF', 'TOPOLOGY', 'DETUNE', 'MIX'] as const

export const pct = (v: number): string => String(Math.round(clamp(v) * 100))
export const destOf = (v: number): (typeof DESTS)[number] => DESTS[Math.min(3, Math.floor(clamp(v) * 4))]
export const paramOf = (v: number): string => PARAMS[Math.min(PARAMS.length - 1, Math.floor(clamp(v) * PARAMS.length))]

export function labelRow(ctx: Ctx, y: number, items: readonly (readonly [string, number])[]): void {
  for (const [s, x] of items) lbl(ctx, s, x, y, LABEL, 10.2, 'center')
}
