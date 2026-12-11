// the cream parameter pop-up at the right edge (cluster, digital, dr wave, fm; research-screens §1.2): coloured
// title block, black value box, and the fat isometric knob seen from above — measured off the manual's digital,
// dr wave and fm pages. it comes in like the device's: a fade over ≈ 2 frames, no slide (iTeRleg7vPc 6:41.32 →
// 6:41.40: absent, half, full), and like every overlay it leaves in one frame.
import { TAU, clamp } from './draw'
import { K, fillRR, lbl, lblWidth, num } from './kit'

type Ctx = CanvasRenderingContext2D

/** knob cap tones per encoder (face · side · top-left rim light) */
const CAP: readonly (readonly [string, string, string])[] = [
  ['#3f5c7b', '#283b51', '#4c7395'],
  ['#8a6a44', '#5c442b', '#a3835a'],
  ['#b4b6b2', '#6f787e', '#d0d2c8'],
  ['#dc3c2a', '#8e2620', '#e8634f'],
]

const PANEL = '#c9cbba'

/** the knob as the pop-up draws it, centred on x; i = encoder index */
export function popKnob(ctx: Ctx, x: number, i: number): void {
  const [face, side, rim] = CAP[i] ?? CAP[0]
  // the dish it stands in: only its lower rim shows against the panel
  ctx.strokeStyle = '#727a80'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.ellipse(x, 131, 16.5, 11, 0, 0.18, Math.PI - 0.18)
  ctx.stroke()
  // the lower shaft, cut off by the dish
  ctx.save()
  ctx.beginPath()
  ctx.ellipse(x, 131, 15.75, 10.3, 0, 0, TAU)
  ctx.clip()
  ctx.fillStyle = '#b1b3aa'
  ctx.fillRect(x - 9.1, 118, 18.2, 26)
  ctx.restore()
  // body: dark skirt under a gray barrel with a cream top
  ctx.fillStyle = '#6f787e'
  ctx.beginPath()
  ctx.ellipse(x, 125.6, 11.5, 7.6, 0, 0, Math.PI)
  ctx.fill()
  ctx.fillStyle = '#9da09d'
  ctx.beginPath()
  ctx.ellipse(x, 124, 11.5, 7.2, 0, 0, Math.PI)
  ctx.rect(x - 11.5, 108, 23, 16)
  ctx.fill()
  ctx.fillStyle = PANEL
  ctx.beginPath()
  ctx.ellipse(x, 108, 11.5, 7.4, 0, 0, TAU)
  ctx.fill()
  // cap: side, face, a rim light on the top-left
  ctx.fillStyle = side
  ctx.beginPath()
  ctx.ellipse(x, 104.6, 9.2, 6.6, 0, 0, Math.PI)
  ctx.rect(x - 9.2, 101.4, 18.4, 3.2)
  ctx.fill()
  ctx.fillStyle = face
  ctx.beginPath()
  ctx.ellipse(x, 101.4, 9.2, 6.6, 0, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = rim
  ctx.lineWidth = 0.9
  ctx.beginPath()
  ctx.ellipse(x, 101.4, 8.75, 6.15, 0, Math.PI * 0.98, Math.PI * 1.72)
  ctx.stroke()
}

/** last `show` per canvas: a rising value fades the panel in, a falling one cuts it away */
const lastShow = new WeakMap<Ctx, number>()

/**
 * the pop-up. `show` 0..1 from the caller's own ramp (the engines rise over ≈ 0.12 s): the panel reaches full
 * alpha by show ≈ 0.56 (≈ 70 ms), and once the ramp turns down it holds until halfway, then is gone at once.
 * lines = one or two title lines; i = the encoder (title block + knob colours)
 */
export function popup(
  ctx: Ctx,
  lines: readonly string[],
  value: string,
  fill: string,
  i: number,
  show: number,
  ink: string = K.cream,
): void {
  const prev = lastShow.get(ctx) ?? 0
  lastShow.set(ctx, show)
  if (show <= 0.01) return
  if (show < prev && show < 0.5) return
  const alpha = show >= prev ? clamp(show / 0.56) : 1
  const a0 = ctx.globalAlpha
  ctx.globalAlpha = a0 * alpha
  const w = 46.6
  const x = 261.7
  const y = 10.7
  const h = 138.5
  fillRR(ctx, x, y, w, h, 4, PANEL)
  fillRR(ctx, x + 3, y + 3.9, w - 6, 41.1, 2.5, fill)
  // the title fills the block like the manual's (largest size up to 11 that fits 39 units)
  let size = 11
  for (const l of lines) while (size > 7 && lblWidth(l, size) > 39) size -= 0.5
  if (lines.length === 1) lbl(ctx, lines[0], x + w / 2, y + 28.5, ink, size, 'center', 200)
  else {
    lbl(ctx, lines[0], x + w / 2, y + 22.2, ink, size, 'center', 200)
    lbl(ctx, lines[1], x + w / 2, y + 34.2, ink, size, 'center', 200)
  }
  fillRR(ctx, x + 3, y + 48.5, w - 6, 27.1, 2.5, '#0a0b08')
  num(ctx, value, x + w / 2, y + 54, 16, K.cream, 'center', 0.9)
  popKnob(ctx, x + w / 2, i)
  ctx.globalAlpha = a0
}
