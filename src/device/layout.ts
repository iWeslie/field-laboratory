// geometry of every control on the op–1 field, in svg user units (viewBox 0 0 890 332).
// the face is a 17 × 6 grid of 47.092-unit cells, measured from te's user-guide drawing (docs/device-geometry.md):
// cells abut (one shared hairline), rx 3.8; buttons are r 15.57 circles; white keys are r 15.57 pills.
// columns C1..C17 and rows R1..R6 are 1-based like the hardware notes (docs/research/hardware.md).
// this is our own drawing on that grid — never te's artwork.
import type { ButtonId, EncoderColor } from '../core/types'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export interface ButtonGeom extends Rect {
  id: ButtonId
  label: string
  /** glyph key for the icon renderer */
  glyph: string
}
export interface KeyGeom extends Rect {
  index: number
  black: boolean
  /** centre of the key cap (black keys sit on white-key boundaries, so this is not always the rect centre) */
  cx: number
  cy: number
}
export interface EncoderGeom {
  color: EncoderColor
  cx: number
  cy: number
  /** radius of the recessed ring the knob sits in */
  r: number
  cell: Rect
}

const r3 = (v: number): number => Math.round(v * 1000) / 1000

export const VIEWBOX = { w: 890, h: 332 }
/** the aluminium unibody outline */
export const BODY: Rect & { r: number } = { x: 7.85, y: 11.052, w: 865.889, h: 309.897, r: 15.19 }
/** one grid cell */
export const PITCH = 47.092
/** the key plate: 17 × 6 cells (the dark gaps between cells show through in the solid variant) */
export const PLATE: Rect & { r: number } = { x: 21.531, y: 24.766, w: 17 * PITCH, h: 6 * PITCH, r: 3.8 }

/** cell boundaries: 17 columns (18 edges) and 6 rows (7 edges) */
export const COL_X: number[] = Array.from({ length: 18 }, (_, i) => r3(PLATE.x + i * PITCH))
export const ROW_Y: number[] = Array.from({ length: 7 }, (_, i) => r3(PLATE.y + i * PITCH))

/** rect of the block starting at column c / row r (1-based), cw columns wide, rh rows tall */
export function cell(c: number, r: number, cw = 1, rh = 1): Rect {
  const x = COL_X[c - 1]
  const y = ROW_Y[r - 1]
  return { x, y, w: r3(COL_X[c - 1 + cw] - x), h: r3(ROW_Y[r - 1 + rh] - y) }
}

/** cells share their edges (the solid look draws its dark gaps as a wide plate-coloured stroke instead) */
export const CELL_INSET = 0
/** cell corner radius */
export const CELL_R = 3.8
/** round button on function keys (and the black keys, the white-key pill width / 2) */
export const CAP_R = 15.57
/** black keys: one disc the size of a button */
export const BLACK_BTN_R = 15.57
/** the dark top of a black key in the solid render (a lighter rim shows around it) */
export const BLACK_DISC_R = 14.6
/** white key pill inset inside its 47 × 94 cell (pill = 31.14 wide, fully rounded) */
export const WHITE_INSET = r3((PITCH - CAP_R * 2) / 2)
/** encoder parts: recess ring, shaft, coloured cap */
export const ENC_RING_R = 25.82
export const ENC_SHAFT_R = 15.19
export const ENC_CAP_R = 12.15
/** the rounded-square blank key next to the volume knob */
export const BLANK_KEY = { size: 30.382, r: 7.596 }

export const SPEAKER: Rect = cell(1, 1, 2, 2)
/** 13 × 13 grille, rounded off at the corners (149 holes) */
export const SPEAKER_GRID = { n: 13, pitch: 6.08, r: 1.82, cut: 50.5 }
/** the screen block C5–C8 R1–R2: black glass over the whole block */
export const SCREEN_CELL: Rect = cell(5, 1, 4, 2)
/** active display area: exactly 2:1, centred in the glass (the canvas overlay goes here) */
export const SCREEN: Rect = {
  x: r3(SCREEN_CELL.x + (SCREEN_CELL.w - 181.2) / 2),
  y: r3(SCREEN_CELL.y + (SCREEN_CELL.h - 90.6) / 2),
  w: 181.2,
  h: 90.6,
}
/** volume knob: left half of the C3–C4 R1 block */
export const VOLUME = { cx: r3(COL_X[2] + PITCH / 2), cy: r3(ROW_Y[0] + PITCH / 2), r: 15.19 }

