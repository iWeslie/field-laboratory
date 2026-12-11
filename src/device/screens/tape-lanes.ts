// tape screen, lower half: the bar ruler with the ochre loop, four take lanes scrolling right → left under the
// fixed playhead (≈ 24 screen units a second at 100 %, docs/research/anim-official.md §3), the mode glyph.
// geometry measured off the manual's tape page. edits as the footage shows them (research-anim-screens §3.1):
//  · lift / drop: a bright cream block over the edited span on all four lanes, instantly at full, held 0.1 s,
//    then dimming slow-then-fast until it snaps off at ≈ 0.9 s
//  · split: a splice cut appears at the head on the selected lane and travels away with the tape
//  · recording: a red block grows from where recording started up to the head
// lanes, loop points, the recording and the edits come from the device's tape model (src/device/tape, parity B3/B4);
// a show's song the device doesn't hold yet draws its own note runs
import type { TapeTrick } from '../../core/types'
import { clamp, type Frame, type ScreenMemory } from './draw'
import { useDeviceModel } from '../model'
import { recordingFrom } from '../tape/runtime'
import { isDerived } from '../tape/song'
import { useTape } from '../tape/store'
import { end } from '../tape/takes'
import { K, dot, ring, seg } from './kit'

type Ctx = CanvasRenderingContext2D

export const HEAD_X = 160
const RULER_Y = 122.6
const LANE_X0 = 10
const LANE_X1 = 309.5
const LANE_Y = 129.4
const LANE_H = 4
const LANE_STEP = 5.33
/** screen units the tape travels per second at 100 % */
export const TAPE_PX_PER_SEC = 24

/** the manual's lane tones: dark tape-brown lanes, other tracks' takes a touch lighter cut apart by black
 *  splices; the selected track's takes blue, the take being recorded red */
const LANE = '#201d19'
const TAKE = '#24211c'
const TAKE_SEL = '#3d5978'
const TAKE_REC = '#dc3c2a'
const TICK = '#4f575d'
const PLAYHEAD = '#999c9a'
const SPLICE = 1.7
const FLASH = '#e6e6da'

/** edit flash brightness after the edit (s → 0..1), from 4AJYRaAMsI0 1:52.50 */
const FLASH_T = [0, 0.1, 0.2, 0.48, 0.6, 0.72, 0.9] as const
const FLASH_A = [0.94, 0.94, 0.92, 0.76, 0.59, 0.42, 0.32] as const

function flashAlpha(age: number): number {
  if (age < 0 || age > FLASH_T[FLASH_T.length - 1]) return 0
  for (let i = 1; i < FLASH_T.length; i++) {
    if (age <= FLASH_T[i]) {
      const u = (age - FLASH_T[i - 1]) / (FLASH_T[i] - FLASH_T[i - 1])
      return FLASH_A[i - 1] + (FLASH_A[i] - FLASH_A[i - 1]) * u
    }
  }
  return 0
}

/** the lanes to draw: the device's tape model when it holds the song on screen, else the song's own takes */
function laneSpans(f: Frame): { spans: [number, number][][]; model: boolean } {
  const tape = useTape.getState()
  if (tape.songId && (!f.song || tape.songId === f.song.id || isDerived(f.song))) {
    return { spans: tape.lanes.map((lane) => lane.map((t): [number, number] => [t.start, end(t)])), model: true }
  }
  return { spans: f.info?.takes ?? [[], [], [], []], model: false }
}

