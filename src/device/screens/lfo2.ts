// lfo diagrams, part two: tremolo (clock speed splitting into pitch and volume rows), velocity (keyboard
// velocity into a destination and the volume), midi (four continuous controllers into four destinations).
import type { Frame } from './draw'
import { ENC, K, arrow, lbl, num, seg } from './kit'
import {
  LABEL,
  MAROON_WIRE,
  WIRE,
  clockBlock,
  destBlock,
  destOf,
  downTag,
  envBox,
  knobBox,
  labelRow,
  pct,
  pianoBlock,
  tag,
  wire,
  type LfoState,
} from './lfo-kit'
import { liveOut, midiParamLabel, paramLabel, shapeTag } from './lfo'

type Ctx = CanvasRenderingContext2D

// geometry measured off the manual's tremolo / velocity / midi lfo pages
const TR_TOP = [166, 46, 184.5, 46] as const
const TR_TOP2 = [222.5, 46, 240.5, 46] as const
const TR_BOT = [166, 110, 184.5, 110] as const
const TR_BOT2 = [222.5, 110, 240.5, 110] as const
const TR_SPLIT = [71, 79, 91, 79] as const
const TR_LABELS = [
  ['AMOUNT', 138.5],
  ['ENVELOPE', 203.5],
  ['DEST', 259.5],
] as const

export function drawTremolo(ctx: Ctx, f: Frame, _l: LfoState): void {
  // the clock's hand shows the speed setting (10:30 at the manual's value)
  clockBlock(ctx, 32.5, 58.5, 38, 0.6 + f.pv[0] * 0.6, f.pt[0] > 0.1 ? K.blue : K.blueMid)
  lbl(ctx, 'SPEED', 51.5, 116, '#5c6467', 10.2, 'center')
  downTag(ctx, 51.5, 120, shapeTag(f), K.navy, '#0e1620')
  const lv = liveOut(f)
  arrow(ctx, TR_SPLIT[0], TR_SPLIT[1], TR_SPLIT[2] - 1, TR_SPLIT[3], WIRE, 1.1)
  seg(ctx, 91, 46, 91, 110, WIRE, 1.1)
  seg(ctx, 91, 46, 114.5, 46, WIRE, 1.1)
  seg(ctx, 91, 110, 114.5, 110, WIRE, 1.1)
  // pitch row: amount → envelope → note
  tag(ctx, 114.5, 26.5, 51.5, 39, pct(f.pv[1]), K.ochre, f.pt[1])
  wire(ctx, TR_TOP, WIRE, 1.1)
  envBox(ctx, 184.5, 26.5, 38, 'ramp', 0.3 + 0.7 * f.pv[3])
  wire(ctx, TR_TOP2, WIRE, 1.1)
  destBlock(ctx, 240.5, 26.5, 38, 'note', lv.out * (f.pv[1] - 0.5) * 2, true)
  // volume row: level → rising envelope → speaker
  tag(ctx, 114.5, 91.5, 51.5, 39, pct(f.pv[2]), '#a9acaa', f.pt[2])
  wire(ctx, TR_BOT, WIRE, 1.1)
  envBox(ctx, 184.5, 91.5, 38, 'rise', 1)
  wire(ctx, TR_BOT2, WIRE, 1.1)
  destBlock(ctx, 240.5, 91.5, 38, 'speaker', lv.out * (f.pv[2] - 0.5) * 2, true)
  seg(ctx, 203.5, 66, 203.5, 72, K.maroon, 1.2)
  seg(ctx, 203.5, 85, 203.5, 91.5, K.maroon, 1.2)
  labelRow(ctx, 82.5, TR_LABELS)
}

// ---------------------------------------------------------------- velocity

const VE_TOP = [166, 46, 184.5, 46] as const
const VE_LABELS = [
  ['AMOUNT', 138.5],
  ['DEST', 203.5],
  ['PARAMETER', 259.5],
] as const