/** the aluminium strip right of the key plate */
export const RIGHT_STRIP: Rect = { x: COL_X[17], y: PLATE.y, w: r3(BODY.x + BODY.w - COL_X[17]), h: PLATE.h }
/** built-in microphone pinhole, level with the input key */
export const MIC_HOLE = { cx: 848.2, cy: VOLUME.cy, r: 1.45 }
/** vertical level meter / charge led slot with a "+" crosshair */
export const VU = { x: 848.2, y1: 114.6, y2: 169.8, w: 2.1, cross: 132, x1: 835, x2: 862.8, segments: 17 }
/** our vertical wordmark sits where the unit carries its logotype */
export const STRIP_MARK = { x: 848.2, y: 254 }
/** small boxed "field" tag near the bottom right */
export const FIELD_TAG = { x: 837.356, y: 285.746, w: 23.451, h: 10.897, r: 1.519 }
/** power switch nub sticking out of the right side */
export const POWER_NUB: Rect & { r: number } = { x: r3(BODY.x + BODY.w), y: 245, w: 8.4, h: 27, r: 2.4 }

// ---------------------------------------------------------------- buttons

function btn(id: ButtonId, c: number, r: number, label: string, glyph: string = id): ButtonGeom {
  return { ...cell(c, r), id, label, glyph }
}

export const BUTTONS: ButtonGeom[] = [
  // top band
  btn('shot', 4, 1, 'blank key', 'blank'),
  btn('help', 3, 2, 'help'),
  btn('metronome', 4, 2, 'metronome'),
  btn('mic', 17, 1, 'input'),
  btn('com', 17, 2, 'output · com'),
  // row 3: modes, T1–T4, 1–8, sequencer
  btn('synth', 1, 3, 'synth'),
  btn('drum', 2, 3, 'drum'),
  btn('tape', 3, 3, 'tape'),
  btn('mixer', 4, 3, 'mixer'),
  btn('t1', 5, 3, 'T1'),
  btn('t2', 6, 3, 'T2'),
  btn('t3', 7, 3, 'T3'),
  btn('t4', 8, 3, 'T4'),
  btn('k1', 9, 3, '1 · loop in'),
  btn('k2', 10, 3, '2 · loop out'),
  btn('k3', 11, 3, '3 · loop'),
  btn('k4', 12, 3, '4 · tape stop'),
  btn('k5', 13, 3, '5 · reverse'),
  btn('k6', 14, 3, '6 · chop'),
  btn('k7', 15, 3, '7 · memo 1'),
  btn('k8', 16, 3, '8 · memo 2'),
  btn('sequencer', 17, 3, 'sequencer'),
  // row 4: tape edits
  btn('lift', 1, 4, 'lift'),
  btn('drop', 2, 4, 'drop'),
  btn('split', 3, 4, 'split'),
  // row 5: transport
  btn('record', 1, 5, 'record'),
  btn('play', 2, 5, 'play'),
  btn('stop', 3, 5, 'stop'),
  // row 6: octave / shift
  btn('left', 1, 6, 'left · octave down'),
  btn('right', 2, 6, 'right · octave up'),
  btn('shift', 3, 6, 'shift'),
]

export const BUTTON_BY_ID: Record<ButtonId, ButtonGeom> = Object.fromEntries(BUTTONS.map((b) => [b.id, b])) as Record<
  ButtonId,
  ButtonGeom
>

/** centre of a rect */
export function center(r: Rect): { cx: number; cy: number } {
  return { cx: r3(r.x + r.w / 2), cy: r3(r.y + r.h / 2) }
}