export function drawLanes(ctx: Ctx, f: Frame, _m: ScreenMemory, trick: { trick: TapeTrick; age: number } | null): void {
  const { s, info } = f
  const tape = useTape.getState()
  const tm = useDeviceModel.getState().tape
  const bpm = s.bpm > 0 ? s.bpm : 120
  const stepSec = 60 / (bpm * 4)
  const step = f.step
  const pps = TAPE_PX_PER_SEC * stepSec
  const xOf = (st: number): number => HEAD_X + (st - step) * pps
  const selTrack = s.mode === 'tape' ? s.track : s.focus
  const { spans, model } = laneSpans(f)

  // ruler: grid markers (shift + ■ resolution), taller bar ticks, the loop points in ochre (the line between them
  // while the loop is on)
  const half = (LANE_X1 - LANE_X0) / 2 / pps
  let len = info?.len ?? 0
  for (const lane of spans) for (const sp of lane) len = Math.max(len, sp[1])
  if (len > 0) {
    const g = tm.grid > 0 && tm.grid < 16 ? tm.grid : 16
    for (let k = Math.ceil((step - half) / g); k * g <= step + half; k++) {
      if (k < 0 || k * g > len) continue
      const x = xOf(k * g)
      if (x <= LANE_X0 || x >= LANE_X1) continue
      const bar = (k * g) % 16 === 0
      seg(ctx, x, bar ? 119.6 : 121.4, x, bar ? 125.8 : 124, TICK, 1)
    }
  }
  if (model) {
    const a = tm.loop.in
    const b = tm.loop.out
    if (a !== null && b !== null && b > a && tm.loop.on) {
      const x1 = Math.max(LANE_X0, xOf(a))
      const x2 = Math.min(LANE_X1, xOf(b))
      if (x2 > x1) seg(ctx, x1, RULER_Y, x2, RULER_Y, K.ochre, 1.2)
    }
    if (a !== null) {
      const x = xOf(a)
      if (x > LANE_X0 && x < LANE_X1) {
        dot(ctx, x, RULER_Y, 3.4, K.bg)
        ring(ctx, x, RULER_Y, 3, K.ochre, 1.1)
      }
    }
    if (b !== null) {
      const x = xOf(b)
      if (x > LANE_X0 && x < LANE_X1) dot(ctx, x, RULER_Y, 3.75, K.ochre)
    }
  } else if (info) {
    // a show's song before the device holds it: its current section stands for the loop
    const sec = f.song?.sections?.find((x) => step >= x.startBar * 16 && step < x.endBar * 16)
    if (sec) {
      const on = trick?.trick === 'loop' ? Math.floor(f.t * 4) % 2 === 0 : true
      const x1 = Math.max(LANE_X0, xOf(sec.startBar * 16))
      const x2 = Math.min(LANE_X1, xOf(sec.endBar * 16))
      if (x2 > x1 && on) {
        seg(ctx, x1, RULER_Y, x2, RULER_Y, K.ochre, 1.2)
        if (x1 > LANE_X0) {
          dot(ctx, x1, RULER_Y, 3.4, K.bg)
          ring(ctx, x1, RULER_Y, 3, K.ochre, 1.1)
        }
        if (x2 < LANE_X1) dot(ctx, x2, RULER_Y, 3.75, K.ochre)
      }
    }
  }

  const recFrom = recordingFrom()
  const recTrack = tape.rec?.track ?? -1
  for (let t = 0; t < 4; t++) {
    const y = LANE_Y + t * LANE_STEP
    ctx.fillStyle = LANE
    ctx.fillRect(LANE_X0, y, LANE_X1 - LANE_X0, LANE_H)
    const quiet = s.muted[t] || (tape.solo !== null && tape.solo !== t)
    const sel = t === selTrack && !quiet
    for (const [a, b] of spans[t] ?? []) {
      const x1 = Math.max(LANE_X0, xOf(a))
      const x2 = Math.min(LANE_X1, xOf(b))
      if (x2 <= x1) continue
      ctx.fillStyle = quiet ? LANE : sel ? TAKE_SEL : TAKE
      ctx.fillRect(x1, y, x2 - x1, LANE_H)
      ctx.fillStyle = K.bg
      if (x1 > LANE_X0 + 0.5) ctx.fillRect(x1 - SPLICE, y - 0.3, SPLICE, LANE_H + 0.6)
      if (x2 < LANE_X1 - 0.5) ctx.fillRect(x2, y - 0.3, SPLICE, LANE_H + 0.6)
    }
    // the take being recorded: red from where it began up to the head
    if (t === recTrack && recFrom !== null && Number.isFinite(recFrom)) {
      const x1 = Math.max(LANE_X0, xOf(recFrom))
      if (HEAD_X > x1) {
        ctx.fillStyle = TAKE_REC
        ctx.fillRect(x1, y, HEAD_X - x1, LANE_H)
      }
    }
  }

  // lift / drop: the edit flash over the edited span on the edited tracks (a show's cue: the loop span or the bar
  // under the head on every lane)
  const ed = tape.edit
  const edAge = ed ? (f.now - ed.at) / 1000 : Infinity
  if (ed && (ed.kind === 'lift' || ed.kind === 'drop' || ed.kind === 'merge') && edAge >= 0 && edAge < 1) {
    const a = flashAlpha(edAge)
    if (a > 0) {
      const x1 = clamp(xOf(ed.from), LANE_X0, LANE_X1)
      const x2 = clamp(xOf(ed.to), LANE_X0, LANE_X1)
      ctx.globalAlpha = a
      ctx.fillStyle = FLASH
      for (const t of ed.tracks) ctx.fillRect(x1, LANE_Y + t * LANE_STEP, x2 - x1, LANE_H)
      ctx.globalAlpha = 1
    }
  } else if (trick && (trick.trick === 'lift' || trick.trick === 'drop')) {
    const a = flashAlpha(trick.age / 1000)
    if (a > 0) {
      const sec = f.song?.sections?.find((x) => step >= x.startBar * 16 && step < x.endBar * 16)
      const s0 = sec ? sec.startBar * 16 : Math.floor(step / 16) * 16
      const s1 = sec ? sec.endBar * 16 : s0 + 16
      const x1 = clamp(xOf(s0), LANE_X0, LANE_X1)
      const x2 = clamp(xOf(s1), LANE_X0, LANE_X1)
      ctx.globalAlpha = a
      ctx.fillStyle = FLASH
      for (let t = 0; t < 4; t++) ctx.fillRect(x1, LANE_Y + t * LANE_STEP, x2 - x1, LANE_H)
      ctx.globalAlpha = 1
    }
  }
  seg(ctx, HEAD_X + 0.2, 113.8, HEAD_X + 0.2, 151.7, PLAYHEAD, 1.05)
}

