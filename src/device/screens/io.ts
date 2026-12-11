// the input / output / com screens (parity B11, manual pp.21, 54–62) and the help overlays (p.7): our own vector
// drawings of the guide's screens, positions measured off its prints (the 860 × 415 screen → 320 × 160). each
// drawer takes a plain view object (the device layer builds it), so the screens import nothing from it.
import type { Frame } from './draw'
import { clamp } from './draw'
import { K, ENC, dot, fillRR, keyboard, lbl, lblWidth, num, ring, seg, strokeRR } from './kit'

type Ctx = CanvasRenderingContext2D

const SLATE = '#4a5356'
const ROW_BAR = '#2f3334'
const VALUE_DIM = '#8f3a2c'
const BLUE_LIST = '#4c7497'
const NAVY = '#283b51'

// ---------------------------------------------------------------- shared atoms

/** the bottom soft-key pills (T1–T4): navy · ochre · cream · red [M pp.55,57] */
const PILL_X = [33, 118, 202, 286]
function softPill(
  ctx: Ctx,
  i: number,
  label: string | null,
  glyph: 'play' | 'stop' | 'rec' | null = null,
  dim = false,
): void {
  const fills = [NAVY, K.ochreDim, K.cream, K.red]
  const inks = [K.cream, K.cream, K.bg, K.cream]
  const cx = PILL_X[i]
  ctx.globalAlpha = dim ? 0.4 : 1
  fillRR(ctx, cx - 23, 138, 46, 12, 6, fills[i])
  const ink = i === 0 ? '#b5c3cf' : inks[i]
  if (glyph === 'play') {
    ctx.fillStyle = K.cream
    ctx.beginPath()
    ctx.moveTo(cx - 2.6, 140.8)
    ctx.lineTo(cx + 3.4, 144)
    ctx.lineTo(cx - 2.6, 147.2)
    ctx.closePath()
    ctx.fill()
  } else if (glyph === 'stop') fillRR(ctx, cx - 2.8, 141.2, 5.6, 5.6, 0.6, K.cream)
  else if (glyph === 'rec') dot(ctx, cx, 144, 2.7, K.cream)
  else if (label) lbl(ctx, label, cx, 147.6, ink, 10.5, 'center', 300)
  ctx.globalAlpha = 1
}

function backPill(ctx: Ctx): void {
  fillRR(ctx, 12, 139, 46, 12, 6, NAVY)
  lbl(ctx, 'BACK', 35, 148.4, '#b5c3cf', 10, 'center')
}

/** the left list of the text settings pages [M p.58] */
function settingsList(ctx: Ctx, names: readonly string[], sel: number, size = 15): void {
  const pitch = size * 0.96
  names.forEach((n, i) => {
    const base = 21.5 + i * pitch
    if (i === sel) fillRR(ctx, 10, base - size * 0.82, 87, size * 0.86, 0.5, ROW_BAR)
    lbl(ctx, n, 15, base, i === sel ? K.cream : BLUE_LIST, size, 'left', 200)
  })
  seg(ctx, 100.5, 10, 100.5, 134, '#3d4446', 0.8)
}

// ---------------------------------------------------------------- input (shift + input, p.54)

export interface InputView {
  source: number
  mono: boolean
  mhz: number
  threshold: number
  gainDb: number
  level: number
  on: boolean
  /** the radio's station locked 0..1 (static between stations) */
  signal: number
  scanAt: number
}

function jack(ctx: Ctx, x: number, y: number, c: string, live: boolean): void {
  seg(ctx, x, y - 19, x, y - 15, c, 1)
  strokeRR(ctx, x - 1.6, y - 15, 3.2, 9, 1.2, c, 0.9)
  strokeRR(ctx, x - 3, y - 6, 6, 14, 1, c, 0.9)
  seg(ctx, x - 3, y - 1.5, x + 3, y - 1.5, live ? K.red : c, 1.2)
  seg(ctx, x, y + 8, x, y + 19, c, 0.9)
}

