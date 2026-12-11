// the sound path (shift + mixer, manual p.46): our own drawing of the field's signal flow as an icon diagram —
// keys → sequencer / key box → the sound → its fx (mod feeding in) → the tape track → the master eq (four small
// vu arcs above it, one per tape track) → master fx → master out (drive, left / right) → speaker + led column.
// a red warning triangle sits by any stage whose level is at zero [M p.46]; dots run along the wires with the
// signal (ours: the manual's print is static).
import type { Frame } from './draw'
import { clamp } from './draw'
import { K, arrow, dot, fillRR, lbl, num, ring, seg, strokeRR, two } from './kit'
import type { PathStage } from '../mixer/pure'

type Ctx = CanvasRenderingContext2D

export interface SoundPathView {
  mode: 'synth' | 'drum'
  /** the live sound's tape track 0..3 */
  track: number
  trackLevel: number
  muted: boolean
  fxOn: boolean
  lfoOn: boolean
  eqOn: boolean
  bands: readonly boolean[]
  masterFx: boolean
  left: number
  right: number
  drive: number
  /** the sequencer runs (else the keys play the sound) */
  seq: boolean
  warnings: readonly PathStage[]
}

const Y = 86
const WIRE = '#4a4640'
const LIVE = '#c9cbba'

/** a wire with a dot running along it while the signal is up */
function flow(ctx: Ctx, x0: number, x1: number, y: number, f: Frame, level: number, head = true): void {
  if (head) arrow(ctx, x0, y, x1, y, WIRE, 1.1, 2.6)
  else seg(ctx, x0, y, x1, y, WIRE, 1.1)
  if (level < 0.03) return
  const u = (f.t * 1.6) % 1
  ctx.globalAlpha = clamp(0.35 + level)
  dot(ctx, x0 + (x1 - x0 - 3) * u, y, 1.2, LIVE)
  ctx.globalAlpha = 1
}

function warn(ctx: Ctx, x: number, y: number, f: Frame): void {
  // a flashing red triangle with a cream bang
  if (Math.floor(f.t * 2.5) % 2 === 1) return
  ctx.fillStyle = K.red
  ctx.beginPath()
  ctx.moveTo(x, y - 6.5)
  ctx.lineTo(x + 7, y + 5.5)
  ctx.lineTo(x - 7, y + 5.5)
  ctx.closePath()
  ctx.fill()
  seg(ctx, x, y - 2.6, x, y + 1.6, K.bg, 1.4)
  dot(ctx, x, y + 3.6, 0.8, K.bg)
}

function tagPill(ctx: Ctx, s: string, cx: number, cy: number, w: number, fill: string, ink: string, dim = false): void {
  ctx.globalAlpha = dim ? 0.35 : 1
  fillRR(ctx, cx - w / 2, cy - 6, w, 12, 5.5, fill)
  lbl(ctx, s, cx, cy + 3.6, ink, 9.4, 'center', 400)
  ctx.globalAlpha = 1
}

/** the field's keys: a tiny two-octave keyboard */
function keys(ctx: Ctx, x: number, y: number): void {
  strokeRR(ctx, x, y - 9, 26, 18, 1.5, K.cream, 1)
  for (let i = 1; i < 6; i++) seg(ctx, x + i * (26 / 6), y - 9, x + i * (26 / 6), y + 9, K.cream, 0.7)
  for (const i of [1, 2, 4, 5]) fillRR(ctx, x + i * (26 / 6) - 1.6, y - 9, 3.2, 10, 0.4, K.cream)
}

