// tombola (manual p.51): every key drops a ball (that note) into a spinning drum; a ball that hits a wall plays its
// note, louder the harder it hits. blue rotation speed · ochre heaviness (g-force) · gray shape (4, 5 or 6 sides;
// turned all the way the last wall opens and balls fall out) · orange bounciness; shift + blue = manual mode (the
// knob cranks the drum by hand). the physics runs on the sequencer clock, a little ahead of what is heard, and
// keeps snapshots so the screen draws the drum as it sounds. units: the drum's circumradius = 1, y points down.
// motion constants measured on the device (screens/seq/tombola.ts): g ≈ 9 R/s² at the middle setting, ≈45°/s per
// speed unit, ball r ≈ 0.065 R.
import { Engine, clamp, type SeqCtx, type SeqNote } from './common'

export const BALL_R = 0.065
export const MAX_BALLS = 16
const DT = 1 / 240
const HIT_MIN = 0.35
const HIT_GAP = 0.07
const SNAP_EVERY = 4
const SNAPS = 48

export interface TombolaData {
  /** −10..10, clockwise for positive */
  speed: number
  /** 0..20 tenths of the measured g */
  g: number
  shape: number
  bounce: number
}

export function tombolaDefaults(): TombolaData {
  return { speed: 2, g: 10, shape: 0.7, bounce: 0.5 }
}

export interface Ball {
  key: number
  x: number
  y: number
  vx: number
  vy: number
  /** sim seconds of the last wall note */
  hitT: number
  /** sim seconds of the last wall touch (screen flash) */
  touchT: number
  /** fell out through the open wall */
  out?: boolean
}

export interface TombolaSnap {
  step: number
  angle: number
  n: number
  x: Float32Array
  y: Float32Array
  flash: Uint8Array
}

export function sidesOf(shape: number): number {
  return shape < 0.33 ? 4 : shape < 0.6 ? 5 : 6
}

/** the open share of the last wall (0 = closed) */
export function gapOf(shape: number): number {
  return shape > 0.85 ? ((shape - 0.85) / 0.15) * 0.7 : 0
}

export class TombolaEngine extends Engine<TombolaData> {
  readonly id = 'tombola' as const
  balls: Ball[] = []
  angle = 0
  /** manual mode: the crank turns the drum, its speed decays */
  manual = false
  crank = 0
  /** sim time (s) and the clock step it has reached */
  t = 0
  simStep = Number.NaN
  private frames = 0
  readonly snaps: TombolaSnap[] = []
  private pending: Ball[] = []

  omega(): number {
    return this.manual ? this.crank : (this.data.speed * 45 * Math.PI) / 180
  }

  keyDown(k: number, vel: number): boolean {
    void vel
    // a new ball at the centre, from rest (a hair of offset so stacked drops separate)
    this.pending.push({ key: k, x: (Math.random() - 0.5) * 0.01, y: 0, vx: 0, vy: 0, hitT: -1, touchT: -1 })
    return true
  }

  keyUp(): void {}

  running(): boolean {
    return this.balls.length > 0 || this.pending.length > 0
  }

  private wall(sides: number, w: number): [number, number, number, number] {
    const a0 = this.angle + (w / sides) * Math.PI * 2 - Math.PI / 2
    const a1 = this.angle + ((w + 1) / sides) * Math.PI * 2 - Math.PI / 2
    return [Math.cos(a0), Math.sin(a0), Math.cos(a1), Math.sin(a1)]
  }