// ---------------------------------------------------------------- encoders

function enc(color: EncoderColor, c: number): EncoderGeom {
  const box = cell(c, 1, 2, 2)
  return { color, cx: r3(box.x + box.w / 2), cy: r3(box.y + box.h / 2), r: ENC_RING_R, cell: box }
}

/** blue · ochre · gray · orange (ids blue/green/white/orange) */
export const ENCODER_GEOMS: EncoderGeom[] = [enc('blue', 9), enc('green', 11), enc('white', 13), enc('orange', 15)]

// ---------------------------------------------------------------- keyboard

/** one octave starting on F: F F# G G# A A# B C C# D D# E */
const OCTAVE_FROM_F = [false, true, false, true, false, true, false, false, true, false, true, false]
const NOTE_NAMES_FROM_F = ['f', 'f#', 'g', 'g#', 'a', 'a#', 'b', 'c', 'c#', 'd', 'd#', 'e']
/** first white key column (F) and the black-key row */
const KEY_COL = 4
const BLACK_ROW = 4
const WHITE_ROW = 5

function buildKeys(): KeyGeom[] {
  const keys: KeyGeom[] = []
  let white = 0
  for (let index = 0; index < 24; index++) {
    const black = OCTAVE_FROM_F[index % 12]
    if (black) {
      // centred on the boundary after the previous white key
      const bx = COL_X[KEY_COL - 1 + white]
      const row = cell(KEY_COL, BLACK_ROW)
      keys.push({
        index,
        black,
        x: r3(bx - PITCH / 2),
        y: row.y,
        w: PITCH,
        h: row.h,
        cx: bx,
        cy: r3(row.y + row.h / 2),
      })
    } else {
      const r = cell(KEY_COL + white, WHITE_ROW, 1, 2)
      keys.push({ index, black, ...r, cx: r3(r.x + r.w / 2), cy: r3(r.y + r.h / 2) })
      white++
    }
  }
  return keys
}

/** 24 keys, index 0 = the lowest F, chromatic */
export const KEYS: KeyGeom[] = buildKeys()

/** lowercase note name of a key, e.g. "f#" (octave-free) */
export function keyNoteName(index: number): string {
  return NOTE_NAMES_FROM_F[((index % 12) + 12) % 12]
}

/** the row-4 strip under the black keys, cut halfway between neighbouring discs (as on the unit) */
function buildStrip(): Rect[] {
  const centers = KEYS.filter((k) => k.black).map((k) => k.cx)
  const row = cell(KEY_COL, BLACK_ROW)
  const edges = [COL_X[KEY_COL - 1]]
  for (let i = 0; i < centers.length - 1; i++) edges.push(r3((centers[i] + centers[i + 1]) / 2))
  edges.push(COL_X[17])
  return centers.map((_, i) => ({ x: edges[i], y: row.y, w: r3(edges[i + 1] - edges[i]), h: row.h }))
}
export const BLACK_STRIP: Rect[] = buildStrip()

// ---------------------------------------------------------------- guide callouts

export interface Callout {
  n: number
  /** lowercase label; "\n" breaks it over two lines like the printed guide */
  label: string
  /** where the label's leader starts (the label sits beyond it, on `side`) */
  lx: number
  ly: number
  /** where the leader lands (a small dot) */
  ax: number
  ay: number
  /** optional bracket spanning a group (x1..x2): one label, a drop with a dot to every member */
  span?: [number, number]
  /** members' x for a spanned group (defaults to the span ends) */
  drops?: number[]
  /** which side of the drawing the label sits on (default: from the leader direction) */
  side?: 'top' | 'bottom' | 'left' | 'right'
}

const TOP = -10
const BOTTOM = 342
const LEFT = -10
const RIGHT = 900
const KEY_TOP = r3(ROW_Y[2] + PITCH / 2 + CAP_R) // bottom edge of a row-3 cap
const ROW = (r: number): number => r3(ROW_Y[r - 1] + PITCH / 2)
const COLC = (c: number): number => r3(COL_X[c - 1] + PITCH / 2)
const ENC_TOP = r3(ROW_Y[0] + PITCH - ENC_RING_R)

