// dsynth / dbox: a synth faceplate. blue env crossfader (xfade knob), ochre osc 1 waveform (slider), gray
// osc 1 envelope (knob + red led ladder), orange cross modulation (the big mode knob 0–7). the osc 2 row is
// the shifted layer (dim until shift is held, then it lights and the big knob turns into the filter). dbox
// adds a two-octave keyboard where the hit key lights blue and stays selected (the kit view).
// motion per the footage (_o80Bh5GBX4 1:44): on each hit the red env ladders jump to full and fall back step by
// step over ~0.22 s; the key lights at once; the mode knob only moves with its encoder.
// geometry measured off the manual's dsynth and dbox pages.
import { TAU, clamp, scratch, type Frame, type ScreenMemory } from '../draw'
import { K, KEY_BLACK, dot, fillRR, lbl, num, pill, seg } from '../kit'
import { drumScreen } from './drumsrc'

type Ctx = CanvasRenderingContext2D

/** the manual's screen red (a touch deeper than the encoder orange) */
const RED = '#dc3c2a'

const DARK = '#0a0b08'
const DIM = '#8d8f84'

function knob(ctx: Ctx, x: number, y: number, r: number, v: number, fill: string, ptr: string, hub: string): void {
  dot(ctx, x, y, r, fill)
  const a = (-225 + v * 270) * (Math.PI / 180)
  seg(ctx, x, y, x + Math.cos(a) * (r - 0.5), y + Math.sin(a) * (r - 0.5), ptr, 1.8)
  dot(ctx, x, y, r * 0.3, hub)
}

/** waveform slider: saw / square / sine icons, two rails with ticks, the handle. y0 = top of the rails */
function slider(ctx: Ctx, y0: number, v: number, on: boolean, glow: number): void {
  const ink = on ? '#4a4e50' : '#2c2e2e'
  // the unselected shapes in a dim warm gray: a falling saw, the sine; the square in ochre
  ctx.strokeStyle = on ? '#57503f' : '#3a362e'
  ctx.lineWidth = 0.9
  ctx.lineJoin = 'miter'
  ctx.beginPath()
  ctx.moveTo(79.1, y0 + 3)
  ctx.lineTo(79.1, y0 - 1.2)
  ctx.lineTo(87.2, y0 + 3)
  ctx.moveTo(79.1, y0 + 42.4)
  ctx.bezierCurveTo(80.6, y0 + 38.9, 82.4, y0 + 38.9, 83.1, y0 + 42)
  ctx.bezierCurveTo(83.9, y0 + 45, 85.9, y0 + 45, 87.2, y0 + 41.6)
  ctx.stroke()
  ctx.strokeStyle = on ? (glow > 0.1 ? K.ochre : '#8a6a44') : '#8a6a44'
  ctx.beginPath()
  ctx.moveTo(79.1, y0 + 23.6)
  ctx.lineTo(79.1, y0 + 19.3)
  ctx.lineTo(83.1, y0 + 19.3)
  ctx.lineTo(83.1, y0 + 23.6)
  ctx.lineTo(87.2, y0 + 23.6)
  ctx.lineTo(87.2, y0 + 19.3)
  ctx.stroke()
  const hy = y0 + 45 - clamp(v) * 45
  for (let k = 0; k < 11; k++) {
    const y = y0 + 1.1 + k * 4.17
    // the rail's ticks clear a gap around the handle
    if (Math.abs(y - hy) < 7.5) continue
    seg(ctx, 94.6, y, 100.1, y, ink, 0.8)
    seg(ctx, 107, y, 112.3, y, ink, 0.8)
  }
  seg(ctx, 103.5, y0 + 1.1, 103.5, y0 + 43.7, ink, 1)
  fillRR(ctx, 93, hy - 4.75, 20, 9.5, 1.3, on ? '#8a6a44' : '#3a3630')
  seg(ctx, 94.5, hy, 111.5, hy, on ? K.cream : '#6a6a64', 1.2)
}