function soundIcon(ctx: Ctx, mode: 'synth' | 'drum', cx: number, cy: number): void {
  fillRR(ctx, cx - 15, cy - 15, 30, 30, 4, K.slate)
  ctx.strokeStyle = K.cream
  ctx.lineWidth = 1.3
  ctx.beginPath()
  if (mode === 'drum') {
    ctx.ellipse(cx, cy - 4, 9, 3.4, 0, 0, Math.PI * 2)
    ctx.moveTo(cx - 9, cy - 4)
    ctx.lineTo(cx - 9, cy + 6)
    ctx.ellipse(cx, cy + 6, 9, 3.4, 0, Math.PI, 0, true)
    ctx.lineTo(cx + 9, cy - 4)
  } else {
    for (let i = 0; i <= 24; i++) {
      const x = cx - 10 + (i / 24) * 20
      const y = cy - Math.sin((i / 24) * Math.PI * 2) * 7
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
  }
  ctx.stroke()
}

function reel(ctx: Ctx, cx: number, cy: number, spin: number): void {
  ring(ctx, cx, cy, 6.2, K.cream, 1)
  for (let k = 0; k < 3; k++) {
    const a = spin + (k * Math.PI * 2) / 3
    seg(ctx, cx, cy, cx + Math.cos(a) * 4.6, cy + Math.sin(a) * 4.6, K.cream, 0.9)
  }
}

/** a little vu arc per tape track over the eq */
function miniVu(ctx: Ctx, cx: number, cy: number, level: number, ink: string): void {
  ctx.strokeStyle = '#4a5254'
  ctx.lineWidth = 0.8
  ctx.beginPath()
  ctx.arc(cx, cy, 7, Math.PI * 1.2, Math.PI * 1.8)
  ctx.stroke()
  const a = Math.PI * 1.2 + clamp(level) * Math.PI * 0.6
  seg(ctx, cx, cy, cx + Math.cos(a) * 8, cy + Math.sin(a) * 8, ink, 0.9)
}

function fader(ctx: Ctx, cx: number, top: number, bot: number, v: number, fill: string): void {
  seg(ctx, cx, top, cx, bot, '#3e4446', 1)
  const y = bot - clamp(v) * (bot - top)
  fillRR(ctx, cx - 5, y - 2.5, 10, 5, 0.8, fill)
  seg(ctx, cx - 3.5, y, cx + 3.5, y, K.cream, 0.8)
}

export function drawSoundPath(ctx: Ctx, f: Frame, v: SoundPathView): void {
  const lv = clamp(f.levels[v.track] ?? 0)
  const master = clamp(f.level)
  const w = new Set(v.warnings)
  const sig = (stage: number): number => {
    // the signal stops after the first silent stage
    const order: PathStage[] = ['sound', 'track', 'eq', 'master']
    for (let i = 0; i < stage; i++) if (w.has(order[i])) return 0
    return lv
  }

  // keys → seq / key
  keys(ctx, 6, Y)
  flow(ctx, 33, 44, Y, f, lv)
  strokeRR(ctx, 45, Y - 13, 26, 26, 3, '#7a7d76', 1)
  for (const [dx, dy] of [
    [-6, 3],
    [-2, -3],
    [2, 3],
    [6, 3],
  ])
    dot(ctx, 58 + dx, Y + dy, 1.4, v.seq ? K.cream : '#5c6467')
  tagPill(ctx, 'SEQ', 58, Y - 21, 22, v.seq ? K.cream : '#3a3f40', K.bg)
  tagPill(ctx, 'KEY', 58, Y + 21, 22, v.seq ? '#3a3f40' : K.cream, K.bg)

  // the sound and its effect (mod feeds both)
  flow(ctx, 71, 79, Y, f, sig(0))
  soundIcon(ctx, v.mode, 95, Y)
  if (w.has('sound')) warn(ctx, 95, Y - 25, f)
  flow(ctx, 110, 117, Y, f, sig(1), false)
  tagPill(ctx, 'FX', 126, Y, 18, K.maroon, K.cream, !v.fxOn)
  tagPill(ctx, 'MOD', 110, Y + 26, 24, '#5c6467', K.bg, !v.lfoOn)
  seg(ctx, 110, Y + 20, 110, Y + 3, WIRE, 1)
  seg(ctx, 122, Y + 26, 126, Y + 26, WIRE, 1)
  seg(ctx, 126, Y + 26, 126, Y + 6, WIRE, 1)

  // the tape track: reels, its level, TAPE
  flow(ctx, 135, 142, Y, f, sig(1))
  strokeRR(ctx, 143, Y - 30, 46, 60, 3, '#7a7d76', 1)
  lbl(ctx, `TRACK ${v.track + 1}`, 166, Y - 20, K.cream, 8.4, 'center', 400)
  const spin = f.s.playing ? f.t * 4 : 0
  reel(ctx, 157, Y - 4, spin)
  reel(ctx, 175, Y - 4, spin)
  seg(ctx, 157, Y + 2.2, 175, Y + 2.2, K.cream, 0.9)
  ctx.globalAlpha = v.muted ? 0.35 : 1
  seg(ctx, 150, Y + 12, 182, Y + 12, '#3e4446', 2)
  seg(ctx, 150, Y + 12, 150 + 32 * clamp(v.trackLevel), Y + 12, K.blue, 2)
  ctx.globalAlpha = 1
  tagPill(ctx, v.muted ? 'MUTE' : 'TAPE', 166, Y + 23, 30, v.muted ? K.orange : K.cream, K.bg)
  if (w.has('track')) warn(ctx, 166, Y - 39, f)

  // the master eq with the four tape tracks' meters above
  flow(ctx, 189, 197, Y, f, sig(2))
  const meters = [K.blue, K.ochre, K.gray, K.orange]
  for (let i = 0; i < 4; i++) miniVu(ctx, 199 + (i - 1.5) * 13 + 6, Y - 36, f.levels[i] ?? 0, meters[i])
  seg(ctx, 205, Y - 30, 205, Y - 7, WIRE, 1)
  tagPill(ctx, 'EQ', 205, Y, 18, K.ochre, K.bg, !v.eqOn)
  if (v.eqOn) for (let i = 0; i < 3; i++) dot(ctx, 200 + i * 5, Y + 10, 1.1, v.bands[i] ? K.ochre : '#3a3f40')
  if (w.has('eq')) warn(ctx, 205, Y + 24, f)
  flow(ctx, 214, 219, Y, f, sig(3), false)
  tagPill(ctx, 'FX', 228, Y, 18, K.maroon, K.cream, !v.masterFx)

  // master out: MASTER + DRIVE over the two level faders
  flow(ctx, 237, 242, Y, f, sig(3))
  strokeRR(ctx, 243, Y - 34, 46, 68, 3, '#7a7d76', 1)
  tagPill(ctx, 'MASTER', 266, Y - 25, 38, K.cream, K.bg)
  lbl(ctx, 'DRIVE', 266, Y - 11, K.gray, 7.6, 'center', 400)
  fader(ctx, 256, Y - 6, Y + 16, v.left, K.blueMid)
  fader(ctx, 276, Y - 6, Y + 16, v.right, K.ochreDim)
  num(ctx, two(v.left), 256, Y + 20, 7.5, K.blueMid, 'center', 1)
  num(ctx, two(v.right), 276, Y + 20, 7.5, K.ochre, 'center', 1)
  if (w.has('master')) warn(ctx, 266, Y + 43, f)

  // speaker + the led column
  flow(ctx, 289, 294, Y, f, w.size ? 0 : master)
  ctx.strokeStyle = K.cream
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.rect(295, Y - 3, 3.5, 6)
  ctx.moveTo(298.5, Y - 3)
  ctx.lineTo(303, Y - 7)
  ctx.lineTo(303, Y + 7)
  ctx.lineTo(298.5, Y + 3)
  ctx.stroke()
  const lit = w.size ? 0 : Math.round(clamp(master * 1.3) * 10)
  for (let i = 0; i < 10; i++) dot(ctx, 312, Y + 27 - i * 6, 1.5, i < lit ? (i > 7 ? K.red : K.cream) : '#2a2e30')

  lbl(ctx, 'SOUND PATH', 160, 20, '#5c6467', 9.6, 'center', 400)
}