function radio(ctx: Ctx, x: number, y: number, c: string, live: boolean): void {
  seg(ctx, x - 9, y - 19, x + 4, y - 13, c, 0.8)
  strokeRR(ctx, x - 9, y - 13, 19, 30, 1.6, c, 0.9)
  ring(ctx, x + 3, y - 6, 3.4, c, 0.9)
  seg(ctx, x + 1.2, y - 6, x + 4.8, y - 6, live ? K.red : c, 1)
  lbl(ctx, 'F', x - 7.5, y - 5.5, c, 4.6)
  lbl(ctx, 'M', x - 7.5, y - 0.8, c, 4.6)
  for (let r = 0; r < 5; r++) for (let k = 0; k < 4; k++) dot(ctx, x - 6 + k * 4, y + 1.5 + r * 3.2, 0.95, c)
  ctx.strokeStyle = c
  ctx.lineWidth = 0.8
  ctx.beginPath()
  ctx.moveTo(x + 10, y + 3)
  ctx.bezierCurveTo(x + 16, y + 6, x + 16, y + 17, x + 12, y + 13)
  ctx.stroke()
}

function usb(ctx: Ctx, x: number, y: number, c: string): void {
  strokeRR(ctx, x - 12, y - 18, 24, 35, 1.2, c, 1)
  for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) dot(ctx, x - 9 + k * 2.6, y - 14 + r * 3.6, 0.7, c)
  fillRR(ctx, x + 7, y - 16, 2.6, 4.5, 0.4, c)
  ring(ctx, x + 8.3, y - 7.5, 1.3, c, 0.8)
  for (let k = 0; k < 6; k++) seg(ctx, x - 9 + k * 2.6, y - 1, x - 9 + k * 2.6, y + 9, c, 0.9)
  ring(ctx, x + 8.3, y + 1.5, 1.3, c, 0.8)
  ring(ctx, x + 8.3, y + 6, 1.3, c, 0.8)
  for (let k = 0; k < 9; k++) dot(ctx, x - 9 + k * 2.3, y + 13.5, 0.6, c)
}

function ear(ctx: Ctx, x: number, y: number, c: string): void {
  ctx.strokeStyle = c
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x - 4, y - 2)
  ctx.bezierCurveTo(x - 6, y - 16, x + 12, y - 18, x + 11, y - 4)
  ctx.bezierCurveTo(x + 10, y + 4, x + 3, y + 5, x + 3, y + 11)
  ctx.bezierCurveTo(x + 3, y + 15, x - 2, y + 16, x - 3, y + 12)
  ctx.moveTo(x + 1, y - 2)
  ctx.bezierCurveTo(x + 1, y - 9, x + 7, y - 9, x + 6, y - 3)
  ctx.stroke()
  seg(ctx, x - 16, y + 1, x - 6, y + 1, K.red, 1.4)
  ctx.fillStyle = K.red
  ctx.beginPath()
  ctx.moveTo(x - 3, y + 1)
  ctx.lineTo(x - 8, y - 2.6)
  ctx.lineTo(x - 8, y + 4.6)
  ctx.closePath()
  ctx.fill()
}

export function fmText(mhz: number): string {
  return mhz.toFixed(2).replace('.', ',')
}

export function drawInput(ctx: Ctx, f: Frame, v: InputView): void {
  const xs = [80, 127, 177, 221]
  const labels = [v.mono ? 'MONO' : 'STEREO', fmText(v.mhz), 'USB', 'OUT–IN']
  for (let i = 0; i < 4; i++) {
    const sel = i === v.source
    const c = sel ? K.cream : SLATE
    const y = 73
    if (i === 0) jack(ctx, xs[i], y, c, sel && v.on)
    else if (i === 1) radio(ctx, xs[i], y, c, sel && v.signal > 0.5)
    else if (i === 2) usb(ctx, xs[i], y, c)
    else ear(ctx, xs[i] + 2, y, c)
    // the fm frequency glows ochre while it scans
    const scanning = i === 1 && f.now - v.scanAt < 600
    lbl(ctx, labels[i], xs[i], 112, scanning ? K.ochre : c, 11, 'center', 200)
  }
  // gain readout (orange) · threshold slider (gray dot) · level bar (red) · TRIG [M p.54]
  const g = v.gainDb
  const gt = `${g < 0 ? '–' : '+'}${Math.abs(g).toFixed(1)}`
  num(ctx, gt, 306, 11, 11, K.red, 'right', 1)
  seg(ctx, 298, 31, 298, 135, '#3c4244', 0.9)
  const lv = clamp(v.level)
  if (lv > 0.01) seg(ctx, 298, 135, 298, 135 - lv * 104, K.red, 1.4)
  const ty = 135 - clamp(v.threshold) * 104
  seg(ctx, 289, ty, 306, ty, '#9a9d9b', 0.9)
  dot(ctx, 289, ty, 3, '#9a9d9b')
  lbl(ctx, 'TRIG', 298, 148, K.cream, 9.5, 'center', 200)
  // input on: a small red dot by the selected source (ours: the field lights its input led)
  if (v.on) dot(ctx, xs[v.source] + 13, 50, 1.6, K.red)
}

