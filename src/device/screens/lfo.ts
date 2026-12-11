// lfo (T4): the six field lfos as the manual draws them, flow diagrams (element, random, value here; tremolo,
// velocity, midi in lfo2.ts). static like the device's: values step with the encoders, the turned block lights.
import { scratch, type Frame, type ScreenMemory } from './draw'
import { K, arrow, dot, lbl, seg } from './kit'
import {
  MAROON_WIRE,
  WIRE,
  destBlock,
  destOf,
  discBlock,
  downTag,
  envBox,
  knobBox,
  labelRow,
  paramOf,
  pct,
  tag,
  wire,
  LABEL,
  type LfoState,
} from './lfo-kit'
import { drawMidiLfo, drawTremolo, drawVelocityLfo } from './lfo2'
import { drawLfoOff, presetLfo } from './presets'

type Ctx = CanvasRenderingContext2D

/** what the lfo pages read live (parity B9, device/lfo): the output, the tilt, the real parameter names, the
 *  shape. the drawing stays the manual's; only the destination block sways with the output, the g disc tilts */
export interface LfoScreenSource {
  live(focus: number): { out: number; active: boolean; tilt: number; cc: readonly (number | null)[] }
  param(focus: number, destKnob: number, paramKnob: number): string
  shape(focus: number): { name: string; at: number } | null
  midiParam(focus: number, i: number): string
}

let source: LfoScreenSource | null = null

export function setLfoScreenSource(s: LfoScreenSource): void {
  source = s
}

/** the live output (0 while nothing runs) */
export function liveOut(f: Frame): { out: number; active: boolean; tilt: number; cc: readonly (number | null)[] } {
  try {
    return source?.live(f.s.focus) ?? { out: 0, active: false, tilt: 0, cc: [] }
  } catch {
    return { out: 0, active: false, tilt: 0, cc: [] }
  }
}

/** the parameter the lfo moves, named (falls back to the generic list) */
export function paramLabel(f: Frame, destKnob: number, paramKnob: number): string {
  try {
    return source?.param(f.s.focus, destKnob, paramKnob) ?? paramOf(paramKnob)
  } catch {
    return paramOf(paramKnob)
  }
}

/** the SHAPE tag names the shape for a moment after it changes */
export function shapeTag(f: Frame): string {
  try {
    const sh = source?.shape(f.s.focus)
    if (sh && f.now - sh.at < 1500) return sh.name.toUpperCase()
  } catch {
    /* no source */
  }
  return 'SHAPE'
}

export function midiParamLabel(f: Frame, i: number): string | null {
  try {
    return source?.midiParam(f.s.focus, i) ?? null
  } catch {
    return null
  }
}

// geometry of all three measured off the manual's lfo pages (blocks ~38 × 40 on the row y 54.5–94.5)

// ---------------------------------------------------------------- element: source → amount → dest ← parameter

const SOURCES = ['G', 'MIC', 'ENV', 'SUM'] as const
const EL_LOOP = [129, 54.5, 129, 36, 189, 36, 189, 46] as const
const EL_LABELS = [
  ['SOURCE', 63],
  ['AMOUNT', 129.5],
  ['DEST', 189],
  ['PARAMETER', 249.5],
] as const

function element(ctx: Ctx, f: Frame, l: LfoState): void {
  // g-force owns the lower half of the knob, then mic / env / sum
  const src = SOURCES[f.pv[0] < 0.5 ? 0 : Math.min(3, 1 + Math.floor((f.pv[0] - 0.5) * 6))]
  const lv = liveOut(f)
  discBlock(ctx, 44, 54.5, 38, src, f.pt[0] > 0.1 ? K.blue : K.blueMid, src === 'G' ? lv.tilt * 0.6 : 0, true)
  arrow(ctx, 82, 75.5, 102.5, 75.5, '#2f4a66', 1.2)
  tag(ctx, 103.5, 54.5, 51.5, 39.5, pct(f.pv[1]), K.ochre, f.pt[1])
  wire(ctx, EL_LOOP, WIRE, 1.1)
  arrow(ctx, 189, 45, 189, 53, WIRE, 1.1)
  destBlock(ctx, 170, 54.5, 38, destOf(f.pv[2]), lv.out * f.pv[1])
  knobBox(ctx, 231, 54.5, 37.5, '#dc3c2a', true)
  lbl(ctx, paramLabel(f, f.pv[2], f.pv[3]), 249.5, 48, K.red, 9.5, 'center', 500)
  arrow(ctx, 230, 75.5, 209.5, 75.5, MAROON_WIRE, 1.3)
  labelRow(ctx, 114.5, EL_LABELS)
}

// ---------------------------------------------------------------- random: speed → amount → (dest, envelope) → param

const RD_RUN = [142, 75, 191.5, 75, 242, 75] as const
const RD_STEPS = [36.2, 44, 27.3, 34.4, 30.6, 41, 28.1, 38.5] as const
const RD_X = [92.8, 98.1, 104.4, 110, 116, 121.5, 127.8, 133.1, 139] as const
const RD_DEST = [210.5, 41, 220, 41] as const
const RD_DEST2 = [255, 41, 264, 41, 264, 55.5] as const
const RD_LABELS = [
  ['SPEED', 48.5],
  ['AMOUNT', 115.5],
] as const

