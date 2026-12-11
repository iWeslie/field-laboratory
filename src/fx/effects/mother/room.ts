// mother's room, line for line as the 1.7 guide draws it (p.25; every position below was measured off the guide's
// vector page rendered at 16×, logical 320×160): the back wall with its 20×10 grid, the side walls' vertical frame
// lines and radiating rows, the ceiling's and floor's frame lines — each surface keeps its own spacing, as in the
// guide — and the right-wall panel. the panel is the device's 8×8 perspective mesh (its columns are the wall's frame
// lines 2–10): color grows it cell by cell out of its middle, holds it whole, then opens a hole from the middle until
// only the four corner cells are left (measured on the device: loopop 12:44–12:46, son wu 11:15–11:23). the red rays
// run from beside her right ear to one point on the wall; the device draws them full while sound comes back and
// pulls them in to a stub at the wall when it is quiet.
import { FX_PAL, clamp01 } from '../../ui'

// vanishing point of the right wall, ceiling and floor (the left wall's rows meet a little further left: 120.1)
export const VX = 122.9
export const VY = 73.575
const VXL = 120.1
// back wall
const BX0 = 88.89
const BX1 = 187.1
const BY0 = 50.92
const BY1 = 100.87
// right wall scale (back wall right edge = VX + WR)
const WR = BX1 - VX
// frame lines per surface
const LEFT = [87.5, 85.97, 83.64, 81.09, 78.47, 75.19, 71.48, 67.03, 61.93, 55.37, 47.21, 37.09, 23.97]
const RIGHT = [189.8, 193.66, 197.96, 203.28, 208.23, 215.59, 223.24, 232.28, 242.77, 256.17, 272.57, 293.77]
const CEIL = [50.02, 48.66, 47.16, 45.27, 43.54, 40.98, 38.27, 35.1, 31.34, 26.67, 20.87, 13.41]
const FLOOR = [102.07, 103.43, 105.46, 107.72, 109.98, 112.84, 116.08, 119.92, 124.37, 130.09, 137.18, 146.06]
// the guide's lines stop short of the screen edges
const CX0 = 10.5
const CX1 = 310
const CY0 = 10.5
const CY1 = 146

/** y of a left-wall row (through the back wall's left edge at yb) at x */
const leftRow = (yb: number, x: number): number => VY + ((yb - VY) * (VXL - x)) / (VXL - BX0)
/** y of a right-wall row at x */
const rightRow = (yb: number, x: number): number => VY + ((yb - VY) * (x - VX)) / (BX1 - VX)

/** the hall (static; the device never moves it) */
export function room(g: CanvasRenderingContext2D): void {
  g.save()
  g.beginPath()
  g.rect(CX0, CY0, CX1 - CX0, CY1 - CY0)
  g.clip()
  g.beginPath()
  // back wall grid
  for (let i = 0; i <= 20; i++) {
    const x = BX0 + ((BX1 - BX0) * i) / 20
    g.moveTo(x, BY0)
    g.lineTo(x, BY1)
  }
  for (let j = 0; j <= 10; j++) {
    const y = BY0 + ((BY1 - BY0) * j) / 10
    g.moveTo(BX0, y)
    g.lineTo(BX1, y)
  }
  // side walls: vertical frame lines between the ceiling and floor corner rows
  for (const x of LEFT) {
    g.moveTo(x, leftRow(BY0, x))
    g.lineTo(x, leftRow(BY1, x))
  }
  for (const x of RIGHT) {
    g.moveTo(x, rightRow(BY0, x))
    g.lineTo(x, rightRow(BY1, x))
  }
  // ceiling and floor: horizontal frame lines between the corner rows
  for (const y of CEIL) {
    const kl = (VY - y) / (VY - BY0)
    g.moveTo(VXL - (VXL - BX0) * kl, y)
    g.lineTo(VX + WR * kl, y)
  }
  for (const y of FLOOR) {
    const kf = (y - VY) / (BY1 - VY)
    g.moveTo(VXL - (VXL - BX0) * kf, y)
    g.lineTo(VX + WR * kf, y)
  }
  // rows radiating on the side walls (incl. the four corner lines), out past the window
  for (let j = 0; j <= 10; j++) {
    const yb = BY0 + ((BY1 - BY0) * j) / 10
    g.moveTo(BX0, yb)
    g.lineTo(0, leftRow(yb, 0))
    g.moveTo(BX1, yb)
    g.lineTo(320, rightRow(yb, 320))
  }
  g.strokeStyle = FX_PAL.tunnel
  g.lineWidth = 0.7
  g.stroke()
  g.restore()
}

// ---------------------------------------------------------------- the right-wall mesh