// ---------------------------------------------------------------- sampling (p.21)

export interface SampleView {
  recording: boolean
  sec: number
  maxSec: number
  /** the key to sample on (0..23) */
  key: number
  level: number
  threshold: number
}

function micTile(ctx: Ctx, x: number, y: number): void {
  fillRR(ctx, x, y, 28, 28, 2.5, '#d8d8d0')
  strokeRR(ctx, x + 11, y + 5, 6, 8, 3, '#55585a', 0.9)
  strokeRR(ctx, x + 12, y + 13, 4, 11, 0.8, '#55585a', 0.9)
  seg(ctx, x + 12, y + 16, x + 16, y + 16, K.red, 1)
}

export function drawSample(ctx: Ctx, f: Frame, v: SampleView): void {
  if (!v.recording) {
    // standby: the keyboard capsule with the target key, the mic tile, STANDBY
    fillRR(ctx, 58, 40, 204, 36, 7, '#c9cbc4')
    fillRR(ctx, 61, 43, 198, 30, 5, K.bg)
    const target = (v.key + 5) % 24
    keyboard(ctx, 68, 47, 184, 22, 2, '#8a8d8c', K.bg, (i) => (i === target ? K.cream : null), 1)
    micTile(ctx, 58, 82)
    fillRR(ctx, 91, 82, 171, 28, 2.5, NAVY)
    lbl(ctx, 'STANDBY', 176.5, 101.5, '#b5c3cf', 17, 'center', 200)
    // the input against the threshold (ours, after the input screen's meter)
    const lv = clamp(v.level)
    seg(ctx, 58, 122, 262, 122, '#3c4244', 1)
    if (lv > 0.01) seg(ctx, 58, 122, 58 + lv * 204, 122, lv >= v.threshold ? K.red : '#7a3a30', 1.6)
    const tx = 58 + clamp(v.threshold) * 204
    seg(ctx, tx, 118, tx, 126, '#9a9d9b', 1)
    return
  }
  // recording: RECORDING! over a seconds ruler with a red progress line
  fillRR(ctx, 83, 38, 152, 32, 4, K.red)
  lbl(ctx, 'RECORDING!', 159, 61.5, K.cream, 21, 'center', 200)
  const span = Math.max(6, Math.ceil(v.sec))
  const step = span <= 6 ? 1 : Math.ceil(span / 6)
  const n = Math.ceil(span / step)
  const x0 = 91
  const w = 136
  for (let k = 0; k <= n; k++) {
    const x = x0 + (k / n) * w
    seg(ctx, x, 95, x, 103, '#9a9d9b', 0.9)
    lbl(ctx, String(k * step), x, 116, '#9a9d9b', 10, 'center', 200)
  }
  lbl(ctx, 'SEC', 252, 103, '#6f7476', 10, 'center', 200)
  const p = clamp(v.sec / (n * step))
  seg(ctx, x0, 99, x0 + p * w, 99, K.red, 1.4)
  // the input level under it (ours)
  const lv = clamp(v.level)
  if (lv > 0.01) seg(ctx, 160 - lv * 60, 128, 160 + lv * 60, 128, '#7a3a30', 1.2)
  void f
}

// ---------------------------------------------------------------- output / mixdown (p.55)

export interface OutputView {
  side: 0 | 1
  seconds: number
  recording: boolean
  playing: boolean
  has: boolean
  output: 0 | 1
  spin: boolean
}

