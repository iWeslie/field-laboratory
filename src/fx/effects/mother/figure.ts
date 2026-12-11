// line figures for mother's room: the mother (bell-shaped bob with a straight fringe, long neck, sloping shoulders,
// arms hanging clear of the waist) and the child, the listener. our own drawing, proportioned after the 1.7 guide's
// screen. units: height = 1 from the top of the head to the feet, x from the centre line (right half, mirrored).
// strokes are smoothed through midpoints; a repeated point makes a sharp corner.

type Pt = readonly [number, number]
type Stroke = readonly Pt[]

// ---- mother ----
const M_HAIR: Stroke = [
  [0, 0.0048],
  [0.027, 0.0098],
  [0.043, 0.025],
  [0.05, 0.047],
  [0.056, 0.074],
  [0.061, 0.101],
  [0.0675, 0.13],
  [0.0675, 0.13],
  [0.051, 0.134],
  [0.034, 0.136],
  [0.019, 0.132],
]
const M_FACE: Stroke = [
  [0, 0.05],
  [0.028, 0.05],
  [0.035, 0.052],
  [0.035, 0.06],
  [0.035, 0.077],
  [0.031, 0.098],
  [0.022, 0.121],
  [0.011, 0.134],
  [0, 0.137],
]
const M_SHOULDER: Stroke = [
  [0.021, 0.134],
  [0.023, 0.15],
  [0.028, 0.164],
  [0.043, 0.176],
  [0.063, 0.19],
  [0.086, 0.203],
  [0.1, 0.216],
  [0.108, 0.236],
  [0.109, 0.262],
  [0.108, 0.29],
  [0.112, 0.33],
  [0.117, 0.362],
  [0.117, 0.393],
]
// outer arm from the elbow, the wrist, the fingers' outer edge down to their tips, back up the inner edge into the
// thumb (the guide draws the hand as one outline that ends where the inner forearm line comes down)
const M_FOREARM: Stroke = [
  [0.119, 0.4],
  [0.1225, 0.437],
  [0.1205, 0.475],
  [0.1136, 0.5],
  [0.1086, 0.5168],
  [0.1094, 0.5251],
  [0.1136, 0.5417],
  [0.1136, 0.5583],
  [0.1103, 0.575],
  [0.1061, 0.5882],
  [0.1025, 0.5974],
  [0.0953, 0.5962],
  [0.0961, 0.5898],
  [0.0987, 0.5782],
  [0.1011, 0.5666],
  [0.1008, 0.5591],
  [0.097, 0.5558],
  [0.0945, 0.5583],
  [0.092, 0.563],
  [0.0879, 0.5655],
]
const M_ELBOW: Stroke = [
  [0.108, 0.395],
  [0.118, 0.4],
]
const M_INNER: Stroke = [
  [0.0745, 0.274],
  [0.0716, 0.305],
  [0.07, 0.323],
  [0.0745, 0.353],
  [0.086, 0.389],
  [0.0907, 0.41],
  [0.092, 0.437],
  [0.0948, 0.473],
  [0.0961, 0.5002],
  [0.0978, 0.5101],
  [0.0987, 0.5185],
  [0.092, 0.5301],
  [0.087, 0.5434],
  [0.0859, 0.555],
  [0.0879, 0.5655],
]
const M_BODY: Stroke = [
  [0.07, 0.323],
  [0.062, 0.36],
  [0.055, 0.389],
  [0.058, 0.4],
  [0.066, 0.413],
  [0.0716, 0.437],
  [0.077, 0.479],
  [0.0797, 0.51],
  [0.0802, 0.55],
  [0.0765, 0.58],
  [0.0729, 0.603],
  [0.0698, 0.64],
  [0.069, 0.68],
  [0.067, 0.73],
  [0.066, 0.79],
  [0.056, 0.87],
  [0.046, 0.935],
  [0.05, 0.962],
  [0.056, 0.98],
  [0.056, 0.98],
  [0.008, 0.981],
]
const M_GAP: Stroke = [
  [0, 0.522],
  [0, 0.972],
]

// ---- child: egg head, short neck, sloping shoulders, arms hanging close with the hands at mid-thigh, a chest tick,
// a hip tick, straight legs on a flat foot line (the guide's child, measured: head top 65.1, feet 110, centre 101.05)
const C_ARM: Stroke = [
  [0.0325, 0.198],
  [0.0406, 0.232],
  [0.089, 0.257],
  [0.121, 0.283],
  [0.133, 0.323],
  [0.1396, 0.414],
  [0.1457, 0.515],
  [0.1497, 0.545],
  [0.1537, 0.572],
  [0.1457, 0.592],
  [0.1295, 0.592],
  [0.1174, 0.566],
  [0.1174, 0.535],
  [0.0992, 0.499],
  [0.0992, 0.444],
  [0.1032, 0.414],
  [0.083, 0.39],
  [0.0931, 0.325],
]
const C_CHEST: Stroke = [
  [0.0931, 0.325],
  [0.0889, 0.36],
]
const C_CHEST2: Stroke = [
  [0.0889, 0.358],
  [0.0487, 0.349],
]
const C_BODY: Stroke = [
  [0.1053, 0.535],
  [0.1093, 0.616],
  [0.0952, 0.697],
  [0.0891, 0.737],
  [0.0952, 0.838],
  [0.0891, 0.919],
  [0.083, 0.96],
  [0.0891, 0.996],
  [0.0891, 0.996],
  [0.093, 1],
  [0.093, 1],
  [0.0123, 1],
  [0.0123, 1],
  [0.0184, 0.899],
  [0.0224, 0.818],
  [0.0083, 0.758],
  [0, 0.737],
]
const C_HIP: Stroke = [
  [0.0525, 0.672],
  [0.0525, 0.707],
]

