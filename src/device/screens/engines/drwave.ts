// dr wave: one big orange-red periodic wave across the screen. wave type (blue) morphs triangle → sine →
// squarish → ramp, filter (ochre) rounds the corners, phase (gray) slides it, chorus (orange) adds a ghost.
// static except when an encoder changes it (OISlOhVoSbA 12:00); touch → the pop-up (pop.ts timing).
import { TAU, scratch, type Frame, type ScreenMemory } from '../draw'
import { K, two } from '../kit'
import { popup } from '../popup'
import { newPop, popAlpha, type PopState } from './pop'

type Ctx = CanvasRenderingContext2D

const POPUPS = [['WAVE'], ['FILTER'], ['PHASE'], ['CHORUS']] as const
const FILLS = [K.navy, K.ochreDim, K.slate, '#dc3c2a'] as const

/** shape at phase x (radians) for wave type w (0..1) and sharpness k (0 = soft … 1 = hard corners) */
function shape(x: number, w: number, k: number): number {
  const sn = Math.sin(x)
  const soft = 1 - k * 0.92
  // rounded triangle, normalised so its rounded tips still reach ±1
  const tri = Math.asin(sn * (1 - soft * 0.25)) / Math.asin(1 - soft * 0.25)
  const sq = Math.tanh(sn * (1.5 + k * 8)) / Math.tanh(1.5 + k * 8)
  const fr = (x / TAU) % 1
  const ramp = Math.tanh((1 - 2 * (fr < 0 ? fr + 1 : fr)) * (2 + k * 6)) * 0.95
  if (w < 0.33) return tri + (sn - tri) * (w / 0.33)
  if (w < 0.66) return sn + (sq - sn) * ((w - 0.33) / 0.33)
  return sq + (ramp - sq) * ((w - 0.66) / 0.34)
}

interface Dr {
  pop: PopState
}

export function drawDrwave(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  const s = scratch<Dr>(m, 'drwave', () => ({ pop: newPop() }))
  const w = f.pv[0]
  const k = 1 - f.pv[1]
  const off = f.pv[2] * TAU
  const chorus = f.pv[3]
  // measured off the manual: a thin wave from the left margin, period ~56.7 units, ±17 around y 79; the
  // pop-up simply covers its right end
  const x0 = 10.3
  const x1 = 309
  const cy = 79.2
  const A = 17
  const cycles = (x1 - x0) / 56.7
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (let layer = chorus > 0.05 ? 1 : 0; layer >= 0; layer--) {
    const lo = layer ? chorus * 0.9 : 0
    ctx.strokeStyle = layer ? '#4a2420' : '#dc3c2a'
    ctx.lineWidth = layer ? 0.9 : 1.05
    ctx.beginPath()
    for (let i = 0; i <= 220; i++) {
      const u = i / 220
      const x = x0 + u * (x1 - x0)
      const y = cy - shape(u * cycles * TAU + off + lo, w, k) * A * (layer ? 0.92 : 1)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  ctx.lineCap = 'butt'
  const a = popAlpha(s.pop, f)
  if (a <= 0) return
  const pi = s.pop.idx
  ctx.globalAlpha = a
  popup(ctx, POPUPS[pi], two(f.pv[pi]), FILLS[pi], pi, 1, pi === 2 ? '#0a0b08' : K.cream)
  ctx.globalAlpha = 1
}
