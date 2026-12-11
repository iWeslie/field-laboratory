// the terminal screen's computer (field guide p. 28) as a small 3d wireframe, so it can yaw with the khz encoder the
// way the device and TE's launch teaser show it. our own model: the camera (yaw, pitch, roll, distance, lens) and
// the main solids were fitted by least squares to 19 corners measured off the guide's art at 10 px per screen unit
// (rms 0.33 units); every detail (crt, listing, led, badges, keyboard, cassette box) was then back-projected from
// the art onto its plane. model units: x across the machine (0 = left side), y up, z toward the viewer.

export type V3 = readonly [number, number, number]

/** the fitted camera. th = the guide's yaw (khz 12.4); the model turns about PIVOT */
export const CAM = { th: 0.4429, ph: 0.39584, ro: 0.036946, d: 360.312, f: 262.533, cx: 158.344, cy: 102.063 } as const
const PIVOT: V3 = [50, 0, 71.738]

// ---------------------------------------------------------------- solids
const hB = 31.862 // base top (the hood stands on it)
const zI = 77.223 // base top depth = hood bottom depth = the band's plane
const band = 10.379
const zM = 143.477 // deck front edge / front face
const yM = 9.143
const seam = 36.485 // the hood's drawn lower edge (it reads as lifted off the base by a dark neck)
const T = 96.0 // hood top
const zA = 18.486 // hood top, back edge
const zD = 72.177 // hood top, front edge
const tD = 12.486 // hood top inset at the front corners
const tA = 10.13 // … at the back corners
const bo = 1.937 // the base flares out this much at its foot
const W = 100

export const P = {
  // base, left (x 0) and right (x 100) profiles
  Hb: [-bo, 0, 0],
  H: [0, hB, 0],
  I: [0, hB, zI],
  K: [0, hB - band, zI],
  M: [0, yM, zM],
  O: [-bo, 0, zM],
  Hb2: [W + bo, 0, 0],
  H2: [W, hB, 0],
  J: [W, hB, zI],
  L: [W, hB - band, zI],
  N: [W, yM, zM],
  Pp: [W + bo, 0, zM],
  // the foot below the front face
  Q: [3.76, -7.663, 139.889],
  R: [W - 3.76, -7.663, 139.889],
  // hood: drawn corners (G/E/F/G2 at the seam) and the neck corners it is filled down to
  G: [0, seam, 0],
  E: [0, seam, zI],
  F: [W, seam, zI],
  G2: [W, seam, 0],
  Gn: [0, hB, 0],
  En: [0, hB, zI],
  Fn: [W, hB, zI],
  G2n: [W, hB, 0],
  A: [tA, T, zA],
  B: [W - tA, T, zA],
  C: [W - tD, T, zD],
  D: [tD, T, zD],
  // cassette box on the deck (a level top whose back edge sits on the sloped deck)
  bA: [2.46, 18.45, 97.88],
  bB: [27.3, 18.45, 98.04],
  bC: [27.36, 18.45, 133.56],
  bD: [2.49, 18.45, 132.99],
  bE: [2.49, 11.1, 132.99],
  bF: [27.36, 10.99, 133.56],
} as const satisfies Record<string, V3>
export type PK = keyof typeof P

/** the fit's leftovers: the guide's art is not a perfect perspective, so at the guide's own yaw each corner is
 *  nudged (screen units) onto the art; the nudge fades out within ±0.15 rad of yaw */
const RES: Partial<Record<PK, readonly [number, number]>> = {
  A: [-0.05, 0.12],
  B: [-0.04, 0.25],
  C: [0.98, -0.3],
  D: [0.05, 0],
  E: [0.4, -0.02],
  F: [-0.41, -0.11],
  G: [0.64, 0.01],
  H: [0.24, 0.27],
  I: [0.11, -0.1],
  J: [0.28, -0.17],
  K: [-0.67, 0.09],
  L: [0.39, -0.03],
  M: [-0.56, 0.18],
  N: [-0.47, -0.2],
  O: [0.66, -0.18],
  Pp: [0.27, 0.47],
  Q: [0.04, 0.15],
  R: [-0.05, -0.16],
  Hb: [-0.85, -0.24],
  Gn: [0.24, 0.27],
  En: [0.11, -0.1],
  Fn: [0.28, -0.17],
}
export const CORR = RES

/** how much of CORR applies at yaw th */
export function corrWeight(th: number): number {
  const d = Math.abs(th - CAM.th) / 0.15
  return d >= 1 ? 0 : 1 - d
}

