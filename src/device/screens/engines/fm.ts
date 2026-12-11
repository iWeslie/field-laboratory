// fm: four isometric wireframe cubes (the operators). topology (gray) rearranges them between nine
// algorithms, from one serial chain to four parallel carriers; fm amount (blue) brightens the outlines;
// frequency (ochre) changes the ratio labels; detune (orange) slides them sideways. tap → the pop-up.
import { mix } from '../../../fx/ui'
import { clamp, scratch, type Frame, type ScreenMemory } from '../draw'
import { K, lbl, num, two } from '../kit'
import { popup } from '../popup'
import { newPop, popAlpha, type PopState } from './pop'

type Ctx = CanvasRenderingContext2D

/** nine algorithms as columns of stacked operators (bottom = carrier). operator ids: 0 = base, 1..3 */
const ALGOS: number[][][] = [
  [[0, 1, 2, 3]],
  [[0, 1, 2], [3]],
  [
    [0, 1],
    [2, 3],
  ],
  [[0, 1, 3], [2]],
  [[0, 1], [2], [3]],
  [[0], [1, 2, 3]],
  [[0, 2], [1], [3]],
  [[0], [1], [2, 3]],
  [[0], [1], [2], [3]],
]
/** per algorithm: x, y per operator (base, op 2, op 3, op 4), hand-placed around the manual's cluster
 *  (algorithm 4 is the manual's picture: B under "2", "34" low in the middle, "4" high on the right) */
const POS: Float32Array[] = [
  [102, 116, 136, 88, 170, 60, 204, 32],
  [110, 116, 126, 74, 142, 32, 190, 96],
  [119, 106, 122, 56, 176, 94, 178, 47],
  [112, 116, 128, 74, 186, 92, 144, 32],
  [119, 106, 122, 56, 165.5, 83, 211, 60.5],
  [100, 102, 150, 116, 166, 74, 182, 32],
  [112, 106, 156, 85, 114, 56, 202, 62],
  [100, 96, 144, 74, 190, 104, 192, 57],
  [96, 94, 138, 72, 180, 94, 222, 72],
].map((a) => new Float32Array(a))
const RATIOS = [
  ['2', '34', '4'],
  ['2', '3', '4'],
  ['1', '2', '4'],
  ['3', '5', '7'],
  ['2', '4', '8'],
  ['1', '3', '9'],
  ['12', '2', '6'],
  ['4', '8', '16'],
]
const LABEL_COLORS = [K.blueMid, '#c8302a', K.cream, K.ochreDim]
const DETUNE_DIR = [1, -1, 1, -1]
const ORDER = new Int8Array(4)
const POPUPS = [['FM', 'AMT.'], ['FREQ'], ['TOPO-', 'LOGY'], ['DETUNE']] as const
const FILLS = [K.navy, K.ochreDim, K.slate, '#dc3c2a'] as const

interface Fm {
  x: Float32Array
  y: Float32Array
  pop: PopState
}

function cube(ctx: Ctx, x: number, y: number, r: number, outline: string): void {
  const dx = r * 0.866
  const dy = r * 0.5
  ctx.strokeStyle = '#3a3a38'
  ctx.lineWidth = 1
  ctx.beginPath()
  // the hidden + visible inner edges (wireframe)
  ctx.moveTo(x, y)
  ctx.lineTo(x, y + r)
  ctx.moveTo(x, y)
  ctx.lineTo(x - dx, y - dy)
  ctx.moveTo(x, y)
  ctx.lineTo(x + dx, y - dy)
  ctx.moveTo(x, y)
  ctx.lineTo(x, y - r)
  ctx.moveTo(x, y)
  ctx.lineTo(x - dx, y + dy)
  ctx.moveTo(x, y)
  ctx.lineTo(x + dx, y + dy)
  ctx.stroke()
  ctx.strokeStyle = outline
  ctx.lineWidth = 1.05
  ctx.beginPath()
  ctx.moveTo(x, y - r)
  ctx.lineTo(x + dx, y - dy)
  ctx.lineTo(x + dx, y + dy)
  ctx.lineTo(x, y + r)
  ctx.lineTo(x - dx, y + dy)
  ctx.lineTo(x - dx, y - dy)
  ctx.closePath()
  ctx.stroke()
}

export function drawFm(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  const s = scratch<Fm>(m, 'fm', () => ({ x: new Float32Array(4), y: new Float32Array(4), pop: newPop() }))
  const amt = f.pv[0]
  const ratios = RATIOS[Math.min(RATIOS.length - 1, Math.floor(f.pv[1] * RATIOS.length))]
  // topology steps through the algorithms: the cubes jump to the new arrangement (no tween, like every detent)
  const a0 = Math.round(clamp(f.pv[2]) * (ALGOS.length - 1))
  const det = (f.pv[3] - 0.5) * 2
  for (let i = 0; i < 4; i++) {
    s.x[i] = POS[a0][i * 2] + DETUNE_DIR[i] * det * (6 + (i % 2) * 6)
    s.y[i] = POS[a0][i * 2 + 1]
  }
  // outlines brighten with fm amount (static otherwise: no envelope pulsing on the device)
  const glow = clamp(0.15 + amt * 0.5)
  const outline = mix('#1d2c3e', '#3d5978', glow)
  const r = 31
  // draw back to front (higher on screen first)
  for (let i = 0; i < 4; i++) ORDER[i] = i
  for (let i = 1; i < 4; i++) {
    const v = ORDER[i]
    let j = i - 1
    while (j >= 0 && s.y[ORDER[j]] > s.y[v]) {
      ORDER[j + 1] = ORDER[j]
      j--
    }
    ORDER[j + 1] = v
  }
  for (let o = 0; o < 4; o++) {
    const i = ORDER[o]
    cube(ctx, s.x[i], s.y[i], r, outline)
    const c = LABEL_COLORS[i]
    if (i === 0) lbl(ctx, 'B', s.x[i], s.y[i] + 11, c, 30, 'center', 200)
    else num(ctx, ratios[i - 1], s.x[i], s.y[i] - 11, 22, c, 'center', 1.1)
  }

  // pop-up for the knob being turned
  const a = popAlpha(s.pop, f)
  if (a <= 0) return
  const pi = s.pop.idx
  ctx.globalAlpha = a
  popup(ctx, POPUPS[pi], two(f.pv[pi]), FILLS[pi], pi, 1, pi === 2 ? '#0a0b08' : K.cream)
  ctx.globalAlpha = 1
}
