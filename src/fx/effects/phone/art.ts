// the phone screen's illustration (field guide p. 26): a field telephone — a cabinet with a carry frame and a
// tube handle, a sling strap, a latch, a switch panel and a window — with a brick handset (lcd "031", a 4 × 4
// keypad, a grip with a port) leaning on its left side and a red coiled cord. our own vector drawing: every point
// below was hand-placed off the guide's art measured at 10 px per screen unit (320 × 160 logical units, the
// screen box's left/top edge = 0). path data are static and built once into Path2D layers.

export type V2 = readonly [number, number]
/** a polyline point; a third value rounds that corner (arcTo radius) */
type P = readonly [number, number, number?]

// the guide's inks for this page (exact fills of the vector art)
export const INK = {
  bg: '#0a0b09',
  /** cabinet, frame, tube, strap edges */
  body: '#343839',
  /** handset, post + washer, latch, leaders */
  hand: '#566064',
  /** keypad rings, window bevel, latch slot */
  key: '#37342e',
  strap: '#201d19',
  ochre: '#7e5f3c',
  red: '#dc3c2a',
  blue: '#283b51',
  /** the latch ring + "b" tag */
  pale: '#999c9a',
  /** tone tag */
  tagBlue: '#3d5978',
  /** the cord's shadow on the cabinet */
  shadow: '#271b1f',
} as const

/** stroke widths measured off the art (units) */
export const LW = { body: 1.15, hand: 1.1, thin: 0.9, cord: 0.9, key: 1.2 } as const

function poly(p: Path2D, pts: readonly P[], close = false): void {
  const n = pts.length
  p.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < n; i++) {
    const c = pts[i]
    const r = c[2] ?? 0
    const nx = pts[i + 1] ?? (close ? pts[0] : null)
    if (r > 0 && nx) p.arcTo(c[0], c[1], nx[0], nx[1], r)
    else p.lineTo(c[0], c[1])
  }
  if (close) p.closePath()
}

function lines(list: readonly (readonly P[])[]): Path2D {
  const p = new Path2D()
  for (const l of list) poly(p, l)
  return p
}

// ---------------------------------------------------------------- cabinet + carry frame + tube (body ink)

const CABINET: readonly (readonly P[])[] = [
  // top face: front edge (rounded into the right edge), right edge back to the frame, left edge (the lid corner)
  [
    [149.4, 72.1],
    [200.5, 53.3, 1.6],
    [200.5, 67.6],
  ],
  [
    [200.5, 72.2],
    [200.1, 117.0, 2.2],
    [148.5, 136.1],
  ],
  [
    [190.4, 49.0],
    [199.8, 53.9],
  ],
  [
    [140.9, 67.3],
    [149.4, 71.3],
    [149.1, 73.0],
    [148.5, 136.1],
  ],
  // the lid's lip on the left face
  [
    [138.7, 69.0],
    [149.4, 73.9],
  ],
  // left face foot + bottom edge (behind the grip)
  [
    [148.5, 136.1],
    [119.3, 122.1],
    [119.2, 118.6],
  ],
  [
    [196.4, 119.4],
    [196.3, 121.0, 1.6],
    [150.0, 138.0, 0.8],
    [123.8, 126.3, 1.2],
    [123.4, 124.4],
  ],
  // carry frame: front plate top edge + right post, back edge, depth edge
  [
    [147.5, 41.9],
    [190.2, 26.3],
    [190.2, 33.2],
  ],
  [
    [147.4, 35.1],
    [176.6, 24.6],
  ],
  [
    [184.4, 23.5],
    [190.2, 26.4],
  ],
  // window through the frame
  [
    [150.9, 63.5],
    [150.9, 46.6],
    [185.1, 34.2],
    [185.1, 51.0],
  ],
  [
    [150.7, 50.3],
    [173.5, 41.8],
    [176.7, 42.9],
  ],
  [
    [176.8, 37.4],
    [176.8, 46.6],
    [185.1, 51.0],
  ],
  // the handset's far edge on the frame
  [
    [147.2, 41.8],
    [138.3, 67.7],
  ],
  // tube handle
  [
    [155.3, 13.95],
    [182.6, 13.6],
  ],
  [
    [155.3, 21.25],
    [177.9, 21.0],
  ],
]

/** the frame's base on the lid: a doubled (2.2 wide) line */
const BASE: readonly P[] = [
  [140.6, 67.3],
  [190.4, 49.2],
]

