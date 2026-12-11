// delay screen: the guide's rings (p. 24), redrawn 1:1 as our own vectors and animated the way the device does it
// (docs/research/anim-effects.md §2, research/fx-a.md §2.2).
//
// the picture: a slate panel holding a family of rings drawn in the background black, the range ring in blue and a
// fixed orange dot. big rings share a tangent point at the lower right, rings smaller than the knee are concentric
// around the dot. on the device:
// - range moves the blue ring (and how far the family leans to the lower right: 1000 ms is concentric on the panel)
// - feedback sets how many rings pack around the dot, speed how tightly they pack
// - everything jumps per encoder detent, in one frame. with settings still and only sound, the rings are static
// - echoes: with feedback up, dark rings alternate with faint light-blue "ghost" rings, the light born at the dot on
//   each repeat and running outward (period = the delay time)
// - doppler: while the clock (speed) glides, the family slides sideways off the dot, then settles back
//
// coordinates are the guide's own units (its screen is 320 × 154.69); drawDelay stretches y by SY onto our canvas.
import type { FxDef, FxScreenState } from '../../types'
import { drawText } from '../../../device/screens/type'
import { FX_GRID, FX_LABEL_SIZE, FX_PAL, TAU, clamp01, fxCorners, fxLabel, mix } from '../../ui'
import { RANGES_MS, clockRate, rangeIndex } from './dsp'

type G = CanvasRenderingContext2D

/** guide units → canvas y */
const SY = 160 / 154.69

// ---- measured on the guide (stroke centrelines from 12 px/unit renders)
/** panel: a rounded square, slate */
const PANEL = { x: 98.08, y: 11.42, w: 132.09, h: 132.08, r: 4 }
/** centre of the outermost ring (= the panel's centre) and its radius */
const C0X = 164.4
const C0Y = 77.45
const RMAX = 63.45
/** the family leans this way (lower right, 38°) */
const DIRX = Math.cos((38 * Math.PI) / 180)
const DIRY = Math.sin((38 * Math.PI) / 180)
/** rings smaller than this are concentric around the dot; the dot sits RMAX − KNEE from the panel centre */
const KNEE = 37.8
/** step between the big tangent rings (63.45 → 51.98 → 40.50) */
const STEP = 11.475
const DOT_R = 3.25
const RING_W = 1.33
const BLUE_W = 1.25
/** blue ring radius per range (62.5 … 1000 ms). 250 ms is the guide's; the others follow the device's ladder */
const BLUE_R = [19.8, 38.3, 51.98, 58.1, 63.45]
/** how far the family leans per range (1000 ms: concentric on the panel centre) */
const LEAN = [1, 1, 1, 0.5, 0]
/** inner (dot) ring count by feedback: guide 48 → 2; device 00 → 1, 68 → 4, 80 → 5, 99 → 8 */
const FB_N: [number, number][] = [
  [0, 1],
  [0.27, 2],
  [0.48, 2],
  [0.68, 4],
  [0.8, 5],
  [0.99, 8],
]
/** ghost (echo) tint of a lit ring */
const GHOST = '#6d93b8'
const HIST = 160
const HIST_HZ = 60

interface DelayMem {
  /** wet envelope history (HIST_HZ), newest at head */
  env: Float32Array
  head: number
  clock: number
  slow: number
  logRate: number
  drift: number
  /** ring list (radius, cx, cy, inner-index from the dot) rebuilt on a change of key */
  key: string
  rings: Float32Array
  count: number
  blue: [number, number, number]
  dot: [number, number]
}

function mem(s: FxScreenState): DelayMem {
  const m = s.mem as unknown as DelayMem
  if (!m.env) {
    m.env = new Float32Array(HIST)
    m.head = 0
    m.clock = 0
    m.slow = 0
    m.logRate = Math.log2(clockRate(s.params[1]))
    m.drift = 0
    m.key = ''
    m.rings = new Float32Array(4 * 16)
    m.count = 0
    m.blue = [0, 0, 0]
    m.dot = [0, 0]
  }
  return m
}

function interp(tab: [number, number][], x: number): number {
  if (x <= tab[0][0]) return tab[0][1]
  for (let i = 1; i < tab.length; i++) {
    const [x1, y1] = tab[i]
    if (x <= x1) {
      const [x0, y0] = tab[i - 1]
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
    }
  }
  return tab[tab.length - 1][1]
}

/** centre offset along the lean for a ring of radius r */
const leanOff = (r: number, lean: number): number => (RMAX - Math.max(Math.min(r, RMAX), KNEE)) * lean

/** lay out the rings for the stepped readouts. rings[] = r, cx, cy, order (0 = innermost) */
function layout(m: DelayMem, ri: number, speed: number, fb: number): void {
  const lean = LEAN[ri]
  const rb = BLUE_R[ri]
  m.dot[0] = C0X + DIRX * leanOff(0, lean)
  m.dot[1] = C0Y + DIRY * leanOff(0, lean)
  m.blue[0] = rb
  m.blue[1] = C0X + DIRX * leanOff(rb, lean)
  m.blue[2] = C0Y + DIRY * leanOff(rb, lean)
  const radii: number[] = []
  // the big tangent rings, down to the knee
  for (let r = RMAX; r >= KNEE - 0.5; r -= STEP) radii.push(r)
  // the rings round the dot: inside the knee (or inside a small blue ring), packed by speed
  const rin = rb < KNEE ? rb - 1.2 : KNEE
  const n = Math.round(interp(FB_N, fb))
  const p = 1.35 * Math.pow(2, (speed - 0.4848) * 1.4)
  for (let j = 1; j <= n; j++) {
    const r = rin * Math.pow(1 - j / (n + 1), p)
    if (r < DOT_R + 1.4) break
    radii.push(r)
  }
  let c = 0
  for (const r of radii) {
    // the blue ring stands in for a black one of its size
    if (Math.abs(r - rb) < 3) continue
    if (c >= 16) break
    m.rings[c * 4] = r
    m.rings[c * 4 + 1] = C0X + DIRX * leanOff(r, lean)
    m.rings[c * 4 + 2] = C0Y + DIRY * leanOff(r, lean)
    c++
  }
  // order from the dot outward (for the echo wave)
  for (let k = 0; k < c; k++) m.rings[k * 4 + 3] = c - 1 - k
  m.count = c
}