/** env column: tag, long decay label, knob, red led ladder, short / attack. y0 = tag top */
function env(ctx: Ctx, y0: number, v: number, lit: number, on: boolean, glow: number): void {
  fillRR(ctx, 124, y0, 54.5, 9.5, 1.3, on ? K.cream : '#5d676b')
  lbl(ctx, 'ENV', 151.25, y0 + 8.4, DARK, 11, 'center')
  lbl(ctx, 'LONG DECAY', 152.8, y0 + 19.2, on ? '#b9bbb0' : '#b0b2a8', 5.85, 'center')
  for (let k = 0; k < 7; k++) {
    const y = y0 + 44.1 - k * 4.83
    ctx.fillStyle = k < lit ? RED : '#2a2020'
    ctx.fillRect(127.7, y, 6.2, 3.1)
  }
  knob(ctx, 152, y0 + 40.5, 11, v, on ? (glow > 0.1 ? K.white : K.cream) : '#5d676b', DARK, DARK)
  dot(ctx, 152.5, y0 + 24.8, 1.55, DIM)
  dot(ctx, 138.4, y0 + 50.6, 1.4, '#4a4e50')
  dot(ctx, 166.6, y0 + 50.6, 1.45, on ? '#4a4e50' : K.cream)
  lbl(ctx, 'SHORT', 136, y0 + 63.9, on ? '#b9bbb0' : '#b0b2a8', 6, 'center')
  lbl(ctx, 'ATTACK', 167.8, y0 + 63.9, on ? '#b9bbb0' : '#b0b2a8', 6, 'center')
}

/** number box around the mode knob: dsynth outlines them, dbox fills them dark */
function modeBox(ctx: Ctx, n: number, x: number, y: number, sel: boolean, filled: boolean, glow: number): void {
  if (sel) pill(ctx, String(n), x - 6.15, y - 6.15, 12.3, 12.3, glow > 0.1 ? K.orange : RED, DARK, 11)
  else {
    if (filled) fillRR(ctx, x - 6.15, y - 6.15, 12.3, 12.3, 1, '#2a2224')
    else {
      ctx.strokeStyle = RED
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.roundRect(x - 6.15, y - 6.15, 12.3, 12.3, 1.2)
      ctx.stroke()
    }
    num(ctx, String(n), x, y - 3.6, 7.2, RED, 'center', 1)
  }
}

/** the big cross-modulation knob, its tick ring and boxed numbers 0–7 (positions as laid out on the page) */
function modeKnob(
  ctx: Ctx,
  cx: number,
  cy: number,
  v: number,
  glow: number,
  boxes: readonly number[],
  filled: boolean,
  filter: boolean,
  cutoff = 0.5,
): void {
  const r = 25.5
  const sel = Math.round(clamp(v) * 7)
  for (let k = 0; k < 25; k++) {
    const a = ((135 + (k / 24) * 270) * Math.PI) / 180
    const long = k % 3 === 0
    const r0 = r + 3
    const r1 = r + (long ? 11.5 : 8.5)
    seg(
      ctx,
      cx + Math.cos(a) * r0,
      cy + Math.sin(a) * r0,
      cx + Math.cos(a) * r1,
      cy + Math.sin(a) * r1,
      long ? '#b0b2a8' : '#5d676b',
      1,
    )
  }
  for (let n = 0; n < 8; n++) {
    if (n === 0) num(ctx, '0', cx, cy + boxes[1] - 3.8, 7.6, '#a9acaa', 'center', 1)
    else modeBox(ctx, n, cx + boxes[n * 2], cy + boxes[n * 2 + 1], n === sel, filled, glow)
  }
  if (filter) {
    dot(ctx, cx, cy, r, '#211e1c')
    dot(ctx, cx, cy, 9, RED)
    // the filter disc's pointer follows the cutoff (the manual draws it at the top)
    const fa = -Math.PI / 2 + (clamp(cutoff) - 0.5) * 1.5 * Math.PI
    seg(ctx, cx, cy, cx + Math.cos(fa) * 9, cy + Math.sin(fa) * 9, K.cream, 1.6)
    return
  }
  dot(ctx, cx, cy, r, RED)
  dot(ctx, cx, cy, 10, '#211e1c')
  const a = -Math.PI / 2 + ((sel - 4) / 8) * TAU
  seg(
    ctx,
    cx + Math.cos(a) * 11,
    cy + Math.sin(a) * 11,
    cx + Math.cos(a) * (r + 0.5),
    cy + Math.sin(a) * (r + 0.5),
    K.cream,
    1.6,
  )
}

/** box offsets from the knob centre for 1..7 (index 2n, 2n+1), index 1 = the "0" label's offset */
const WHITE_OF = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6] as const
const BOX_DSYNTH = [0, 37, -42, 25.2, -47.5, -8.3, -35.5, -34.3, 0, -49.3, 35.5, -34.3, 48.5, -8.3, 44, 25.2] as const
const BOX_DBOX = [0, 33, -42.5, 23.5, -47.5, -9.5, -36, -35.5, -1.5, -49.5, 35.5, -35.5, 48.5, -9.5, 44, 23.5] as const

