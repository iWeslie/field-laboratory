// voltage: + and − terminals joined by a wire that goes noisy in the middle (ground noise, ochre), two keyhole
// knobs (ampere, blue · volt, orange) and a square v-meter whose two needles follow the oscillators.
import { scratch, type Frame, type ScreenMemory } from '../draw'
import { K, dot, hash, lbl, seg, strokeRR } from '../kit'
import { vuStep } from '../mixer'

type Ctx = CanvasRenderingContext2D

interface Volt {
  pos: Float32Array
  vel: Float32Array
}

function keyhole(ctx: Ctx, x: number, y: number, v: number, fill: string): void {
  const a = (-225 + v * 270) * (Math.PI / 180)
  // a long tail pointing away from the pointer (measured off the manual's voltage page)
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(a + Math.PI)
  ctx.fillStyle = fill
  ctx.fillRect(0, -4.6, 28, 9.2)
  ctx.restore()
  dot(ctx, x, y, 15.5, fill)
  dot(ctx, x, y, 4.6, K.bg)
  // pointer: a small block standing proud of the rim with a cream triangle
  const px = x + Math.cos(a) * 15
  const py = y + Math.sin(a) * 15
  ctx.save()
  ctx.translate(px, py)
  ctx.rotate(a + Math.PI / 2)
  ctx.fillStyle = fill
  ctx.fillRect(-4.3, -3.6, 8.6, 6)
  ctx.fillStyle = K.cream
  ctx.beginPath()
  ctx.moveTo(-2.1, 0.8)
  ctx.lineTo(2.1, 0.8)
  ctx.lineTo(0, -2.6)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

const SCALE = ['12', '48', '115', '230', '380'] as const
/** where the manual sets the scale numbers around the pivot (degrees, radius) */
const LABEL_DEG = [-159.7, -146.9, -133.4, -113.4, -88.7] as const
const LABEL_R = [32.8, 32.2, 32.3, 32.7, 35.2] as const

export function drawVoltage(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  const s = scratch<Volt>(m, 'voltage', () => ({ pos: new Float32Array(2), vel: new Float32Array(2) }))
  const noise = f.pv[1]

  // terminals + the wire with its noisy middle third (a maroon shadow behind)
  // geometry measured off the manual's voltage page
  const y = 32.6
  const amp = (0.12 + noise) * (3 + f.level * 9)
  for (let layer = 1; layer >= 0; layer--) {
    ctx.strokeStyle = layer ? '#3a2430' : K.cream
    ctx.lineWidth = layer ? 1.2 : 1.1
    ctx.beginPath()
    ctx.moveTo(75, y)
    ctx.lineTo(113.7, y)
    for (let i = 0; i <= 96; i++) {
      const u = i / 96
      const env = Math.sin(u * Math.PI)
      const n = (hash(i * 1.37 + Math.floor(f.t * 24) * 0.71 + layer * 9) - 0.5) * 2
      const w = Math.sin(i * (1.3 + f.pv[2] * 1.5) + f.t * 9) * 0.6 + n * 0.8
      ctx.lineTo(113.7 + u * 94.3, y + w * amp * env * (layer ? 1.6 : 1))
    }
    ctx.lineTo(245, y)
    ctx.stroke()
  }
  dot(ctx, 67, y, 8, '#dc3c2a')
  seg(ctx, 61.6, y, 72.4, y, '#120a0a', 1.3)
  seg(ctx, 67, y - 5.4, 67, y + 5.4, '#120a0a', 1.3)
  dot(ctx, 252.7, y, 8, K.slate)
  seg(ctx, 247.3, y, 258.1, y, '#0e1112', 1.3)
  // ground noise: an elbow from the − terminal to its dim label
  const gc = f.pt[1] > 0.1 ? K.ochre : '#3e3a33'
  ctx.strokeStyle = gc
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(252.7, y + 8)
  ctx.lineTo(252.7, 63.7)
  ctx.lineTo(202, 63.7)
  ctx.moveTo(202, 59.7)
  ctx.lineTo(202, 67.7)
  ctx.stroke()
  lbl(ctx, 'GROUND NOISE', 161.7, 67.7, gc, 11.3, 'center')

  // the knobs
  lbl(ctx, 'AMPERE', 77.5, 84, f.pt[0] > 0.1 ? K.blue : '#5c6467', 11.3, 'center')
  keyhole(ctx, 77.1, 112.1, f.pv[0], '#283b51')
  lbl(ctx, 'VOLT', 245.7, 84.2, f.pt[3] > 0.1 ? K.orange : '#5c6467', 11.3, 'center')
  keyhole(ctx, 246.6, 112.6, f.pv[3], '#dc3c2a')

  // v-meter: scale from lower-left to upper-right, needles pivot bottom-right
  const mx = 129.4
  const my = 81.2
  strokeRR(ctx, mx, my, 64.1, 66.8, 3, '#1c2428', 2.7)
  lbl(ctx, 'V', mx + 9.4, my + 13.6, K.cream, 10.5, 'center')
  const px = 181.5
  const py = 136.9
  const a0 = (-160 * Math.PI) / 180
  const a1 = (-90 * Math.PI) / 180
  for (let k = 0; k <= 13; k++) {
    const a = a0 + ((a1 - a0) * k) / 13
    const r0 = k === 0 || k === 13 ? 38.6 : 41.2
    seg(
      ctx,
      px + Math.cos(a) * r0,
      py + Math.sin(a) * r0,
      px + Math.cos(a) * 44.6,
      py + Math.sin(a) * 44.6,
      K.value,
      0.7,
    )
  }
  for (let k = 0; k < 5; k++) {
    const a = (LABEL_DEG[k] * Math.PI) / 180
    lbl(ctx, SCALE[k], px + Math.cos(a) * LABEL_R[k], py + Math.sin(a) * LABEL_R[k] + 2.2, K.value, 6.3, 'center', 300)
  }
  const dt = Math.min(0.05, f.dt)
  const n0 = vuStep(s.pos, s.vel, 0, f.level * (0.55 + f.pv[0] * 0.45), dt)
  const n1 = vuStep(
    s.pos,
    s.vel,
    1,
    f.level * (0.55 + f.pv[3] * 0.45) * (0.92 + 0.08 * Math.sin(f.t * 7 * (0.3 + f.pv[2]))),
    dt,
  )
  const na = a0 + (a1 - a0) * Math.min(1.05, n0)
  const nb = a0 + (a1 - a0) * Math.min(1.05, n1)
  seg(ctx, px, py, px + Math.cos(na) * 48.9, py + Math.sin(na) * 48.9, '#3d5978', 1.3)
  seg(ctx, px, py, px + Math.cos(nb) * 37, py + Math.sin(nb) * 37, '#dc3c2a', 1.3)
  dot(ctx, px, py, 2.4, '#dc3c2a')
}