function roundRect(g: G, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}

export function rangeLabel(p: number): string {
  const ms = RANGES_MS[rangeIndex(p)]
  return `${ms % 1 ? ms.toFixed(1) : ms}`
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const step99 = (v: number): number => Math.round(clamp01(v) * 99) / 99

export function drawDelay(def: FxDef, g: G, s: FxScreenState): void {
  const m = mem(s)
  const dt = Math.min(0.1, Math.max(0, s.dt))
  const pr = s.probe
  // the screen moves per encoder detent (00–99); range is a 5-way switch
  const ri = rangeIndex(s.params[0])
  const speed = step99(s.params[1])
  const fb = step99(s.params[2])

  fxCorners(g, def, s, { hide: [0] })
  // range: the navy label over the value in blue, both small and flush left at x 21 (the field prints ms, not 00–99)
  fxLabel(g, def.params[0].label, 21, FX_GRID.top + FX_GRID.labelCap, FX_PAL.blueDark, FX_LABEL_SIZE)
  const w = drawText(g, rangeLabel(s.params[0]), 21, 24.9, 7.3, FX_PAL.blue, { track: 0.375 })
  drawText(g, 'ms', 21 + w + 2.76, 24.9, 7.3, FX_PAL.blue, { track: 0.334 })

  // ---- echoes: the wet envelope's swings over its running level, kept as a short history so the light can run
  // outward ring by ring (one delay period from the dot to the rim)
  const periodS = Math.max(0.03, (num(pr?.delayMs) ?? RANGES_MS[ri] / (clockRate(speed) * 8)) / 1000)
  let wet: number
  if (pr) wet = num(pr.wet) ?? num(pr.out) ?? 0
  else {
    // no live instance (previews): a decaying echo train at the delay period while playing
    const ph = (s.t % periodS) / periodS
    wet = s.playing ? s.level * 0.25 * Math.pow(1 - ph, 6) : 0
  }
  m.slow += (wet - m.slow) * (1 - Math.exp(-dt / 1.2))
  const pulse = clamp01(((wet - m.slow) / (m.slow + 0.01)) * 1.5)
  m.clock += dt
  while (m.clock >= 1 / HIST_HZ) {
    m.clock -= 1 / HIST_HZ
    m.head = (m.head + 1) % HIST
    m.env[m.head] = pulse
  }
  const gate = clamp01((fb - 0.25) / 0.6)
  const histAt = (sec: number): number => m.env[(m.head - Math.min(HIST - 1, Math.round(sec * HIST_HZ)) + HIST) % HIST]

  // ---- doppler: the clock's glide (log rate per second) slides the family sideways off the dot
  let lr: number
  const target = Math.log2(clockRate(speed))
  const pRate = num(pr?.rate)
  if (pRate !== null && pRate > 0) lr = Math.log2(pRate)
  else lr = m.logRate + (target - m.logRate) * (1 - Math.exp(-dt / 0.02))
  const slope = dt > 0 ? (lr - m.logRate) / dt : 0
  m.logRate = lr
  const want = Math.max(-1, Math.min(1, slope * 0.3))
  m.drift += (want - m.drift) * (1 - Math.exp(-dt / (Math.abs(want) > Math.abs(m.drift) ? 0.08 : 0.4)))
  if (Math.abs(m.drift) < 0.01) m.drift = 0
  // slowing the clock leaves the older (bigger) wavefronts behind to the left; they stay inside the rim
  const slide = (r: number): number => m.drift * Math.max(0, Math.min((r - DOT_R) * 0.75, RMAX - r - 1.5))

  const key = `${ri}|${speed}|${fb}`
  if (key !== m.key) {
    m.key = key
    layout(m, ri, speed, fb)
  }

  g.save()
  g.scale(1, SY)
  g.fillStyle = FX_PAL.slate
  roundRect(g, PANEL.x, PANEL.y, PANEL.w, PANEL.h, PANEL.r)
  g.fill()
  g.clip()

  // black rings (an echo lights them a faint blue as it passes)
  const lag = periodS / Math.max(1, m.count)
  g.lineWidth = RING_W
  for (let k = 0; k < m.count; k++) {
    const r = m.rings[k * 4]
    const lit = gate > 0 ? histAt((m.rings[k * 4 + 3] + 0.5) * lag) * gate : 0
    g.strokeStyle = lit > 0.02 ? mix(FX_PAL.bg, GHOST, Math.min(0.6, lit * 0.75)) : FX_PAL.bg
    g.beginPath()
    g.arc(m.rings[k * 4 + 1] + slide(r), m.rings[k * 4 + 2], r, 0, TAU)
    g.stroke()
  }
  // the range ring
  const [rb, bx, by] = m.blue
  g.strokeStyle = FX_PAL.blue
  g.lineWidth = BLUE_W
  g.beginPath()
  g.arc(bx, by, rb, 0, TAU)
  g.stroke()
  // the source dot (fixed)
  g.fillStyle = FX_PAL.red
  g.beginPath()
  g.arc(m.dot[0], m.dot[1], DOT_R, 0, TAU)
  g.fill()
  g.restore()
}