interface Ds {
  ph: number
  /** last hit: when, and which key (the selected key on dbox) */
  hitAt: number
  key: number
}

/** the env ladder after a hit: full, then one segment off every ~32 ms (7 segments ≈ 0.22 s) */
function ladder(s: Ds, f: Frame, lag: number): number {
  const age = (f.now - s.hitAt) / 1000 - lag
  if (age < 0) return 7
  return Math.max(0, 7 - Math.floor(age / 0.032))
}

export function drawDsynth(ctx: Ctx, f: Frame, m: ScreenMemory, kit: boolean): void {
  const s = scratch<Ds>(m, 'dsynth', () => ({ ph: 0, hitAt: -1e9, key: 5 }))
  if (f.onsets > 0) {
    s.hitAt = f.now
    s.key = f.onsetKeys[f.onsets - 1]
  }
  // the scope runs with the sound and holds its last trace in silence
  if (f.level > 0.02) s.ph += f.dt * (3 + s.key * 0.25)
  const sh = !!f.s.buttons?.shift
  // B10: a loaded dbox kit shows its selected key's eight settings (both layers); else the page's knobs
  const d = kit ? drumScreen(f.s.focus, f.now) : null
  const dk = d?.dbox ?? null
  if (d && d.engine === 'dbox' && f.onsets === 0) s.key = d.key
  // knob values: osc 1 pitch · wave · env · mode, osc 2 pitch · wave · env · filter; glow per layer
  const V = dk
    ? [dk.pitch, dk.wave, dk.env, dk.mod, dk.pitch2, dk.wave2, dk.env2, dk.cutoff]
    : [
        f.pv[0],
        sh ? 0.5 : f.pv[1],
        sh ? 0.5 : f.pv[2],
        f.pv[3],
        sh ? f.pv[0] : 0.5,
        sh ? f.pv[1] : 0.5,
        sh ? f.pv[2] : 0.35,
        0.5,
      ]
  const G = (i: number): number => (sh && d ? d.shiftTouched[i] : f.pt[i])

  // left: xfade + freq
  pill(ctx, '1', 13.5, 12, 9, 9.5, '#4c6a8c', DARK, 11)
  pill(ctx, 'XFADE', 24, 12, 44, 9.5, sh ? '#283b51' : G(0) > 0.1 ? K.blue : '#4c6a8c', DARK, 11)
  num(ctx, String(Math.round(V[0] * 99)), 41, 27, 4.6, K.cream, 'center', 0.7)
  dot(ctx, 41, 36, 1.5, DIM)
  knob(ctx, 41, 52, 11, V[0], '#2c4362', K.cream, K.cream)
  dot(ctx, 27, 62, 1.5, '#4a4e50')
  dot(ctx, 55, 62, 1.6, RED)
  pill(ctx, '1', 13.5, 69.5, 9, 9.5, '#283b51', '#8da4bd', 11)
  lbl(ctx, 'ENVELOPE', 41.5, 77.5, '#b0b2a8', 6, 'center')
  pill(ctx, '2', 59, 69.5, 9, 9.5, '#283b51', '#8da4bd', 11)
  pill(ctx, '2', 13.5, 84, 9, 9.5, '#283b51', '#8da4bd', 11)
  pill(ctx, 'FREQ', 24, 84, 44, 9.5, sh ? (G(0) > 0.1 ? K.blue : '#4c6a8c') : '#283b51', DARK, 11)
  for (let k = 0; k < 13; k++) {
    const a = ((135 + (k / 12) * 270) * Math.PI) / 180
    const long = k % 6 === 0
    seg(
      ctx,
      41 + Math.cos(a) * 14,
      123.5 + Math.sin(a) * 14,
      41 + Math.cos(a) * (long ? 19 : 17.5),
      123.5 + Math.sin(a) * (long ? 19 : 17.5),
      long ? '#b0b2a8' : '#4a4e50',
      1,
    )
  }
  knob(ctx, 41, 123.5, 11, V[4], sh ? '#2c4362' : '#5d676b', sh ? K.cream : DARK, sh ? K.cream : DARK)
  num(ctx, '1/2', 41, 97, 4.6, '#b0b2a8', 'center', 0.75)
  num(ctx, '1/8', 22.5, 142, 4.6, '#b0b2a8', 'center', 0.75)
  num(ctx, '1/1', 59, 142, 4.6, '#b0b2a8', 'center', 0.75)

  // oscillators + envelopes (osc 2 row dim: shift isn't held)
  const ochre = G(1) > 0.1 ? K.ochre : '#8a6a44'
  pill(ctx, 'OSC 1', 72.5, 12, 47, 9.5, sh ? '#3a3630' : ochre, sh ? '#0e0e0c' : K.cream, 11)
  slider(ctx, 29, V[1], !sh, sh ? 0 : G(1))
  pill(ctx, 'OSC 2', 72.5, 84, 47, 9.5, sh ? ochre : '#3a3630', sh ? K.cream : '#0e0e0c', 11)
  slider(ctx, 101, V[5], sh, sh ? G(1) : 0)
  env(ctx, 12, V[2], ladder(s, f, 0), !sh, sh ? 0 : G(2))
  env(ctx, 84, V[6], ladder(s, f, 0.03), sh, sh ? G(2) : 0)

  if (!kit) {
    // scope window + filter box
    fillRR(ctx, 182, 11, 91, 31, 2.5, '#1c2124')
    fillRR(ctx, 206.8, 12.2, 65.4, 28.7, 1, '#121618')
    // the scope's faint graticule, then the bright cross through its centre
    ctx.strokeStyle = '#1b262c'
    ctx.lineWidth = 0.6
    ctx.beginPath()
    for (let k = 1; k < 7; k++) {
      if (k === 3) continue
      const x = 211.3 + k * 9.35 - 4.6
      ctx.moveTo(x, 12.2)
      ctx.lineTo(x, 40.9)
    }
    for (const y of [17.1, 21.9, 31.3, 36.1]) {
      ctx.moveTo(206.8, y)
      ctx.lineTo(272.2, y)
    }
    ctx.stroke()
    seg(ctx, 206.8, 26.6, 272.2, 26.6, '#b0b2a8', 0.55)
    seg(ctx, 239.4, 12.2, 239.4, 40.9, '#b0b2a8', 0.55)
    ctx.strokeStyle = '#2f6a6c'
    ctx.lineWidth = 0.8
    ctx.beginPath()
    const amp = 5 + clamp(f.level) * 2.4
    for (let i = 0; i <= 60; i++) {
      const x = 208 + i * 1.045
      const y = 26.6 - Math.sin(i * 0.365 + s.ph) * amp
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
    ctx.lineWidth = 1.2
    ctx.strokeStyle = RED
    ctx.beginPath()
    ctx.arc(194, 19.5, 2.8, 0, TAU)
    ctx.stroke()
    ctx.strokeStyle = K.cream
    ctx.beginPath()
    ctx.arc(194, 32.5, 2.8, 0, TAU)
    ctx.stroke()
    fillRR(ctx, 275.5, 11, 32.5, 31, 2.5, '#1c2124')
    seg(ctx, 291.5, 15, 291.5, 38, K.cream, 1.3)
    lbl(ctx, 'MODE', 200.5, 56, sh ? '#5c6467' : K.cream, 11.5, 'center')
    lbl(ctx, 'FILTER', 288.5, 56.4, sh ? K.cream : '#5c6467', 11, 'center')
    modeKnob(ctx, 246.5, 106, f.pv[3], f.pt[3], BOX_DSYNTH, false, sh)
    return
  }
  // dbox: the mode knob over a two-octave keyboard (the hit key lights blue)
  lbl(ctx, 'MODE', 198, 19.3, sh ? '#5c6467' : K.cream, 11.5, 'center')
  lbl(ctx, 'FILTER', 288.5, 19.3, sh ? K.cream : '#5c6467', 11, 'center')
  modeKnob(ctx, 246.5, 69.5, V[3], G(3), BOX_DBOX, true, sh, V[7])
  // two octaves of keys, the black ones as narrow slots like the manual's dbox page; a hit lights its key
  const kw = 111 / 14
  const sel = (s.key + 5) % 24
  const hitKey = (i: number): string | null => (i === sel ? '#3d5978' : null)
  for (let i = 0; i < 24; i++) {
    if (KEY_BLACK[i % 12]) continue
    const wi = Math.floor(i / 12) * 7 + WHITE_OF[i % 12]
    fillRR(ctx, 191 + wi * kw + 0.35, 118, kw - 0.7, 24.5, 1.2, hitKey(i) ?? '#9a9d9b')
  }
  for (let i = 0; i < 24; i++) {
    if (!KEY_BLACK[i % 12]) continue
    const wi = Math.floor(i / 12) * 7 + WHITE_OF[i % 12]
    ctx.fillStyle = hitKey(i) ?? '#141414'
    ctx.fillRect(191 + (wi + 1) * kw - 1.1, 118, 2.2, 14.2)
  }
}