const CAB_THIN: readonly (readonly P[])[] = [
  // window on the front face (outer frame)
  [
    [151.1, 122.2],
    [151.0, 108.6],
    [178.3, 98.6],
    [178.1, 112.4, 0.8],
    [151.1, 122.2],
  ],
  // switch panel frame
  [
    [181.6, 111.6],
    [181.4, 90.0],
    [196.8, 84.6],
    [196.6, 105.8],
  ],
  [
    [184.3, 97.5],
    [184.2, 92.0],
    [188.3, 90.6],
    [188.4, 95.9],
    [184.3, 97.5],
  ],
]

/** vent ribs on the frame's right post: sloped fins off a back line, their ends a scalloped edge past the post */
function ribs(p: Path2D): void {
  p.moveTo(186.0, 33.4)
  p.lineTo(186.0, 48.6)
  for (let i = 0; i < 6; i++) {
    const y = 33.68 + i * 2.55
    p.moveTo(186.0, y)
    p.lineTo(189.6, y - 1.3)
  }
  // the post's edge above and below, one bump per fin between
  p.moveTo(190.2, 26.4)
  p.lineTo(190.2, 32.6)
  for (let i = 0; i < 6; i++) {
    const cy = 34.0 + i * 2.55
    p.moveTo(190.0 + Math.cos(-1.75), cy + Math.sin(-1.75))
    p.arc(190.0, cy, 1.0, -1.75, 1.75)
  }
  p.moveTo(190.2, 47.6)
  p.lineTo(190.2, 49.2)
}

function tubeEnds(p: Path2D): void {
  // left end: the rounded silhouette and the end face's lens
  p.moveTo(155.3, 13.95)
  p.ellipse(155.3, 17.6, 3.65, 3.65, 0, -Math.PI / 2, Math.PI / 2, true)
  p.moveTo(155.3, 13.95)
  p.ellipse(155.3, 17.6, 0.85, 3.65, 0, -Math.PI / 2, Math.PI / 2)
  // right end: a narrower cap with its own lens, the post in front of its lower half
  p.moveTo(182.6, 13.6)
  p.ellipse(182.6, 17.25, 2.3, 3.65, 0, -Math.PI / 2, Math.PI * 0.4)
  p.moveTo(182.6, 13.6)
  p.ellipse(182.6, 17.25, 0.8, 3.65, 0, -Math.PI / 2, Math.PI * 0.3)
}

// ---------------------------------------------------------------- handset (hand ink)

/** the handset's outline, used to black out what it covers */
export const HANDSET_SIL: readonly P[] = [
  [119.95, 27.1],
  [122.6, 24.0],
  [146.0, 32.6],
  [147.8, 35.2],
  [137.3, 66.3],
  [131.7, 70.8],
  [131.3, 113.8],
  [120.6, 118.5],
  [112.8, 115.1],
  [108.1, 111.2],
  [108.6, 61.3],
]

const HANDSET: readonly (readonly P[])[] = [
  // outer top + right edge of the head
  [
    [108.6, 61.3],
    [119.95, 27.1],
    [122.2, 24.3, 1.2],
    [125.0, 25.06],
    [130.0, 26.0],
    [135.0, 27.86],
    [140.0, 30.11],
    [144.0, 32.0],
    [146.4, 33.2, 2.0],
    [147.8, 35.2],
    [137.3, 66.3],
  ],
  // front-top edge into the front-right edge
  [
    [121.4, 26.1],
    [138.9, 34.0, 1.4],
    [139.3, 35.1],
    [127.4, 69.8],
  ],
  // the ridge along the top
  [
    [126.8, 25.75],
    [142.3, 31.85],
    [139.4, 33.1],
  ],
  // lcd window: bottom edge and the doubled right edge
  [
    [118.2, 33.2],
    [134.4, 40.7],
    [136.7, 34.0],
  ],
  [
    [137.8, 34.3],
    [135.5, 41.1],
  ],
  // head bottom
  [
    [109.0, 61.4],
    [127.3, 69.6],
    [137.4, 66.5],
  ],
  // grip: top face, verticals, bottom, seam
  [
    [127.3, 69.7],
    [122.3, 74.2],
    [131.6, 71.0],
    [137.1, 66.1],
  ],
  [
    [122.2, 74.2],
    [121.8, 117.4, 0.8],
    [120.6, 118.2],
  ],
  [
    [131.7, 70.8],
    [131.3, 113.8, 1.8],
    [120.4, 118.3, 0.9],
    [112.8, 115.1],
    [108.1, 111.2, 3.2],
    [108.6, 61.3],
  ],
  [
    [108.8, 91.1],
    [122.1, 97.6],
  ],
]

