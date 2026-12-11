// tape (T1–T4 in tape mode, and the field's resting screen): timecode, the selected track's big numeral, two
// reels with tape packs, rollers and the head, the transport glyph, the input meter, then (tape-lanes.ts) the bar
// ruler with the loop and four lanes of takes scrolling under the fixed playhead. geometry measured off the
// manual's tape page (p.39), motion off te's footage (docs/research/anim-official.md §3):
//  · M:SS:FF counter, 24 frames a second; the bright tick under it stays put
//  · ▶ while playing, the loop glyph when stopped, a red ● (and the whole deck red) while recording or counting
//    in, every change within one frame; "||" under the glyph, "100%" while the tape speed knob is touched
import type { TapeTrick } from '../../core/types'
import { pageTouched } from '../anim'
import { useDeviceModel } from '../model'
import { useTape } from '../tape/store'
import { currentRun } from '../tape/runtime'
import { clamp, type Frame, type ScreenMemory } from './draw'
import { spaced } from './digits'
import { K, dot, num, ring, seg } from './kit'
import { RL, RR, TAPE_INK, drawReel, packRadius, reels, stepReels } from './reels'
import { HEAD_X, drawLanes, modeGlyph } from './tape-lanes'

type Ctx = CanvasRenderingContext2D

const TRICK_SHOW_MS = 1800

/** the trick being performed right now, with its age in ms */
export function activeTrick(f: Frame): { trick: TapeTrick; age: number } | null {
  const tr = f.anim.trick
  if (!tr) return null
  const age = f.now - tr.at
  return age >= 0 && age < TRICK_SHOW_MS ? { trick: tr.trick, age } : null
}

/** tape speed the transport asks for (0 stopped, 1 = 100 %, < 0 reverse) */
export function tapeSpeedTarget(f: Frame): number {
  // the player runs the head (held ← / →, reverse play): its speed
  const run = currentRun()
  if (run) return run.speed
  if (!f.s.playing) return 0
  // break held: the tape stands
  if (useTape.getState().brake) return 0
  const sp = useDeviceModel.getState().tape.speed
  const tapeKnob = Number.isFinite(sp) && sp > 0 ? sp : 1
  const trick = f.anim.trick
  if (!trick) return tapeKnob
  const age = f.now - trick.at
  switch (trick.trick) {
    case 'tapeStop':
      // break: the tape winds down like a turntable stop while the key is held
      if (age < 1400) return tapeKnob * Math.max(0, 1 - age / 900)
      return tapeKnob
    case 'reverse':
      return age < 2600 ? -tapeKnob : tapeKnob
    case 'speed': {
      const amt = Number.isFinite(trick.amount) ? trick.amount : 0.5
      return age < 3000 ? tapeKnob * clamp(amt, 0.1, 2) : tapeKnob
    }
    default:
      return tapeKnob
  }
}

/** tape time (s) at the audible step */
export function tapeSeconds(f: Frame): number {
  const bpm = f.s.bpm > 0 ? f.s.bpm : 120
  const len = f.info?.len ?? 0
  const step = len || f.s.playing ? f.step : 0
  return Math.max(0, (step * 60) / (bpm * 4))
}

/** advance the reel physics (every frame, whatever the screen shows) */
export function tickTape(f: Frame, m: ScreenMemory): void {
  stepReels(m, f, tapeSpeedTarget(f), tapeSeconds(f))
}

/** M:SS:FF with 24 frames to the second; minutes unpadded like the device ("0:03:17", "3:42:00") */
export function timecodeText(sec: number): string {
  const s = Math.max(0, sec)
  const mm = Math.floor(s / 60) % 100
  const ss = Math.floor(s) % 60
  const ff = Math.min(23, Math.floor((s % 1) * 24))
  return `${mm}:${ss < 10 ? '0' : ''}${ss}:${ff < 10 ? '0' : ''}${ff}`
}

// ---------------------------------------------------------------- glyphs

const GX = 159.5
const GY = 60.5