function turntable(ctx: Ctx, f: Frame, x: number, y: number, side: string, spin: boolean, rec: boolean): void {
  const c = '#8b8f8d'
  strokeRR(ctx, x, y, 54, 44, 1, c, 1)
  strokeRR(ctx, x + 1.6, y + 1.6, 50.8, 40.8, 0.6, '#55595a', 0.7)
  const cx = x + 21
  const cy = y + 22
  for (const r of [18, 15.5, 13, 10.5]) ring(ctx, cx, cy, r, c, 0.8)
  ring(ctx, cx, cy, 7, K.cream, 0.9)
  lbl(ctx, side, cx, cy + 3.4, K.cream, 10, 'center', 300)
  if (spin) {
    const a = f.t * 3.5
    dot(ctx, cx + Math.cos(a) * 16.2, cy + Math.sin(a) * 16.2, 0.9, rec ? K.red : K.cream)
  }
  // tonearm
  ring(ctx, x + 45, y + 9, 3.6, c, 0.9)
  seg(ctx, x + 45, y + 9, x + 47, y + 30, c, 1)
  seg(ctx, x + 47, y + 30, x + 42, y + 37, c, 1)
  fillRR(ctx, x + 47.6, y + 25, 2.4, 3.4, 0.3, K.ochre)
  dot(ctx, x + 32, y + 39, 0.9, c)
}

function mast(ctx: Ctx, x: number, y: number, c: string): void {
  seg(ctx, x, y, x, y + 47, c, 1)
  seg(ctx, x - 4, y + 47, x, y + 10, c, 0.8)
  seg(ctx, x + 4, y + 47, x, y + 10, c, 0.8)
  for (let k = 0; k < 5; k++) seg(ctx, x - 2 - k * 0.4, y + 14 + k * 7, x + 2 + k * 0.4, y + 18 + k * 7, c, 0.7)
  seg(ctx, x - 4, y + 2, x + 4, y + 2, c, 0.8)
  ring(ctx, x + 2.6, y + 17, 2.2, c, 0.8)
  seg(ctx, x - 12, y + 47.5, x + 12, y + 47.5, c, 0.8)
}

export function drawOutput(ctx: Ctx, f: Frame, v: OutputView, clock: string): void {
  fillRR(ctx, 122, 10, 74, 16, 2, K.cream)
  lbl(ctx, 'OUTPUT', 159, 23.5, K.bg, 16, 'center', 200)
  const mix = v.output === 0
  turntable(ctx, f, 87, 48, v.side === 0 ? 'A' : 'B', v.spin, v.recording)
  // the time box
  strokeRR(ctx, 57, 64, 27, 11, 0.6, mix ? '#8b8f8d' : SLATE, 0.8)
  seg(ctx, 84, 69.5, 87, 69.5, '#8b8f8d', 0.8)
  num(ctx, clock, 70.5, 66.5, 6.5, v.recording ? K.red : mix ? '#9a9d9b' : SLATE, 'center', 0.9)
  ring(ctx, 76, 104, 2.6, mix ? K.cream : SLATE, 0.9)
  ring(ctx, 79.6, 104, 2.6, mix ? K.cream : SLATE, 0.9)
  lbl(ctx, 'MIXDOWN', 117, 108.5, mix ? K.cream : SLATE, 11, 'center', 200)
  mast(ctx, 208, 44, mix ? SLATE : K.cream)
  lbl(ctx, '96,25', 208, 108.5, mix ? SLATE : K.cream, 11, 'center', 200)
  softPill(ctx, 0, null, 'play', !mix)
  softPill(ctx, 1, null, 'stop', !mix)
  softPill(ctx, 2, v.side === 0 ? 'A' : 'B', null, !mix)
  softPill(ctx, 3, null, 'rec', !mix)
  if (v.recording && Math.floor(f.t * 2) % 2 === 0) dot(ctx, 300, 14, 2.4, K.red)
}

// ---------------------------------------------------------------- com (shift + output, p.57)

