// the road ahead, measured off the guide (p. 26, at 10 px/pt): sixteen rows of short horizontal dashes on a
// 2.566 pitch (y 58.0 … 96.5), ten lanes fanning out from x 157.55 — the outer edge grows 6.91 per row from a
// 29.35 half-width — split at 0 · .19 · .385 · .585 · .80 of the half-width by dark gaps that widen outward.
// the bottom rows tuck under the dashboard (a hood line parallel to the sweep) and under a rounded cut on the right.
//
// what it shows, as filmed on the device (research/anim-effects.md §5): the lanes are a mirrored spectrum —
// low frequencies in the middle, highs at the edges, left channel on the left, right on the right — and the rows
// are time, the newest at the horizon, rolling toward the viewer about one row a frame. a lane is lit white where
// the band carries sound through the filters and stays blue (dimming toward the horizon) where it doesn't:
// all blue in silence, a white centre wedge with highs turned down, a blue centre with lows turned up, kicks as
// short white blocks running down the middle lanes. q bends the road.

export const ROAD_ROWS = 16
export const ROAD_LANES = 10 // L4 L3 L2 L1 L0 | R0 R1 R2 R3 R4
const Y0 = 58.04
const PITCH = 2.566
const DASH_H = 0.92
const CX = 157.55
const HALF0 = 29.35
const HALF_STEP = 6.91
/** lane boundaries as fractions of the half-width, centre → edge */
const F = [0, 0.19, 0.385, 0.585, 0.8, 1]
/** gap width at each inner boundary (the centre gap straddles x CX) */
const GAP = [2.25, 2.3, 2.45, 2.85, 3.25]

/** blue of each row (horizon → near), white of a lit dash: the guide's fills */
const ROW_BLUE = [
  '#10171a',
  '#10171a',
  '#1a1f21',
  '#1a1f21',
  '#273a50',
  '#273a50',
  '#273a50',
  '#273a50',
  '#3c5877',
  '#3c5877',
  '#3c5877',
  '#3c5877',
  '#3c5877',
  '#38526f',
  '#30465e',
  '#293b4e',
]
const WHITE = '#979a98'

/** per-lane dash extents of one row, relative to the centre: [x0, x1] for each of the 10 lanes */
function rowLanes(r: number): Float32Array {
  const half = HALF0 + HALF_STEP * r
  const out = new Float32Array(ROAD_LANES * 2)
  for (let k = 0; k < 5; k++) {
    // lane k from the centre outward: from boundary k (+ its half gap) to boundary k+1 (− its half gap)
    const a = F[k] * half + GAP[k] / 2
    const b = k === 4 ? half : F[k + 1] * half - GAP[k + 1] / 2
    // right lane R_k
    out[(5 + k) * 2] = a
    out[(5 + k) * 2 + 1] = b
    // left lane L_k (mirror)
    out[(4 - k) * 2] = -b
    out[(4 - k) * 2 + 1] = -a
  }
  return out
}
const LANES = Array.from({ length: ROAD_ROWS }, (_, r) => rowLanes(r))

/** scrolling road memory: lit[row * 10 + lane], row 0 = horizon (newest) */
export interface RoadMem {
  lit: Uint8Array
  /** seconds accumulated toward the next row step */
  acc: number
}

export const newRoad = (): RoadMem => ({ lit: new Uint8Array(ROAD_ROWS * ROAD_LANES), acc: 0 })

/** rows per second the road rolls toward the viewer (≈ one row per video frame on the device) */
export const ROAD_RATE = 26

/** advance the road by dt seconds; `fresh` (10 lanes, 1 = lit) is what enters at the horizon on each step */
export function rollRoad(m: RoadMem, dt: number, fresh: ArrayLike<number>): void {
  m.acc += dt
  let steps = Math.floor(m.acc * ROAD_RATE)
  if (steps <= 0) return
  m.acc -= steps / ROAD_RATE
  steps = Math.min(steps, ROAD_ROWS)
  const L = ROAD_LANES
  m.lit.copyWithin(steps * L, 0, (ROAD_ROWS - steps) * L)
  for (let r = 0; r < steps; r++) for (let i = 0; i < L; i++) m.lit[r * L + i] = fresh[i] ? 1 : 0
}

let clipPath: Path2D | null = null
/** what the windshield shows of the road: above the hood line on the left, a rounded cut low on the right */
function roadClip(): Path2D {
  if (clipPath) return clipPath
  const p = new Path2D()
  p.moveTo(10, 0)
  p.lineTo(310, 0)
  p.lineTo(310, 92.6)
  p.lineTo(246.8, 92.6)
  p.lineTo(239.4, 97.7)
  p.lineTo(117.6, 97.7)
  // the hood line: parallel to the dashboard sweep, through the first dash of rows 12…15
  p.lineTo(98.2, 87.5)
  p.lineTo(10, 87.5)
  p.closePath()
  clipPath = p
  return p
}

/** bend: 0..1 (the road curves left toward the viewer); lit pattern from the memory */
export function road(g: CanvasRenderingContext2D, m: RoadMem, bend: number): void {
  g.save()
  g.clip(roadClip())
  const bendPx = -9 * bend
  // white first in one path, then the blues row-group by row-group
  for (let pass = 0; pass < 2; pass++) {
    let last = ''
    g.beginPath()
    for (let r = 0; r < ROAD_ROWS; r++) {
      const u = r / (ROAD_ROWS - 1)
      const cx = CX + bendPx * u * u
      const y = Y0 + PITCH * r - DASH_H / 2
      const ln = LANES[r]
      const blue = ROW_BLUE[r]
      if (pass === 1 && blue !== last) {
        if (last) {
          g.fillStyle = last
          g.fill()
          g.beginPath()
        }
        last = blue
      }
      for (let i = 0; i < ROAD_LANES; i++) {
        const lit = m.lit[r * ROAD_LANES + i] === 1
        if (lit !== (pass === 0)) continue
        const x0 = cx + ln[i * 2]
        g.rect(x0, y, cx + ln[i * 2 + 1] - x0, DASH_H)
      }
    }
    g.fillStyle = pass === 0 ? WHITE : last
    g.fill()
  }
  g.restore()
}
