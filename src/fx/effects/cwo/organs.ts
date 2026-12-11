// cwo screen parts: the four stomachs, the gut, the throat and the ground, drawn as the guide draws them (p. 23).
// all coordinates are manual units (see cow.ts); the caller has applied the y stretch.
import { FX_PAL, TAU, mix } from '../../ui'
import {
  ARROW_DASH,
  ARROW_HEAD,
  BOOK,
  BOOK_STEM,
  BOOK_STRIPES,
  DASH_LEN,
  DASH_W,
  GROUND_BOTTOM,
  GUT,
  OCHRE,
  OCHRE_STEM,
  ORGAN_W,
  PILL,
  ROTOR,
  ROTOR_STEM,
  RUMEN,
  RUMEN_DASHES,
  RUMEN_GAP,
} from './cow'

export type G = CanvasRenderingContext2D

export const DASH_COLORS = {
  cream: FX_PAL.cream,
  ochre: FX_PAL.ochre,
  red: FX_PAL.red,
  maroon: FX_PAL.maroon,
} as const

/** rotor dot colours clockwise from the top: blue, cream (right), red (bottom), ochre (left) */
const ROTOR_DOTS = [FX_PAL.blueDark, FX_PAL.cream, FX_PAL.red, FX_PAL.ochre]

// deterministic pseudo-random 0..1
export const hash = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

function disc(g: G, x: number, y: number, r: number, color: string): void {
  g.fillStyle = color
  g.beginPath()
  g.arc(x, y, r, 0, TAU)
  g.fill()
}

function ring(g: G, x: number, y: number, r: number, color: string): void {
  g.strokeStyle = color
  g.lineWidth = ORGAN_W
  g.beginPath()
  g.arc(x, y, r, 0, TAU)
  g.stroke()
}

function seg(g: G, x0: number, y0: number, x1: number, y1: number): void {
  g.moveTo(x0, y0)
  g.lineTo(x1, y1)
}

/** the rumen ring (open where the gut leaves and where the first two stomachs sit) + its dashes.
 *  angles: per-dash rotation (radians, 0 = upright as in the guide) */
export function drawRumen(g: G, angles: Float32Array): void {
  g.lineCap = 'butt'
  g.strokeStyle = FX_PAL.violetGray
  g.lineWidth = ORGAN_W
  g.beginPath()
  g.arc(RUMEN.x, RUMEN.y, RUMEN.r, -2.327, RUMEN_GAP[0])
  g.stroke()
  g.beginPath()
  g.arc(RUMEN.x, RUMEN.y, RUMEN.r, RUMEN_GAP[1], 2.341)
  g.stroke()
  const h = DASH_LEN / 2
  g.lineWidth = DASH_W
  for (let i = 0; i < RUMEN_DASHES.length; i++) {
    const [x, y, c] = RUMEN_DASHES[i]
    const a = angles[i]
    const dx = Math.sin(a) * h
    const dy = Math.cos(a) * h
    g.strokeStyle = DASH_COLORS[c]
    g.beginPath()
    seg(g, x - dx, y + dy, x + dx, y - dy)
    g.stroke()
  }
}

/** ochre ring with its cream pill, the double stem down to the blue rotor ring and its 4 dots, the blue double stem
 *  into the rumen. rot = rotor angle (radians) */
export function drawStomachs(g: G, rot: number): void {
  g.lineCap = 'butt'
  // the stems first: the rings sit on them
  g.strokeStyle = FX_PAL.ochre
  g.lineWidth = ORGAN_W
  g.beginPath()
  for (const x of OCHRE_STEM.xs) seg(g, x, OCHRE_STEM.y0, x, OCHRE_STEM.y1)
  g.stroke()
  g.strokeStyle = FX_PAL.blueDark
  g.beginPath()
  for (const y of ROTOR_STEM.ys) seg(g, ROTOR_STEM.x0, y, ROTOR_STEM.x1, y)
  g.stroke()
  // ochre ring + pill
  ring(g, OCHRE.x, OCHRE.y, OCHRE.r, FX_PAL.ochre)
  g.lineCap = 'round'
  g.strokeStyle = FX_PAL.cream
  g.beginPath()
  seg(g, PILL.x0, PILL.y, PILL.x1, PILL.y)
  g.stroke()
  g.lineCap = 'butt'
  // blue ring + rotor
  ring(g, ROTOR.x, ROTOR.y, ROTOR.r, FX_PAL.blueDark)
  for (let i = 0; i < 4; i++) {
    const a = rot + (i * TAU) / 4 - Math.PI / 2
    disc(g, ROTOR.x + Math.cos(a) * ROTOR.dot, ROTOR.y + Math.sin(a) * ROTOR.dot, ROTOR.dotR, ROTOR_DOTS[i])
  }
}