/** a face: the outline drawn (stroke), the polygon blacked out (fill, defaults to stroke) and its solid */
export interface Face {
  id: string
  stroke: readonly PK[]
  fill?: readonly PK[]
  /** outward normal (computed once) */
  n?: V3
}

// order inside a solid does not matter (back faces are culled); solids are painted base → box → hood
export const BASE: Face[] = [
  { id: 'left', stroke: ['Hb', 'O', 'M', 'K', 'I', 'H'] },
  { id: 'right', stroke: ['Hb2', 'H2', 'J', 'L', 'N', 'Pp'] },
  { id: 'back', stroke: ['Hb', 'H', 'H2', 'Hb2'] },
  { id: 'top', stroke: ['H', 'I', 'J', 'H2'] },
  { id: 'band', stroke: ['I', 'K', 'L', 'J'] },
  { id: 'deck', stroke: ['K', 'M', 'N', 'L'] },
  { id: 'front', stroke: ['M', 'O', 'Pp', 'N'] },
  { id: 'foot', stroke: ['O', 'Q', 'R', 'Pp'] },
]
export const BOX: Face[] = [
  { id: 'btop', stroke: ['bA', 'bD', 'bC', 'bB'] },
  { id: 'bfront', stroke: ['bD', 'bE', 'bF', 'bC'] },
  { id: 'bleft', stroke: ['bA', 'bE', 'bD'] },
  { id: 'bright', stroke: ['bB', 'bC', 'bF'] },
]
export const HOOD: Face[] = [
  { id: 'hleft', stroke: ['G', 'E', 'D', 'A'], fill: ['Gn', 'En', 'D', 'A'] },
  { id: 'hright', stroke: ['G2', 'B', 'C', 'F'], fill: ['G2n', 'B', 'C', 'Fn'] },
  { id: 'hfront', stroke: ['E', 'F', 'C', 'D'], fill: ['En', 'Fn', 'C', 'D'] },
  { id: 'htop', stroke: ['A', 'D', 'C', 'B'] },
  { id: 'hback', stroke: ['G', 'A', 'B', 'G2'], fill: ['Gn', 'A', 'B', 'G2n'] },
]

// solid centroids for orienting the normals outward
const CENT: Record<string, V3> = { base: [50, 12, 72], box: [15, 15, 118], hood: [50, 60, 40] }

function orient(faces: Face[], c: V3): void {
  for (const f of faces) {
    const a = P[f.stroke[0]]
    const b = P[f.stroke[1]]
    const d = P[f.stroke[2]]
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]
    let n: [number, number, number] = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    let mx = 0
    let my = 0
    let mz = 0
    for (const k of f.stroke) {
      mx += P[k][0]
      my += P[k][1]
      mz += P[k][2]
    }
    const m = f.stroke.length
    if (n[0] * (mx / m - c[0]) + n[1] * (my / m - c[1]) + n[2] * (mz / m - c[2]) < 0) n = [-n[0], -n[1], -n[2]]
    f.n = n
  }
}
orient(BASE, CENT.base)
orient(BOX, CENT.box)
orient(HOOD, CENT.hood)

// ---------------------------------------------------------------- decals (back-projected off the art)

/** the crt bezel on the hood front: four corners (tl, tr, br, bl), rounded */
export const BEZEL: readonly V3[] = [
  [15.37, 92.72, 72.45],
  [85.27, 92.96, 72.44],
  [95, 40.32, 76.9],
  [4.39, 40.65, 76.87],
]
/** the tube: straight sides, the top bulging up and the bottom down (a closed outline, clockwise from the left) */
export const CRT: readonly V3[] = [
  [22.9, 78.77, 73.64],
  [23.16, 80.41, 73.5],
  [24.82, 81.33, 73.42],
  [28.85, 82.31, 73.34],
  [34.24, 83.29, 73.25],
  [41.03, 84.13, 73.18],
  [47.88, 84.39, 73.16],
  [54.81, 84.29, 73.17],
  [61.82, 83.7, 73.22],
  [68.92, 82.48, 73.32],
  [73.24, 81.54, 73.4],
  [74.3, 80.83, 73.46],
  [74.42, 77.98, 73.7],
  [74.41, 54.12, 75.73],
  [73.47, 51.08, 75.98],
  [71.31, 50.24, 76.06],
  [66.76, 49.44, 76.13],
  [59.32, 48.69, 76.19],
  [52.02, 48.46, 76.21],
  [44.9, 48.75, 76.18],
  [37.92, 49.41, 76.13],
  [31.12, 50.56, 76.03],
  [25.79, 51.74, 75.93],
  [21.86, 52.7, 75.85],
  [20.49, 53.62, 75.77],
  [20.45, 55.37, 75.62],
]
export const LED: V3 = [77.23, 83.16, 73.27]
/** the listing: each line's left end (on the tube face) and its length along +x, as the guide draws it */
export const LISTING: readonly (readonly [V3, number])[] = [
  [[31.67, 75.99, 73.87], 5.8],
  [[31.42, 73.41, 74.09], 12.65],
  [[31.17, 70.83, 74.31], 14.2],
  [[30.92, 68.23, 74.53], 22.65],
  [[30.67, 65.62, 74.75], 10.25],
  [[30.41, 62.99, 74.97], 7.1],
  [[30.16, 60.36, 75.2], 36.6],
  [[29.9, 57.72, 75.42], 5.9],
  [[29.64, 55.06, 75.65], 36.75],
]
/** the longest a listing line may run (to the tube's right side) */
export const LISTING_MAX = 41
/** the two badges on the band under the hood */
export const BADGES: readonly (readonly V3[])[] = [
  [
    [54.91, 29.54, zI],
    [63.28, 29.47, zI],
    [63.16, 23.86, zI],
    [54.73, 23.99, zI],
  ],
  [
    [66.47, 29.47, zI],
    [75.07, 29.4, zI],
    [75.01, 23.72, zI],
    [66.36, 23.85, zI],
  ],
]

