// dimension: an x/y scope with lissajous loops (the field plots its live stereo output), the waveform column
// on the left (blue), stereo modulation slider (ochre), filter freq readout (gray) and the resonance peak (orange).
import { TAU, clamp, scratch, type Frame, type ScreenMemory } from '../draw'
import { spaced } from '../digits'
import { K, dashed, lbl, rr, seg, strokeRR } from '../kit'

type Ctx = CanvasRenderingContext2D

// geometry measured off the manual's dimension page
const AXIS_X = 69
const Y0 = 22
const Y1 = 138
const CX = 168.5
const CY = 77
const HALF = 52.5
const WAVES = 6
const GRID = '#1e1e1b'

function icon(ctx: Ctx, i: number, x: number, y: number, c: string): void {
  ctx.strokeStyle = c
  ctx.lineWidth = 1.1
  ctx.lineJoin = 'round'
  if (i === 0 || i === 5) {
    strokeRR(ctx, x + 0.3, y - 6.7, 36.5, 13.4, 2.5, c, 1.1)
    lbl(ctx, 'NOISE', x + 18.6, y + 4, c, 10.9, 'center', 500)
    return
  }
  ctx.beginPath()
  if (i === 1) {
    // pulse: a low line with two narrow round-topped pulses
    ctx.moveTo(x - 1.3, y + 6.3)
    for (const bx of [x + 8.4, x + 25.3]) {
      ctx.lineTo(bx, y + 6.3)
      ctx.lineTo(bx, y - 4.6)
      ctx.arc(bx + 1.85, y - 4.6, 1.85, Math.PI, 0)
      ctx.lineTo(bx + 3.7, y + 6.3)
    }
    ctx.lineTo(x + 35.6, y + 6.3)
  } else if (i === 2) {
    // square: starts low
    ctx.moveTo(x - 1.3, y + 6.4)
    ctx.lineTo(x + 8.4, y + 6.4)
    ctx.lineTo(x + 8.4, y - 6.4)
    ctx.lineTo(x + 17.1, y - 6.4)
    ctx.lineTo(x + 17.1, y + 6.4)
    ctx.lineTo(x + 26.4, y + 6.4)
    ctx.lineTo(x + 26.4, y - 6.4)
    ctx.lineTo(x + 35.6, y - 6.4)
  } else {
    // saw: three ramps (two when the sub tag sits on the third)
    const n = i === 4 ? 2 : 3
    ctx.moveTo(x + 0.3, y + 6.7)
    for (let k = 0; k < n; k++) {
      const x1 = x + 0.3 + (k + 1) * 12.2
      ctx.lineTo(x1, y - 6.7)
      if (k < 2) ctx.lineTo(x1, y + 6.7)
    }
    if (i === 4) ctx.lineTo(x + 35, y - 6.7)
  }
  ctx.stroke()
  if (i === 4) {
    rr(ctx, x + 21.6, y - 4.7, 21.7, 9.7, 3)
    ctx.fillStyle = K.bg
    ctx.fill()
    strokeRR(ctx, x + 21.6, y - 4.7, 21.7, 9.7, 3, c, 1.1)
    lbl(ctx, 'SUB', x + 32.45, y + 3.3, c, 9.4, 'center', 500)
  }
}

interface Dim {
  /** auto-gain of the x trace (the scope normalises the output) */
  g: number
  /** smoothed audio presence 0..1: the loops open with sound and fold to a bowed line in silence */
  env: number
  /** the detune beat between the two stereo voices (rad) */
  beat: number
  /** loop phase, scrambled by the audio every frame */
  ph: number
}

const N = 192
const XS = new Float32Array(N)
const YS = new Float32Array(N)

/**
 * the live x / y trace. x = the output normalised to the -1 · 1 rails, y = the stereo difference (small at low
 * STEREO: a thin ribbon of crossing loops, the big ∞ of the manual at higher settings). redrawn from the audio
 * every frame; with no sound it folds to a thin, slightly bowed horizontal line (BgUgYuE1oHY 0:07–0:16, stream
 * 52:42).
 */
function trace(ctx: Ctx, f: Frame, s: Dim, mod: number, wi: number): void {
  const w = f.wave
  const n = w.length
  let peak = 0
  let acc = 0
  for (let i = 0; i < n; i += 2) {
    const a = Math.abs(w[i])
    if (a > peak) peak = a
    acc += w[i] * (i & 2 ? 1 : -1)
  }
  const on = clamp(peak * 6)
  s.env += (on - s.env) * (on > s.env ? 0.5 : 0.1)
  s.g = Math.max(peak, s.g * 0.92, 1e-4)
  // the two voices drift against each other; the audio itself scrambles the phase every frame while it sounds
  s.beat += f.dt * (0.9 + mod * 2.2)
  if (s.env > 0.02) s.ph += f.dt * 9 + (acc / s.g) * 0.9
  const nu = 2 + 1.7 * (0.5 + 0.5 * Math.sin(s.beat))
  const ax = HALF * 0.95
  const ay = (3.6 + mod * 24) * s.env
  // a touch of the waveform's harmonics in x (saw / pulse lean the loops), noise roughens both axes
  const hx = wi === 1 ? 0.1 : wi === 3 || wi === 4 ? 0.07 : 0
  const nz = wi === 0 || wi === 5 ? 0.25 * s.env : 0
  for (let i = 0; i < N; i++) {
    const th = (i / (N - 1)) * TAU * 2
    let x = Math.cos(th) * (1 - hx) + Math.cos(th * 2 + s.ph * 0.3) * hx
    let y = Math.sin(nu * th + s.ph)
    if (nz > 0) {
      x += (w[(i * 5) % n] / s.g) * nz * 0.3
      y += (w[(i * 11) % n] / s.g) * nz
    }
    XS[i] = CX + x * ax
    // silence leaves the bowed line
    YS[i] = CY + y * ay + (1 - x * x) * 1.4 - 0.7
  }
  ctx.strokeStyle = '#4c7497'
  ctx.lineWidth = 1.15
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(XS[0], YS[0])
  for (let i = 1; i < N; i++) ctx.lineTo(XS[i], YS[i])
  ctx.stroke()
}

