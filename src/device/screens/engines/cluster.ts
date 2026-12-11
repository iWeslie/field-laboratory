// cluster: four value bubbles (their tails point like knobs) over four layered lines, flat at the ends with a
// wavy middle that follows the sound. waves (blue) · wave env (ochre) · spread (gray) · unitor (orange).
// on the device (Fi5uupWryOs 3:20) the lines are live waveforms redrawn every frame, the red (unitor) one moving
// most, growing with level and lying flat in silence; bubbles and labels are static.
import { clamp, scratch, type Frame, type ScreenMemory } from '../draw'
import { spaced } from '../digits'
import { K, dot, lbl } from '../kit'

type Ctx = CanvasRenderingContext2D

const NAMES = ['WAVES', 'WAVE ENV', 'SPREAD', 'UNITOR'] as const
const BUBBLE = ['#283b51', '#886d4c', '#999c9a', '#b9282b'] as const
const INK = [K.cream, K.cream, '#0a0b08', K.cream] as const
const LINE = ['#283b51', '#8a6a44', '#9b9e9c', '#b9282b'] as const
const LABEL = ['#34506e', '#8a6a44', '#a9acaa', '#c42a2a'] as const
/** per layer: baseline y (left end), bump centre x, bump width, bump height, drop to the right end.
 *  measured off the manual: the bumps share a right edge and widen to the left, layer by layer */
const LAYER = [
  [79.7, 182, 34, 2.2, 0.7],
  [88, 169, 66, 3.2, 0.7],
  [100.6, 160, 92, 4.2, 1.4],
  [117, 147, 132, 5.6, 1.7],
] as const

/** value bubble as the cluster page draws it: disc, a tail that points like a knob, thin spaced numerals */
function bubble(ctx: Ctx, x: number, y: number, r: number, v: number, fill: string, ink: string): void {
  const a = (-90 - 150 + clamp(v) * 300) * (Math.PI / 180)
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.moveTo(x + Math.cos(a) * (r + 3.3), y + Math.sin(a) * (r + 3.3))
  ctx.lineTo(x + Math.cos(a - 0.42) * r * 0.92, y + Math.sin(a - 0.42) * r * 0.92)
  ctx.lineTo(x + Math.cos(a + 0.42) * r * 0.92, y + Math.sin(a + 0.42) * r * 0.92)
  ctx.closePath()
  ctx.fill()
  dot(ctx, x, y, r, fill)
  spaced(ctx, String(Math.round(clamp(v) * 99)), x, y - 3.3, 6.6, ink, 5.4, 'center', 0.8)
}

interface Cl {
  ph: Float32Array
}

export function drawCluster(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  const s = scratch<Cl>(m, 'cluster', () => ({ ph: new Float32Array(4) }))
  for (let i = 0; i < 4; i++) {
    const x = 77.3 + i * 54.67
    bubble(ctx, x, 35.3, 8.5, f.pv[i], BUBBLE[i], INK[i])
    lbl(ctx, NAMES[i], x, 59.3, LABEL[i], 10.4, 'center', 200)
  }
  const waves = 1 + Math.round(f.pv[0] * 5)
  const env = 0.3 + f.pv[1] * 0.7
  const spread = 0.6 + f.pv[2] * 0.8
  const unitor = f.pv[3]
  const lv = clamp(f.level * 1.6)
  for (let l = 0; l < 4; l++) {
    s.ph[l] += f.dt * (2 + l * 1.1 + unitor * l * 2.4) * (0.3 + lv)
    const [y, bc, bw0, bh, drop] = LAYER[l]
    const bw = bw0 * spread
    const x0 = bc - bw / 2
    ctx.strokeStyle = LINE[l]
    ctx.lineWidth = 1.15
    ctx.lineJoin = 'round'
    ctx.beginPath()
    const yAt = (x: number): number => y + drop * clamp((x - 10) / 300)
    ctx.moveTo(10, y)
    ctx.lineTo(Math.max(10, x0), yAt(x0))
    for (let i = 0; i <= 64; i++) {
      const u = i / 64
      const e = Math.pow(Math.sin(u * Math.PI), 1 + (1 - env) * 2)
      const w = Math.sin(u * waves * 6.283 + s.ph[l]) + 0.35 * Math.sin(u * waves * 12.566 - s.ph[l] * 1.3)
      const sample = f.wave[(i * 4 + l * 32) % f.wave.length] ?? 0
      ctx.lineTo(x0 + u * bw, yAt(x0 + u * bw) - (w * bh + sample * bh * 0.9) * lv * (0.55 + l * 0.18) * e)
    }
    ctx.lineTo(310, y + drop)
    ctx.stroke()
  }
}