const COLS = 8
// nine rows: the panel runs from the wall's row 1 to its floor corner (row 10), so every mesh line lies on a room line
const ROWS = 9
// panel heights on the right wall (relative to VY at the back-wall scale): its bottom edge is the floor corner
const HT = -17.62
const HB = 27.34
// the cells grow from, and the hole opens at, the middle of the mesh (device: the first cells and the first hole sit
// around the rays' stub, mid-mesh; son wu 11:15–11:16.5, loopop 12:44.0–12:44.3), so the last four are its corners
const FI = 4.2
const FJ = 4.5
const N = COLS * ROWS
/** cell indices ordered from the focus outwards (diamond, nearer column first on ties) */
const ORDER: number[] = (() => {
  const r: { k: number; d: number }[] = []
  for (let i = 0; i < COLS; i++)
    for (let j = 0; j < ROWS; j++)
      r.push({ k: i * ROWS + j, d: Math.abs(i + 0.5 - FI) + Math.abs(j + 0.5 - FJ) + i * 1e-4 + j * 1e-5 })
  r.sort((a, b) => a.d - b.d)
  return r.map((e) => e.k)
})()
// corner points of the mesh (column lines = the wall's frame lines 2..10)
const PX = new Float32Array((COLS + 1) * (ROWS + 1))
const PY = new Float32Array((COLS + 1) * (ROWS + 1))
for (let i = 0; i <= COLS; i++) {
  const x = RIGHT[2 + i]
  const f = (x - VX) / WR
  for (let j = 0; j <= ROWS; j++) {
    PX[i * (ROWS + 1) + j] = x
    PY[i * (ROWS + 1) + j] = VY + (HT + ((HB - HT) * j) / ROWS) * f
  }
}
const VIS = new Uint8Array(N)
// focus point on the wall (for the drift)
const FX0 = RIGHT[2 + Math.floor(FI)] + (RIGHT[3 + Math.floor(FI)] - RIGHT[2 + Math.floor(FI)]) * (FI % 1)
const FY0 = VY + (HT + ((HB - HT) * FJ) / ROWS) * ((FX0 - VX) / WR)
/** past this the last cells come loose: they drift away from the focus and tilt (son wu 11:18–11:20) */
const LOOSE = 0.95

/** color → which cells are lit: the two by the focus at 0, growing to the whole panel by 0.6, whole up to 0.8, then a
 *  hole opening from the focus until four cells are left at 1 */
function visible(color: number): void {
  const c = clamp01(color)
  if (c < 0.6) {
    const n = Math.round(2 + (N - 2) * (c / 0.6))
    VIS.fill(0)
    for (let q = 0; q < n; q++) VIS[ORDER[q]] = 1
  } else if (c <= 0.8) VIS.fill(1)
  else {
    const n = Math.round((N - 4) * ((c - 0.8) / 0.2))
    VIS.fill(1)
    for (let q = 0; q < n; q++) VIS[ORDER[q]] = 0
  }
}

const on = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < COLS && j < ROWS && VIS[i * ROWS + j] === 1
const seg = (g: CanvasRenderingContext2D, a: number, b: number): void => {
  g.moveTo(PX[a], PY[a])
  g.lineTo(PX[b], PY[b])
}

/** the panel: the outline of the lit cells in the guide's wall grey (whole, it is the guide's plain panel; the room's
 *  own lines run through it as its mesh). at the top of the range the last cells drift apart and tilt */
export function wall(g: CanvasRenderingContext2D, color: number): void {
  visible(color)
  const loose = clamp01((clamp01(color) - LOOSE) / (1 - LOOSE))
  g.beginPath()
  for (let i = 0; i < COLS; i++) {
    for (let j = 0; j < ROWS; j++) {
      if (!on(i, j)) continue
      const p00 = i * (ROWS + 1) + j
      const p01 = p00 + 1
      const p10 = p00 + ROWS + 1
      const p11 = p10 + 1
      if (loose > 0) {
        // a loose tile: pushed out from the focus, turned a little about its own centre
        const cx = (PX[p00] + PX[p11]) / 2
        const cy = (PY[p00] + PY[p11]) / 2
        const ox = (cx - FX0) * 0.55 * loose
        const oy = (cy - FY0) * 0.75 * loose
        const a = ((i + j) % 2 ? 1 : -1) * 0.35 * loose
        const ca = Math.cos(a)
        const sa = Math.sin(a)
        const P = (k: number, first: boolean) => {
          const dx = PX[k] - cx
          const dy = PY[k] - cy
          const x = cx + ox + dx * ca - dy * sa
          const y = cy + oy + dx * sa + dy * ca
          if (first) g.moveTo(x, y)
          else g.lineTo(x, y)
        }
        P(p00, true)
        P(p10, false)
        P(p11, false)
        P(p01, false)
        g.closePath()
        continue
      }
      if (!on(i, j - 1)) seg(g, p00, p10)
      if (!on(i, j + 1)) seg(g, p01, p11)
      if (!on(i - 1, j)) seg(g, p00, p01)
      if (!on(i + 1, j)) seg(g, p10, p11)
    }
  }
  g.strokeStyle = FX_PAL.wall
  g.lineWidth = 0.8
  g.lineCap = 'square'
  g.lineJoin = 'miter'
  g.stroke()
}

// ---------------------------------------------------------------- rays

/** where the guide's three rays meet on the wall */
const RAY_X = 263.84
const RAY_Y = 67.54
/** their starts, beside the right ear dot: 15.6 to its right, 8.1 apart */
const RAY_DX = 15.57
const RAY_DY = [-7.77, 0.33, 8.43]
/** the stub left at the wall in quiet moments (device: ~6 of ~45 px) */
export const RAY_STUB = 0.13

/** the three red rays from beside the right ear dot (earX, earY) to the wall; len = 1 full, RAY_STUB pulled in */
export function rays(g: CanvasRenderingContext2D, earX: number, earY: number, len: number): void {
  g.beginPath()
  for (const dy of RAY_DY) {
    const sx = earX + RAY_DX
    const sy = earY + dy
    g.moveTo(RAY_X + (sx - RAY_X) * len, RAY_Y + (sy - RAY_Y) * len)
    g.lineTo(RAY_X, RAY_Y)
  }
  g.strokeStyle = FX_PAL.deepRed
  g.lineWidth = 0.62
  g.lineCap = 'butt'
  g.stroke()
}
