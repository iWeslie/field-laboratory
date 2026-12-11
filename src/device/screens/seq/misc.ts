// endless (a huge step counter over a dot matrix), hold (two three-octave keyboards around a break point) and
// sketch (a line drawing a cursor traces at the tempo; its height is the pitch). research/screens.md §7.
import { TAU, clamp, type Frame, type ScreenMemory } from '../draw'
import { K, KEY_BLACK, dot, fillRR, lbl, noteName, num, pill, seg } from '../kit'
import { crankKnob, hand } from './hand'
import { ENDLESS_LABELS, type EndlessEngine } from '../../seq/endless'
import type { HoldEngine } from '../../seq/hold'
import type { SketchEngine } from '../../seq/sketch'
import type { SeqLive } from './index'
import { holdTag, livePos } from './live'

type Ctx = CanvasRenderingContext2D

// ---------------------------------------------------------------- endless

const SEQ = 32
const DIVS = ['2', '4', '8', '16'] as const

function drawEndlessLive(ctx: Ctx, f: Frame, live: SeqLive, e: EndlessEngine): void {
  const d = e.data
  const L = d.steps.length
  const shift = !!f.s.buttons.shift
  const blue = f.pt[0] > 0.1 ? K.blue : K.blueMid
  ctx.save()
  ctx.translate(10.7, 0)
  ctx.scale(0.86, 1)
  num(ctx, ENDLESS_LABELS[d.nv] ?? '1/8', 0, 9.7, 14.6, blue, 'left', 1.15)
  ctx.restore()
  // the manual-mode crank and hand light while manual mode is on (or shift shows the layer)
  const crank = d.manual ? K.blue : shift ? K.blueMid : '#2c4a6a'
  crankKnob(ctx, 40.8, 20.2, 0.9, crank)
  hand(ctx, 57, 16.7, crank)
  const idx = live.on ? e.stepAt(livePos(live, f.step)) : -1
  const win = idx >= 0 ? Math.floor(idx / 36) * 36 : 0
  for (let i = 0; i < 36; i++) {
    const x = 14.7 + (i % 4) * 7.87
    const y = 31 + Math.floor(i / 4) * 8.09
    const k = win + i
    const has = k < L && d.steps[k].length > 0
    const rest = k < L && !has
    dot(ctx, x, y, 3, k === idx ? K.white : has ? K.value : rest ? '#4a4640' : '#2a2622')
  }
  const n = idx >= 0 ? idx + 1 : L
  num(ctx, String(n), 159.7, 32, 91.7, '#c9cbba', 'center', 1.25)
  lbl(
    ctx,
    d.swing <= 0.5 ? 'OFF' : `${Math.round(d.swing * 100)}%`,
    267,
    22.7,
    f.pt[1] > 0.1 ? K.ochre : '#7e5f3c',
    16.7,
    'right',
  )
  holdTag(ctx, d.hold, 273.7, 11, 34.3, 12.3)
}

export function drawEndless(ctx: Ctx, f: Frame, live: SeqLive | null = null): void {
  if (live && live.engine.id === 'endless') return drawEndlessLive(ctx, f, live, live.engine as EndlessEngine)
  const step = Math.max(0, Math.floor(f.step))
  const win = Math.floor(step / SEQ) * SEQ
  const cur = step - win
  const p = f.info?.pitch[f.s.focus]
  const blue = f.pt[0] > 0.1 ? K.blue : K.blueMid
  // laid out like the manual's endless page
  // the note value, set a little condensed like the manual's
  ctx.save()
  ctx.translate(10.7, 0)
  ctx.scale(0.86, 1)
  num(ctx, `1/${DIVS[Math.min(3, Math.floor(f.pv[0] * 4))]}`, 0, 9.7, 14.6, blue, 'left', 1.15)
  ctx.restore()
  crankKnob(ctx, 40.8, 20.2, 0.9, blue)
  hand(ctx, 57, 16.7, blue)
  for (let i = 0; i < 36; i++) {
    const x = 14.7 + (i % 4) * 7.87
    const y = 31 + Math.floor(i / 4) * 8.09
    const has = i < SEQ && !!p && win + i < p.length && p[win + i] >= 0
    const on = f.s.playing && i === cur
    dot(ctx, x, y, 3, on ? K.white : has ? K.value : '#2a2622')
  }
  const n = f.s.playing ? cur + 1 : SEQ
  num(ctx, String(n), 159.7, 32, 91.7, '#c9cbba', 'center', 1.25)
  lbl(
    ctx,
    f.pv[1] < 0.08 ? 'OFF' : `${Math.round(f.pv[1] * 75)}%`,
    267,
    22.7,
    f.pt[1] > 0.1 ? K.ochre : '#7e5f3c',
    16.7,
    'right',
  )
  pill(ctx, 'HOLD', 273.7, 11, 34.3, 12.3, '#dc3c2a', '#120c0e', 11.2)
}

