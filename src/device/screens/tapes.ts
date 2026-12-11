// the tape browser (shift + tape, parity B12, manual p.42): the list of eight tapes on the left (the guide's list
// grammar), the selected tape's style as a line drawing (our own drawings of the four machines the guide shows:
// studio reel-to-reel, vintage reel-to-reel, porta cassette multitracker, disc mini), the tape's four lanes in
// miniature, and the four taps as soft-key pills (rename · load · new · erase).
import type { Frame } from './draw'
import { K, dot, fillRR, lbl, ring, seg, strokeRR } from './kit'

type Ctx = CanvasRenderingContext2D

const INK = '#c9cbba'
const DIM = '#6b7072'

export interface TapeRowView {
  name: string
  loaded: boolean
  used: boolean
}

export interface TapesView {
  rows: readonly TapeRowView[]
  cursor: number
  style: 'studio' | 'vintage' | 'porta' | 'disc'
  styleName: string
  /** per lane: [from, to] fractions of the tape */
  lanes: readonly (readonly [number, number])[][]
  rename: number | null
  flash: string
  flashAge: number
}

function reel(ctx: Ctx, cx: number, cy: number, r: number, holes: boolean, spin: number): void {
  ring(ctx, cx, cy, r, INK, 0.9)
  if (holes) {
    for (let k = 0; k < 3; k++) {
      const a = spin + (k * Math.PI * 2) / 3
      ring(ctx, cx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.55, r * 0.22, INK, 0.7)
    }
  } else {
    ring(ctx, cx, cy, r * 0.62, INK, 0.7)
  }
  ring(ctx, cx, cy, r * 0.16, INK, 0.7)
  dot(ctx, cx, cy, 0.7, INK)
}

function reelToReel(ctx: Ctx, x: number, y: number, holes: boolean, t: number): void {
  reel(ctx, x + 14, y + 12, 11, holes, t)
  reel(ctx, x + 42, y + 12, 11, holes, t)
  strokeRR(ctx, x + 6, y + 18, 44, 40, 1, INK, 0.9)
  strokeRR(ctx, x + 20, y + 21, 16, 9, 2, INK, 0.7)
  ring(ctx, x + 12, y + 25, 1.6, INK, 0.7)
  ring(ctx, x + 44, y + 25, 1.6, INK, 0.7)
  seg(ctx, x + 6, y + 34, x + 50, y + 34, INK, 0.7)
  for (let k = 0; k < 4; k++) strokeRR(ctx, x + 10 + k * 8, y + 38, 6.5, 4, 0.4, INK, 0.6)
  for (let k = 0; k < (holes ? 0 : 7); k++) strokeRR(ctx, x + 9 + k * 4, y + 50, 2.6, 3, 0.3, INK, 0.5)
  if (holes) for (let k = 0; k < 6; k++) dot(ctx, x + 45, y + 38 + k * 2.6, 0.6, INK)
}

function porta(ctx: Ctx, x: number, y: number): void {
  strokeRR(ctx, x, y + 2, 48, 46, 1, INK, 0.9)
  for (let k = 0; k < 4; k++) strokeRR(ctx, x + 3 + k * 7, y + 5, 5.5, 3, 0.3, INK, 0.5)
  for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) ring(ctx, x + 5 + k * 5.6, y + 13 + r * 4.6, 1.5, INK, 0.5)
  strokeRR(ctx, x + 28, y + 24, 16, 8, 1, INK, 0.7)
  ring(ctx, x + 33, y + 28, 1.8, INK, 0.6)
  ring(ctx, x + 39, y + 28, 1.8, INK, 0.6)
  for (let k = 0; k < 4; k++) {
    seg(ctx, x + 5 + k * 5.6, y + 33, x + 5 + k * 5.6, y + 44, INK, 0.6)
    fillRR(ctx, x + 3.6 + k * 5.6, y + 36 + k * 1.5, 2.8, 2.2, 0.3, INK)
  }
  for (let k = 0; k < 4; k++) strokeRR(ctx, x + 29 + k * 4, y + 36, 3.2, 8, 0.4, INK, 0.5)
  ctx.strokeStyle = INK
  ctx.lineWidth = 0.6
  ctx.beginPath()
  ctx.moveTo(x + 48, y + 30)
  ctx.bezierCurveTo(x + 56, y + 40, x + 30, y + 62, x - 2, y + 54)
  ctx.stroke()
}