  /** one physics step; wall hits hard enough become notes */
  private step(dt: number, at: number, out: SeqNote[] | null): void {
    const d = this.data
    const sides = sidesOf(d.shape)
    const gap = gapOf(d.shape)
    const omega = this.omega()
    const g = (d.g / 10) * 9
    const e = 0.3 + d.bounce * 0.62
    this.angle += omega * dt
    if (this.manual) this.crank *= Math.exp(-dt * 3)
    this.t += dt
    const R = BALL_R
    for (const b of this.balls) {
      b.vy += g * dt
      if (g === 0 && Math.hypot(b.vx, b.vy) < 0.3) {
        b.vx += (Math.random() - 0.5) * 0.6 * dt * 10
        b.vy += (Math.random() - 0.5) * 0.6 * dt * 10
      }
      b.x += b.vx * dt
      b.y += b.vy * dt
      for (let w = 0; w < sides && !b.out; w++) {
        const [ax, ay, bx, by] = this.wall(sides, w)
        const ex = bx - ax
        const ey = by - ay
        const len2 = ex * ex + ey * ey
        let u = ((b.x - ax) * ex + (b.y - ay) * ey) / len2
        if (w === sides - 1 && gap > 0 && u > 0.5 - gap / 2 && u < 0.5 + gap / 2) {
          // through the opening: once past the wall's line the ball is on its way out (no wall holds it)
          const lx = ax + ex * u
          const ly = ay + ey * u
          if ((b.x - lx) * -lx + (b.y - ly) * -ly < 0) b.out = true
          continue
        }
        u = clamp(u, 0, 1)
        const qx = ax + ex * u
        const qy = ay + ey * u
        let nx = -qx
        let ny = -qy
        const nl = Math.hypot(nx, ny) || 1
        nx /= nl
        ny /= nl
        const dist = (b.x - qx) * nx + (b.y - qy) * ny
        if (dist >= R || dist < -R * 3) continue
        b.x += nx * (R - dist)
        b.y += ny * (R - dist)
        const wvx = -omega * qy
        const wvy = omega * qx
        const rvx = b.vx - wvx
        const rvy = b.vy - wvy
        const vn = rvx * nx + rvy * ny
        if (vn < 0) {
          const tx = rvx - vn * nx
          const ty = rvy - vn * ny
          b.vx = wvx + tx * 0.7 - vn * e * nx
          b.vy = wvy + ty * 0.7 - vn * e * ny
          b.touchT = this.t
          if (out && -vn > HIT_MIN && this.t - b.hitT > HIT_GAP) {
            b.hitT = this.t
            out.push({ at, len: 1, key: b.key, vel: Math.round(clamp(30 + -vn * 32, 20, 127)) })
          }
        }
      }
      // a closed drum keeps its balls
      if (gap === 0 && !b.out) {
        const r = Math.hypot(b.x, b.y)
        if (r > 1 - R) {
          b.x *= (0.86 - R) / r
          b.y *= (0.86 - R) / r
          b.vx *= -0.4
          b.vy *= -0.4
        }
      }
    }
    // balls push each other apart
    const n = this.balls.length
    for (let i = 0; i < n; i++) {
      const p = this.balls[i]
      for (let j = i + 1; j < n; j++) {
        const q = this.balls[j]
        const dx = q.x - p.x
        const dy = q.y - p.y
        const dd = dx * dx + dy * dy
        if (dd >= 4 * R * R || dd < 1e-9) continue
        const dl = Math.sqrt(dd)
        const nx = dx / dl
        const ny = dy / dl
        const push = (2 * R - dl) / 2
        p.x -= nx * push
        p.y -= ny * push
        q.x += nx * push
        q.y += ny * push
        const vn = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny
        if (vn < 0) {
          const k = (-vn * (1 + e)) / 2
          p.vx -= nx * k
          p.vy -= ny * k
          q.vx += nx * k
          q.vy += ny * k
        }
      }
    }
    // escaped through the open wall
    this.balls = this.balls.filter((b) => Math.hypot(b.x, b.y) < 1.6)
  }

  private snap(step: number): void {
    const n = this.balls.length
    const s: TombolaSnap = {
      step,
      angle: this.angle,
      n,
      x: new Float32Array(n),
      y: new Float32Array(n),
      flash: new Uint8Array(n),
    }
    this.balls.forEach((b, i) => {
      s.x[i] = b.x
      s.y[i] = b.y
      s.flash[i] = this.t - b.hitT < 0.1 ? 1 : 0
    })
    this.snaps.push(s)
    if (this.snaps.length > SNAPS) this.snaps.shift()
  }

  /** what the drum looked like at clock step s (the newest snapshot not after it) */
  snapAt(s: number): TombolaSnap | null {
    for (let i = this.snaps.length - 1; i >= 0; i--) if (this.snaps[i].step <= s) return this.snaps[i]
    return this.snaps[0] ?? null
  }

  collect(from: number, to: number, c: SeqCtx, out: SeqNote[]): void {
    if (!Number.isFinite(this.simStep) || this.simStep < from - 4 || this.simStep > to + 4) this.simStep = from
    const dStep = DT / Math.max(1e-3, c.stepSec)
    while (this.simStep + dStep <= to) {
      if (this.pending.length) {
        this.balls.push(...this.pending.splice(0))
        if (this.balls.length > MAX_BALLS) this.balls.splice(0, this.balls.length - MAX_BALLS)
      }
      this.simStep += dStep
      this.step(DT, this.simStep, this.simStep >= from ? out : null)
      if (++this.frames % SNAP_EVERY === 0) this.snap(this.simStep)
    }
  }

  turn(i: number, shift: boolean, delta: number): number {
    const d = this.data
    const n = this.knobs.take(`${i}${shift}`, delta)
    if (i === 0) {
      if (shift) {
        // manual mode: the knob is a crank
        this.manual = true
        this.angle += delta * Math.PI * 2
        this.crank = clamp(this.crank + delta * 40, -12, 12)
        return 0.5 + clamp(this.crank / 24, -0.5, 0.5)
      }
      this.manual = false
      if (n) {
        d.speed = clamp(d.speed + n, -10, 10)
        this.changed()
      }
      return (d.speed + 10) / 20
    }
    if (shift) return this.knobs4()[i]
    if (i === 1) {
      if (n) {
        d.g = clamp(d.g + n, 0, 20)
        this.changed()
      }
      return d.g / 20
    }
    if (i === 2) d.shape = clamp(d.shape + delta, 0, 1)
    else d.bounce = clamp(d.bounce + delta, 0, 1)
    this.changed()
    return i === 2 ? d.shape : d.bounce
  }

  knobs4(): [number, number, number, number] {
    const d = this.data
    return [(d.speed + 10) / 20, d.g / 20, d.shape, d.bounce]
  }

  holding(): boolean {
    return false
  }

  stop(): void {
    this.balls = []
    this.pending = []
    this.snaps.length = 0
    this.simStep = Number.NaN
    this.now.all = true
  }

  rebase(d: number): void {
    if (Number.isFinite(this.simStep)) this.simStep += d
    for (const s of this.snaps) s.step += d
  }
}
