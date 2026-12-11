// the oled views: a dispatcher over the screen modules, plus idle, boot and the encoder strip (fx pages only).
// each view draws one full screen (320 × 160, the manual's warm black already cleared).
import type { ScreenView } from '../../core/types'
import { H, W, circle, clamp, type Frame, type ScreenMemory } from './draw'
import { drawDrumKit, drawEngine, isDrumEngine } from './engines'
import { drawEnvelope } from './env'
import { drawFxPage } from './fx'
import { spaced } from './digits'
import { ENC, K, lbl, num } from './kit'
import { drawLfo } from './lfo'
import { drawEq, drawMasterOut } from './master'
import { drawMixer } from './mixer'
import { drawSequencer } from './seq/index'
import { drawTape } from './tape'
import { drawTempo } from './tempo'

export { activeTrick, tapeSpeedTarget } from './tape'

type Ctx = CanvasRenderingContext2D

/** engine of the focused track: live name (cues) → song → a sensible default */
export function engineOf(f: Frame): string {
  const fromState = f.s.engineName?.trim()
  if (fromState) return fromState.toLowerCase()
  const fromAnim = f.anim.engines[f.s.focus]
  if (fromAnim) return fromAnim
  const fromSong = f.song?.tracks?.[f.s.focus]?.engine
  if (fromSong) return fromSong
  return f.s.mode === 'drum' || f.s.focus === 0 ? 'dbox' : 'fm'
}

// ---------------------------------------------------------------- idle

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

export function drawIdle(ctx: Ctx, f: Frame): void {
  const d = new Date()
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  // the clock in the screen's thin numerals, the colon blinking orange
  num(ctx, hh, W / 2 - 9, 54, 40, K.cream, 'right', 1.4)
  num(ctx, mm, W / 2 + 9, 54, 40, K.cream, 'left', 1.4)
  ctx.globalAlpha = d.getMilliseconds() < 500 ? 1 : 0.25
  circle(ctx, W / 2, 66, 2.2, K.orange)
  circle(ctx, W / 2, 83, 2.2, K.orange)
  ctx.globalAlpha = 1
  lbl(ctx, `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`, W / 2, 115, '#5c6467', 10, 'center')
  // four encoder dots + a quiet scope
  for (let i = 0; i < 4; i++) circle(ctx, W / 2 - 18 + i * 12, 30, 2.2, ENC[i])
  const n = f.wave.length
  ctx.strokeStyle = '#3a3d3e'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let i = 0; i <= 120; i++) {
    const v = f.wave[Math.floor((i / 120) * (n - 1))]
    const xx = 100 + i
    const yy = 134 - v * 10
    if (i === 0) ctx.moveTo(xx, yy)
    else ctx.lineTo(xx, yy)
  }
  ctx.stroke()
}

// ---------------------------------------------------------------- boot

/** the boot as te's footage times it (intro PcuhSu1dxZE 0:12–0:17, stream J01W7r6nbB4 48:02–48:26):
 *  black for a moment, the logo appears already at ≈ 60 % and eases to full over 0.36 s, the version string pops
 *  in, then a hard cut to the tape screen with the reels standing still. the logo is our own mark. */
const BOOT_BLACK = 300
const BOOT_VERSION = BOOT_BLACK + 660
const BOOT_CUT = BOOT_BLACK + 3200
export const BOOT_MS = BOOT_CUT
const APP_VERSION = '0.1.0'

/** logo brightness t s after it appears: 0.61 → 1 over 0.36 s, ease-out (measured mean 19.8 → 32.6) */
function logoLevel(t: number): number {
  if (t <= 0) return 0.61
  const k = (1 - Math.exp(-t / 0.14)) / (1 - Math.exp(-0.36 / 0.14))
  return Math.min(1, 0.61 + 0.39 * k)
}

