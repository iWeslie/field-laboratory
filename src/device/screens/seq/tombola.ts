// tombola: every note drops a ball into a spinning polygon; balls bounce under gravity (on the field a wall hit
// plays the note). blue spin · ochre g-force · gray shape · orange bounce. measured on the device (gtEoxivYTl4):
// a new ball appears at the exact drum centre, released from rest, and falls at g ≈ 9 R/s² (R = circumradius);
// balls are flat blue, r ≈ 0.065 R; the drum turns clockwise for positive speed at ≈45°/s per unit; slow, the
// balls pile in the low corner and get dragged up the rising wall; with g-force 0 they float and ricochet.
import { TAU, clamp, scratch, type Frame, type ScreenMemory } from '../draw'
import { K, dot, hash, lbl, num } from '../kit'
import { crankKnob, hand } from './hand'
import { BALL_R, gapOf, sidesOf, type TombolaEngine } from '../../seq/tombola'
import type { SeqLive } from './index'
import { livePos } from './live'

type Ctx = CanvasRenderingContext2D

// geometry measured off the manual's tombola page
const N = 24
const R = 3
const CX = 160
const CY = 87.5
const RAD = 46.5

interface Tomb {
  x: Float32Array
  y: Float32Array
  vx: Float32Array
  vy: Float32Array
  /** 0 = free slot, else alive */
  alive: Uint8Array
  born: Float64Array
  angle: number
  spawn: number
  /** last top-up drop (performance.now ms) */
  refill: number
  /** polygon vertices (rotated) */
  px: Float32Array
  py: Float32Array
}

function state(m: ScreenMemory): Tomb {
  return scratch(m, 'tombola', () => ({
    x: new Float32Array(N),
    y: new Float32Array(N),
    vx: new Float32Array(N),
    vy: new Float32Array(N),
    alive: new Uint8Array(N),
    born: new Float64Array(N),
    angle: 0,
    spawn: 0,
    refill: -1e9,
    px: new Float32Array(9),
    py: new Float32Array(9),
  }))
}

function drop(s: Tomb, now: number): void {
  let slot = -1
  let oldest = 0
  for (let i = 0; i < N; i++) {
    if (!s.alive[i]) {
      slot = i
      break
    }
    if (slot < 0 || s.born[i] < s.born[oldest]) oldest = i
  }
  if (slot < 0) slot = oldest
  // at the exact centre, from rest (a hair of offset so stacked spawns separate)
  const k = s.spawn++
  s.x[slot] = CX + (hash(k * 1.7) - 0.5) * 0.4
  s.y[slot] = CY
  s.vx[slot] = 0
  s.vy[slot] = 0
  s.alive[slot] = 1
  s.born[slot] = now
}