/** our flat drawing of the OP–1 field (cream body, the screen, four knob dots, keys) */
export function fieldIcon(ctx: Ctx, x: number, y: number, w: number): void {
  const s = w / 140
  const h = 52 * s
  fillRR(ctx, x, y, w, h, 2.5 * s, '#c8c9c2')
  strokeRR(ctx, x, y, w, h, 2.5 * s, '#9a9b95', 0.6)
  // speaker grid
  for (let r = 0; r < 5; r++)
    for (let k = 0; k < 5; k++) dot(ctx, x + (4 + k * 2.2) * s, y + (4 + r * 2.2) * s, 0.45 * s, '#7b7c77')
  // screen
  fillRR(ctx, x + 32 * s, y + 3 * s, 30 * s, 13 * s, 0.6 * s, '#111214')
  ctx.fillStyle = '#4b4e52'
  ctx.beginPath()
  ctx.moveTo(x + 32 * s, y + 16 * s)
  ctx.lineTo(x + 41 * s, y + 3 * s)
  ctx.lineTo(x + 45 * s, y + 3 * s)
  ctx.lineTo(x + 36 * s, y + 16 * s)
  ctx.closePath()
  ctx.fill()
  // knobs
  const caps = [K.navy, K.ochreDim, '#a9aba7', K.red]
  caps.forEach((c, i) => {
    const cx = x + (70 + i * 15) * s
    dot(ctx, cx, y + 9.5 * s, 5.4 * s, '#d6d7d0')
    ring(ctx, cx, y + 9.5 * s, 5.4 * s, '#a1a29c', 0.5)
    dot(ctx, cx, y + 9.5 * s, 2.6 * s, c)
  })
  // key rows
  for (let r = 0; r < 3; r++)
    for (let k = 0; k < 28; k++) {
      const kx = x + (2.5 + k * 4.9) * s
      const ky = y + (20 + r * 10.5) * s
      if (r === 0 && k < 26 && k > 5) {
        const bk = [7, 8, 9, 11, 12, 14, 15, 16, 18, 19, 21, 22, 23, 25].includes(k)
        if (bk) {
          dot(ctx, kx + 2, ky + 4.4, 1.6 * s, '#121212')
          continue
        }
      }
      strokeRR(ctx, kx, ky, 4.2 * s, 9.2 * s, 1 * s, '#a7a8a2', 0.45)
    }
}

export interface ComView {
  advertise: boolean
  charging: boolean
}

export function drawCom(ctx: Ctx, f: Frame, v: ComView): void {
  fillRR(ctx, 96, 20, 62, 13, 1, v.advertise ? K.blueMid : NAVY)
  lbl(ctx, 'ADVERTISE', 127, 30.5, v.advertise ? K.cream : '#9fb3c6', 10.5, 'center', 200)
  ctx.fillStyle = v.advertise ? K.blueMid : NAVY
  ctx.beginPath()
  ctx.moveTo(122.5, 36)
  ctx.lineTo(130.5, 36)
  ctx.lineTo(126.5, 42)
  ctx.closePath()
  ctx.fill()
  fieldIcon(ctx, 56, 46, 141)
  // usb cable forking to a midi device and the charging tile
  fillRR(ctx, 197, 76, 6, 3, 0.4, '#c8c9c2')
  seg(ctx, 203, 77.5, 222, 77.5, '#9a9b95', 0.9)
  ctx.strokeStyle = '#9a9b95'
  ctx.lineWidth = 0.9
  ctx.beginPath()
  ctx.moveTo(222, 77.5)
  ctx.bezierCurveTo(228, 77.5, 226, 65, 233, 65)
  ctx.lineTo(244, 65)
  ctx.moveTo(222, 77.5)
  ctx.bezierCurveTo(228, 77.5, 226, 85, 233, 85)
  ctx.lineTo(244, 85)
  ctx.stroke()
  fillRR(ctx, 244, 57, 30, 16, 0.6, '#3a3f42')
  for (let k = 0; k < 4; k++) fillRR(ctx, 246.5 + k * 3.3, 60, 2.2, 10, 0.3, K.cream)
  for (let k = 0; k < 3; k++) fillRR(ctx, 248.3 + k * 3.3, 60, 1.4, 5.5, 0.2, '#3a3f42')
  ring(ctx, 266.5, 65, 4.2, K.cream, 1)
  ctx.globalAlpha = v.charging ? 1 : 0.35
  fillRR(ctx, 244, 77, 13, 16, 0.6, K.red)
  ctx.strokeStyle = K.cream
  ctx.lineWidth = 0.9
  ctx.beginPath()
  ctx.moveTo(251.5, 80)
  ctx.lineTo(248.3, 85.5)
  ctx.lineTo(252, 85.5)
  ctx.lineTo(249, 91)
  ctx.stroke()
  ctx.globalAlpha = 1
  softPill(ctx, 0, 'SYS')
  softPill(ctx, 1, 'CTRL')
  softPill(ctx, 2, 'LIST')
  softPill(ctx, 3, 'MTP')
  void f
}

// ---------------------------------------------------------------- sys (com → T1, pp.58–60)

export interface SysRow {
  label: string
  value: string
}

