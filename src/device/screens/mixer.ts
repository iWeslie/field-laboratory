// mixer T1: four columns, each a VU arc with its needle, a faint track number, the pan knob and a huge
// two-digit level in the track's colour. needles follow per-track levels with vu ballistics.
import { clamp, scratch, type Frame, type ScreenMemory } from './draw'
import { ENC_FILL, K, dot, lbl, num, pill, seg, two } from './kit'

type Ctx = CanvasRenderingContext2D

/** column pitch and first column centre, measured off the manual's mixer page */
const COL = 75
const X0 = 46
/** the vu (manual p.43 measured at 3×): a flat arc, radius 43 about a pivot 69 units down (its top 26.5 units
 *  from the screen top), ±35.7°; irregular vu ticks (degrees from vertical), a thick red band from 0 to +3 laid
 *  on the outside of the arc; labels at the manual's own spots (dx from the column centre, label centre y) */
const VU_R = 43
const VU_CY = 69.4
const VU_END = 35.7
const VU_TICKS = [-35.7, -26.4, -17.3, -11.7, -6.1, -0.9, 4.3, 9.8, 14.8, 21, 26.7, 32.5, 35.7] as const
const VU_ZERO = 14.8
const MARKS: [string, number, number][] = [
  ['20', -30.8, 26.2],
  ['-10', -23.2, 21.7],
  ['-5', -6.3, 17.7],
  ['0', 12.45, 18.7],
  ['+3', 29.5, 26.4],
]
/** level → needle degrees from vertical, through the scale's labels */
const MIX_DB = [-30, -20, -10, -5, 0, 3, 6] as const
const MIX_DEG = [-39, -35.7, -26.4, -6.1, 14.8, 32.5, 37] as const
function mixDeg(level: number): number {
  const db = 20 * Math.log10(Math.max(1e-5, level) / 0.72)
  if (db <= MIX_DB[0]) return MIX_DEG[0]
  for (let k = 1; k < MIX_DB.length; k++) {
    if (db <= MIX_DB[k])
      return MIX_DEG[k - 1] + ((MIX_DEG[k] - MIX_DEG[k - 1]) * (db - MIX_DB[k - 1])) / (MIX_DB[k] - MIX_DB[k - 1])
  }
  return MIX_DEG[MIX_DEG.length - 1]
}
const rad = (deg: number): number => ((deg - 90) * Math.PI) / 180

interface Vu {
  needle: Float32Array
  vel: Float32Array
}

/** vu scale position (0 = the '20' end, 1 = past '+3') of a linear level 0..1, 0 dB at 0.72 */
const VU_DB = [-30, -20, -10, -5, 0, 3, 6] as const
const VU_AT = [-0.03, 0.04, 0.17, 0.395, 0.71, 0.97, 1.04] as const
export function vuPos(level: number): number {
  const db = 20 * Math.log10(Math.max(1e-5, level) / 0.72)
  if (db <= VU_DB[0]) return VU_AT[0]
  for (let k = 1; k < VU_DB.length; k++) {
    if (db <= VU_DB[k])
      return VU_AT[k - 1] + ((VU_AT[k] - VU_AT[k - 1]) * (db - VU_DB[k - 1])) / (VU_DB[k] - VU_DB[k - 1])
  }
  return VU_AT[VU_AT.length - 1]
}

/**
 * the field's vu needle as te's overview measures it (master out 1:38–1:42): it jumps up within a frame
 * (≥ 550°/s), falls back exponentially (τ ≈ 0.2 s) but no faster than ≈ 160°/s, never overshoots.
 * pos[i] in scale units 0..1, spanDeg = the scale's sweep in degrees.
 */
export function vuNeedle(pos: Float32Array, i: number, target: number, dt: number, spanDeg: number): number {
  const p = pos[i]
  if (target >= p) pos[i] = target
  else pos[i] = p - Math.min((p - target) * (1 - Math.exp(-dt / 0.2)), (160 / spanDeg) * dt)
  return pos[i]
}

/** a vu-ish needle: a little mass on a spring, ~300 ms to settle. integrates pos[i] / vel[i] in place */
export function vuStep(pos: Float32Array, vel: Float32Array, i: number, target: number, dt: number): number {
  const acc = 160 * (target - pos[i]) - 22 * vel[i]
  vel[i] += acc * dt
  pos[i] = clamp(pos[i] + vel[i] * dt, -0.02, 1.04)
  return pos[i]
}

/** the mixer's vu scale about the pivot (cx, cy): gray arc to 0, the red band from 0 to +3 outside the arc,
 *  ticks out to r + 5.6 (the red ones rise from the band), the labels */
