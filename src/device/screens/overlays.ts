// overlays the field draws over whatever screen is up. all of them cut in and out within one frame
// (docs/research/anim-official.md §1, §3; research/anim-effects.md §0), except the FX OFF pill, which fades out
// over ≈ 2 frames when the effect comes back on.
//  · help / mode bubble: an outlined speech bubble with the mode's icon and name, the four track boxes along
//    the bottom (the current one bright), the screen under it dimmed to ≈ 12 % (intro 0:35.76–0:36.36)
//  · the pill: a cream frame holding a coloured icon square and a black label panel — UNDO (red square, tape
//    icon; te's /now image), count-in (red square, cream dot, the beats left; te's 1.6 vector), FX OFF (white
//    frame, lavender square; Son Wu 1:03.24, the effect page dimmed to ≈ 45 %)
// geometry measured off those images in 320 × 160 screen units. our own drawings.
import type { DeviceMode } from '../../core/types'
import { W, H, type Frame } from './draw'
import { K, dot, fillRR, lbl, lblWidth, num, rr } from './kit'

type Ctx = CanvasRenderingContext2D

const CREAM = '#c9cbba'
const DIM = '#3e4446'

/** darken everything drawn so far to `keep` (0..1) of its brightness */
export function dimScreen(ctx: Ctx, keep: number): void {
  ctx.globalAlpha = 1 - keep
  ctx.fillStyle = K.bg
  ctx.fillRect(0, 0, W, H)
  ctx.globalAlpha = 1
}

// ---------------------------------------------------------------- mode icons

/** the mode keys' icons, centred on (x, y), ≈ 9 units tall */
export function modeIcon(ctx: Ctx, mode: DeviceMode, x: number, y: number, ink: string, lw = 1.2): void {
  ctx.strokeStyle = ink
  ctx.lineWidth = lw
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  if (mode === 'tape') {
    // two reels sitting on the tape
    const r = 3.9
    ctx.arc(x - 5.4, y - 0.4, r, 0, Math.PI * 2)
    ctx.moveTo(x + 5.4 + r, y - 0.4)
    ctx.arc(x + 5.4, y - 0.4, r, 0, Math.PI * 2)
    ctx.moveTo(x - 5.4, y + r - 0.4)
    ctx.lineTo(x + 5.4, y + r - 0.4)
  } else if (mode === 'drum') {
    ctx.ellipse(x, y - 2.6, 8, 2.4, 0, 0, Math.PI * 2)
    ctx.moveTo(x - 8, y - 2.6)
    ctx.lineTo(x - 8, y + 2.4)
    ctx.ellipse(x, y + 2.4, 8, 2.4, 0, Math.PI, 0, true)
    ctx.lineTo(x + 8, y - 2.6)
  } else if (mode === 'mixer') {
    for (let k = 0; k < 3; k++) {
      const cx = x - 5 + k * 5
      ctx.moveTo(cx, y - 4.5)
      ctx.lineTo(cx, y + 4.5)
      const ky = y + (k === 1 ? -2 : k === 0 ? 1.5 : 0)
      ctx.moveTo(cx - 1.8, ky)
      ctx.lineTo(cx + 1.8, ky)
    }
  } else {
    // the synth meander (manual p.9, measured at 5×): a short stub down into a bottom turn, five uprights joined
    // by three top and two more bottom turns, a short stub down out of the last top turn; 19 × 9.4 units
    const p = 3.2
    const r = p / 2
    const x0 = x - 9.6
    const yT = y - 3.12
    const yB = y + 3.12
    ctx.moveTo(x0, yB - 0.7)
    ctx.lineTo(x0, yB)
    for (let k = 0; k < 3; k++) {
      const xa = x0 + k * 2 * p
      ctx.arc(xa + r, yB, r, Math.PI, 0, true)
      ctx.lineTo(xa + p, yT)
      ctx.arc(xa + p + r, yT, r, Math.PI, 0)
      ctx.lineTo(xa + 2 * p, k < 2 ? yB : yT + 0.75)
    }
  }
  ctx.stroke()
  ctx.lineCap = 'butt'
}

// ---------------------------------------------------------------- help / mode bubble

const MODE_NAME: Record<DeviceMode, string> = { synth: 'SYNTH', drum: 'DRUM', tape: 'TAPE', mixer: 'MIXER' }