function step(s: Tomb, sides: number, gap: number, omega: number, g: number, e: number, dt: number): void {
  for (let i = 0; i < N; i++) {
    if (!s.alive[i]) continue
    s.vy[i] += g * dt
    s.x[i] += s.vx[i] * dt
    s.y[i] += s.vy[i] * dt
    if (s.y[i] > 160) s.alive[i] = 0
    // a closed drum keeps its balls: anything that tunnelled past a wall is put back inside
    if (gap === 0) {
      const dx = s.x[i] - CX
      const dy = s.y[i] - CY
      const dd = Math.hypot(dx, dy)
      const lim = RAD * 0.86 - R
      if (dd > RAD - R) {
        s.x[i] = CX + (dx / dd) * lim
        s.y[i] = CY + (dy / dd) * lim
        s.vx[i] *= -0.4
        s.vy[i] *= -0.4
      }
    }
    for (let w = 0; w < sides; w++) {
      // the last wall can open (shape knob): balls escape through the gap
      const ax = s.px[w]
      const ay = s.py[w]
      const bx = s.px[w + 1]
      const by = s.py[w + 1]
      const ex = bx - ax
      const ey = by - ay
      const len2 = ex * ex + ey * ey
      let u = ((s.x[i] - ax) * ex + (s.y[i] - ay) * ey) / len2
      if (w === sides - 1 && gap > 0 && u > 0.5 - gap / 2 && u < 0.5 + gap / 2) continue
      u = clamp(u)
      const qx = ax + ex * u
      const qy = ay + ey * u
      let nx = CX - qx
      let ny = CY - qy
      const nl = Math.hypot(nx, ny) || 1
      nx /= nl
      ny /= nl
      // signed distance from the wall toward the inside
      const d = (s.x[i] - qx) * nx + (s.y[i] - qy) * ny
      if (d >= R || d < -R * 3) continue
      s.x[i] += nx * (R - d)
      s.y[i] += ny * (R - d)
      const wvx = -omega * (qy - CY)
      const wvy = omega * (qx - CX)
      const rvx = s.vx[i] - wvx
      const rvy = s.vy[i] - wvy
      const vn = rvx * nx + rvy * ny
      if (vn < 0) {
        const tx = rvx - vn * nx
        const ty = rvy - vn * ny
        // wall friction drags the balls along with the turning drum
        s.vx[i] = wvx + tx * 0.7 - vn * e * nx
        s.vy[i] = wvy + ty * 0.7 - vn * e * ny
      }
    }
  }
  // balls push each other apart
  for (let i = 0; i < N; i++) {
    if (!s.alive[i]) continue
    for (let j = i + 1; j < N; j++) {
      if (!s.alive[j]) continue
      const dx = s.x[j] - s.x[i]
      const dy = s.y[j] - s.y[i]
      const dd = dx * dx + dy * dy
      if (dd >= 4 * R * R || dd < 1e-6) continue
      const dl = Math.sqrt(dd)
      const nx = dx / dl
      const ny = dy / dl
      const push = (2 * R - dl) / 2
      s.x[i] -= nx * push
      s.y[i] -= ny * push
      s.x[j] += nx * push
      s.y[j] += ny * push
      const vn = (s.vx[j] - s.vx[i]) * nx + (s.vy[j] - s.vy[i]) * ny
      if (vn < 0) {
        const k = (-vn * (1 + e)) / 2
        s.vx[i] -= nx * k
        s.vy[i] -= ny * k
        s.vx[j] += nx * k
        s.vy[j] += ny * k
      }
    }
  }
}

/** the drum outline for an angle, sides and the open share of the last wall */
function drum(ctx: Ctx, angle: number, sides: number, gap: number): void {
  const px: number[] = []
  const py: number[] = []
  for (let k = 0; k <= sides; k++) {
    const a = angle + (k / sides) * TAU - Math.PI / 2
    px.push(CX + Math.cos(a) * RAD)
    py.push(CY + Math.sin(a) * RAD)
  }
  ctx.strokeStyle = '#a9acaa'
  ctx.lineWidth = 1.4
  ctx.lineJoin = 'round'
  ctx.beginPath()
  for (let w = 0; w < sides; w++) {
    const ax = px[w]
    const ay = py[w]
    const bx = px[w + 1]
    const by = py[w + 1]
    if (w === sides - 1 && gap > 0) {
      const u0 = 0.5 - gap / 2
      const u1 = 0.5 + gap / 2
      ctx.moveTo(ax, ay)
      ctx.lineTo(ax + (bx - ax) * u0, ay + (by - ay) * u0)
      ctx.moveTo(ax + (bx - ax) * u1, ay + (by - ay) * u1)
      ctx.lineTo(bx, by)
    } else {
      if (w === 0) ctx.moveTo(ax, ay)
      ctx.lineTo(bx, by)
    }
  }
  ctx.stroke()
}

