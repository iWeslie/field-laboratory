// mother's screen, drawn after the 1.7 guide (p.25) and moving the way the device does (docs/research/anim-effects.md
// §4, research/anim-official.md §8, frames of loopop 12:34–12:59, son wu 11:04–11:30, te's overview 1:31–1:38).
// everything is a hard per-detent redraw, nothing eases and nothing idles:
//   distance — the mother grows about her ear line; the red ear dots stay put (constant size, never pulse)
//   gate     — the door is hinged on its left post (drawn dim, as in the guide): at 0 it is an edge-on line, turning
//              gate swings it open over the child (the guide's door, right post through the child, is gate 46)
//   color    — the right-wall mesh grows from its middle, stands whole (the guide's plain panel), then breaks open
//              from the middle; at the very top the last cells come loose, drift apart and tilt
//   mix      — 12-bar ladder
//   audio    — the rays run full length while sound comes back, and snap in to a stub at the wall when it is quiet
// the room, the figures and the dots never move on their own.
import type { FxDef, FxScreenState } from '../../types'
import { FX_PAL, clamp01, mix, two } from '../../ui'
import { RAY_STUB, rays, room, wall } from './room'
import { drawChildCrown, drawChildFigure, drawMotherFigure, motherPlacement, type MotherPlace } from './figure'
import { drawText } from '../../../device/screens/type'
import type { MotherProbe } from './dsp'

interface Mem {
  long: boolean
  /** distance numerals: the previous string and when it changed (the device leaves the old digits for one frame) */
  num: string
  prevNum: string
  numT: number
  place: MotherPlace
}

function mem(s: FxScreenState): Mem {
  let m = s.mem.mother as Mem | undefined
  if (!m) {
    m = { long: false, num: '', prevNum: '', numT: -1, place: { h: 0, top: 0, earY: 0, dotDx: 0 } }
    s.mem.mother = m
  }
  return m
}

/** caption stroke: the guide sets mother's labels in a medium cut (~1.1 px at 320 wide) */
const LABEL_LW = 1.1
// the guide's door: hinged on its left post at x 71.51, 54.35 tall from y 61.69; at gate 46 it is 28.8 wide
const DOOR_X = 71.51
const DOOR_Y = 61.69
const DOOR_H = 54.35
/** the hinge post's colour in the guide (the ochre at about 40 %) */
const POST = '#37342e'
/** below this the door is edge-on: a single line that dims towards gate 0 */
const DOOR_EDGE = 0.1
/** door width: the guide's 28.8 at gate 46; on the device it opens steadily from the edge-on line and, all the way
 *  up, its swinging post stops a little past the child's middle (loopop 12:50.4–12:51.4) */
const DOOR_W46 = 28.8
const DOOR_W99 = 34.2
const doorWidth = (v: number): number =>
  v <= 0.46
    ? 0.8 + ((DOOR_W46 - 0.8) * (v - DOOR_EDGE)) / (0.46 - DOOR_EDGE)
    : DOOR_W46 + ((DOOR_W99 - DOOR_W46) * (v - 0.46)) / 0.54
const CHILD_X = 100.5
const CHILD_TOP = 66.26
const CHILD_H = 45.05
/** the child's crown of dots shows from this distance on (device: absent at 64, present at 89 and 99) */
const CROWN_FROM = 0.75
const MOTHER_X = 160.43
/** the guide cuts the scene (her legs) at y 151.2 */
const CLIP_BOTTOM = 151.2
const DOT_X = 159.95
const DOT_R = 3.07

/** the door, hinged on its left post. the guide draws the hinge post dim (#37342e) and the three swinging edges ochre */
function door(g: CanvasRenderingContext2D, gate: number): void {
  const v = clamp01(gate)
  g.save()
  g.lineWidth = 0.8
  g.lineCap = 'butt'
  g.lineJoin = 'miter'
  // the hinge post: dim grey at 0 (the edge-on door) up to the guide's dim ochre once the door opens
  g.strokeStyle = v < DOOR_EDGE ? mix(mix(FX_PAL.gray, FX_PAL.bg, 0.35), POST, v / DOOR_EDGE) : POST
  g.beginPath()
  g.moveTo(DOOR_X, DOOR_Y - 0.4)
  g.lineTo(DOOR_X, DOOR_Y + DOOR_H + 0.4)
  g.stroke()
  if (v >= DOOR_EDGE) {
    const w = doorWidth(v)
    g.strokeStyle = FX_PAL.ochre
    g.beginPath()
    g.moveTo(DOOR_X + 0.4, DOOR_Y)
    g.lineTo(DOOR_X + w, DOOR_Y)
    g.lineTo(DOOR_X + w, DOOR_Y + DOOR_H)
    g.lineTo(DOOR_X + 0.4, DOOR_Y + DOOR_H)
    g.stroke()
  }
  g.restore()
}