/** the guide's screen is 2.067:1; mapped onto our 2:1 frame its drawings come out 3.3 % taller than wide, so the
 *  figures (measured in square units) are drawn with this vertical stretch, like every other line on the screen */
const ASPECT = 10.98 / 10.625

/** smooth stroke through the points (quadratic through midpoints) */
function smooth(g: CanvasRenderingContext2D, pts: Stroke, cx: number, top: number, h: number, sx: number): void {
  const n = pts.length
  const X = (i: number) => cx + pts[i][0] * h * sx
  const Y = (i: number) => top + pts[i][1] * h * ASPECT
  g.moveTo(X(0), Y(0))
  if (n === 2) {
    g.lineTo(X(1), Y(1))
    return
  }
  for (let i = 1; i < n - 1; i++) g.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2)
  g.lineTo(X(n - 1), Y(n - 1))
}

function both(g: CanvasRenderingContext2D, s: Stroke, cx: number, top: number, h: number): void {
  smooth(g, s, cx, top, h, 1)
  smooth(g, s, cx, top, h, -1)
}

function begin(g: CanvasRenderingContext2D, color: string, lw: number): void {
  g.strokeStyle = color
  g.lineWidth = lw
  g.lineCap = 'butt'
  g.lineJoin = 'round'
  g.beginPath()
}

/** the mother, centred on cx, head top at `top`, `h` tall (may run off the bottom of the screen) */
export function drawMotherFigure(
  g: CanvasRenderingContext2D,
  cx: number,
  top: number,
  h: number,
  color: string,
  lw: number,
): void {
  g.save()
  begin(g, color, lw)
  for (const s of [M_HAIR, M_FACE, M_SHOULDER, M_FOREARM, M_ELBOW, M_INNER, M_BODY]) both(g, s, cx, top, h)
  smooth(g, M_GAP, cx, top, h, 1)
  g.stroke()
  g.restore()
}

/** the child (the listener), standing far back: head top at `top`, feet at top + h */
export function drawChildFigure(
  g: CanvasRenderingContext2D,
  cx: number,
  top: number,
  h: number,
  color: string,
  lw: number,
): void {
  g.save()
  begin(g, color, lw)
  // egg head: fuller at the crown, 0.081 h half-wide, chin at 0.212 h
  const hw = 0.081 * h
  const ht = top
  const hb = top + 0.212 * h * ASPECT
  g.moveTo(cx, ht)
  g.bezierCurveTo(cx + hw * 1.33, ht, cx + hw * 1.08, hb - 0.03 * h * ASPECT, cx, hb)
  g.bezierCurveTo(cx - hw * 1.08, hb - 0.03 * h * ASPECT, cx - hw * 1.33, ht, cx, ht)
  for (const st of [C_ARM, C_CHEST, C_CHEST2, C_BODY, C_HIP]) both(g, st, cx, top, h)
  g.stroke()
  g.restore()
}

/** the child's crown: four small dots over its head (device, distance ≳ 75: loopop 12:44–12:58), relative to the head
 *  top centre in screen units */
const CROWN: readonly Pt[] = [
  [-4.4, -1.05],
  [-1.84, -3.07],
  [1.84, -3.07],
  [4.4, -1.05],
]

export function drawChildCrown(g: CanvasRenderingContext2D, cx: number, top: number, color: string): void {
  g.fillStyle = color
  g.beginPath()
  for (const [x, y] of CROWN) {
    g.moveTo(cx + x + 0.48, top + y)
    g.arc(cx + x, top + y, 0.48, 0, Math.PI * 2)
  }
  g.fill()
}

// distance → the mother. the device scales her about her ear line and never moves the red ear dots (son wu
// 11:06–11:10: dots within 1 px from 09 to 64 while she grows from a small full figure to one cut at the waist); at 92–99
// her head and shoulders fill the height with the dots at the sides of her face (loopop 12:44–12:58). the guide's
// picture is distance 48 (she is 210 tall, head top 16.5, dots at y 32.85), so up to 48 the dots stay at the guide's
// height, past 48 the ear line glides down to the device's 66 at 99 so her head stays whole.
/** [distance, height, ear-line y, dot half-spacing] */
const KEYS: readonly (readonly [number, number, number, number])[] = [
  [0, 68, 32.85, 20.28],
  [0.09, 73, 32.85, 20.28],
  [0.48, 210.9, 32.85, 20.28],
  [0.64, 255, 40.5, 20.9],
  [0.82, 360, 56, 21.8],
  [1, 470, 66, 22.5],
]
/** ear line as a fraction of her height below the head top (the guide: (32.85 − 16.5) / 210) */
const EAR = 0.0782

export interface MotherPlace {
  h: number
  top: number
  earY: number
  /** half the distance between the two red dots */
  dotDx: number
}

/** where the mother stands for a distance 0..1 (heights interpolate geometrically, the rest linearly) */
export function motherPlacement(d: number, out: MotherPlace): MotherPlace {
  const v = d < 0 ? 0 : d > 1 ? 1 : d
  let i = 1
  while (i < KEYS.length - 1 && v > KEYS[i][0]) i++
  const [d0, h0, e0, x0] = KEYS[i - 1]
  const [d1, h1, e1, x1] = KEYS[i]
  const k = Math.min(1, Math.max(0, (v - d0) / (d1 - d0)))
  const s = k * k * (3 - 2 * k)
  out.h = h0 * Math.pow(h1 / h0, k)
  out.earY = e0 + (e1 - e0) * s
  out.dotDx = x0 + (x1 - x0) * s
  out.top = out.earY - EAR * out.h * ASPECT
  return out
}