// ---------------------------------------------------------------- hold

// six octaves of thin keys across the screen, like the manual's hold page
const KX = 29.1
const KW = 261
const OCT = 6
/** the keyboard starts on an f (manual p.50: wide-left, narrow, narrow, wide-right… from the left edge) */
const START = 5
const PITCH = KW / (OCT * 7)
const KEYW = PITCH - 1
/** half the gap a black key cuts into its neighbours' upper parts */
const BH = 1.95

/** white-key index of a semitone counted from the keyboard's first f (−1 for a black key) */
function whiteIndex(j: number): number {
  const i = j + START
  if (KEY_BLACK[i % 12]) return -1
  let w = 0
  for (let k = 0; k < j; k++) if (!KEY_BLACK[(k + START) % 12]) w++
  return w
}

/** x of a semitone's key centre (c-based semitone above the keyboard's octave, as the callers count) */
function keyX(semi: number): number {
  const j = semi - START
  const wi = whiteIndex(j)
  if (wi >= 0) return KX + wi * PITCH + KEYW / 2
  return KX + whiteIndex(j - 1) * PITCH + KEYW + 0.5
}

/** the hold page's keyboard, drawn as the manual draws it: each white key a notched shape (narrow on top where
 *  the black keys cut in), the black keys left as dark gaps; a lit black key fills its gap */
function thinKeys(ctx: Ctx, y: number, h: number, white: string, color: (i: number) => string | null): void {
  const yb = y + h * 0.59
  let wi = 0
  for (let j = 0; j < OCT * 12; j++) {
    const i = j + START
    if (KEY_BLACK[i % 12]) {
      const c = color(i)
      if (c) fillRR(ctx, KX + (wi - 1) * PITCH + KEYW + 0.5 - BH + 0.6, y, BH * 2 - 1.2, yb - y - 0.6, 0.6, c)
      continue
    }
    const x0 = KX + wi * PITCH
    const x1 = x0 + KEYW
    const bl = j > 0 && KEY_BLACK[(i - 1) % 12]
    const br = j < OCT * 12 - 1 && KEY_BLACK[(i + 1) % 12]
    const u0 = bl ? x0 - 0.5 + BH : x0
    const u1 = br ? x1 + 0.5 - BH : x1
    ctx.fillStyle = color(i) ?? white
    ctx.beginPath()
    ctx.moveTo(u0 + 0.8, y)
    ctx.lineTo(u1 - 0.8, y)
    ctx.quadraticCurveTo(u1, y, u1, y + 0.8)
    ctx.lineTo(u1, yb)
    ctx.lineTo(x1, yb)
    ctx.lineTo(x1, y + h - 0.8)
    ctx.quadraticCurveTo(x1, y + h, x1 - 0.8, y + h)
    ctx.lineTo(x0 + 0.8, y + h)
    ctx.quadraticCurveTo(x0, y + h, x0, y + h - 0.8)
    ctx.lineTo(x0, yb)
    ctx.lineTo(u0, yb)
    ctx.lineTo(u0, y + 0.8)
    ctx.quadraticCurveTo(u0, y, u0 + 0.8, y)
    ctx.fill()
    wi++
  }
}