/** the bubble shown while a mode key is held. `current` = the lit track box (0..3) */
export function drawModeBubble(ctx: Ctx, mode: DeviceMode, current: number): void {
  dimScreen(ctx, 0.03)
  const name = MODE_NAME[mode]
  const size = 13
  const tw = lblWidth(name, size)
  // padding measured off the intro frame (0:35.76): 6.9 · icon 20 · 5.9 · text · 8.3, 21.6 tall, centred at x 160
  const iw = 20
  const padL = 6.9
  const gap = 5.9
  const w = padL + iw + gap + tw + 8.3
  const h = 21.6
  const cx = 160.1
  const x = cx - w / 2
  const y = 69.8
  // outline with the tail at the bottom, a little left of centre: a vertical left edge, a slanted right one
  const r = 8.2
  const tx = 157.7
  ctx.strokeStyle = CREAM
  ctx.lineWidth = 1.3
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.lineTo(tx + 5.2, y + h)
  ctx.lineTo(tx, y + h + 6.3)
  ctx.lineTo(tx, y + h)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
  ctx.stroke()
  modeIcon(ctx, mode, x + padL + iw / 2, y + h / 2 + 0.3, CREAM, 1.25)
  lbl(ctx, name, x + padL + iw + gap, y + h / 2 + (size * 0.7) / 2, CREAM, size, 'left', 500)
  // the four track boxes
  for (let i = 0; i < 4; i++) {
    const bx = 40 + i * 80
    const on = i === current
    const ink = on ? CREAM : DIM
    rr(ctx, bx - 6.6, 131.9, 13.2, 13.2, 1.4)
    ctx.strokeStyle = ink
    ctx.lineWidth = on ? 1.3 : 1
    ctx.stroke()
    num(ctx, String(i + 1), bx, 134.9, 7.2, ink, 'center', on ? 1.5 : 1)
  }
}

// ---------------------------------------------------------------- the pill

export interface PillSpec {
  /** centre of the frame */
  cx: number
  cy: number
  /** label panel width (the icon square is fixed) */
  panelW: number
  frame: string
  square: string
}

/** icon square (te's count-in vector: 37.3 × 37.5, the undo image: 39.7 × 38.2) and the frame around it */
const SQ = 38.5
const SQ_H = 37.5
const INSET = 3
const PILL_H = SQ_H + INSET * 2

/** frame + icon square + black panel; returns the icon square's centre x and the panel's centre x */
export function pill(ctx: Ctx, p: PillSpec): [number, number] {
  const w = INSET * 3 + SQ + p.panelW
  const x = p.cx - w / 2
  const y = p.cy - PILL_H / 2
  fillRR(ctx, x, y, w, PILL_H, 6.5, p.frame)
  fillRR(ctx, x + INSET, y + INSET, SQ, SQ_H, 4, p.square)
  fillRR(ctx, x + INSET * 2 + SQ, y + INSET, p.panelW, SQ_H, 4, K.bg)
  return [x + INSET + SQ / 2, x + INSET * 2 + SQ + p.panelW / 2]
}

/** UNDO over the tape screen (te's /now image: cream frame, red square, cream disc with the tape icon) */
export function drawUndo(ctx: Ctx): void {
  const [ix, px] = pill(ctx, { cx: 161.8, cy: 81.2, panelW: 71.9, frame: CREAM, square: '#e52817' })
  dot(ctx, ix, 81.2, 16.5, CREAM)
  modeIcon(ctx, 'tape', ix, 81.4, K.bg, 1.1)
  lbl(ctx, 'UNDO', px, 85.8, CREAM, 13.9, 'center', 200)
}

/** count-in: the beats left before recording starts (te's 1.6 vector: red square, cream dot, "3") */
export function drawCountIn(ctx: Ctx, beatsLeft: number): void {
  const [ix, px] = pill(ctx, { cx: 160, cy: 79.3, panelW: 37.8, frame: CREAM, square: '#e52817' })
  dot(ctx, ix, 79.3, 6.3, CREAM)
  num(ctx, String(Math.max(0, Math.min(99, Math.round(beatsLeft)))), px, 69, 20.6, CREAM, 'center', 1.25)
}

/** FX OFF over the dimmed effect page (Son Wu 1:03.24); `a` fades it out when the effect comes back on */
export function drawFxOff(ctx: Ctx, a = 1): void {
  drawOffPill(ctx, 'FX OFF', a)
}

/** the same pill for another module that is off (LFO OFF, parity B5) */
export function drawOffPill(ctx: Ctx, label: string, a = 1): void {
  if (a <= 0) return
  ctx.globalAlpha = a
  const [ix, px] = pill(ctx, { cx: 160, cy: 72, panelW: 118, frame: '#e9e9e1', square: '#b9a6d1' })
  dot(ctx, ix, 72, 13.2, '#f2f0f4')
  lbl(ctx, label, px, 76.6, '#e9e9e1', 13, 'center', 500)
  ctx.globalAlpha = 1
}

// ---------------------------------------------------------------- what is up

/** which track box the mode bubble lights: the tape track, or the T page the mode shows */
export function bubbleTrack(f: Frame, mode: DeviceMode): number {
  const s = f.s
  if (mode === 'tape') return s.track
  if (mode === 'mixer') {
    if (s.view !== 'master') return 0
    const p = f.anim.masterPage
    return p === 'eq' ? 1 : p === 'fx' ? 2 : 3
  }
  switch (s.view) {
    case 'envelope':
      return 1
    case 'fx':
      return 2
    case 'lfo':
      return 3
    default:
      return 0
  }
}
