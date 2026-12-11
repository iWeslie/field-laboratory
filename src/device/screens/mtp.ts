// the mtp page's files (parity B13): drawn over the guide's mtp scene (field + laptop + EJECT, p.62, drawCtrl in
// io.ts). our addition, since in a browser the computer is the download folder: the selected file in the encoders'
// colours top left (blue the file, ochre what it holds, gray the copy), a folder on the laptop's screen that fills as
// the file is made, and a dot running down the cable while it copies. our own drawing.
import type { Frame } from './draw'
import { ENC, K, dot, fillRR, lbl, seg, strokeRR } from './kit'

type Ctx = CanvasRenderingContext2D

export interface MtpView {
  /** the file (blue) */
  name: string
  /** what it holds (ochre): "4 TRACKS 1:32", "WAV 512 KB", "EMPTY" */
  what: string
  empty: boolean
  /** the row 0.. and the number of files (the little list position marks) */
  row: number
  rows: number
  /** copying: 0..1 */
  busy: number | null
  /** the last result (COPIED / EMPTY / FAILED) and its age in ms */
  note: string
  noteAge: number
}

/** the laptop's screen (drawCtrl's laptop at 214, 34): a folder */
function folder(ctx: Ctx, x: number, y: number, fill: number | null, lit: boolean): void {
  const c = lit ? K.cream : '#6f7476'
  ctx.strokeStyle = c
  ctx.lineWidth = 0.8
  ctx.beginPath()
  ctx.moveTo(x, y + 2)
  ctx.lineTo(x + 6, y + 2)
  ctx.lineTo(x + 7.5, y)
  ctx.lineTo(x + 12, y)
  ctx.lineTo(x + 12, y + 2)
  ctx.lineTo(x + 18, y + 2)
  ctx.lineTo(x + 18, y + 14)
  ctx.lineTo(x, y + 14)
  ctx.closePath()
  ctx.stroke()
  if (fill !== null)
    fillRR(
      ctx,
      x + 1,
      y + 13 - 10 * Math.max(0, Math.min(1, fill)),
      16,
      10 * Math.max(0, Math.min(1, fill)),
      0.3,
      K.ochre,
    )
}

export function drawMtpFiles(ctx: Ctx, v: MtpView, f?: Frame): void {
  lbl(ctx, v.name, 18, 24, ENC[0], 10, 'left', 200)
  lbl(ctx, v.what, 18, 37, v.empty ? K.slate : ENC[1], 10, 'left', 200)
  // the list position: one tick per file, the selected one lit
  for (let i = 0; i < v.rows; i++) seg(ctx, 18 + i * 4, 43, 20.4 + i * 4, 43, i === v.row ? ENC[0] : K.slateDark, 1.2)
  if (v.busy !== null) {
    lbl(ctx, `COPYING ${Math.round(v.busy * 100)}%`, 18, 56, ENC[2], 10, 'left', 200)
    strokeRR(ctx, 18, 60, 52, 4, 1, K.slate, 0.7)
    fillRR(ctx, 18.5, 60.5, 51 * v.busy, 3, 0.6, ENC[2])
    // a dot down the cable (field → laptop)
    const t = ((f?.t ?? performance.now() / 1000) * 1.4) % 1
    dot(ctx, 169 + 44 * t, 72, 1.6, K.cream)
  } else if (v.note && v.noteAge < 2500) {
    ctx.globalAlpha = Math.max(0, 1 - v.noteAge / 2500)
    lbl(ctx, v.note, 18, 56, v.note === 'COPIED' ? ENC[2] : K.red, 10, 'left', 200)
    ctx.globalAlpha = 1
  } else if (!v.empty) lbl(ctx, 'TAP TO COPY', 18, 56, K.slate, 8, 'left', 200)
  folder(ctx, 231, 46, v.busy, !v.empty)
}
