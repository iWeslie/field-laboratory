// fazer scene, the live layer: the salmon readout and its tag, the panel's alien readouts, the squiggle after the
// ring, the saucer's hover and tractor beam, and the unlock intro (glitch text, saucer fly-by, decode, wipe).
// timings measured frame by frame in K (docs/research/anim-effects.md §10).
import { clamp01, fxDigits, TAU, two } from '../../ui'
import { fazerRateHz } from './dsp'
import { BEAM, FZ, PANEL, pen, saucer, SAUCER, type StaticCache } from './parts'

export interface FazerMem {
  layer?: StaticCache
  /** squiggle phase (cycles) when no live probe */
  ph: number
  /** readouts as shown + the previous one (for the field's one-frame ghost) and when it changed */
  shown: string[]
  prev: string[]
  changedAt: number[]
  /** tractor beam: when it last dropped (speed crossing into the top) */
  beamAt: number
  lastSpeed: number
}

export function newMem(params: readonly number[]): FazerMem {
  return {
    ph: 0,
    shown: [
      String(Math.round(clamp01(params[0]) * 99)),
      two(params[1]),
      two(params[2]),
      two(params[0]),
      two(params[3]),
    ],
    prev: ['', '', '', '', ''],
    changedAt: [-1e9, -1e9, -1e9, -1e9, -1e9],
    beamAt: -1e9,
    lastSpeed: params[2],
  }
}

/** the old digits stay one camera frame */
const GHOST = 1 / 30

/** track a readout; returns the previous text while it should still ghost */
function track(m: FazerMem, i: number, s: string, t: number): string {
  if (s !== m.shown[i]) {
    m.prev[i] = m.shown[i]
    m.shown[i] = s
    m.changedAt[i] = t
  }
  return t - m.changedAt[i] < GHOST ? m.prev[i] : ''
}

// ---------------------------------------------------------------- top-left readout

/** the frequency as a bare number ("38", "3"), salmon, with its two-glyph tag */
export function readout(g: CanvasRenderingContext2D, m: FazerMem, freq: number, t: number): void {
  const s = String(Math.round(clamp01(freq) * 99))
  const old = track(m, 0, s, t)
  if (old) {
    g.save()
    g.globalAlpha *= 0.35
    fxDigits(g, old, 23, 34.6, 9.2, FZ.salmon, 'left', 1.7)
    g.restore()
  }
  fxDigits(g, s, 23, 34.6, 9.2, FZ.salmon, 'left', 1.7)
  // the tag: an L with a slash in it, then a P
  pen(g, FZ.salmon, 1.7)
  g.beginPath()
  g.moveTo(45.6, 34.9)
  g.lineTo(45.6, 43.5)
  g.lineTo(51.4, 43.5)
  g.moveTo(51.3, 35.1)
  g.lineTo(48.7, 40.3)
  g.moveTo(53.9, 43.5)
  g.lineTo(53.9, 34.9)
  g.lineTo(58.4, 34.9)
  g.quadraticCurveTo(61, 34.9, 61, 37.5)
  g.quadraticCurveTo(61, 40.1, 58.4, 40.1)
  g.lineTo(53.9, 40.1)
  g.stroke()
}

// ---------------------------------------------------------------- the panel's alien readouts

// ten invented glyphs, blobby pairs at the panel's size (2.2 × 3.2 cells): strokes as point lists,
// 'o' = ring, '*' = blob, ':' = two dots
type Glyph = (number[] | 'o' | '*' | ':')[]
const ALIEN: Glyph[] = [
  ['o'],
  [[0.5, 0, 0.5, 1]],
  [[0.3, 0, 0.3, 1, 1, 1]],
  ['*'],
  [':'],
  [
    [0.2, 0, 0.2, 1],
    [0.9, 0.5, 0.9, 0.5],
  ],
  [[0, 0, 1, 0, 1, 1, 0, 1, 0, 0]],
  [
    [0, 0, 1, 0],
    [0.2, 0, 0.2, 1],
  ],
  [
    [0, 0.5, 1, 0.5],
    [0, 0.2, 0, 0.8],
    [1, 0.2, 1, 0.8],
  ],
  [[0.8, 0, 0.8, 1, 0.1, 1, 0.1, 0.7]],
]

