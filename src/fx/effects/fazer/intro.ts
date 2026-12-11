// the fazer unlock, as the field plays it (K 2:10.40–2:12.87, docs/research/anim-effects.md §10): glitch text cuts
// in; 0.13 s later a saucer enters from the left edge and brakes to the centre under the text, doubled while it
// moves; from 0.47 s the letters decode every two frames into FAZER FX / UNLOCKED!; hold; at 1.77 s the saucer
// accelerates out to the right; at 2.40 s the next screen wipes in from the left over two frames.
import { drawText } from '../../../device/screens/type'
import { FZ, saucer } from './parts'

/** the decode, frame by frame off the footage (times from the cut) */
const DECODE: [number, string, string][] = [
  [0, 'C?M?? ?N', '?P?E?CE?'],
  [0.47, 'C?M?? ?N', '?N?E?CE?'],
  [0.53, 'CAM?? ?N', '?N?E?CE?'],
  [0.6, 'CAZ?? ?N', '?N?E?CE?'],
  [0.73, 'CAZE? ?N', '?N?E?CED'],
  [0.8, 'FAZE? ?N', '?N?ECCED'],
  [0.87, 'FAZE? ?N', '?N?ECCED!'],
  [0.93, 'FAZE? FX', '?N?ECCED!'],
  [1.0, 'FAZE? FX', 'UN?ECCED!'],
  [1.07, 'FAZE? FX', 'UNLECCED!'],
  [1.13, 'FAZER FX', 'UNLOCCED!'],
  [1.2, 'FAZER FX', 'UNLOCKED!'],
]

const IN0 = 0.12
const IN1 = 0.4
const OUT0 = 1.77
/** the wipe to the scene: two frames */
export const WIPE0 = 2.4
export const WIPE1 = 2.467
export const INTRO_END = WIPE1

/** the text block, measured against the screen and the saucer: centred, 12.6 caps, ink tops at 48 and 68.8. the
 *  field sets it in a heavy, wide cut of the screen face: our face at a 2.2 pen, stretched 1.16 across */
const CAP = 12.6
const TOP = 48
const PITCH = 20.8
const PEN = 2.2
const TRACK = 0.3
const WIDE = 1.16
/** the saucer hovers under the text, its rim centre here */
const HOVER_Y = 107.5

function ufoX(t: number): number {
  if (t < IN1) {
    const u = Math.max(0, (t - IN0) / (IN1 - IN0))
    return -30 + 191.6 * (1 - (1 - u) * (1 - u))
  }
  if (t < OUT0) return 161.6
  return 161.6 + 4118 * (t - OUT0) * (t - OUT0)
}

/** draw the unlock at time t (seconds since the screen opened). the caller clips for the wipe */
export function drawIntro(g: CanvasRenderingContext2D, t: number): void {
  let k = 0
  while (k + 1 < DECODE.length && DECODE[k + 1][0] <= t) k++
  const [, l1, l2] = DECODE[k]
  g.save()
  g.translate(160, 0)
  g.scale(WIDE, 1)
  drawText(g, l1, 0, TOP, CAP, FZ.salmon, { align: 'center', lw: PEN, track: TRACK })
  drawText(g, l2, 0, TOP + PITCH, CAP, FZ.salmon, { align: 'center', lw: PEN, track: TRACK })
  g.restore()
  if (t < IN0) return
  const x = ufoX(t)
  const moving = t < IN1 - 0.02 || t > OUT0
  if (x > 360) return
  // the field shows the moving saucer doubled: the frame before, fainter
  if (moving) saucer(g, ufoX(Math.max(IN0, t - 1 / 30)), HOVER_Y, 0.45)
  saucer(g, x, HOVER_Y)
}