// ---------------------------------------------------------------- built layers

export interface Layers {
  body: Path2D
  base: Path2D
  post: Path2D
  washer: Path2D
  bodyThin: Path2D
  hand: Path2D
  handThin: Path2D
  silhouette: Path2D
  strap: Path2D
  strapEdges: Path2D
  keyInk: Path2D
}

let built: Layers | null = null

export function layers(): Layers {
  if (built) return built
  const body = lines(CABINET)
  tubeEnds(body)
  ribs(body)
  const base = lines([BASE])
  const bodyThin = lines(CAB_THIN)
  // post + washer (hand ink)
  const hand = lines(HANDSET)
  // post (in front of the tube's right end) + washer: the washer's top rim, then the post over its back half
  const post = new Path2D()
  post.moveTo(178.0, 21.1)
  post.lineTo(178.0, 24.9)
  post.moveTo(179.25, 21.9)
  post.lineTo(179.25, 24.6)
  post.moveTo(183.1, 20.9)
  post.lineTo(183.1, 24.3)
  const washer = new Path2D()
  washer.ellipse(180.55, 24.7, 3.6, 1.1, 0, 0, Math.PI * 2)
  washer.moveTo(176.95, 24.7)
  washer.lineTo(176.95, 26.6)
  washer.ellipse(180.55, 26.6, 3.6, 1.15, 0, Math.PI, 0, true)
  washer.lineTo(184.15, 24.7)
  const handThin = new Path2D()
  // latch slot (stadium) on the front face
  handThin.roundRect(182.4, 63.8, 3.9, 12.5, 1.95)
  const silhouette = new Path2D()
  poly(silhouette, HANDSET_SIL, true)
  const strap = new Path2D()
  poly(
    strap,
    [
      [149.5, 85.6],
      [161.6, 67.6],
      [169.4, 64.9],
      [150.3, 92.6],
    ],
    true,
  )
  const strapEdges = lines([
    [
      [149.5, 85.6],
      [161.6, 67.6],
    ],
    [
      [150.3, 92.6],
      [169.4, 64.9],
    ],
  ])
  const keyInk = lines([
    // the cabinet window's inner bevel
    [
      [176.2, 99.6],
      [176.2, 111.3],
      [151.8, 120.1],
    ],
  ])
  built = { body, base, bodyThin, hand, post, washer, handThin, silhouette, strap, strapEdges, keyInk }
  return built
}

// ---------------------------------------------------------------- keypad

/** the 16 keys (hole centres), row by row from the lcd down: a regular grid measured off the art's holes —
 *  columns step (4.15, 1.87), rows (−2.225, 6.6) */
export const KEYS: readonly V2[] = Array.from({ length: 16 }, (_, i): V2 => {
  const r = i >> 2
  const c = i & 3
  return [118.78 - 2.225 * r + 4.15 * c, 37.98 + 6.6 * r + 1.87 * c]
})

/** the keycaps' ink (a warmer gray than the handset) */
export const KEYCAP = INK.key
// a key: a short tube seen from above-left — a solid ring (outer 2.42 × 3.07, hole 1.47 × 2.12, leaning 0.15 rad)
// with the tube's far rim showing 1.0 to its right, parted from it by a hairline of black
const RO_X = 2.42
const RO_Y = 3.07
const RI_X = 1.47
const RI_Y = 2.12
const TILT = 0.15

/** one key. hollow = the device's "pressed" state: the cap drops, leaving a thin ochre ring */
export function key(g: CanvasRenderingContext2D, x: number, y: number, hollow: boolean): void {
  const T = Math.PI * 2
  if (hollow) {
    g.beginPath()
    g.ellipse(x, y, (RO_X + RI_X) / 2, (RO_Y + RI_Y) / 2, TILT, 0, T)
    g.strokeStyle = INK.ochre
    g.lineWidth = 0.55
    g.stroke()
    return
  }
  g.fillStyle = KEYCAP
  g.beginPath()
  g.ellipse(x + 1.05, y + 0.15, RO_X, RO_Y, TILT, 0, T)
  g.fill()
  g.fillStyle = INK.bg
  g.beginPath()
  g.ellipse(x, y, RO_X + 0.25, RO_Y + 0.25, TILT, 0, T)
  g.fill()
  g.fillStyle = KEYCAP
  g.beginPath()
  g.ellipse(x, y, RO_X, RO_Y, TILT, 0, T)
  g.fill()
  g.fillStyle = INK.bg
  g.beginPath()
  g.ellipse(x, y, RI_X, RI_Y, TILT, 0, T)
  g.fill()
}