export interface SysView {
  settings: readonly string[]
  row: number
  param: number
  /** the parameter rows of a list setting */
  rows: readonly SysRow[] | null
  special: 'clock' | 'battery' | 'monitor' | null
  date: string
  time: string
  battery: string
  monitor: readonly { type: string; ch: string; a: string; b: string }[]
  lamps: { clock: boolean; sense: boolean; sysex: boolean }
}

export function drawSys(ctx: Ctx, f: Frame, v: SysView): void {
  settingsList(ctx, v.settings, v.row)
  if (v.rows) {
    v.rows.forEach((r, i) => {
      const base = 21.5 + i * 14.4
      const sel = i === v.param
      // "DETUNE  CENTS:" keeps its second word apart like the print
      const parts = r.label.split('  ')
      lbl(ctx, parts[0], 108, base, sel ? K.cream : K.ochre, 15, 'left', 200)
      if (parts[1])
        lbl(ctx, parts[1], 108 + lblWidth(parts[0], 15) + 10, base, sel ? K.cream : K.ochre, 15, 'left', 200)
      lbl(ctx, r.value, 240, base, sel ? K.red : VALUE_DIM, 15, 'left', 200)
    })
  } else if (v.special === 'clock') {
    lbl(ctx, v.date, 204, 66, K.ochre, 14, 'center', 200)
    strokeRR(ctx, 158, 74, 94, 25, 3, K.cream, 1.2)
    ring(ctx, 171, 86.5, 6, K.cream, 1.1)
    seg(ctx, 167, 91, 175, 82, K.cream, 1.1)
    num(ctx, v.time, 215, 78, 17, K.cream, 'center', 1.2)
  } else if (v.special === 'battery') {
    lbl(ctx, 'BATTERY', 108, 21.5, K.ochre, 15, 'left', 200)
    lbl(ctx, v.battery, 240, 21.5, K.red, 15, 'left', 200)
    lbl(ctx, 'INPUT  LIMIT', 108, 35.9, K.ochre, 15, 'left', 200)
    lbl(ctx, '–', 240, 35.9, VALUE_DIM, 15, 'left', 200)
  } else if (v.special === 'monitor') {
    lbl(ctx, 'INCOMING MIDI', 108, 15, '#5c6467', 7, 'left', 200)
    lbl(ctx, 'CH', 180, 15, '#5c6467', 7, 'left', 200)
    lbl(ctx, 'VAL', 196, 15, '#5c6467', 7, 'left', 200)
    v.monitor.slice(-13).forEach((m, i) => {
      const y = 24 + i * 8.6
      lbl(ctx, m.type, 108, y, K.cream, 7.6, 'left', 200)
      lbl(ctx, m.ch, 180, y, K.cream, 7.6, 'left', 200)
      lbl(ctx, m.a, 196, y, K.cream, 7.6, 'left', 200)
      lbl(ctx, m.b, 214, y, K.cream, 7.6, 'left', 200)
      seg(ctx, 108, y + 1.6, 262, y + 1.6, '#1a1d1e', 0.6)
    })
    const lamp = (s: string, y: number, on: boolean): void => {
      lbl(ctx, s, 300, y, on ? K.red : K.maroon, 7, 'right', 200)
      dot(ctx, 304, y - 2.4, 1, on ? K.red : K.maroon)
    }
    lamp('CLOCK', 16, v.lamps.clock)
    lamp('SENSE', 23.5, v.lamps.sense)
    lamp('SYSEX', 31, v.lamps.sysex)
  }
  backPill(ctx)
  void f
}

// ---------------------------------------------------------------- ctrl · list · mtp (pp.61–62)

function laptop(ctx: Ctx, x: number, y: number): void {
  fillRR(ctx, x, y, 52, 40, 2, '#c8c9c2')
  fillRR(ctx, x + 3.5, y + 3.5, 45, 33, 1, '#111214')
  ctx.fillStyle = '#4b4e52'
  ctx.beginPath()
  ctx.moveTo(x + 3.5, y + 36.5)
  ctx.lineTo(x + 18, y + 3.5)
  ctx.lineTo(x + 30, y + 3.5)
  ctx.lineTo(x + 15, y + 36.5)
  ctx.closePath()
  ctx.fill()
  fillRR(ctx, x + 41, y + 27, 4.5, 4.5, 0.4, '#c8c9c2')
  fillRR(ctx, x, y + 41, 52, 40, 2, '#c8c9c2')
  fillRR(ctx, x + 3.5, y + 44, 45, 17, 0.8, '#111214')
  for (let r = 0; r < 3; r++)
    for (let k = 0; k < 8; k++) strokeRR(ctx, x + 4.5 + k * 5.5, y + 45 + r * 5.3, 4.6, 4.4, 0.5, '#6b6e6c', 0.4)
  fillRR(ctx, x + 19, y + 67, 14, 8, 1, '#e4e5de')
}

