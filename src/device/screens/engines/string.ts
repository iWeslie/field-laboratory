// string: an oblique waterfall of string snapshots over a dark floor grid, navy at the back to red at the front.
// the footage (mXulZ-C1XjI 2:30) shows the lines fixed in place while notes play, each one shimmering in
// brightness on its own every 0.1–0.3 s; their shape follows the knobs (smooth with a short impulse decay, the
// manual's jagged strings with a long one). left: the impulse-decay ladder (ochre), bottom-left: tension wired to
// its floor dot (blue), floor dots: detune (gray), top-right: impulse type (orange) with its bar.
import { clamp, scratch, type Frame, type ScreenMemory } from '../draw'
import { K, dot, hash, lbl, seg } from '../kit'

type Ctx = CanvasRenderingContext2D

const LINES = 16
const PTS = 22
/** the manual's waterfall runs in pairs: navy, blue, warm gray, ochre, gray, cream, red, deep red (back → front) */
const PAIRS = ['#283b51', '#3d5978', '#57503f', '#7e5f3c', '#999c9a', '#c9cbba', '#dc3c2a', '#b9282b'] as const
const COLORS = Array.from({ length: LINES }, (_, k) => PAIRS[k >> 1])

interface Strings {
  /** per line: shape seed, current brightness and when it next changes */
  seed: Float32Array
  lit: Float32Array
  next: Float64Array
}

function strings(m: ScreenMemory): Strings {
  return scratch(m, 'string', () => {
    const s = { seed: new Float32Array(LINES), lit: new Float32Array(LINES).fill(1), next: new Float64Array(LINES) }
    for (let i = 0; i < LINES; i++) s.seed[i] = hash(i * 7.1) * 100
    return s
  })
}

export function drawString(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  const s = strings(m)
  const tension = f.pv[0]
  const decay = f.pv[1]
  const detune = f.pv[2]
  // the shimmer: each line holds a brightness for 0.1–0.3 s, then jumps to another (stronger while it sounds)
  for (let i = 0; i < LINES; i++) {
    if (f.now < s.next[i]) continue
    s.next[i] = f.now + 100 + hash(f.now * 0.013 + i * 1.7) * 200
    s.lit[i] = 1 - hash(f.now * 0.007 + i * 3.1) * (0.18 + clamp(f.level) * 0.3)
  }

  // floor grid: a parallelogram whose front edge is the line feet (measured off the manual's string page)
  const BLx = 89.7
  const BLy = 114.5
  const FLx = 161.9
  const FLy = 139
  const FRx = 275.3
  const FRy = 106.9
  const BRx = FRx + BLx - FLx
  const BRy = FRy + BLy - FLy
  ctx.strokeStyle = '#16232b'
  ctx.lineWidth = 0.9
  ctx.beginPath()
  for (let r = 0; r <= 4; r++) {
    const u = r / 4
    ctx.moveTo(BLx + (FLx - BLx) * u, BLy + (FLy - BLy) * u)
    ctx.lineTo(BRx + (FRx - BRx) * u, BRy + (FRy - BRy) * u)
  }
  for (let c = 0; c <= 8; c++) {
    const u = c / 8
    ctx.moveTo(BLx + (BRx - BLx) * u, BLy + (BRy - BLy) * u)
    ctx.lineTo(FLx + (FRx - FLx) * u, FLy + (FRy - FLy) * u)
  }
  ctx.stroke()

  // the stack: oldest at the back-left, newest at the front-right. each line drops almost straight from the top
  // to a knee a third of the way down, then runs diagonally to its foot on the grid's front edge
  const freq = 2.5 + tension * 6
  // jaggedness: the manual's long impulse decay shows ragged strings, a short one the footage's smooth arcs
  const jag = 0.15 + decay * 3.2
  ctx.lineJoin = 'round'
  for (let r = 0; r < LINES; r++) {
    const tx = 79.4 + r * 7.63
    const ty = 20
    const kx = tx + 5.3
    const ky = 56.5
    const bx = FLx + r * 7.56
    const by = FLy - r * 2.14
    ctx.strokeStyle = COLORS[r]
    ctx.globalAlpha = s.lit[r]
    ctx.lineWidth = 1.15
    ctx.beginPath()
    for (let p = 0; p <= PTS; p++) {
      const u = p / PTS
      const K1 = 0.3
      let x: number
      let y: number
      if (u < K1) {
        x = tx + (kx - tx) * (u / K1)
        y = ty + (ky - ty) * (u / K1)
      } else {
        const v = (u - K1) / (1 - K1)
        x = kx + (bx - kx) * v
        y = ky + (by - ky) * v
      }
      const env = Math.sin(u * Math.PI)
      const wob = Math.sin(u * freq * 6.283 + s.seed[r]) + 0.6 * (hash(s.seed[r] + p * 1.3) - 0.5)
      const d = wob * jag * env
      if (p === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x + d, y - d * 0.3)
    }
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  // impulse-decay ladder (ochre), lit from the bottom up to the IMP tick (laid out like the manual)
  const top = 20
  const bot = 116
  const n = 25
  const impAt = Math.round((1 - decay) * (n - 1))
  seg(ctx, 31, 20.5, 41, 20.5, K.cream, 1.4)
  seg(ctx, 36, 15.5, 36, 25.5, K.cream, 1.4)
  seg(ctx, 31.5, 123, 40.5, 123, K.cream, 1.4)
  const oc = f.pt[1] > 0.1 ? K.ochre : '#8a6a44'
  for (let k = 0; k < n; k++) {
    const y = top + (k * (bot - top)) / (n - 1)
    const w = 10 + (k / (n - 1)) * 8
    seg(ctx, 67.5 - w, y + w * 0.12, 67.5, y - w * 0.06, k >= impAt ? oc : '#2a2020', 1.3)
  }
  const iy = top + (impAt * (bot - top)) / (n - 1)
  seg(ctx, 48.5, iy + 2.2, 67.5, iy - 1.2, oc, 1.4)
  lbl(ctx, 'IMP', 43, iy + 10.5, oc, 15, 'right')

  // tension: label wired to its dot on the floor
  const tdx = 100.2 + tension * 34
  const tdy = 103 - tension * 6
  const tc = f.pt[0] > 0.1 ? K.blue : '#2c4560'
  lbl(ctx, 'TENSION', 14, 145, tc, 15.3, 'left')
  ctx.strokeStyle = tc
  ctx.lineWidth = 1.1
  ctx.beginPath()
  ctx.moveTo(77, 138.5)
  ctx.lineTo(86.5, 138.5)
  ctx.lineTo(86.5, 109)
  ctx.lineTo(tdx, tdy)
  ctx.stroke()
  dot(ctx, tdx, tdy, 3.4, tc)

  // detune: two floor dots spread apart
  const spread = 3 + detune * 17.4
  dot(ctx, 227.4 - spread, 127.5 + spread * 0.274, 3.1, f.pt[2] > 0.1 ? K.white : '#c9cbba')
  dot(ctx, 227.4 + spread, 127.5 - spread * 0.274, 3.1, f.pt[2] > 0.1 ? K.white : '#c9cbba')

  // impulse type + level bar
  lbl(ctx, 'IMP TYPE', 293, 31, f.pt[3] > 0.1 ? K.orange : '#dc3c2a', 15.2, 'right')
  seg(ctx, 302, 20, 302, 79, '#2a1a1a', 1.4)
  const lv = clamp(0.08 + f.pv[3] * 0.92)
  seg(ctx, 302, 79 - lv * 59, 302, 79, K.red, 1.6)
}
