// tape reels as the field moves them (docs/research/anim-official.md §3, measured frame by frame):
//  · constant linear tape speed, ω = v / r_pack: at the start of a tape (left reel full) the left reel turns
//    250°/s and the right 626°/s at 100%, both counter-clockwise on screen while the tape runs forward
//  · spin-up τ ≈ 0.06 s, coast-down τ ≈ 0.16 s (still by ≈ 0.45 s), a position jump snaps the reels
//  · scrubbing (blue encoder) rocks the reels; the springy tape then settles with a damped oscillation that
//    flips sign every frame and loses ≈ 30 % per 40 ms
// the drawing (rings, hubs, packs, spokes) is measured off the manual's tape page; the record colours are the
// ones te's own count-in vector uses.
import { pageValueAt } from '../anim'
import { TAU, clamp, scratch, type Frame, type ScreenMemory } from './draw'
import { K, dot, ring } from './kit'

type Ctx = CanvasRenderingContext2D

/** a field tape holds 6 minutes per track at 100 % */
export const TAPE_SECONDS = 360
/** physical core / full-pack radius: 250°/s ÷ 626°/s at the start of the tape */
const CORE = 0.4
/** ω of a full reel at 100 % (rad/s) */
const W_FULL = (250 * Math.PI) / 180
/** record start ramps over ≈ 3 frames (0:25.60: −125, −150, −235, −250 °/s); play is at speed in the first */
const TAU_UP_REC = 0.06
const TAU_UP = 0.02
const TAU_DOWN = 0.16
/** scrub: reel revolutions over the blue encoder's whole travel (an endless encoder: ≈ 24 detents a turn) */
const JOG_REV = 3
/** the tape spring after a jog: 12.5 Hz (sign flips every 40 ms frame), × 0.7 amplitude per frame */
const WOB_W = 2 * Math.PI * 12.5
const WOB_DAMP = Math.log(1 / 0.7) / 0.04

export interface Reels {
  /** reel angles (rad, canvas: + = clockwise) */
  angL: number
  angR: number
  /** tape speed now (1 = 100 % forward) */
  v: number
  /** damped tape-spring wobble (rad) and its velocity, per reel */
  wob: Float32Array
  wobV: Float32Array
  /** last scrub encoder value, last tape seconds (to catch position jumps) */
  blue: number
  sec: number
  /** 0..1 of the tape wound on the left reel */
  left: number
}

export function reels(m: ScreenMemory): Reels {
  return scratch<Reels>(m, 'reels', () => ({
    angL: 0.42,
    angR: -0.6,
    v: 0,
    wob: new Float32Array(2),
    wobV: new Float32Array(2),
    blue: Number.NaN,
    sec: 0,
    left: 1,
  }))
}

/** normalised pack radius (core … 1) from the share of tape on that reel: the wound area is conserved */
function packR(share: number): number {
  return Math.sqrt(CORE * CORE + clamp(share) * (1 - CORE * CORE))
}

/**
 * advance the reels one frame. `target` = tape speed the transport asks for (0 stopped, 1 = 100 %, < 0 reverse),
 * `sec` = tape position in seconds. runs every frame (also while another screen is up) so a coast keeps going.
 */
