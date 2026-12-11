// mixer T2 eq and T4 master out (docs/research/screens.md §8, research/fx-b.md §6).
import { clamp, scratch, type Frame, type ScreenMemory } from './draw'
import { ENC, K, dot, fillRR, lbl, lblWidth, num, rr, seg, strokeRR, two } from './kit'
import { vuNeedle, vuPos } from './mixer'

type Ctx = CanvasRenderingContext2D

// geometry measured off the manual's eq and master out pages (320 × 160 units)
const TICKS = 18
const T_TOP = 44
const T_BOT = 119
const HANDLE_FILL = ['#4c6a8c', '#7e5f3c', '#5d676b', '#dc3c2a'] as const
const TICK_INK = '#3e4446'

/** a vertical fader: 18 ticks with a longer centre tick; `lit` (0..1) brightens ticks from the bottom */
function ticks(ctx: Ctx, cx: number, half: number, lit: number, top = T_TOP, bot = T_BOT): void {
  for (let k = 0; k < TICKS; k++) {
    const y = top + (k * (bot - top)) / (TICKS - 1)
    const fromBottom = (TICKS - 1 - k) / (TICKS - 1)
    const w = k === 9 ? half * 2 : half
    seg(ctx, cx - w, y, cx + w, y, fromBottom < lit ? '#646b6d' : TICK_INK, 1)
  }
}

const faderY = (v: number, top = T_TOP, bot = T_BOT): number => bot - clamp(v) * (bot - top)

function handle(ctx: Ctx, cx: number, y: number, w: number, fill: string, glow: number): void {
  fillRR(ctx, cx - w / 2, y - 4.75, w, 9.5, 1, fill)
  if (glow > 0.05) {
    ctx.globalAlpha = glow
    strokeRR(ctx, cx - w / 2 - 1.5, y - 6.25, w + 3, 12.5, 2, K.cream, 0.8)
    ctx.globalAlpha = 1
  }
  seg(ctx, cx - w / 2 + 1.2, y, cx + w / 2 - 1.2, y, K.cream, 1.1)
}

function bandEnergy(f: Frame, a: number, b: number): number {
  let s = 0
  for (let i = a; i < b; i++) s += f.spec[i]
  return clamp((s / (b - a)) * 1.6)
}

const xs = [47, 122, 197] as const
/** the band labels sit a little off their faders and are set tracked out, like the manual's */
const FREQ_X = [49.9, 122.2, 199.3] as const
const FREQ_TRACK = [0.75, 1.35, 0.7] as const

/** a label drawn character by character with extra tracking, centred on x */
function tracked(ctx: Ctx, s: string, x: number, y: number, color: string, size: number, track: number): void {
  let w = -track
  for (const ch of s) w += lblWidth(ch, size) + track
  let cx = x - w / 2
  for (const ch of s) {
    const cw = lblWidth(ch, size)
    if (ch !== ' ') lbl(ctx, ch, cx + cw / 2, y, color, size, 'center')
    cx += cw + track
  }
}
const FREQS = ['100 HZ', '1 KHZ', '10 KHZ'] as const
const NAMES = ['LOW', 'MID', 'HIGH'] as const
const BAND_LO = [0, 14, 40] as const
const BAND_HI = [14, 40, 64] as const
const ys = new Float32Array(3)

/** the eq page's toggles (parity B8: taps switch a band / the whole eq off); null = all on */
let eqSource: () => { on: boolean; bands: readonly boolean[] } | null = () => null

export function setEqScreenSource(f: () => { on: boolean; bands: readonly boolean[] } | null): void {
  eqSource = f
}