/** the field laboratory mark (ui/icons Mark: ring, bar, slotted disc) at (x, y) centre, s = box size */
function mark(ctx: Ctx, x: number, y: number, s: number, ink: string): void {
  const k = s / 58
  ctx.save()
  ctx.translate(x - 29 * k, y - 29 * k)
  ctx.scale(k, k)
  ctx.fillStyle = ink
  ctx.beginPath()
  ctx.arc(15, 15, 15, 0, Math.PI * 2)
  ctx.moveTo(15 + 4.6, 15)
  ctx.arc(15, 15, 4.6, 0, Math.PI * 2, true)
  ctx.fill('evenodd')
  ctx.beginPath()
  ctx.arc(43, 43, 15, 0, Math.PI * 2)
  ctx.fill()
  ctx.save()
  ctx.translate(29, 29)
  ctx.rotate(Math.PI / 4)
  ctx.fillRect(-14, -4.6, 28, 9.2)
  ctx.restore()
  // the slot cut from the disc's centre toward its upper right
  ctx.translate(43, 43)
  ctx.rotate(Math.PI / 4)
  ctx.fillStyle = K.bg
  ctx.fillRect(-1.8, -12, 3.6, 12)
  ctx.restore()
}

/** p = 0..1 over BOOT_MS */
export function drawBoot(ctx: Ctx, p: number): void {
  const ms = clamp(p) * BOOT_MS
  if (ms < BOOT_BLACK) return
  ctx.globalAlpha = logoLevel((ms - BOOT_BLACK) / 1000)
  mark(ctx, 160, 69.5, 33, K.white)
  ctx.globalAlpha = 1
  if (ms >= BOOT_VERSION) spaced(ctx, APP_VERSION, W / 2, 115, 5.6, '#a2a5a0', 4.7, 'center', 1.15)
}

// ---------------------------------------------------------------- encoder strip

/** the four knob bars under every page: the shown page's values, in the manual's encoder colours */
export function drawEncoderStrip(ctx: Ctx, f: Frame): void {
  const w = 66
  const step = (W - 24 - w) / 3
  for (let i = 0; i < 4; i++) {
    const x = 12 + i * step
    const v = clamp(f.pv[i])
    const touched = f.pt[i]
    ctx.fillStyle = '#1c1f1e'
    ctx.fillRect(x, H - 7, w, 1.6)
    ctx.fillStyle = ENC[i]
    ctx.fillRect(x, H - 7, w * v, 1.6)
    ctx.fillStyle = touched > 0.1 ? K.white : K.value
    ctx.fillRect(x + w * v - 0.6, H - 8.6 - touched * 0.8, 1.2, 4.8 + touched * 1.6)
  }
}

// ---------------------------------------------------------------- dispatch

function drawSynthPage(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  if (isDrumEngine(f.engine)) drawDrumKit(ctx, f, m)
  else drawEngine(ctx, f, m, f.engine)
}

export function drawView(ctx: Ctx, view: ScreenView, f: Frame, m: ScreenMemory): void {
  switch (view) {
    case 'tape':
      return drawTape(ctx, f, m)
    case 'synth':
    case 'drum':
      return drawSynthPage(ctx, f, m)
    case 'envelope':
      return drawEnvelope(ctx, f, m)
    case 'mixer':
      return drawMixer(ctx, f, m)
    case 'fx':
      return drawFxPage(ctx, f, m, f.s.mode === 'mixer')
    case 'lfo':
      return drawLfo(ctx, f, m)
    case 'sequencer':
      return drawSequencer(ctx, f, m)
    case 'tempo':
      return drawTempo(ctx, f)
    case 'master': {
      const p = f.anim.masterPage
      if (p === 'eq') return drawEq(ctx, f)
      if (p === 'out') return drawMasterOut(ctx, f, m)
      return drawFxPage(ctx, f, m, true)
    }
    case 'boot':
      return drawBoot(ctx, (f.now % (BOOT_MS + 1500)) / BOOT_MS)
    case 'idle':
    default:
      // the field rests on its tape screen (the clock face below is ours, kept for callers that want it)
      return drawTape(ctx, f, m)
  }
}