/** the striped "book" disc and the violet double stem from the rumen */
export function drawBook(g: G): void {
  g.lineCap = 'butt'
  g.strokeStyle = FX_PAL.violetGray
  g.lineWidth = ORGAN_W
  g.beginPath()
  for (const [x0, y0, x1, y1] of BOOK_STEM) seg(g, x0, y0, x1, y1)
  g.stroke()
  ring(g, BOOK.x, BOOK.y, BOOK.r, FX_PAL.maroon)
  g.strokeStyle = FX_PAL.brownGray
  g.beginPath()
  for (const [y, hw] of BOOK_STRIPES) seg(g, BOOK.x - hw, y, BOOK.x + hw, y)
  g.stroke()
}

/** the red square-wave gut leaving the rumen */
export function drawGut(g: G): void {
  const r = (GUT.xs[1] - GUT.xs[0]) / 2
  g.beginPath()
  g.moveTo(GUT.x0, GUT.bottom)
  // first corner: horizontal → up
  g.arcTo(GUT.xs[0], GUT.bottom, GUT.xs[0], GUT.top, r)
  for (let i = 0; i < GUT.xs.length; i++) {
    const x = GUT.xs[i]
    const up = i % 2 === 0
    if (i === GUT.xs.length - 1) {
      g.arcTo(x, GUT.top, GUT.x1, GUT.top, r)
      g.lineTo(GUT.x1, GUT.top)
      break
    }
    const nx = GUT.xs[i + 1]
    // vertical run then the u-turn (∩ at the top, ∪ at the bottom)
    if (up) g.arc((x + nx) / 2, GUT.top + r, r, Math.PI, 0)
    else g.arc((x + nx) / 2, GUT.bottom - r, r, Math.PI, 0, true)
  }
  g.strokeStyle = FX_PAL.red
  g.lineWidth = ORGAN_W
  g.lineCap = 'butt'
  g.lineJoin = 'round'
  g.stroke()
}

/** the blue arrow between the throat tubes. k = 0 rest (the guide's dim arrow) … 1 lit */
export function arrowColor(k: number): string {
  if (k <= 0.001) return FX_PAL.blueDark
  return mix(FX_PAL.blueDark, '#86a6c8', Math.min(1, k))
}

export function drawArrow(g: G, dashed: Path2D, shaft: Path2D, color: string, dashOffset: number): void {
  g.strokeStyle = color
  g.fillStyle = color
  g.lineWidth = ORGAN_W
  g.lineCap = 'butt'
  g.setLineDash(ARROW_DASH)
  g.lineDashOffset = dashOffset
  g.stroke(dashed)
  g.setLineDash([])
  g.stroke(shaft)
  g.beginPath()
  g.moveTo(ARROW_HEAD[0][0], ARROW_HEAD[0][1])
  g.lineTo(ARROW_HEAD[1][0], ARROW_HEAD[1][1])
  g.lineTo(ARROW_HEAD[2][0], ARROW_HEAD[2][1])
  g.closePath()
  g.fill()
}

/** the teal ground ticks: x, top (manual units) */
export function drawGround(g: G, ticks: readonly (readonly [number, number])[]): void {
  g.fillStyle = FX_PAL.teal
  for (const [x, top] of ticks) g.fillRect(x - 0.6, top, 1.2, GROUND_BOTTOM - top)
}