export function drawEq(ctx: Ctx, f: Frame): void {
  seg(ctx, 85, 9, 85, 150, '#121a20', 1)
  seg(ctx, 235, 9, 235, 150, '#121a20', 1)
  let tg: { on: boolean; bands: readonly boolean[] } | null = null
  try {
    tg = eqSource()
  } catch {
    tg = null
  }
  const live = (i: number): boolean => !tg || (tg.on && tg.bands[i] !== false)
  const amount = f.pv[3]
  for (let i = 0; i < 3; i++) {
    ctx.globalAlpha = live(i) ? 1 : 0.32
    tracked(ctx, FREQS[i], FREQ_X[i], 27.4, '#303535', 10.7, FREQ_TRACK[i])
    ticks(ctx, xs[i], 5, live(i) ? bandEnergy(f, BAND_LO[i], BAND_HI[i]) : 0)
    lbl(ctx, NAMES[i], xs[i] + 1.3, 147, K.cream, 15.2, 'center')
    ctx.globalAlpha = 1
  }
  // plum shelving response threaded through the handles, overshooting at the ends, flattening toward clean
  // (a band switched off is heard flat, so the curve runs through the middle there)
  const mid = faderY(0.5)
  for (let i = 0; i < 3; i++) ys[i] = live(i) ? mid + (faderY(f.pv[i]) - mid) * (0.25 + 0.75 * amount) : mid
  const e0 = ys[0] + (ys[0] - ys[1]) * 0.16
  const e2 = ys[2] + (ys[2] - ys[1]) * 0.16
  ctx.strokeStyle = K.plum
  ctx.lineWidth = 1.1
  ctx.beginPath()
  ctx.moveTo(10, e0)
  ctx.lineTo(34, e0)
  ctx.bezierCurveTo(44, e0, 52, ys[0], 58, ys[0] + (ys[1] - ys[0]) * 0.12)
  ctx.bezierCurveTo(80, ys[0] + (ys[1] - ys[0]) * 0.55, 96, ys[1], xs[1], ys[1])
  ctx.bezierCurveTo(148, ys[1], 164, ys[2] + (ys[1] - ys[2]) * 0.55, 186, ys[2] + (ys[1] - ys[2]) * 0.12)
  ctx.bezierCurveTo(192, ys[2], 200, e2, 210, e2)
  ctx.lineTo(234, e2)
  ctx.stroke()
  for (let i = 0; i < 3; i++) {
    ctx.globalAlpha = live(i) ? 1 : 0.4
    handle(ctx, xs[i], faderY(f.pv[i]), 20, f.pt[i] > 0.1 ? ENC[i] : HANDLE_FILL[i], f.pt[i])
    ctx.globalAlpha = 1
    if (tg && tg.on && tg.bands[i] === false) lbl(ctx, 'OFF', xs[i] + 1, 38, K.red, 9, 'center', 400)
  }

  // amount: max eq ↔ clean (the whole eq off: CLEAN lights, MAX EQ dims)
  ctx.globalAlpha = tg && !tg.on ? 0.3 : 1
  fillRR(ctx, 238, 10.5, 69.5, 16, 2.5, '#b9282b')
  lbl(ctx, 'MAX EQ', 272.5, 24.2, K.bg, 14.8, 'center')
  ticks(ctx, 272, 5, 0)
  handle(ctx, 272, faderY(amount), 20, HANDLE_FILL[3], f.pt[3])
  ctx.globalAlpha = 1
  fillRR(ctx, 238, 133.5, 69.5, 16, 2.5, tg && !tg.on ? K.white : K.cream)
  lbl(ctx, 'CLEAN', 273.3, 147, K.bg, 14.8, 'center')
}

// ---------------------------------------------------------------- master out

interface Out {
  pos: Float32Array
  vel: Float32Array
  peakAt: Float32Array
}

const VU_INK = '#4a4f50'

/** a cream vu panel at x (72 × 40) with the black pivot hump; red = output, black = after the drive */
function vuFace(ctx: Ctx, x: number, letter: string, red: number, black: number): void {
  const y = 37
  const w = 71.5
  const h = 40
  fillRR(ctx, x, y, w, h, 2.5, '#c9cbba')
  ctx.save()
  rr(ctx, x, y, w, h, 2.5)
  ctx.clip()
  // scale geometry measured off the manual's master out page: a shallow arc, 14 ticks, the red zone from 0 up
  const cx = x + 35.2
  const cy = 96.6
  const r = 43.1
  const a0 = (-90 - 34.9) * (Math.PI / 180)
  const a1 = (-90 + 34.9) * (Math.PI / 180)
  const at = (u: number): number => a0 + (a1 - a0) * u
  const z = 0.705
  ctx.strokeStyle = VU_INK
  ctx.lineWidth = 0.9
  ctx.beginPath()
  ctx.arc(cx, cy, r, a0, at(z))
  ctx.stroke()
  // red zone: a wedge that thickens toward +3
  ctx.fillStyle = '#dc3c2a'
  ctx.beginPath()
  ctx.arc(cx, cy, r + 0.5, at(z), a1)
  ctx.arc(cx, cy, r - 3, a1, at(z), true)
  ctx.closePath()
  ctx.fill()
  for (let i = 0; i <= 13; i++) {
    const u = i / 13
    const a = at(u)
    const l = i === 0 ? 5.4 : 4.3
    seg(
      ctx,
      cx + Math.cos(a) * r,
      cy + Math.sin(a) * r,
      cx + Math.cos(a) * (r + l),
      cy + Math.sin(a) * (r + l),
      u > z - 0.01 ? '#dc3c2a' : VU_INK,
      0.8,
    )
  }
  lbl(ctx, '20', x + 5.2, 54.2, VU_INK, 5.3, 'center')
  lbl(ctx, '-10', x + 12.1, 50, VU_INK, 5.3, 'center')
  lbl(ctx, '-5', x + 29.7, 45.4, VU_INK, 5.3, 'center')
  lbl(ctx, '0', x + 48.4, 47.1, '#1c1d1c', 5.3, 'center')
  lbl(ctx, '+3', x + 65.2, 54.8, '#dc3c2a', 5.3, 'center')
  lbl(ctx, letter, x + 36.6, 67.5, '#151515', 15.4, 'center')
  const nb = at(clamp(black, -0.02, 1.02))
  const nr = at(clamp(red, -0.02, 1.02))
  seg(
    ctx,
    cx + Math.cos(nb) * 26.5,
    cy + Math.sin(nb) * 26.5,
    cx + Math.cos(nb) * 50.5,
    cy + Math.sin(nb) * 50.5,
    '#101010',
    1.3,
  )
  seg(
    ctx,
    cx + Math.cos(nr) * 26,
    cy + Math.sin(nr) * 26,
    cx + Math.cos(nr) * 49.5,
    cy + Math.sin(nr) * 49.5,
    '#dc3c2a',
    1.1,
  )
  // the black pivot hump
  dot(ctx, x + 35, 95.7, 23.9, K.bg)
  ctx.restore()
}