export interface CtrlView {
  channel: number
  absolute: boolean
  octave: number
}

export function drawCtrl(ctx: Ctx, f: Frame, v: CtrlView, mtp = false, eject = false): void {
  fieldIcon(ctx, 79, 55, 90)
  keyboard(ctx, 79, 91, 88, 20, 2, '#d0d1ca', K.bg, undefined, 1)
  seg(ctx, 169, 72, 213, 72, '#9a9b95', 0.8)
  laptop(ctx, 214, 34)
  if (mtp) {
    fillRR(ctx, 128, 132, 64, 14, 7, eject ? '#ff6b4f' : K.red)
    lbl(ctx, 'EJECT', 160, 142.6, K.cream, 11, 'center', 200)
    lbl(ctx, 'MTP', 160, 24, '#6f7476', 10, 'center', 200)
    return
  }
  // channel · relative / absolute · octave (blue · ochre · gray): the shifted layer [M p.61] (B14: unshifted the
  // page is the manual's bare drawing, its encoders send cc)
  if (!f.s.buttons.shift) return
  lbl(ctx, `CH ${String(v.channel).padStart(2, '0')}`, 18, 24, ENC[0], 10, 'left', 200)
  lbl(ctx, v.absolute ? 'ABSOLUTE' : 'RELATIVE', 18, 37, ENC[1], 10, 'left', 200)
  lbl(ctx, `OCT ${v.octave > 0 ? '+' : ''}${v.octave}`, 18, 50, ENC[2], 10, 'left', 200)
  void f
}

export interface ListView {
  devices: readonly string[]
  row: number
  param: number
  rows: readonly SysRow[]
  connected: boolean
}

export function drawList(ctx: Ctx, f: Frame, v: ListView): void {
  fillRR(ctx, 12, 11, 110, 15, 1, NAVY)
  lbl(ctx, 'DEVICES', 18, 23.5, '#b5c3cf', 15, 'left', 200)
  if (!v.devices.length) lbl(ctx, 'NONE', 18, 46, SLATE, 13, 'left', 200)
  v.devices.slice(0, 6).forEach((d, i) => {
    const base = 46 + i * 14.4
    if (i === v.row) fillRR(ctx, 13, base - 12, 109, 13.4, 0.4, '#1b2836')
    lbl(ctx, d.slice(0, 11), 18, base, i === v.row ? '#3d5978' : '#2f4660', 15, 'left', 200)
  })
  seg(ctx, 123.5, 39, 123.5, 134, '#3d5978', 0.9)
  const name = v.devices[v.row]
  if (name) {
    lbl(ctx, name.slice(0, 12).toUpperCase(), 132, 23.5, K.cream, 15, 'left', 200)
    lbl(ctx, 'STATUS', 134, 41, '#7d8486', 8, 'left', 200)
    fillRR(ctx, 131, 44, 66, 13, 4, v.connected ? K.blueMid : '#3a3f42')
    lbl(ctx, v.connected ? 'CONNECTED' : 'OFFLINE', 164, 54.4, K.cream, 10.5, 'center', 200)
    // a generic midi device on its grid (our drawing)
    for (let k = 0; k <= 6; k++) {
      seg(ctx, 254 + k * 6.6, 11, 254 + k * 6.6, 62, '#1d2224', 0.6)
      seg(ctx, 254, 11 + k * 8.4, 294, 11 + k * 8.4, '#1d2224', 0.6)
    }
    strokeRR(ctx, 262, 17, 25, 40, 1.4, K.cream, 1)
    for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) dot(ctx, 265 + k * 3, 21 + r * 3.6, 0.6, K.cream)
    for (let k = 0; k < 6; k++) seg(ctx, 265 + k * 3, 34, 265 + k * 3, 44, K.cream, 0.8)
    v.rows.forEach((r, i) => {
      const base = 79 + i * 14.4
      if (i === v.param) fillRR(ctx, 128, base - 12, 180, 13.4, 0.4, '#1b1d1e')
      lbl(ctx, r.label, 132, base, i === v.param ? K.cream : K.ochre, 15, 'left', 200)
      lbl(ctx, r.value, 252, base, i === v.param ? K.cream : K.red, 15, 'left', 200)
    })
    seg(ctx, 308.5, 66, 308.5, 134, K.ochreDim, 0.9)
  }
  backPill(ctx)
  void f
}

