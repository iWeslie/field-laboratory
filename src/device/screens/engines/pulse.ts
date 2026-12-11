// pulse: pairs of tall pulse bars standing on a baseline. amplitude (ochre) sets their height, the second
// pulse (gray) the TIME gap between a pair; filter (blue) rings and the stepped mod line (orange) on top.
// the bars stay in place (tg4w9AHga3I 6:40): bars, the AMPL / TIME handles and the MOD steps shift by small
// amounts every frame while it sounds.
import { clamp, type Frame, type ScreenMemory } from '../draw'
import { K, dashed, dot, hash, lbl, seg } from '../kit'

type Ctx = CanvasRenderingContext2D

// geometry measured off the manual's pulse page
const BASE = 138
const X0 = 10
const X1 = 309.5
const BW = 12.5

function bar(ctx: Ctx, x: number, h: number): void {
  if (x > X1 || x + BW < X0) return
  const l = Math.max(X0, x)
  const r = Math.min(X1, x + BW)
  ctx.fillStyle = '#201d19'
  ctx.fillRect(l, BASE - h, r - l, h)
  ctx.strokeStyle = '#a9acaa'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  if (x >= X0) ctx.moveTo(x, BASE)
  else ctx.moveTo(l, BASE - h)
  if (x >= X0) ctx.lineTo(x, BASE - h)
  ctx.lineTo(r, BASE - h)
  if (x + BW <= X1) ctx.lineTo(r, BASE)
  ctx.stroke()
}

export function drawPulse(ctx: Ctx, f: Frame, _m: ScreenMemory): void {
  const filt = f.pv[0]
  const ampl = f.pv[1]
  const gap = 1.5 + f.pv[2] * 22
  const mod = f.pv[3]
  // live: a small per-frame wobble while it sounds
  const lv = clamp(f.level * 1.5)
  const fr = Math.floor(f.now / 16.7)
  const jig = (k: number): number => (hash(fr * 0.37 + k * 5.3) - 0.5) * lv
  const H = 55 + ampl * 62 + jig(1) * 3
  const period = 124.5
  const off = 0

  // top row
  const bc = f.pt[0] > 0.1 ? K.blue : K.blueMid
  lbl(ctx, 'FILTER', 10.5, 20.6, bc, 15.2)
  // two lit rings between two dark ones; the filter pulls the lit pair apart
  const spread = 0.4 + filt * 2.2
  ctx.lineWidth = 0.75
  for (const [x, c] of [
    [66.3, '#1b262e'],
    [91.3, '#1b262e'],
    [78.8 - spread, bc],
    [78.8 + spread, bc],
  ] as const) {
    ctx.strokeStyle = c
    ctx.beginPath()
    ctx.arc(x, 15.3, 4.65, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.strokeStyle = '#22344a'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(110, 19.5)
  ctx.lineTo(135, 19.5)
  ctx.lineTo(135, 10.5)
  ctx.lineTo(146.5, 10.5)
  ctx.lineTo(146.5, 19.5)
  ctx.lineTo(166, 19.5)
  ctx.lineTo(166, 12)
  ctx.lineTo(178.5, 12)
  ctx.lineTo(178.5, 19.5)
  ctx.lineTo(209, 19.5)
  ctx.stroke()
  lbl(ctx, 'MOD', 253.7, 20.6, f.pt[3] > 0.1 ? K.orange : '#dc3c2a', 15.2, 'right')
  for (let k = 0; k < 7; k++) {
    const y = 13 + Math.round(Math.sin(k * 1.7) * mod * 3 + jig(k + 9) * 2.4)
    seg(ctx, 260 + k * 7.2, y, 266 + k * 7.2, y, K.red, 1.2)
  }
  seg(ctx, 260, 20, 310, 20, '#3a2430', 1.2)
  seg(ctx, 282, 20, 294, 20, K.red, 1.2)

  // baseline + scrolling pulse pairs
  seg(ctx, X0, BASE, X1, BASE, '#a9acaa', 1.2)
  const jit = 1.5 + mod * 4
  for (let p = -1; p < 3; p++) {
    const x = 85 + p * period - off
    const hj = jig(p + 3) * jit
    bar(ctx, x, H + hj)
    bar(ctx, x + gap + BW, H * 0.71 + hj * 0.6)
  }
  // amplitude handle at the left, its level dashed toward the bars
  const top = BASE - H
  const oc = f.pt[1] > 0.1 ? K.ochre : K.ochreDim
  dashed(ctx, X0, top, 83, top, '#3a3833', 4, 3)
  seg(ctx, 41.5, top, 41.5, Math.max(top, 83.5), oc, 1.2)
  seg(ctx, 41.5, 101.5, 41.5, BASE, oc, 1.2)
  dot(ctx, 41.5, top, 3, oc)
  dot(ctx, 41.5, BASE, 3, oc)
  lbl(ctx, 'AMPL', 41.3, 98.6, oc, 15.2, 'center')
  // the time dumbbell between the first visible pair
  let px = 85 - off
  while (px < 30) px += period
  const tc = f.pt[2] > 0.1 ? K.white : '#a9acaa'
  const dy = BASE - H * 0.43 + jig(7) * 1.5
  seg(ctx, px, dy, px + gap + BW, dy, tc, 1.2)
  dot(ctx, px, dy, 3, tc)
  dot(ctx, px + gap + BW, dy, 3, tc)
  if (px + gap + 46 < X1) lbl(ctx, 'TIME', px + BW + 5.5, BASE - H * 0.79, tc, 15.2)
}