// keyboard: a flat grid on the deck. deck coords (u = x, t = distance down the slope from the band's lower edge)
const DK: V3 = [0, -0.18309, 0.9831]
export const deck = (u: number, t: number): V3 => [u, hB - band + t * DK[1], zI + t * DK[2]]
/** row edges back → front, each as (u0,t0)–(u1,t1) as measured */
export const KB_ROWS: readonly (readonly [number, number, number, number])[] = [
  [40.77, 19.77, 87.99, 20.01],
  [40.44, 28.77, 88.36, 29.18],
  [42.15, 35.95, 87.64, 37.12],
  [42.27, 43.4, 85.61, 44.7],
  [42.35, 50.66, 86.78, 51.64],
]
/** key column edges per row (u), left edge first; row 4 has two keys, the space bar, two keys */
export const KB_COLS: readonly (readonly number[])[] = [
  [39.6, 44.3, 49.65, 55.0, 60.5, 65.4, 71.2, 76.55, 82.5, 88.8],
  [42.5, 47.4, 52.4, 57.7, 62.7, 68.25, 73.55, 79.2, 84.7, 89.7],
  [40.55, 45.5, 50.65, 55.5, 60.8, 66.0, 71.2, 76.7, 82.4, 88.8],
  [40.5, 45.4, 50.4, 76.2, 81.6, 87.8],
]

// ---------------------------------------------------------------- projection

export interface View {
  /** model yaw (radians); CAM.th reproduces the guide */
  th: number
  ct: number
  st: number
  cp: number
  sp: number
  cr: number
  sr: number
  /** camera position in model space (for back-face culling) */
  eye: V3
}

export function view(th: number): View {
  const ct = Math.cos(th)
  const st = Math.sin(th)
  const cp = Math.cos(CAM.ph)
  const sp = Math.sin(CAM.ph)
  const eye: V3 = [PIVOT[0] - st * cp * CAM.d, PIVOT[1] + sp * CAM.d, PIVOT[2] + ct * cp * CAM.d]
  return { th, ct, st, cp, sp, cr: Math.cos(CAM.ro), sr: Math.sin(CAM.ro), eye }
}

/** model point → screen units (writes into out) */
export function project(v: View, q: V3, out: number[] = [0, 0]): number[] {
  const x = q[0] - PIVOT[0]
  const y = q[1] - PIVOT[1]
  const z = q[2] - PIVOT[2]
  const X = v.ct * x + v.st * z
  const Z = -v.st * x + v.ct * z
  const Y2 = v.cp * y - v.sp * Z
  const Z2 = v.sp * y + v.cp * Z
  const X3 = v.cr * X - v.sr * Y2
  const Y3 = v.sr * X + v.cr * Y2
  const w = CAM.d - Z2
  out[0] = CAM.cx + (CAM.f * X3) / w
  out[1] = CAM.cy - (CAM.f * Y3) / w
  return out
}

export function facing(v: View, f: Face): boolean {
  const n = f.n as V3
  const a = P[f.stroke[0]]
  return n[0] * (v.eye[0] - a[0]) + n[1] * (v.eye[1] - a[1]) + n[2] * (v.eye[2] - a[2]) > 0
}