function glyphs(g: CanvasRenderingContext2D, s: string, cx: number, cy: number, color: string, joined = false): void {
  const w = 2.2
  const h = 3.2
  const gap = 2.6
  const total = s.length * w + (s.length - 1) * gap
  let x = cx - total / 2
  pen(g, color, 1.3)
  g.fillStyle = color
  if (joined) {
    g.beginPath()
    g.moveTo(x + w, cy)
    g.lineTo(x + total - w, cy)
    g.stroke()
  }
  for (const ch of s) {
    const gl = ALIEN[ch.charCodeAt(0) - 48] ?? ALIEN[0]
    const y = cy - h / 2
    for (const part of gl) {
      g.beginPath()
      if (part === 'o') {
        g.ellipse(x + w / 2, cy, w / 2, h / 2 - 0.2, 0, 0, TAU)
        g.stroke()
      } else if (part === '*') {
        g.ellipse(x + w / 2, cy, w / 2 + 0.35, h / 2 + 0.1, 0, 0, TAU)
        g.fill()
      } else if (part === ':') {
        g.arc(x + w / 2, y + 0.55, 0.8, 0, TAU)
        g.arc(x + w / 2, y + h - 0.55, 0.8, 0, TAU)
        g.fill()
      } else {
        for (let i = 0; i < part.length; i += 2) {
          const px = x + part[i] * w
          const py = y + part[i + 1] * h
          if (i === 0) g.moveTo(px, py)
          else g.lineTo(px, py)
        }
        g.stroke()
      }
    }
    x += w + gap
  }
}

/** depth on top in orange; feedback, speed and frequency across the row */
export function panelReadouts(g: CanvasRenderingContext2D, m: FazerMem, p: readonly number[], t: number): void {
  const rows: [number, number, number, string][] = [
    [1, PANEL.row[0][0], PANEL.row[0][1], FZ.glyphCyan],
    [2, PANEL.row[1][0], PANEL.row[1][1], FZ.glyphPurple],
    [0, PANEL.row[2][0], PANEL.row[2][1], FZ.glyphGreen],
    [3, PANEL.top[0], PANEL.top[1], FZ.glyphOrange],
  ]
  rows.forEach(([pi, x, y, col], k) => {
    const s = two(p[pi])
    const old = track(m, k + 1, s, t)
    if (old) {
      g.save()
      g.globalAlpha *= 0.35
      glyphs(g, old, x, y, col, pi === 0)
      g.restore()
    }
    glyphs(g, s, x, y, col, pi === 0)
  })
}

// ---------------------------------------------------------------- the squiggle

/** periods across the span for the gray encoder: 1.5 at rest, a dense hatched bar at the top (filmed) */
export const squigglePeriods = (speed: number): number => 1.55 * (1 + 0.25 * Math.pow(fazerRateHz(speed), 1.75))
/** how fast the squiggle runs right, cycles/s: all but still at rest (≤ 1 px a frame at 2:24), ~190 units/s by the
 *  time it shows two periods (2:40.4); above that it is a blur of hatching like the footage's bar */
export const squiggleRate = (speed: number): number => 6 * Math.pow(fazerRateHz(speed), 1.4)

export function squiggle(g: CanvasRenderingContext2D, speed: number, phase: number): void {
  const span = BEAM.sqX1 - BEAM.sqX0
  const n = squigglePeriods(speed)
  const lambda = (span + 1.7) / n
  const amp = 3.25
  const steps = Math.ceil(n * 12) + 24
  pen(g, FZ.pale, 1.5)
  g.beginPath()
  for (let i = 0; i <= steps; i++) {
    const x = BEAM.sqX0 + (span * i) / steps
    const y = BEAM.sqY - amp * Math.cos(TAU * ((x - (BEAM.ringX + 1.9)) / lambda - phase))
    if (i === 0) g.moveTo(x, y)
    else g.lineTo(x, y)
  }
  g.stroke()
}

// ---------------------------------------------------------------- the saucer: hover + tractor beam

/** hover: one slow sway down-right and back (filmed 1.5 s period, ~±6 units at the default depth) */
export const HOVER_PERIOD = 1.5
export function hover(t: number, depth: number): [number, number] {
  const a = 3 + 5 * clamp01(depth)
  const dy = a * Math.sin((TAU * t) / HOVER_PERIOD)
  return [SAUCER.x + 0.55 * dy, SAUCER.y + dy]
}

/** the beam drops when the speed is turned into the top (the squiggle goes solid), stays ~2.5 s, then draws up */
const BEAM_IN = 0.25
const BEAM_HOLD = 2.6
const BEAM_OUT = 0.8
const BEAM_LEN = 20.5

export function tractor(
  g: CanvasRenderingContext2D,
  m: FazerMem,
  speed: number,
  t: number,
  x: number,
  y: number,
): void {
  if (speed > 0.9 && m.lastSpeed <= 0.9) m.beamAt = t
  m.lastSpeed = speed
  const age = t - m.beamAt
  if (age < 0 || age > BEAM_HOLD + BEAM_OUT) return
  const k = age < BEAM_IN ? age / BEAM_IN : age < BEAM_HOLD ? 1 : 1 - (age - BEAM_HOLD) / BEAM_OUT
  const top = y + SAUCER.under + 0.6
  pen(g, FZ.beam, 1.5)
  g.beginPath()
  g.moveTo(x, top)
  g.lineTo(x, top + BEAM_LEN * clamp01(k))
  g.stroke()
}

export { saucer }
