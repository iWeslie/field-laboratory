// one coil spring seen from the side, as the 1.7 guide draws it (p.27): a prolate trochoid with tall narrow loops on
// top and broad arcs underneath, shorter first/last loops, little hooks into the leads. geometry measured from the
// guide's screen: loops 23 tall, coil radius 5.57, 17 loops with their tops from x 92.2 to 234.1, hook tips at 85 and
// 241.3. the device (son wu's spring video, docs/research/anim-effects.md §8) keeps the hook-to-hook span fixed and
// spreads fewer turns over it (at the fewest the loops open into cusped arcs), and scales every loop — height and
// coil radius together — by its amplitude: the mix, the decay along the coil, the passing sound.
import { SPRING_BUCKETS } from './dsp'

export const LEAD_L = 76.2 // anchor edges
export const LEAD_R = 251.2
const XA = 85 // hook tips: the span the turns are spread over
const XB = 241.3
const R = 11.5 // half height of a loop
const B = 5.57 // projected coil radius
const DROP = 4.8 // the end loops are this much shorter
const SAG = 2.4
const E = 0.38 // the wire runs this far (rad) past a quarter turn into the hooks
const MAXPTS = 640

export interface CoilPts {
  xy: Float32Array // x, y per point
  n: number
}

export const newCoil = (): CoilPts => ({ xy: new Float32Array(MAXPTS * 2), n: 0 })

const clamp = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t)
const sm = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

/**
 * build one coil centred on yc with `loops` loops. amp = loop amplitude along the coil (SPRING_BUCKETS samples from the
 * input anchor at the left to the far anchor; 0 = a straight wire, 1 = the guide's loops).
 */
export function buildCoil(c: CoilPts, yc: number, loops: number, amp: Float32Array): void {
  const N = Math.max(2, loops)
  const thS = -Math.PI / 2 - E
  const thL = Math.PI + 2 * Math.PI * (N - 1) // the last loop's top
  const thE = thL + 1.5 * Math.PI + E
  const span = thE - thS
  const cc = (XB - XA) / span // pitch / 2π
  const x0 = XA - cc * thS
  // ~20 points per loop, drawn as quadratics through midpoints, capped
  const steps = Math.min(MAXPTS - 1, Math.max(160, Math.round(N * 20 + 30)))
  const xy = c.xy
  const h = Math.PI / 2
  const last1 = thL - 3 * h
  for (let i = 0; i <= steps; i++) {
    const th = thS + (span * i) / steps
    const u = i / steps
    const ej = u * (SPRING_BUCKETS - 1)
    const j0 = Math.floor(ej)
    const a0 = amp[j0]
    const a = a0 + (amp[Math.min(SPRING_BUCKETS - 1, j0 + 1)] - a0) * (ej - j0)
    // narrow hooks at both ends (b → 0: the wire drops straight out of the hook's tip), shorter end loops
    const edge = Math.max(1 - sm((th - thS) / (Math.PI + 0.3)), 1 - sm((thE - th) / (Math.PI + 0.3)))
    const b = B * (1 - edge) * a
    const first = sm(th / h) * (1 - sm((th - 3 * h) / Math.PI))
    const last = sm((th - last1) / Math.PI) * (1 - sm((th - (thL + h)) / h))
    const drop = DROP * Math.max(first, last)
    const cs = Math.cos(th)
    const sn = Math.sin(th)
    // the guide's wire leaves the first hook and climbs into the last one on a slant, not straight down/up
    const lean =
      1.8 * Math.sin(Math.PI * clamp((th - thS) / (h - thS))) -
      3.2 * Math.pow(Math.sin(Math.PI * clamp((thE - th) / (thE - thL - h))), 1.6)
    xy[i * 2] = x0 + cc * th + b * sn + lean * a
    // the guide's loops sit a little low between their top and the crossing (a coil seen from slightly above)
    xy[i * 2 + 1] = yc + a * (R * cs + SAG * sn * sn + ((1 - cs) / 2) * drop)
  }
  c.n = steps + 1
}

/** the whole wire: lead, hook, coil, hook, lead (appends to the current path) */
export function traceCoil(g: CanvasRenderingContext2D, c: CoilPts, yc: number): void {
  const xy = c.xy
  const n = c.n
  // the hooks: the lead bends up into a little tip and the wire drops straight down from it
  const hy0 = xy[1] - yc
  g.moveTo(LEAD_L, yc)
  g.lineTo(xy[0] - 2.9, yc)
  g.bezierCurveTo(xy[0] - 1.1, yc, xy[0] - 0.2, xy[1] - 0.41 * hy0, xy[0], xy[1])
  for (let i = 1; i < n - 1; i++) {
    const x = xy[i * 2]
    const y = xy[i * 2 + 1]
    g.quadraticCurveTo(x, y, (x + xy[i * 2 + 2]) / 2, (y + xy[i * 2 + 3]) / 2)
  }
  const k = (n - 1) * 2
  const hy1 = xy[k + 1] - yc
  g.lineTo(xy[k], xy[k + 1])
  g.bezierCurveTo(xy[k] + 0.2, xy[k + 1] - 0.41 * hy1, xy[k] + 1.1, yc, xy[k] + 2.9, yc)
  g.lineTo(LEAD_R, yc)
}