/** the transport glyph between the reels */
function transportGlyph(ctx: Ctx, f: Frame, v: number, red: boolean): void {
  ctx.lineJoin = 'round'
  if (red) {
    dot(ctx, GX + 0.5, GY, 6.2, TAPE_INK.rec)
    return
  }
  ctx.fillStyle = TAPE_INK.cream
  ctx.strokeStyle = TAPE_INK.cream
  if (!f.s.playing && !currentRun()) {
    // the loop glyph: a stadium whose top run carries an arrowhead pointing right
    ctx.lineWidth = 1.3
    ctx.lineCap = 'round'
    const w = 15.5
    const h = 7.2
    const r = h / 2
    const x0 = GX + 0.5 - w / 2
    const y0 = GY - h / 2 + 0.6
    ctx.beginPath()
    ctx.moveTo(x0 + w / 2 - 1.2, y0)
    ctx.lineTo(x0 + r, y0)
    ctx.arc(x0 + r, y0 + r, r, -Math.PI / 2, Math.PI / 2, true)
    ctx.lineTo(x0 + w - r, y0 + h)
    ctx.arc(x0 + w - r, y0 + r, r, Math.PI / 2, -Math.PI / 2, true)
    ctx.lineTo(x0 + w / 2 + 2.6, y0)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(x0 + w / 2 + 2.9, y0)
    ctx.lineTo(x0 + w / 2 - 0.4, y0 - 2.5)
    ctx.lineTo(x0 + w / 2 - 0.4, y0 + 2.5)
    ctx.closePath()
    ctx.fill()
    ctx.lineCap = 'butt'
    return
  }
  // ▶ / ◀ at 100 %, ▶▶ / ◀◀ when winding fast
  const dir = v < 0 ? -1 : 1
  const twin = Math.abs(v) > 1.3
  ctx.lineWidth = 1
  ctx.beginPath()
  const tri = (cx: number): void => {
    ctx.moveTo(cx - dir * 4.6, GY - 5.6)
    ctx.lineTo(cx + dir * 5.2, GY)
    ctx.lineTo(cx - dir * 4.6, GY + 5.6)
    ctx.closePath()
  }
  if (twin) {
    tri(GX - dir * 4.8)
    tri(GX + dir * 5)
  } else tri(GX + 0.6)
  ctx.fill()
  ctx.stroke()
}

/** under the glyph: "||" at rest, the tape speed in percent while it is being set (or a trick bends it) */
function speedReadout(ctx: Ctx, f: Frame, target: number, red: boolean): void {
  const touched = pageTouched('tape', 'white', f.now) > 0.02
  const tr = f.anim.trick
  const bent = !!tr && tr.trick === 'speed' && f.now - tr.at < 3000
  if (touched || bent) {
    const pct = Math.round(
      Math.abs(bent && f.s.playing && target !== 0 ? target : useDeviceModel.getState().tape.speed) * 100,
    )
    spaced(ctx, `${pct}%`, 163.3, 75.3, 10.6, K.slate, 10, 'center', 1.15)
    return
  }
  const ink = red ? TAPE_INK.cream : K.slate
  seg(ctx, 157.6, 76.3, 157.6, 83.3, ink, 1)
  seg(ctx, 161.8, 76.3, 161.8, 83.3, ink, 1)
}

/** the selected track's numeral at the top left, in the screen's thin figures (the manual's "1", te's "3") */
function trackNumeral(ctx: Ctx, f: Frame): void {
  const t = (f.s.mode === 'tape' ? f.s.track : f.s.focus) + 1
  if (t === 1) {
    ctx.fillStyle = TAPE_INK.cream
    ctx.fillRect(10.9, 10, 1.25, 21)
    return
  }
  num(ctx, String(t), 14.4, 10, 21, TAPE_INK.cream, 'center', 1.25)
}

// ---------------------------------------------------------------- the screen

export interface TapeLook {
  /** the deck is red: recording, armed for a count-in */
  red: boolean
}

/** the deck turns red the frame record is held (armed) and stays red while recording (overview 0:24.40 → 0:24.48);
 *  the reels only start when the tape does */
export function tapeRed(f: Frame): boolean {
  return f.s.recording || !!f.s.buttons.record || !!useTape.getState().countIn
}