// ---------------------------------------------------------------- help (p.7), the guide, the battery

export interface HelpView {
  title: string
  knobs: readonly string[]
  line: string
}

/** a quick help over the page: a dark layer, the four encoders' jobs in their colours, one line (ours) */
export function drawHelp(ctx: Ctx, v: HelpView): void {
  ctx.globalAlpha = 0.86
  ctx.fillStyle = K.bg
  ctx.fillRect(0, 0, 320, 160)
  ctx.globalAlpha = 1
  fillRR(ctx, 112, 10, 96, 15, 2, K.cream)
  lbl(ctx, 'HELP', 160, 22.5, K.bg, 14, 'center', 200)
  lbl(ctx, v.title.slice(0, 26), 160, 44, K.cream, 11, 'center', 200)
  v.knobs.forEach((k, i) => {
    const x = 18 + i * 76
    fillRR(ctx, x, 60, 66, 40, 3, '#141616')
    dot(ctx, x + 9, 71, 4.4, ENC[i])
    const words = k.split(' ')
    const half = Math.ceil(words.length / 2)
    const a = words.slice(0, words.length > 2 ? half : words.length).join(' ')
    const b = words.length > 2 ? words.slice(half).join(' ') : ''
    lbl(ctx, a, x + 33, 86, ENC[i], 8, 'center', 300)
    if (b) lbl(ctx, b, x + 33, 96, ENC[i], 8, 'center', 300)
  })
  if (v.line) lbl(ctx, v.line, 160, 120, '#9a9d9b', 7.2, 'center', 300)
  lbl(ctx, 'ANY KEY CLOSES', 160, 148, '#4c5254', 6.5, 'center', 200)
}

export interface GuideView {
  sections: readonly string[]
  section: number
  page: number
  pages: number
  lines: readonly string[]
}

export function drawGuide(ctx: Ctx, f: Frame, v: GuideView): void {
  lbl(ctx, 'GUIDE', 14, 20, '#5c6467', 9, 'left', 300)
  for (let i = 0; i < v.pages; i++) dot(ctx, 306 - (v.pages - 1 - i) * 6, 17, 1.6, i === v.page ? K.cream : '#3a3f40')
  v.lines.forEach((s, i) => lbl(ctx, s, 160, 48 + i * 17, K.cream, 11, 'center', 200))
  v.sections.forEach((s, i) => softPill(ctx, i, s, null, i !== v.section))
  void f
}

/** hold help: the battery on the level leds (we draw the strip on screen) */
export function drawBattery(ctx: Ctx, pct: number | null): void {
  fillRR(ctx, 90, 58, 140, 44, 4, '#141616')
  lbl(ctx, 'BATTERY', 160, 74, '#7d8486', 8, 'center', 300)
  const lit = pct === null ? 0 : Math.round(clamp(pct / 100) * 10)
  for (let i = 0; i < 10; i++) dot(ctx, 115 + i * 10, 86, 2.4, i < lit ? (lit <= 2 ? K.red : K.cream) : '#2a2e30')
  lbl(ctx, pct === null ? '–' : `${Math.round(pct)}%`, 160, 98, K.cream, 7, 'center', 300)
}

/** hold shift on the tape screen in free mode: the loop bpm (ours: the pill grammar of the octave / count-in) */
export function drawLoopBpm(ctx: Ctx, bpm: number | null): void {
  const s = bpm === null ? 'NO LOOP' : `LOOP ${bpm.toFixed(1)} BPM`
  // top left, clear of the timecode and the reels
  const w = lblWidth(s, 9) + 16
  fillRR(ctx, 30, 6, w, 14, 7, K.cream)
  lbl(ctx, s, 30 + w / 2, 16.2, K.bg, 9, 'center', 300)
}

/** the screen's brightness (com → sys → system): below 100 a dark veil */
export function drawDim(ctx: Ctx, brightness: number): void {
  if (brightness >= 100) return
  ctx.globalAlpha = clamp(1 - brightness / 100, 0, 0.85)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, 320, 160)
  ctx.globalAlpha = 1
}