function random(ctx: Ctx, f: Frame, l: LfoState): void {
  // the stepped random-wave icon (fixed, measured off the manual's random page at 8×: gray, rounded corners)
  ctx.strokeStyle = '#a9acaa'
  ctx.lineWidth = 1.4
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(92.8, RD_STEPS[0])
  for (let i = 0; i < RD_STEPS.length; i++) {
    const x = RD_X[i + 1]
    const last = i === RD_STEPS.length - 1
    if (last) ctx.lineTo(x, RD_STEPS[i])
    else {
      ctx.arcTo(x, RD_STEPS[i], x, RD_STEPS[i + 1], 1.5)
      ctx.arcTo(x, RD_STEPS[i + 1], RD_X[i + 2], RD_STEPS[i + 1], 1.5)
    }
  }
  ctx.stroke()
  ctx.lineCap = 'butt'
  discBlock(ctx, 30, 55.5, 37.5, String(Math.round(f.pv[0] * 9)), f.pt[0] > 0.1 ? K.blue : K.blueMid)
  arrow(ctx, 67.5, 75.5, 89.5, 75.5, '#2f4a66', 1.2)
  tag(ctx, 90.5, 55.5, 51.5, 39, pct(f.pv[1]), K.ochre, f.pt[1])
  wire(ctx, RD_RUN, MAROON_WIRE, 1.3)
  arrow(ctx, 236, 75, 243.5, 75, MAROON_WIRE, 1.3)
  seg(ctx, 191.5, 62, 191.5, 89.5, MAROON_WIRE, 1.3)
  dot(ctx, 191.5, 75, 2.6, MAROON_WIRE)
  const lv = liveOut(f)
  destBlock(ctx, 173.5, 23, 37, destOf(f.pv[2]), lv.out * f.pv[1])
  wire(ctx, RD_DEST, MAROON_WIRE, 1.2)
  ctx.fillStyle = K.maroon
  ctx.fillRect(220, 34, 35, 14)
  lbl(ctx, 'DEST', 237.5, 45.5, '#120c0e', 10.2, 'center')
  wire(ctx, RD_DEST2, MAROON_WIRE, 1.2)
  envBox(ctx, 172.5, 89.5, 37.5, 'ramp', 0.3 + 0.7 * f.pv[3])
  knobBox(ctx, 244.5, 55.5, 37.5, '#dc3c2a', false)
  downTag(ctx, 263.5, 110, lv.active ? paramLabel(f, f.pv[2], f.pv[3]) : 'PARAM', K.red, '#120c0e')
  labelRow(ctx, 112, RD_LABELS)
  lbl(ctx, 'ENVELOPE', 191, 145, LABEL, 10.2, 'center')
}

// ---------------------------------------------------------------- value: speed → amount → dest ← parameter

const VL_LOOP = [126, 54.5, 126, 36, 185.5, 36, 185.5, 46] as const
const VL_LABELS = [
  ['AMOUNT', 124],
  ['DEST', 186.5],
  ['PARAMETER', 246.5],
] as const

function value(ctx: Ctx, f: Frame, l: LfoState): void {
  // square-wave icon above the speed block (gray, as the manual's value page)
  ctx.strokeStyle = '#a9acaa'
  ctx.lineWidth = 1.3
  ctx.beginPath()
  ctx.moveTo(40.5, 31)
  for (let i = 0; i < 4; i++) {
    const x = 40.5 + i * 9
    ctx.lineTo(x, 44.5)
    ctx.lineTo(x + 4.5, 44.5)
    ctx.lineTo(x + 4.5, 31)
    ctx.lineTo(x + 9, 31)
  }
  ctx.stroke()
  discBlock(
    ctx,
    41.5,
    55.5,
    37.5,
    String(Math.round(f.pv[0] * 9)),
    f.pt[0] > 0.1 ? K.blue : K.blueMid,
    0,
    false,
    K.navy,
  )
  lbl(ctx, 'SPEED', 60, 114.5, f.pt[0] > 0.1 ? K.cream : '#a9acaa', 10.2, 'center')
  downTag(ctx, 60, 120, shapeTag(f), K.navy, '#0e1620')
  arrow(ctx, 79, 75.5, 99.5, 75.5, '#2f4a66', 1.2)
  tag(ctx, 100.5, 54.5, 51.5, 40, pct(f.pv[1]), K.ochre, f.pt[1])
  wire(ctx, VL_LOOP, WIRE, 1.1)
  arrow(ctx, 185.5, 45, 185.5, 53.5, WIRE, 1.1)
  destBlock(ctx, 167.5, 55, 37, destOf(f.pv[2]), liveOut(f).out * f.pv[1])
  knobBox(ctx, 228, 55, 37.5, '#dc3c2a', true)
  lbl(ctx, paramLabel(f, f.pv[2], f.pv[3]), 246.5, 48, K.red, 9.5, 'center', 500)
  arrow(ctx, 227, 75.5, 205.5, 75.5, MAROON_WIRE, 1.3)
  labelRow(ctx, 114.5, VL_LABELS)
}

// ---------------------------------------------------------------- dispatch

const NAMES: Record<string, string> = { bend: 'value', crank: 'tremolo' }

export function lfoName(f: Frame): string {
  const n = (presetLfo(f.s.focus).name ?? f.song?.tracks?.[f.s.focus]?.lfo ?? 'tremolo') as string
  return NAMES[n] ?? n
}

export function drawLfo(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  drawLfoPage(ctx, f, m)
  // T4 again: the lfo is off (parity B5)
  if (!presetLfo(f.s.focus).on) drawLfoOff(ctx)
}

function drawLfoPage(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  const l = scratch<LfoState>(m, 'lfo', () => ({ phase: 0, out: 0 }))
  const name = lfoName(f)
  switch (name) {
    case 'element':
      return element(ctx, f, l)
    case 'random':
      return random(ctx, f, l)
    case 'value':
      return value(ctx, f, l)
    case 'velocity':
      return drawVelocityLfo(ctx, f, l)
    case 'midi':
      return drawMidiLfo(ctx, f, l)
    default:
      return drawTremolo(ctx, f, l)
  }
}