/** the current mode's glyph at the left edge: the synth meander (seven uprights joined by half-turns, short
 *  tails at both ends) or the drum shell. measured off the manual's tape page */
export function modeGlyph(ctx: Ctx, f: Frame): void {
  ctx.strokeStyle = '#343839'
  ctx.lineWidth = 1.25
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  if (f.s.mode === 'drum' || (f.s.mode === 'tape' && f.s.track === 0)) {
    ctx.ellipse(29.5, 95, 12, 3.4, 0, 0, Math.PI * 2)
    ctx.moveTo(17.5, 95)
    ctx.lineTo(17.5, 102)
    ctx.ellipse(29.5, 102, 12, 3.4, 0, Math.PI, 0, true)
    ctx.lineTo(41.5, 95)
  } else {
    const yT = 94.45
    const yB = 103.1
    const p = 4.05
    const r = p / 2
    const x0 = 17.35
    ctx.moveTo(x0, 102.2)
    ctx.lineTo(x0, yB)
    for (let k = 0; k < 3; k++) {
      const xa = x0 + k * 2 * p
      ctx.arc(xa + r, yB, r, Math.PI, 0, true)
      ctx.lineTo(xa + p, yT)
      ctx.arc(xa + p + r, yT, r, Math.PI, 0)
      // the last turn ends in a short tail at the top right
      ctx.lineTo(xa + 2 * p, k < 2 ? yB : 95.4)
    }
  }
  ctx.stroke()
  ctx.lineCap = 'butt'
}