function drawHoldLive(ctx: Ctx, f: Frame, e: HoldEngine): void {
  const d = e.data
  // sequencer key k sits at keyboard semitone 17 + k (key 0 is the f above the keyboard's first c)
  const brk = 17 + d.brk
  num(ctx, noteName(36 + brk), 12.3, 11.8, 13.7, f.pt[0] > 0.1 ? K.blue : '#3d5978', 'left', 0.95)
  lbl(ctx, d.poly ? 'POLY' : 'MONO', 83.8, 25.5, f.pt[1] > 0.1 ? K.ochre : '#7e5f3c', 19.6, 'left')
  if (d.transpose)
    num(
      ctx,
      `${d.transpose > 0 ? '+' : ''}${d.transpose}`,
      180,
      11.8,
      13.7,
      f.pt[2] > 0.1 ? K.cream : '#697377',
      'left',
      0.95,
    )
  holdTag(ctx, d.hold, 273.7, 11, 34.3, 12.3)
  const sounding = new Set<number>()
  for (const k of e.sounding) sounding.add(17 + k)
  const chord = new Set(d.chord.map((k) => 17 + k))
  // upper: what sounds; lower: the input zone (cream) up to the break point, the held chord in blue
  thinKeys(ctx, 49.7, 19, '#5d676b', (i) => (sounding.has(i) ? K.ochre : null))
  thinKeys(ctx, 95, 18.9, '#c9cbba', (i) => {
    if (chord.has(i)) return '#3d5978'
    if (i >= brk) return KEY_BLACK[i % 12] ? null : '#5d676b'
    return null
  })
  // the break point, with an arrow as long as the transposition
  const by = keyX(brk) - PITCH / 2
  const t = e.shiftBy + d.transpose
  const ink = f.pt[2] > 0.1 ? K.blue : '#4c6a8c'
  seg(ctx, by, 91.5, by, 125, ink, 1.2)
  if (t) {
    const tx = clamp(by + t * (KW / (OCT * 12)), KX, KX + KW)
    seg(ctx, by, 123.5, tx, 123.5, ink, 1.2)
    const dir = Math.sign(tx - by)
    ctx.fillStyle = ink
    ctx.beginPath()
    ctx.moveTo(tx, 123.5)
    ctx.lineTo(tx - dir * 5, 120.5)
    ctx.lineTo(tx - dir * 5, 126.5)
    ctx.fill()
  }
}

export function drawHold(ctx: Ctx, f: Frame, live: SeqLive | null = null): void {
  if (live && live.engine.id === 'hold') return drawHoldLive(ctx, f, live.engine as HoldEngine)
  const brk = 12 + Math.round(f.pv[0] * 35)
  const transpose = Math.round((f.pv[2] - 0.5) * 24)
  num(ctx, noteName(36 + brk), 12.3, 11.8, 13.7, f.pt[0] > 0.1 ? K.blue : '#3d5978', 'left', 0.95)
  lbl(ctx, f.pv[1] < 0.5 ? 'MONO' : 'POLY', 83.8, 25.5, f.pt[1] > 0.1 ? K.ochre : '#7e5f3c', 19.6, 'left')
  pill(ctx, 'HOLD', 273.7, 11, 34.3, 12.3, '#dc3c2a', '#120c0e', 11.2)
  const held = f.s.keys
  // upper: what sounds (transposed), lower: the held zone, the break-point key in blue
  const split = brk + 6
  thinKeys(ctx, 49.7, 19, '#5d676b', (i) => {
    for (const k in held) if (17 + Number(k) + transpose === i) return K.ochre
    return null
  })
  thinKeys(ctx, 95, 18.9, '#c9cbba', (i) => {
    for (const k in held) if (17 + Number(k) === i) return '#3d5978'
    if (i === brk) return '#3d5978'
    if (i >= split) return KEY_BLACK[i % 12] ? null : '#5d676b'
    return null
  })
  const mx = clamp(keyX(split) - PITCH / 2 + transpose * (KW / (OCT * 12)), KX, KX + KW)
  seg(ctx, mx, 91.5, mx, 125, f.pt[2] > 0.1 ? K.blue : '#4c6a8c', 1.2)
  seg(ctx, mx - 22, 123.5, mx - 4, 123.5, '#4c6a8c', 1.2)
  ctx.fillStyle = '#4c6a8c'
  ctx.beginPath()
  ctx.moveTo(mx - 2, 123.5)
  ctx.lineTo(mx - 7, 120.5)
  ctx.lineTo(mx - 7, 126.5)
  ctx.fill()
}

// ---------------------------------------------------------------- sketch

/** the drawing, the manual's own (p.51): a peace sign, r 43 about the canvas centre (x, y pairs; NaN = pen up) */
const R = 43
const D = R * Math.SQRT1_2
const PATH = (() => {
  const pts: number[] = []
  for (let i = 0; i <= 64; i++) {
    const a = -Math.PI / 2 + (i / 64) * TAU
    pts.push(Math.cos(a) * R, Math.sin(a) * R)
  }
  pts.push(NaN, NaN, 0, -R, 0, R, NaN, NaN, -D, D, 0, 0, D, D)
  return new Float32Array(pts)
})()
const NPTS = PATH.length / 2

function disc(ctx: Ctx, x: number, letter: string, fill: string): void {
  dot(ctx, x, 17.7, 6, fill)
  lbl(ctx, letter, x, 21.5, '#0a0b08', 10.6, 'center')
}

/** sketch: per tod6GrSDsc8 14:22 the only motion is a cream playhead line sweeping the canvas left → right at a
 *  constant speed (one bar per sweep) and wrapping hard to the left; the drawing and the pen dot hold still */