export function drawMasterOut(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  const o = scratch<Out>(m, 'out', () => ({
    pos: new Float32Array(4),
    vel: new Float32Array(4),
    peakAt: new Float32Array(2).fill(-1e9),
  }))
  const dt = Math.min(0.05, f.dt)
  const gl = f.pv[0]
  const gr = f.pv[1]
  const drive = f.pv[2]
  const rel = f.pv[3]
  seg(ctx, 85, 9, 85, 150, '#121a20', 1)
  seg(ctx, 235, 9, 235, 150, '#121a20', 1)

  // master l / r faders
  lbl(ctx, 'MASTER', 45.5, 25, '#5c6467', 10.7, 'center')
  for (let k = 0; k < 2; k++) {
    const cx = 34.5 + k * 21.5
    ticks(ctx, cx, 5, 0, 40, 116)
    handle(ctx, cx, faderY(k ? gr : gl, 40, 116), 20.5, f.pt[k] > 0.1 ? ENC[k] : HANDLE_FILL[k], f.pt[k])
    strokeRR(ctx, cx - 7, 128, 14, 13.5, 0.5, '#3a3f40', 1)
    lbl(ctx, k ? 'R' : 'L', cx, 138.5, '#3e4446', 10, 'center')
  }

  // shift lock bracket over two cream vu meters: red = output, black = after the drive's gain reduction
  ctx.strokeStyle = K.plum
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(122.5, 27.5)
  ctx.lineTo(122.5, 22)
  ctx.lineTo(140, 22)
  ctx.moveTo(179, 22)
  ctx.lineTo(197.5, 22)
  ctx.lineTo(197.5, 27.5)
  ctx.stroke()
  lbl(ctx, 'SHIFT LOCK', 160, 24.5, '#b0b2a8', 5.2, 'center')
  for (let k = 0; k < 2; k++) {
    // red = the output after the master level, black = the same after the drive's gain reduction
    const lv = f.level * ((k ? gr : gl) / 0.8) * (k ? 0.97 : 1)
    const target = vuPos(lv)
    const red = vuNeedle(o.pos, k, target, dt, 69.8)
    const grd = drive * drive * Math.max(0, target - 0.35) * 1.3
    const black = vuNeedle(o.pos, k + 2, Math.max(-0.03, target - grd), dt, 69.8)
    if (red > 0.96) o.peakAt[k] = f.now
    const x = k ? 161.5 : 86.5
    vuFace(ctx, x, k ? 'R' : 'L', red, black)
    lbl(ctx, 'PEAK', x + 36.5, 91, '#3e4446', 10, 'center')
    dot(ctx, x + 61, 88, 3, f.now - o.peakAt[k] < 1500 ? K.red : '#2a2224')
    lbl(ctx, k ? 'RIGHT' : 'LEFT', x + 3.5, 107.5, k ? K.ochre : K.blueMid, 5.6, 'left')
    num(ctx, two(k ? gr : gl), x + 6.5, 113.3, 34.6, f.pt[k] > 0.1 ? K.white : K.value, 'left', 1.15)
  }

  // drive + release
  lbl(ctx, 'DRIVE', 273.5, 25, '#5c6467', 10.7, 'center')
  num(ctx, two(drive), 273.5, 38, 23.5, f.pt[2] > 0.1 ? K.white : K.value, 'center', 1.1)
  lbl(ctx, 'RELEASE', 273.5, 92, '#5c6467', 10.7, 'center')
  num(ctx, two(rel), 273.5, 102, 23.5, '#dc3c2a', 'center', f.pt[3] > 0.1 ? 1.5 : 1.1)
}