export function stepReels(m: ScreenMemory, f: Frame, target: number, sec: number): Reels {
  const r = reels(m)
  const dt = f.dt
  const reversing = target * r.v < 0
  const tau = reversing || Math.abs(target) > Math.abs(r.v) + 1e-4 ? (f.s.recording ? TAU_UP_REC : TAU_UP) : TAU_DOWN
  r.v += (target - r.v) * (1 - Math.exp(-dt / tau))
  // the coast ends: still ≈ 0.45 s after stop (1:45.16 → 1:45.56)
  if (Math.abs(r.v) < 0.05 && target === 0) r.v = 0
  r.left = 1 - clamp(sec / TAPE_SECONDS)
  const rl = packR(r.left)
  const rr = packR(1 - r.left)
  // forward = counter-clockwise on screen = decreasing canvas angle
  r.angL -= ((W_FULL * r.v) / rl) * dt
  r.angR -= ((W_FULL * r.v) / rr) * dt
  // a jump in position (loop wrap, jump to start) snaps the reels in one frame
  const expected = r.sec + r.v * dt
  if (Math.abs(sec - expected) > 0.75 && Math.abs(r.v) < 3) {
    const d = (sec - expected) * W_FULL
    r.angL -= d / rl
    r.angR -= d / rr
  }
  r.sec = sec

  // scrub: the blue encoder on the tape page rocks the tape directly
  const blue = pageValueAt('tape', 'blue', f.now)
  if (Number.isFinite(r.blue) && blue !== r.blue) {
    const d = (blue - r.blue) * JOG_REV * TAU
    r.angL -= d / (rl / CORE)
    r.angR -= d / (rr / CORE)
    // the tape spring takes the opposite kick
    r.wobV[0] += (d / (rl / CORE)) * 15
    r.wobV[1] += (d / (rr / CORE)) * 15
  }
  r.blue = blue
  for (let k = 0; k < 2; k++) {
    // semi-implicit damped spring
    const acc = -WOB_W * WOB_W * r.wob[k] - 2 * WOB_DAMP * r.wobV[k]
    r.wobV[k] += acc * dt
    r.wob[k] += r.wobV[k] * dt
    if (Math.abs(r.wob[k]) > 0.9) r.wob[k] = Math.sign(r.wob[k]) * 0.9
    if (Math.abs(r.wob[k]) < 1e-4 && Math.abs(r.wobV[k]) < 1e-3) r.wob[k] = r.wobV[k] = 0
  }
  return r
}

// ---------------------------------------------------------------- drawing

/** reel geometry measured off the manual's tape page (320 × 160 units) */
export const RL = { x: 96, y: 59.5 }
export const RR = { x: 224, y: 59.5 }
export const RING = 36
export const HUB = 20.5
/** a full reel's pack: 0.92 of the ring (stream 48:26: the fuller reel at 3:42 reads 0.82) */
const PACK_FULL = 33

/** the manual's tape-page tones; record = te's count-in vector */
export const TAPE_INK = {
  cream: '#c9cbba',
  steel: '#999c9a',
  pack: K.pack,
  path: '#3c3b36',
  rec: '#e52817',
  /** the record dot's pack stays the tape's dark brown */
  recPack: '#4a3630',
} as const

/** drawn pack radius for a reel holding `share` of the tape (area conserving between hub and a full pack) */
export function packRadius(share: number): number {
  return Math.sqrt(HUB * HUB + clamp(share) * (PACK_FULL * PACK_FULL - HUB * HUB))
}

/** one reel: pack disc, ring, the radial spoke through the hub, hub disc, the hole with three notches, pin */
export function drawReel(ctx: Ctx, x: number, y: number, share: number, angle: number, rec: boolean): void {
  const ink = rec ? TAPE_INK.rec : TAPE_INK.cream
  const spoke = rec ? TAPE_INK.rec : TAPE_INK.steel
  const pack = packRadius(share)
  if (pack > HUB + 0.4) dot(ctx, x, y, pack, rec ? TAPE_INK.recPack : TAPE_INK.pack)
  ring(ctx, x, y, RING, ink, 1.2)
  ctx.strokeStyle = spoke
  ctx.lineWidth = 1.1
  ctx.beginPath()
  const ca = Math.cos(angle - Math.PI / 2)
  const sa = Math.sin(angle - Math.PI / 2)
  ctx.moveTo(x + ca * (RING - 3.4), y + sa * (RING - 3.4))
  ctx.lineTo(x - ca * (RING - 3.4), y - sa * (RING - 3.4))
  ctx.stroke()
  dot(ctx, x, y, HUB, ink)
  dot(ctx, x, y, 10.8, K.bg)
  // three short notches cut outward from the hole into the hub (top, lower left, lower right)
  // (manual p.39 at 2×: round-ended tabs 1.75 wide reaching 2.6 past the hole)
  ctx.strokeStyle = K.bg
  ctx.lineWidth = 1.75
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let k = 0; k < 3; k++) {
    const a = angle + (k * TAU) / 3 - Math.PI / 2
    const c = Math.cos(a)
    const s = Math.sin(a)
    ctx.moveTo(x + c * 10, y + s * 10)
    ctx.lineTo(x + c * 12.6, y + s * 12.6)
  }
  ctx.stroke()
  ctx.lineCap = 'butt'
  dot(ctx, x, y, 2.2, ink)
}