/** canvas units (0..1) → screen: the dot grid's span */
const SX0 = 12.7
const SX1 = 306.7
const SY0 = 29
const SY1 = 149

function drawSketchLive(ctx: Ctx, f: Frame, live: SeqLive, e: SketchEngine): void {
  const d = e.data
  const shift = !!f.s.buttons.shift
  for (let r = 0; r < 7; r++)
    for (let c = 0; c < 10; c++) dot(ctx, 12.7 + c * 32.67, 29 + r * 20, 1.5, d.grid && shift ? '#555a5a' : '#383b3b')
  disc(ctx, 18, 'X', f.pt[0] > 0.1 ? K.blue : '#3d5978')
  disc(ctx, 32, 'Y', f.pt[1] > 0.1 ? K.ochre : '#7e5f3c')
  lbl(ctx, shift ? 'ERASE' : 'DRAW', 42.3, 22, '#5c6467', 11, 'left')
  disc(ctx, 106.7, 'X', '#999c9a')
  disc(ctx, 120.7, 'Y', '#dc3c2a')
  lbl(ctx, 'MOVE', 131, 22, '#5c6467', 11, 'left')
  if (shift) lbl(ctx, d.grid ? 'GRID' : 'FREE', 230, 22, '#5c6467', 11, 'right')
  if (d.hold) holdTag(ctx, true, 273.7, 11, 34.3, 12.3)
  ctx.save()
  ctx.beginPath()
  ctx.rect(8, 26, 304, 128)
  ctx.clip()
  ctx.strokeStyle = '#c9cbba'
  ctx.lineWidth = 0.85
  ctx.lineJoin = 'round'
  ctx.beginPath()
  for (const st of d.strokes) {
    for (let i = 0; i + 1 < st.length; i += 2) {
      const x = SX0 + st[i] * (SX1 - SX0)
      const y = SY0 + st[i + 1] * (SY1 - SY0)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
  }
  ctx.stroke()
  ctx.restore()
  const u = live.on ? e.phase(livePos(live, f.step)) : -1
  if (u >= 0) {
    const x = SX0 + u * (SX1 - SX0)
    seg(ctx, x, 27, x, 151, K.cream, 1.2)
  }
  dot(ctx, SX0 + d.pen[0] * (SX1 - SX0), SY0 + d.pen[1] * (SY1 - SY0), 1.9, shift ? K.red : K.white)
}

export function drawSketch(ctx: Ctx, f: Frame, m: ScreenMemory, live: SeqLive | null = null): void {
  void m
  if (live && live.engine.id === 'sketch') return drawSketchLive(ctx, f, live, live.engine as SketchEngine)
  // laid out like the manual's sketch page: a 10 × 7 dot grid, the x / y discs over it
  for (let r = 0; r < 7; r++) for (let c = 0; c < 10; c++) dot(ctx, 12.7 + c * 32.67, 29 + r * 20, 1.5, '#383b3b')
  disc(ctx, 18, 'X', f.pt[0] > 0.1 ? K.blue : '#3d5978')
  disc(ctx, 32, 'Y', f.pt[1] > 0.1 ? K.ochre : '#7e5f3c')
  lbl(ctx, 'DRAW', 42.3, 22, '#5c6467', 11, 'left')
  disc(ctx, 106.7, 'X', '#999c9a')
  disc(ctx, 120.7, 'Y', '#dc3c2a')
  lbl(ctx, 'MOVE', 131, 22, '#5c6467', 11, 'left')
  const ox = 160 + (f.pv[2] - 0.5) * 90
  const oy = 91.2 + (f.pv[3] - 0.5) * 36
  ctx.strokeStyle = '#c9cbba'
  ctx.lineWidth = 0.85
  ctx.lineJoin = 'round'
  ctx.beginPath()
  let up = true
  for (let i = 0; i < NPTS; i++) {
    const x = PATH[i * 2]
    if (Number.isNaN(x)) {
      up = true
      continue
    }
    if (up) ctx.moveTo(ox + x, oy + PATH[i * 2 + 1])
    else ctx.lineTo(ox + x, oy + PATH[i * 2 + 1])
    up = false
  }
  ctx.stroke()
  if (f.s.playing) {
    const u = (Math.max(0, f.step) / 16) % 1
    const x = 8 + u * 304
    seg(ctx, x, 27, x, 151, K.cream, 1.2)
  }
  // the pen
  dot(ctx, 16 + f.pv[0] * 293, 28.5 + f.pv[1] * 120, 1.9, K.white)
}
