// phase: two plots on arrow axes. left (PHASE): a sine and its phase-distorted twin (distortion, ochre) with
// the shift line (blue); right (FILTER): a chirp under a ceiling (phase filter, gray), tilted by orange.
import { TAU, clamp, scratch, type Frame, type ScreenMemory } from '../draw'
import { K, arrow, dashed, dot, lbl } from '../kit'

type Ctx = CanvasRenderingContext2D

interface Ph {
  t: number
}

// geometry measured off the manual's phase page
function axes(ctx: Ctx, ox: number, oy: number, w: number): void {
  arrow(ctx, ox, 142.7, ox, 12.4, '#3a3e40', 1.2, 3.6)
  arrow(ctx, ox, oy, ox + w, oy, '#3a3e40', 1.2, 3.6)
  dot(ctx, ox, 142.7, 3.6, '#2c3032')
}

/** piecewise-linear phase warp through (u, p) knots → sin, with separate heights above and below the axis */
function warped(u: number, knots: ArrayLike<number>, up: number, down: number): number {
  let p = 1
  for (let k = 2; k < knots.length; k += 2) {
    if (u <= knots[k]) {
      const u0 = knots[k - 2]
      const p0 = knots[k - 1]
      p = p0 + ((u - u0) / Math.max(1e-6, knots[k] - u0)) * (knots[k + 1] - p0)
      break
    }
  }
  const v = Math.sin(p * TAU)
  return v * (v > 0 ? up : down)
}

const BLUE_KNOTS = [0, 0, 0.29, 0.25, 0.64, 0.5, 0.84, 0.75, 1, 1]
const OCHRE_KNOTS = [0, 0, 0.166, 0.25, 0.38, 0.5, 0.74, 0.75, 1, 1]
const KN = new Float32Array(10)

export function drawPhase(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  const s = scratch<Ph>(m, 'phase', () => ({ t: 0 }))
  const shift = f.pv[0]
  const dist = f.pv[1]
  const filt = f.pv[2]
  const tilt = f.pv[3]
  // not captured on video: kept static like every other diagram page (it changes with its encoders only)
  const A = 54

  // left: phase. the blue wave rises tall and dips to the phase line; the ochre twin is distorted the other way
  const ox = 19.7
  const oy = 78.7
  const w = 74
  axes(ctx, ox, oy, 122.3)
  lbl(ctx, 'PHASE', 71.3, 18.7, f.pt[0] > 0.1 ? K.blue : '#2c4560', 11, 'center')
  lbl(ctx, 'DIST', 73.7, 147, f.pt[1] > 0.1 ? K.ochre : '#33312c', 11, 'center')
  const depth = 8 + shift * 24
  ctx.lineWidth = 1.2
  ctx.strokeStyle = '#33506e'
  ctx.beginPath()
  for (let i = 0; i <= 80; i++) {
    const u = i / 80
    const y = oy - warped(u, BLUE_KNOTS, A, depth)
    if (i === 0) ctx.moveTo(ox + u * w, y)
    else ctx.lineTo(ox + u * w, y)
  }
  ctx.stroke()
  // distortion pulls the ochre peak early and low
  const pk = 0.07 + dist * 0.19
  for (let k = 0; k < 10; k++) KN[k] = OCHRE_KNOTS[k]
  KN[2] = pk
  KN[4] = pk * 2.3
  const upH = A * (0.18 + (1 - dist) * 0.44)
  ctx.strokeStyle = f.pt[1] > 0.1 ? K.ochre : K.ochreDim
  ctx.beginPath()
  for (let i = 0; i <= 80; i++) {
    const u = i / 80
    const y = oy - warped(u, KN, upH, A * 0.98)
    if (i === 0) ctx.moveTo(ox + u * w, y)
    else ctx.lineTo(ox + u * w, y)
  }
  ctx.stroke()
  dashed(ctx, ox + pk * w + 2, oy - upH, ox + w + 15, oy - upH, '#3a3833', 4, 3)
  dot(ctx, ox + w + 17, oy - upH, 3, '#3a3833')
  dashed(ctx, ox, oy + depth, ox + w - 3.5, oy + depth, '#2c4560', 4, 3)
  dot(ctx, ox, oy + depth, 3.2, f.pt[0] > 0.1 ? K.blue : '#33506e')
  dot(ctx, ox, oy, 3.2, K.ochreDim)
  dot(ctx, ox + w, oy, 2.8, K.ochreDim)

  // right: a chirp under the filter's ceiling, its tightening set by tilt; a dim twin trails it
  const rx = 177.7
  axes(ctx, rx, oy, 117.7)
  lbl(ctx, 'FILTER', 241.3, 18.7, f.pt[2] > 0.1 ? K.white : K.cream, 11, 'center')
  lbl(ctx, 'TILT', 242.7, 147, f.pt[3] > 0.1 ? K.orange : '#dc3c2a', 11, 'center')
  const amp = 26 + filt * 48
  const ceil = oy - amp
  dashed(ctx, rx - 15, ceil, 297.7, ceil, '#a9aa9e', 4, 3)
  dot(ctx, rx - 15, ceil, 3.2, '#c9cbba')
  const c = 0.1 + tilt * 0.72
  const cyc = 3.5 + Math.sin(s.t * 0.7) * 0.15
  for (let layer = 1; layer >= 0; layer--) {
    const x0 = rx + layer * 12.7
    ctx.strokeStyle = layer ? '#4a2c3c' : '#dc3c2a'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    for (let i = 0; i <= 140; i++) {
      const u = i / 140
      const ph = ((1 - c) * u + c * u * u * u * u) * cyc * TAU
      const x = x0 + u * 96
      const y = oy - Math.sin(ph) * amp
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  dot(ctx, rx, oy, 3.2, '#dc3c2a')
}