/** te-guide style labels: lowercase words with a straight hairline leader ending in a dot on the part.
 *  top: the R1 parts and the right strip, left: the button columns, right: the strip, bottom: row 3 groups
 *  (their leaders climb through the gaps between black keys). */
export const CALLOUTS: Callout[] = [
  { n: 1, label: 'internal\nspeaker', lx: COLC(1) + PITCH / 2, ly: TOP, ax: COLC(1) + PITCH / 2, ay: 18, side: 'top' },
  { n: 2, label: 'volume\nknob', lx: VOLUME.cx, ly: TOP, ax: VOLUME.cx, ay: VOLUME.cy, side: 'top' },
  { n: 3, label: 'screen', lx: 304.08, ly: TOP, ax: 304.08, ay: 40, side: 'top' },
  {
    n: 4,
    label: 'encoders',
    lx: 586.64,
    ly: TOP,
    ax: 586.64,
    ay: 3,
    span: [ENCODER_GEOMS[0].cx, ENCODER_GEOMS[3].cx],
    drops: ENCODER_GEOMS.map((e) => e.cx),
    side: 'top',
  },
  { n: 5, label: 'input', lx: COLC(17), ly: TOP, ax: COLC(17), ay: VOLUME.cy, side: 'top' },
  { n: 6, label: 'internal\nmicrophone', lx: MIC_HOLE.cx, ly: TOP, ax: MIC_HOLE.cx, ay: MIC_HOLE.cy, side: 'top' },
  { n: 7, label: 'output / com', lx: RIGHT, ly: ROW(2), ax: COLC(17) + CAP_R, ay: ROW(2), side: 'right' },
  { n: 8, label: 'level meter /\ncharging indicator', lx: RIGHT, ly: VU.cross, ax: VU.x2, ay: VU.cross, side: 'right' },
  {
    n: 9,
    label: 'power switch',
    lx: RIGHT,
    ly: POWER_NUB.y + POWER_NUB.h / 2,
    ax: POWER_NUB.x + POWER_NUB.w,
    ay: POWER_NUB.y + POWER_NUB.h / 2,
    side: 'right',
  },
  { n: 10, label: 'modes', lx: LEFT, ly: ROW(3), ax: COLC(1) - CAP_R, ay: ROW(3), side: 'left' },
  { n: 11, label: 'tape edit', lx: LEFT, ly: ROW(4), ax: COLC(1) - CAP_R, ay: ROW(4), side: 'left' },
  { n: 12, label: 'transport', lx: LEFT, ly: ROW(5), ax: COLC(1) - CAP_R, ay: ROW(5), side: 'left' },
  { n: 13, label: 'octave / shift', lx: LEFT, ly: ROW(6), ax: COLC(1) - CAP_R, ay: ROW(6), side: 'left' },
  { n: 14, label: 'track keys\nT1–T4', lx: COLC(6), ly: BOTTOM, ax: COLC(6), ay: KEY_TOP, side: 'bottom' },
  { n: 15, label: 'keyboard', lx: COLC(10), ly: BOTTOM, ax: COLC(10), ay: ROW_Y[6] - 12, side: 'bottom' },
  { n: 16, label: 'sound keys 1–8\ntape tricks', lx: COLC(13), ly: BOTTOM, ax: COLC(13), ay: KEY_TOP, side: 'bottom' },
  { n: 17, label: 'sequencer', lx: COLC(17), ly: BOTTOM, ax: COLC(17), ay: KEY_TOP, side: 'bottom' },
]
/** label type size (svg units) */
export const CALLOUT_R = 8.6
/** viewBox used when callouts are drawn (room for the labels on every side) */
export const CALLOUT_VIEWBOX = { x: -74, y: -38, w: 1072, h: 412 }