/** the top row: spin arrow + speed, the crank and hand (manual mode), g-force, the bounce wedge */
function header(ctx: Ctx, f: Frame, speed: number, gf: number, bounce: number, manual: boolean): void {
  const c = f.pt[0] > 0.1 ? K.blue : '#3d5978'
  ctx.strokeStyle = c
  ctx.lineWidth = 0.95
  ctx.beginPath()
  ctx.arc(22, 16.7, 5.5, (-141 * Math.PI) / 180, (128 * Math.PI) / 180)
  ctx.stroke()
  ctx.fillStyle = c
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(12.9, 16.8)
  ctx.lineTo(20, 18.9)
  ctx.lineTo(14.9, 23.9)
  ctx.closePath()
  ctx.fill()
  ctx.lineWidth = 0.6
  ctx.stroke()
  num(ctx, String(Math.abs(speed)), 31.6, 10, 13.8, '#c9cbba', 'left', 1.15)
  const mc = manual ? K.blue : c
  crankKnob(ctx, 20.55, 36.6, 1, mc)
  hand(ctx, 36.7, 33.2, mc)
  lbl(ctx, 'G-FORCE', 207.5, 20.5, f.pt[1] > 0.1 ? K.ochre : K.ochreDim, 12, 'right')
  dot(ctx, 219.5, 16.5, 6, '#3a3834')
  dot(ctx, 219.5, 16.5, 1.6, gf > 0 ? K.cream : '#5a5e60')
  lbl(ctx, 'BOUNCE', 274.5, 20.5, K.red, 12, 'right')
  ctx.fillStyle = '#2a1c22'
  ctx.beginPath()
  ctx.moveTo(279.5, 22)
  ctx.lineTo(307, 22)
  ctx.lineTo(307, 11)
  ctx.closePath()
  ctx.fill()
  const bw = 3 + bounce * 24.5
  ctx.fillStyle = K.red
  ctx.beginPath()
  ctx.moveTo(279.5, 22)
  ctx.lineTo(279.5 + bw, 22)
  ctx.lineTo(279.5 + bw, 22 - (bw / 27.5) * 11)
  ctx.closePath()
  ctx.fill()
}

/** the device's tombola: the drum and balls as the sequencer's physics has them at the heard moment */
function drawTombolaLive(ctx: Ctx, f: Frame, live: SeqLive, e: TombolaEngine): void {
  const d = e.data
  const snap = e.snapAt(livePos(live, f.step))
  drum(ctx, snap ? snap.angle : e.angle, sidesOf(d.shape), gapOf(d.shape))
  if (snap && live.on) {
    const r = BALL_R * RAD
    for (let i = 0; i < snap.n; i++)
      dot(ctx, CX + snap.x[i] * RAD, CY + snap.y[i] * RAD, r, snap.flash[i] ? K.cream : '#4c74a0')
  }
  header(ctx, f, d.speed, d.g, d.bounce, e.manual)
}

