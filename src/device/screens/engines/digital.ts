// digital: a constellation of coloured dots joined by maroon lines. each knob moves its own vertex (blue a
// navy one, ochre the far ochre one, gray the cream top, orange the red centre); digitalness snaps them to a
// coarse grid. static between encoder moves (iTeRleg7vPc 6:40); touch → the pop-up (pop.ts timing).
import { scratch, type Frame, type ScreenMemory } from '../draw'
import { K, dot, seg, two } from '../kit'
import { popup } from '../popup'
import { newPop, popAlpha, type PopState } from './pop'

type Ctx = CanvasRenderingContext2D

/** vertices: 0 cream top · 1–3 navy · 4 red centre · 5 ochre far right */
// measured off the manual's digital page (all knobs at noon put the vertices exactly there)
const BASE = [123, 37.7, 113.3, 68.3, 113.3, 113.7, 140, 121, 149.7, 90.7, 252.7, 53] as const
const EDGES = [0, 1, 1, 2, 2, 3, 3, 4, 4, 0, 2, 5, 4, 5] as const
const COLORS = ['#c9cbba', '#3d5978', '#3d5978', '#3d5978', '#dc3c2a', '#7e5f3c'] as const
const POPUPS = [['WAVE', 'SHAPER'], ['OCTAVE'], ['RING', 'MOD'], ['DIGITAL']] as const
const FILLS = [K.navy, K.ochreDim, K.slate, '#dc3c2a'] as const

interface Dg {
  x: Float32Array
  y: Float32Array
  pop: PopState
}

export function drawDigital(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  const s = scratch<Dg>(m, 'digital', () => ({ x: new Float32Array(6), y: new Float32Array(6), pop: newPop() }))
  const shaper = f.pv[0]
  const octave = f.pv[1]
  const ring = f.pv[2]
  const digi = f.pv[3]
  const grid = 1 + digi * 9
  for (let i = 0; i < 6; i++) {
    let x: number = BASE[i * 2]
    let y: number = BASE[i * 2 + 1]
    if (i === 1) {
      x -= (shaper - 0.5) * 40
      y += (shaper - 0.5) * 16
    } else if (i === 5) {
      x -= (1 - octave) * 40
      y += (octave - 0.5) * 30
    } else if (i === 0) {
      x += (ring - 0.5) * 50
      y += Math.abs(ring - 0.5) * 12
    } else if (i === 4) {
      x += (digi - 0.5) * 24
      y -= (digi - 0.5) * 20
    }
    // digitalness: positions snap to a grid that gets coarser
    x = Math.round(x / grid) * grid
    y = Math.round(y / grid) * grid
    // vertices jump with each detent
    s.x[i] = x
    s.y[i] = y
  }
  for (let e = 0; e < EDGES.length; e += 2) {
    const a = EDGES[e]
    const b = EDGES[e + 1]
    seg(ctx, s.x[a], s.y[a], s.x[b], s.y[b], '#482b3b', 1)
  }
  for (let i = 0; i < 6; i++) dot(ctx, s.x[i], s.y[i], 3.1, COLORS[i])

  const a = popAlpha(s.pop, f)
  if (a <= 0) return
  const pi = s.pop.idx
  ctx.globalAlpha = a
  popup(ctx, POPUPS[pi], two(f.pv[pi]), FILLS[pi], pi, 1, pi === 2 ? '#0a0b08' : K.cream)
  ctx.globalAlpha = 1
}