/** the 12-bar mix ladder (guide: x 290.1–299.4, 1.26-high bars every 4.39 from y 141.5 up) */
function ladder(g: CanvasRenderingContext2D, v: number): void {
  const on = Math.round(clamp01(v) * 12)
  for (let i = 0; i < 12; i++) {
    g.fillStyle = i < on ? FX_PAL.orange : FX_PAL.value
    g.fillRect(290.07, 140.83 - i * 4.389, 9.3, 1.26)
  }
}

/** wet level the rays follow: the worklet's when it runs, else the input level through the mix */
function wetLevel(s: FxScreenState): number {
  const pr = s.probe as MotherProbe | null
  if (pr) return (pr.wetL + pr.wetR) / 2
  return s.level * clamp01(s.params[3]) * 1.5
}

export function drawMother(g: CanvasRenderingContext2D, s: FxScreenState, def: FxDef): void {
  const m = mem(s)
  const [d, gate, color, mx] = s.params
  // rays: full while sound comes back, a stub when quiet (a little hysteresis so a tail does not flicker them)
  const wet = wetLevel(s)
  if (m.long ? wet < 0.03 : wet > 0.05) m.long = !m.long
  const p = motherPlacement(d, m.place)

  g.save()
  g.beginPath()
  g.rect(0, 0, 320, CLIP_BOTTOM)
  g.clip()
  room(g)
  wall(g, color)
  // the child (the listener) far back, the door swinging over it
  drawChildFigure(g, CHILD_X, CHILD_TOP, CHILD_H, FX_PAL.blue, 0.8)
  if (d >= CROWN_FROM) drawChildCrown(g, CHILD_X, CHILD_TOP, FX_PAL.value)
  door(g, gate)
  // the mother, bigger and closer as the distance grows
  drawMotherFigure(g, MOTHER_X, p.top, p.h, FX_PAL.blue, Math.min(2, Math.max(0.8, 0.8 * Math.pow(p.h / 47.4, 0.35))))
  rays(g, DOT_X + p.dotDx, p.earY, m.long ? 1 : RAY_STUB)
  g.fillStyle = FX_PAL.deepRed
  g.beginPath()
  g.arc(DOT_X - p.dotDx, p.earY, DOT_R, 0, Math.PI * 2)
  g.moveTo(DOT_X + p.dotDx + DOT_R, p.earY)
  g.arc(DOT_X + p.dotDx, p.earY, DOT_R, 0, Math.PI * 2)
  g.fill()
  g.restore()

  // readouts in the guide's places and type (no highlight on turning: the device has none)
  drawText(g, def.params[0].label, 17.4, 15.3, 7.2, FX_PAL.blue, { align: 'left', lw: LABEL_LW })
  const num = two(d)
  if (num !== m.num) {
    m.prevNum = m.num
    m.num = num
    m.numT = s.t
  }
  if (m.prevNum && s.t - m.numT < 0.034) {
    g.save()
    g.globalAlpha = 0.35
    drawText(g, m.prevNum, 17.5, 29.5, 24.1, FX_PAL.value, { align: 'left', lw: 1.25, figures: true })
    g.restore()
  }
  drawText(g, num, 17.5, 29.5, 24.1, FX_PAL.value, { align: 'left', lw: 1.25, figures: true })
  drawText(g, def.params[1].label, 100.3, 121.2, 7.2, FX_PAL.ochre, { align: 'right', lw: LABEL_LW })
  drawText(g, def.params[2].label, 201.5, 135.1, 7.3, FX_PAL.value, { align: 'left', lw: LABEL_LW })
  drawText(g, def.params[3].label, 301.8, 74.8, 7.5, FX_PAL.orange, { align: 'right', lw: LABEL_LW })
  ladder(g, mx)
}