export function drawTombola(ctx: Ctx, f: Frame, m: ScreenMemory, live: SeqLive | null = null): void {
  if (live && live.engine.id === 'tombola') return drawTombolaLive(ctx, f, live, live.engine as TombolaEngine)
  const s = state(m)
  // speed setting −10…10, clockwise for positive at ≈45°/s per unit
  const setting = Math.round((f.pv[0] - 0.5) * 20)
  const omega = (setting * 45 * Math.PI) / 180
  // g-force: 0 floats, the middle is the measured 9 R/s²
  const gf = Math.round(f.pv[1] * 20) / 10
  const g = gf * 9 * RAD
  const e = 0.3 + f.pv[3] * 0.62
  const sides = f.pv[2] < 0.33 ? 4 : f.pv[2] < 0.6 ? 5 : 6
  const gap = f.pv[2] > 0.85 ? ((f.pv[2] - 0.85) / 0.15) * 0.7 : 0
  const dt = Math.min(0.04, f.dt)
  s.angle += omega * dt
  for (let j = 0; j < f.onsets; j++) drop(s, f.now)
  // never an empty drum: a handful of balls settle in when the page appears, and it tops up when balls escape
  let alive = 0
  for (let i = 0; i < N; i++) alive += s.alive[i]
  if (!alive) {
    // the stored notes are already in the drum when the page appears: settle them before the first frame
    for (let j = 0; j < 7; j++) {
      drop(s, f.now)
      s.x[j] = CX + (hash(j * 4.1) - 0.5) * RAD * 0.9
      s.y[j] = CY + RAD * 0.35 + hash(j * 2.9) * RAD * 0.3
    }
  } else if (alive < 5 && gap === 0 && f.now - s.refill > 400) {
    drop(s, f.now)
    s.refill = f.now
  }
  // g-force 0: the balls drift and ricochet on their own
  if (g === 0)
    for (let i = 0; i < N; i++)
      if (s.alive[i] && Math.hypot(s.vx[i], s.vy[i]) < 25) {
        s.vx[i] += (hash(f.now * 0.01 + i) - 0.5) * 30
        s.vy[i] += (hash(f.now * 0.013 + i * 3) - 0.5) * 30
      }
  for (let k = 0; k <= sides; k++) {
    const a = s.angle + (k / sides) * TAU - Math.PI / 2
    s.px[k] = CX + Math.cos(a) * RAD
    s.py[k] = CY + Math.sin(a) * RAD
  }
  for (let sub = 0; sub < 3; sub++) step(s, sides, gap, omega, g, e, dt / 3)

  // the drum
  ctx.strokeStyle = '#a9acaa'
  ctx.lineWidth = 1.4
  ctx.lineJoin = 'round'
  ctx.beginPath()
  for (let w = 0; w < sides; w++) {
    const ax = s.px[w]
    const ay = s.py[w]
    const bx = s.px[w + 1]
    const by = s.py[w + 1]
    if (w === sides - 1 && gap > 0) {
      const u0 = 0.5 - gap / 2
      const u1 = 0.5 + gap / 2
      ctx.moveTo(ax, ay)
      ctx.lineTo(ax + (bx - ax) * u0, ay + (by - ay) * u0)
      ctx.moveTo(ax + (bx - ax) * u1, ay + (by - ay) * u1)
      ctx.lineTo(bx, by)
    } else {
      if (w === 0) ctx.moveTo(ax, ay)
      ctx.lineTo(bx, by)
    }
  }
  ctx.stroke()
  ctx.fillStyle = '#4c74a0'
  ctx.beginPath()
  for (let i = 0; i < N; i++) {
    if (!s.alive[i]) continue
    ctx.moveTo(s.x[i] + R, s.y[i])
    ctx.arc(s.x[i], s.y[i], R, 0, TAU)
  }
  ctx.fill()

  // top-left: spin (rotation arrow + numeral), crank knob; top-right: g-force + bounce wedge
  const c = f.pt[0] > 0.1 ? K.blue : '#3d5978'
  // the spin arrow runs clockwise and ends in a head pointing up-left (measured off the manual's tombola page)
  ctx.strokeStyle = c
  ctx.lineWidth = 0.95
  ctx.beginPath()
  ctx.arc(22, 16.7, 5.5, (-141 * Math.PI) / 180, (128 * Math.PI) / 180)
  ctx.stroke()
  ctx.fillStyle = c
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(12.9, 16.8)
  ctx.lineTo(20, 18.9)
  ctx.lineTo(14.9, 23.9)
  ctx.closePath()
  ctx.fill()
  ctx.lineWidth = 0.6
  ctx.stroke()
  num(ctx, String(Math.abs(setting)), 31.6, 10, 13.8, '#c9cbba', 'left', 1.15)
  crankKnob(ctx, 20.55, 36.6, 1, c)
  hand(ctx, 36.7, 33.2, c)
  lbl(ctx, 'G-FORCE', 207.5, 20.5, f.pt[1] > 0.1 ? K.ochre : K.ochreDim, 12, 'right')
  dot(ctx, 219.5, 16.5, 6, '#3a3834')
  // the weight dot goes dark at g-force 0
  dot(ctx, 219.5, 16.5, 1.6, gf > 0 ? K.cream : '#5a5e60')
  lbl(ctx, 'BOUNCE', 274.5, 20.5, K.red, 12, 'right')
  ctx.fillStyle = '#2a1c22'
  ctx.beginPath()
  ctx.moveTo(279.5, 22)
  ctx.lineTo(307, 22)
  ctx.lineTo(307, 11)
  ctx.closePath()
  ctx.fill()
  const bw = 3 + f.pv[3] * 24.5
  ctx.fillStyle = K.red
  ctx.beginPath()
  ctx.moveTo(279.5, 22)
  ctx.lineTo(279.5 + bw, 22)
  ctx.lineTo(279.5 + bw, 22 - (bw / 27.5) * 11)
  ctx.closePath()
  ctx.fill()
}
