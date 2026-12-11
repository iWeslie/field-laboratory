// the crank / manual-mode hand glyph shared by tombola and endless (our own drawing): a pointing hand, index
// finger out to the upper left, the other fingers curled, outlined in the encoder colour over a dark fill.

type Ctx = CanvasRenderingContext2D

/** finger bars (x0, y0, x1, y1, width) relative to the glyph centre */
const BARS = [
  -7.3, -4.9, -1.2, 1.4, 2.5, -0.9, -4.5, 2.2, -1.2, 2.2, 0.8, -5.4, 4, -2.1, 2.2, 2.5, -6.3, 5.6, -3, 2.2, -4.7, 5.3,
  1.6, 5.3, 2.8,
] as const
/** the palm */
const PALM = [-1.6, 1.6, -1.6, -2, 3.2, -6.5, 7.8, -1.9, 8, 0.6, 3.8, 6.7, 0, 6.7] as const
/** creases between the fingers */
const CREASE = [-2.1, -3.1, 0.5, 0.6, -0.2, -4.2, 2.3, -1.7, 1.4, -5, 3.7, -2.6] as const

function shape(ctx: Ctx, x: number, y: number, grow: number, color: string): void {
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (let i = 0; i < BARS.length; i += 5) {
    ctx.lineWidth = BARS[i + 4] + grow
    ctx.beginPath()
    ctx.moveTo(x + BARS[i], y + BARS[i + 1])
    ctx.lineTo(x + BARS[i + 2], y + BARS[i + 3])
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(x + PALM[0], y + PALM[1])
  for (let i = 2; i < PALM.length; i += 2) ctx.lineTo(x + PALM[i], y + PALM[i + 1])
  ctx.closePath()
  ctx.fill()
  if (grow > 0) {
    ctx.lineWidth = grow
    ctx.stroke()
  }
}

/** the hand centred on (x, y), about 16 × 13.5 units */
export function hand(ctx: Ctx, x: number, y: number, color: string, fill = '#12161a'): void {
  // the bars and palm are the outline's outer edge; inset them so the 0.85-unit outline lands on it
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(0.9, 0.9)
  ctx.translate(-x, -y)
  shape(ctx, x, y, 1.75, color)
  shape(ctx, x, y, 0, fill)
  ctx.strokeStyle = color
  ctx.lineWidth = 0.9
  ctx.beginPath()
  for (let i = 0; i < CREASE.length; i += 4) {
    ctx.moveTo(x + CREASE[i], y + CREASE[i + 1])
    ctx.lineTo(x + CREASE[i + 2], y + CREASE[i + 3])
  }
  ctx.stroke()
  ctx.restore()
  ctx.lineCap = 'butt'
}

/** the crank-mode knob: a steep isometric knob, cream base and collar, gray body, cap in the encoder colour.
 *  (x, y) = centre of the base disc, k = scale (1 ≈ 11.5 units wide, 14.8 tall) */
export function crankKnob(ctx: Ctx, x: number, y: number, k: number, cap: string): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(k, k)
  const e = (cx: number, cy: number, rx: number, ry: number, c: string, half = false): void => {
    ctx.fillStyle = c
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, 0, 0, half ? Math.PI : Math.PI * 2)
    ctx.fill()
  }
  e(0, 0.6, 5.75, 3.9, '#8e9394')
  e(0, 0, 5.75, 3.9, '#c9cbba')
  e(-0.05, -0.3, 3.5, 1.6, '#8e9394')
  ctx.fillStyle = '#a3a6a6'
  ctx.fillRect(-3.55, -8.3, 7, 7.6)
  e(-0.05, -0.7, 3.5, 1.5, '#a3a6a6', true)
  e(-0.05, -8.2, 3.5, 2.2, '#c9cbba')
  ctx.fillRect(-3.55, -8.2, 7, 2.4)
  e(-0.05, -5.8, 3.5, 1.3, '#c9cbba', true)
  e(-0.15, -8.1, 2.8, 1.65, '#2a3a4c')
  e(-0.15, -8.55, 2.8, 1.55, cap)
  ctx.restore()
}