export function drawDimension(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  const s = scratch<Dim>(m, 'dimension', () => ({ g: 1, env: 0, beat: 0, ph: 0 }))
  const wi = Math.min(WAVES - 1, Math.floor(f.pv[0] * WAVES))
  const mod = f.pv[1]
  const cut = f.pv[2]
  const res = f.pv[3]

  // header
  lbl(ctx, 'WAVEFORM', 12, 17.3, f.pt[0] > 0.1 ? K.blue : '#2c4560', 10.7)
  lbl(ctx, 'STEREO', 75.3, 17.3, f.pt[1] > 0.1 ? K.ochre : K.ochreDim, 10.7)
  seg(ctx, 118, 13.5, 152, 13.5, '#2e2b26', 1)
  const sx = 120 + mod * 30
  seg(ctx, sx - 7.5, 13.5, sx + 7.5, 13.5, f.pt[1] > 0.1 ? K.ochre : '#8a6a44', 1.1)
  seg(ctx, sx, 10, sx, 17, '#a08060', 1)
  lbl(ctx, 'FILTER FREQ', 159.3, 17.3, '#5c6467', 10.7)
  // the band as two wide-pitched numbers joined by a long dash, right-aligned before RES
  const lo = Math.round(60 + cut * cut * 900)
  const fc = f.pt[2] > 0.1 ? K.white : K.cream
  const hiW = spaced(ctx, String(lo * 3 + 120), 282.7, 10.5, 7.1, fc, 6.6, 'right', 1.1)
  seg(ctx, 282.7 - hiW - 12, 14, 282.7 - hiW - 5, 14, fc, 1.1)
  spaced(ctx, String(lo), 282.7 - hiW - 16, 10.5, 7.1, fc, 6.6, 'right', 1.1)
  lbl(ctx, 'RES', 308.4, 17.3, f.pt[3] > 0.1 ? K.orange : '#dc3c2a', 10.5, 'right')

  // waveform column on a ticked axis
  seg(ctx, AXIS_X, Y0, AXIS_X, Y1, '#a9acaa', 1)
  for (let k = 0; k <= 6; k++) {
    const y = Y0 + (k * (Y1 - Y0)) / 6
    seg(ctx, AXIS_X - 5.5, y, AXIS_X, y, '#a9acaa', 1)
  }
  for (let i = 0; i < WAVES; i++) {
    const y = 31.5 + i * 19.33
    if (i === wi) {
      rr(ctx, 10, y - 9.5, 59, 19, 0.5)
      ctx.fillStyle = '#121a22'
      ctx.fill()
      ctx.strokeStyle = f.pt[0] > 0.1 ? K.blue : '#4c7497'
      ctx.lineWidth = 1
      ctx.stroke()
    }
    icon(ctx, i, 13, y, i === wi ? '#4c7497' : '#2c4560')
  }

  // the x / y field: faint grid rows from the axis to the right frame (none through the centre), dashed -1 · 1
  // rails, the frame's ticks pointing in
  for (const k of [0, 1, 2, 4, 5, 6]) {
    const y = Y0 + (k * (Y1 - Y0)) / 6
    seg(ctx, AXIS_X, y, k === 0 || k === 6 ? 308.1 : 302, y, GRID, 0.9)
  }
  seg(ctx, 308.1, Y0, 308.1, Y1, GRID, 0.9)
  for (let k = 1; k <= 5; k++) seg(ctx, 302, Y0 + (k * (Y1 - Y0)) / 6, 308.1, Y0 + (k * (Y1 - Y0)) / 6, GRID, 0.9)
  dashed(ctx, CX - HALF, Y0, CX - HALF, 137, '#2f3436', 3.4, 1.8)
  dashed(ctx, CX + HALF, Y0, CX + HALF, 137, '#2f3436', 3.4, 1.8)
  lbl(ctx, '-1', CX - HALF - 2, 147.5, '#6c7275', 9.3, 'center')
  lbl(ctx, '0', CX, 147.5, '#6c7275', 9.3, 'center')
  lbl(ctx, '1', CX + HALF, 147.5, '#6c7275', 9.3, 'center')

  trace(ctx, f, s, mod, wi)

  // resonance: a red peak beyond the dashed cutoff line
  dashed(ctx, 288, Y0, 288, Y1, '#4f575b', 3.4, 1.8)
  const h = 14 + res * 54
  ctx.fillStyle = f.pt[3] > 0.1 ? K.orange : '#dc3c2a'
  ctx.beginPath()
  ctx.moveTo(289, Y1)
  ctx.lineTo(295.2, Y1 - h + 2.6)
  ctx.quadraticCurveTo(298.2, Y1 - h - 1.2, 301.2, Y1 - h + 2.6)
  ctx.lineTo(307.5, Y1)
  ctx.closePath()
  ctx.fill()
}