export function drawTape(ctx: Ctx, f: Frame, m: ScreenMemory, look: TapeLook = { red: tapeRed(f) }): void {
  const r = reels(m)
  const red = look.red
  const target = tapeSpeedTarget(f)
  const sec = tapeSeconds(f)
  spaced(ctx, timecodeText(sec), 161.4, 13, 10.2, TAPE_INK.cream, 10, 'center', 1.25)
  // five ticks under the counter, the middle one bright
  for (let i = 0; i < 5; i++) {
    const x = 141.5 + i * 9.4
    if (i === 2) seg(ctx, x, 32, x, 40.3, TAPE_INK.cream, 1.5)
    else seg(ctx, x, 32.8, x, 39.7, '#37342e', 1.05)
  }

  // reels: the tape winds from the left reel onto the right one
  drawReel(ctx, RL.x, RL.y, r.left, r.angL + r.wob[0], red)
  drawReel(ctx, RR.x, RR.y, 1 - r.left, r.angR + r.wob[1], red)
  transportGlyph(ctx, f, r.v !== 0 ? r.v : target, red)
  speedReadout(ctx, f, target, red)

  // tape path: pack → filled roller → ring roller → head → ring roller → filled roller → pack
  const packL = packRadius(r.left)
  const packR = packRadius(1 - r.left)
  const aL = 1.96
  const aR = 0.82
  ctx.strokeStyle = TAPE_INK.path
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(RL.x + Math.cos(aL) * packL, RL.y + Math.sin(aL) * packL)
  ctx.lineTo(95, 110.1)
  ctx.lineTo(118.4, 108.1)
  ctx.lineTo(154, 109.6)
  ctx.moveTo(166, 109.6)
  ctx.lineTo(202.2, 108.1)
  ctx.lineTo(224.5, 110.1)
  ctx.lineTo(RR.x + Math.cos(aR) * packR, RR.y + Math.sin(aR) * packR)
  ctx.stroke()
  const roller = red ? TAPE_INK.rec : TAPE_INK.steel
  dot(ctx, 95, 110.1, 3, roller)
  dot(ctx, 224.5, 110.1, 3, roller)
  ring(ctx, 118.4, 108.1, 4.5, roller, 1.1)
  ring(ctx, 202.2, 108.1, 4.5, roller, 1.1)
  // head block, its face curving under the tape, with the gap slit up its middle. B16: lifted (blue tap, [FW 1.2.5])
  // it stands clear of the tape, and the tape runs straight between the inner rollers (our drawing)
  const lift = currentRun()?.mode === 'scrub' ? 6 : 0
  ctx.fillStyle = red ? TAPE_INK.rec : TAPE_INK.cream
  ctx.beginPath()
  ctx.moveTo(153.6, 99.8 - lift)
  ctx.lineTo(166.8, 99.8 - lift)
  ctx.lineTo(166.8, 110 - lift)
  ctx.quadraticCurveTo(160.2, 112 - lift, 153.6, 110 - lift)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = K.bg
  ctx.fillRect(159.6, 104.6 - lift, 1.2, 8)
  if (lift) {
    ctx.strokeStyle = TAPE_INK.path
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(154, 109.6)
    ctx.lineTo(166, 109.6)
    ctx.stroke()
  }

  trackNumeral(ctx, f)
  modeGlyph(ctx, f)
  // input meter: record level dot over the input bar (what goes onto the tape: the focused instrument)
  const recLevel = useTape.getState().recLevel
  const my0 = 16
  const my1 = 113.5
  seg(ctx, 303, my0, 303, my1, '#251a1f', 1.4)
  const hy = my1 - recLevel * (my1 - my0)
  const lv = clamp(f.levels[f.s.focus] * (0.4 + recLevel))
  const ly = my1 - lv * (my1 - my0)
  if (ly < my1 - 0.5) seg(ctx, 303, Math.max(ly, hy + 7), 303, my1, '#d43a29', 1.5)
  dot(ctx, 303, hy, 3.75, '#dc3c2a')

  drawLanes(ctx, f, m, activeTrick(f))
}