function disc(ctx: Ctx, x: number, y: number): void {
  strokeRR(ctx, x + 4, y + 4, 40, 48, 1.4, INK, 0.9)
  strokeRR(ctx, x + 7, y + 7, 34, 10, 0.6, INK, 0.6)
  lbl(ctx, '45:12', x + 9, y + 13, INK, 4.6)
  strokeRR(ctx, x + 27, y + 9, 10, 3.6, 1.6, INK, 0.5)
  for (const dx of [16, 26, 31]) strokeRR(ctx, x + dx, y + 21, 3.2, 3.2, 0.3, INK, 0.5)
  seg(ctx, x + 4, y + 40, x + 44, y + 40, INK, 0.7)
  lbl(ctx, 'MD', x + 24, y + 48, INK, 6, 'center')
  strokeRR(ctx, x + 44, y + 26, 3, 9, 1, INK, 0.6)
}

export function drawStyleIcon(ctx: Ctx, style: TapesView['style'], x: number, y: number, t: number): void {
  if (style === 'studio') reelToReel(ctx, x, y, false, t)
  else if (style === 'vintage') reelToReel(ctx, x, y, true, t)
  else if (style === 'porta') porta(ctx, x + 4, y + 6)
  else disc(ctx, x + 4, y + 4)
}

export function drawTapes(ctx: Ctx, f: Frame, v: TapesView): void {
  // the list: TAPE 1 … 8
  v.rows.forEach((r, i) => {
    const base = 19 + i * 14.2
    const sel = i === v.cursor
    if (sel) fillRR(ctx, 10, base - 12, 112, 13.6, 0.4, '#2f3334')
    const name = sel && v.rename !== null ? r.name.padEnd(12, ' ') : r.name
    lbl(ctx, name.slice(0, 12), 16, base, sel ? K.cream : r.used ? '#4c7497' : '#2f4660', 14, 'left', 200)
    if (r.loaded) dot(ctx, 116, base - 5, 1.8, K.red)
    if (sel && v.rename !== null && Math.floor(f.t * 3) % 2 === 0) {
      // the cursor under the letter being renamed (monoline letters are ~7 px apart at this size)
      const before = name.slice(0, v.rename)
      const x0 = 16 + before.length * 7.6
      seg(ctx, x0, base + 2, x0 + 6, base + 2, K.ochre, 1.2)
    }
  })
  seg(ctx, 126.5, 8, 126.5, 130, '#3d4446', 0.8)
  // the style + its name
  const spin = f.t * 0.8
  drawStyleIcon(ctx, v.style, 196, 10, spin)
  lbl(ctx, v.styleName, 224, 82, '#4c7497', 9, 'center', 300)
  // the tape's four lanes, in miniature
  for (let l = 0; l < 4; l++) {
    const y = 94 + l * 7
    fillRR(ctx, 140, y, 168, 4, 0.5, K.lane)
    for (const [a, b] of v.lanes[l] ?? [])
      fillRR(ctx, 140 + a * 168, y, Math.max(1.2, (b - a) * 168), 4, 0.5, [K.blue, K.ochre, K.gray, K.orange][l])
  }
  const pills: [string, string, string][] = [
    ['RENAME', '#283b51', '#b5c3cf'],
    ['LOAD', K.ochreDim, K.cream],
    ['NEW', K.cream, K.bg],
    ['ERASE', K.red, K.cream],
  ]
  pills.forEach(([s, fill, ink], i) => {
    const cx = [33, 118, 202, 286][i]
    const lit =
      v.flashAge < 500 &&
      ((v.flash === 'LOAD' && i === 1) ||
        ((v.flash === 'NEW' || v.flash === 'CLONE') && i === 2) ||
        (v.flash === 'ERASE' && i === 3))
    fillRR(ctx, cx - 23, 138, 46, 12, 6, lit ? DIM : fill)
    lbl(ctx, s, cx, 147.4, ink, 9.5, 'center', 300)
  })
}