export function drawVelocityLfo(ctx: Ctx, f: Frame, _l: LfoState): void {
  pianoBlock(ctx, 33.5, 59, 37.5)
  lbl(ctx, 'VELOCITY', 52, 116.5, LABEL, 10.2, 'center')
  arrow(ctx, 71, 78.5, 90, 78.5, WIRE, 1.1)
  seg(ctx, 91, 46, 91, 110, WIRE, 1.1)
  seg(ctx, 91, 46, 114.5, 46, WIRE, 1.1)
  seg(ctx, 91, 110, 114.5, 110, WIRE, 1.1)
  tag(ctx, 114.5, 26.5, 51.5, 39, pct(f.pv[1]), K.ochre, f.pt[1])
  wire(ctx, VE_TOP, WIRE, 1.1)
  const lv = liveOut(f)
  destBlock(ctx, 184.5, 26.5, 38, destOf(f.pv[2]), lv.active ? lv.out * f.pv[0] : 0)
  knobBox(ctx, 240.5, 25, 37.5, '#a9acaa', true)
  lbl(ctx, paramLabel(f, f.pv[2], f.pv[3]), 260, 19.5, K.red, 9.5, 'center', 500)
  arrow(ctx, 240, 46, 223, 46, MAROON_WIRE, 1.3)
  tag(ctx, 114.5, 91.5, 51.5, 39, pct(f.pv[0]), f.pt[0] > 0.1 ? K.blueMid : '#34516f', f.pt[0], '#2e3436')
  arrow(ctx, 166, 110, 183.5, 110, '#22344a', 1.1)
  destBlock(ctx, 184.5, 91.5, 38, 'speaker', 0, true)
  labelRow(ctx, 82.5, VE_LABELS)
}

// ---------------------------------------------------------------- midi

const CC_X = [99, 141, 183, 225] as const
const CC_ICON = ['wave', 'wave', 'env', 'fx'] as const
const CC_CAP = [K.red, '#8a6a44', '#5d676b', '#4c6a8c'] as const
const CC_INK = ['#4c7497', '#8a6a44', '#a9acaa', K.red] as const

export function drawMidiLfo(ctx: Ctx, f: Frame, _l: LfoState): void {
  const lv = liveOut(f)
  pianoBlock(ctx, 20, 22, 37.5)
  lbl(ctx, 'MIDI', 38.5, 74, K.cream, 11, 'center')
  arrow(ctx, 57.5, 40, 78, 40, WIRE, 1.1)
  lbl(ctx, 'CONTINUOUS CONTROLLER', 163, 27, K.cream, 10.2, 'center')
  for (let i = 0; i < 4; i++) {
    const x = CC_X[i]
    const glow = f.pt[i]
    num(ctx, String(i + 1), x, 36.5, 12.5, glow > 0.1 ? ENC[i] : CC_INK[i], 'center', 1.2 + glow * 0.6)
    seg(ctx, x, 54, x, 60.5, MAROON_WIRE, 1.1)
    // the destination each cc is assigned to (B O G R), swaying with what that cc sends
    const cc = lv.cc[i]
    const pl = midiParamLabel(f, i)
    destBlock(
      ctx,
      x - 18.5,
      60.5,
      37,
      pl ? destOf(f.pv[i]) : CC_ICON[i],
      cc === null || cc === undefined ? 0 : (cc / 127) * 2 - 1,
    )
    seg(ctx, x, 99.5, x, 105.5, MAROON_WIRE, 1.1)
    knobBox(ctx, x - 18.5, 105.5, 37, CC_CAP[i], i === 0 || i === 3)
    if (pl) lbl(ctx, pl, x, 154, K.red, 6.4, 'center', 500)
  }
  ctx.strokeStyle = MAROON_WIRE
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(243.5, 80)
  ctx.lineTo(280, 80)
  ctx.lineTo(280, 125)
  ctx.lineTo(243.5, 125)
  ctx.stroke()
  ctx.fillStyle = K.maroon
  ctx.fillRect(262, 95.5, 35, 13.5)
  lbl(ctx, 'DEST', 279.5, 107, '#120c0e', 10.2, 'center')
}