export function vuScale(ctx: Ctx, cx: number, cy: number, ink: string): void {
  const r = VU_R
  ctx.strokeStyle = ink
  ctx.lineWidth = 0.6
  ctx.beginPath()
  ctx.arc(cx, cy, r, rad(-VU_END), rad(VU_ZERO))
  ctx.stroke()
  ctx.strokeStyle = K.red
  ctx.lineWidth = 2.1
  ctx.beginPath()
  ctx.arc(cx, cy, r + 1.05, rad(VU_ZERO), rad(VU_END))
  ctx.stroke()
  for (const d of VU_TICKS) {
    const a = rad(d)
    const red = d >= VU_ZERO - 0.01
    const r0 = red ? r + 2 : r
    const c = Math.cos(a)
    const s = Math.sin(a)
    seg(ctx, cx + c * r0, cy + s * r0, cx + c * (r + 5.6), cy + s * (r + 5.6), red ? K.red : ink, 0.6)
  }
  for (const [s, dx, y] of MARKS) {
    const ink2 = s === '+3' ? K.red : s === '0' ? K.cream : s === '20' ? '#5c6467' : ink
    lbl(ctx, s, cx + dx, y + 1.85, ink2, 5.3, 'center')
  }
}

export function drawMixer(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  const vu = scratch<Vu>(m, 'mixer-deg', () => ({
    needle: new Float32Array(4).fill(MIX_DEG[0]),
    vel: new Float32Array(4),
  }))
  const dt = Math.min(0.05, f.dt)
  for (let i = 1; i < 4; i++)
    seg(ctx, X0 - COL / 2 + i * COL + 1.8, 8.7, X0 - COL / 2 + i * COL + 1.8, 150.3, '#121a20', 1)
  for (let i = 0; i < 4; i++) {
    const cx = X0 + i * COL
    const muted = f.s.muted[i]
    // needle state in degrees from vertical: up within a frame, down at vu pace
    const target = muted ? MIX_DEG[0] : mixDeg(f.levels[i] * (0.35 + 0.65 * f.s.levels[i]) * 1.1)
    const n = vuNeedle(vu.needle, i, target, dt, 1)
    ctx.globalAlpha = muted ? 0.38 : 1

    // meter: faint track number behind, scale, the needle from inside the pan arc to past the ticks
    num(ctx, String(i + 1), cx, 30, 12, '#2e3436', 'center', 1.2)
    const mx = cx + 0.8
    vuScale(ctx, mx, VU_CY, K.value)
    const a = rad(n)
    seg(
      ctx,
      mx + Math.cos(a) * 25.4,
      VU_CY + Math.sin(a) * 25.4,
      mx + Math.cos(a) * 49,
      VU_CY + Math.sin(a) * 49,
      K.red,
      0.8,
    )

    // pan range arc, the tick, the pan knob with its pointer
    ctx.strokeStyle = '#2a3e56'
    ctx.lineWidth = 1.1
    ctx.beginPath()
    ctx.arc(cx, 67, 22, (-90 - 45) * (Math.PI / 180), (-90 + 45) * (Math.PI / 180))
    ctx.stroke()
    seg(ctx, cx, 55.5, cx, 61.5, '#4a5254', 1)
    const pan = clamp(f.anim.pan[i] ?? 0, -1, 1)
    const ky = 77
    dot(ctx, cx, ky, 9.4, KNOB_FILL[i])
    const pa = -Math.PI / 2 + pan * 2.2
    seg(ctx, cx, ky, cx + Math.cos(pa) * 8, ky + Math.sin(pa) * 8, K.cream, 1.5)
    dot(ctx, cx, ky, 2.3, K.cream)
    dot(ctx, cx - 15.5, 84.5, 1.2, '#3e4548')
    dot(ctx, cx + 15.5, 84.5, 1.2, '#3e4548')
    lbl(ctx, 'L', cx - 23.5, 97, '#393f41', 12.5, 'center')
    lbl(ctx, 'R', cx + 26, 97, '#393f41', 12.5, 'center')

    // the level, huge, in the track's colour (brighter while its knob moves)
    const glow = f.pt[i]
    ctx.globalAlpha = (muted ? 0.38 : 1) * (0.86 + 0.14 * glow)
    num(ctx, two(f.pv[i]), cx + 1, 113.3, 34.6, LEVEL_INK[i], 'center', glow > 0.1 ? 1.6 : 1.2)
    ctx.globalAlpha = 1
    if (muted) pill(ctx, 'MUTE', cx - 15, 101, 30, 9, K.orange, K.bg, 6.4)
  }
}

/** the level numerals: the manual's encoder tones */
const LEVEL_INK = ['#4c7497', '#8a6a44', '#5a6366', '#dc3c2a'] as const
const KNOB_FILL = [ENC_FILL[0], ENC_FILL[1], ENC_FILL[2], '#dc3c2a'] as const
