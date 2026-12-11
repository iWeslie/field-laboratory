// cwo motion, as measured on device footage (docs/research/anim-effects.md §1.2, research/anim-official.md §4):
// - outline: steady pale colour at rest; while the wet signal sounds it takes random hues held 1–4 frames (a few
//   held longer), often with a hue gradient along the body and brightness 20–100 %; mild settings only tint it.
//   back to the rest colour the moment the wet signal is silent.
// - rotor: the shifter's oscillator phase, sampled per device frame (30 hz) → random-looking at audible shifts.
// - rumen dashes: positions fixed; while processing each one tumbles in place (holds 0.1–0.6 s, then jumps to a
//   new angle, now and then a short 270–500 °/s spin over 3–4 frames). while an encoder turns they re-scatter
//   every frame. frozen otherwise.
// - throat arrow: an input transient → a faint pre-glow, ~0.5 s later it switches on in one frame, holds 0.5–0.9 s,
//   fades over ~0.1 s.
import { RUMEN_DASHES } from './cow'

const FRAME = 1 / 30
const N = RUMEN_DASHES.length
const rnd = Math.random

export interface CwoMotion {
  // outline
  hueUntil: number
  hue: number
  spread: number
  sat: number
  val: number
  /** true while the outline shows a processing colour */
  tinted: boolean
  /** bumps whenever the outline colour changes (gradient cache key) */
  hueGen: number
  // rotor
  rot: number
  rotClock: number
  phase: number
  // rumen
  ang: Float32Array
  holdUntil: Float32Array
  spinRate: Float32Array
  spinUntil: Float32Array
  scatterClock: number
  // arrow
  arrowState: 0 | 1 | 2 | 3
  arrowT: number
  arrowHold: number
  slowIn: number
  arrowK: number
  dashOffset: number
  dashClock: number
}

export function newMotion(): CwoMotion {
  return {
    hueUntil: 0,
    hue: 196,
    spread: 0,
    sat: 0,
    val: 0,
    tinted: false,
    hueGen: 0,
    rot: 0,
    rotClock: 0,
    phase: 0,
    ang: new Float32Array(N),
    holdUntil: new Float32Array(N),
    spinRate: new Float32Array(N),
    spinUntil: new Float32Array(N),
    scatterClock: 0,
    arrowState: 0,
    arrowT: 0,
    arrowHold: 0.7,
    slowIn: 0,
    arrowK: 0,
    dashOffset: 0,
    dashClock: 0,
  }
}

/** how strongly the outline reacts: needs feedback, some sideband and some delay (the footage: idle-coloured at
 *  delay 00 or feedback/sideband low; mild drift at feedback 15; the full rainbow at delay 25, feedback 50,
 *  sideband full) */
export function tintStrength(feedback: number, sideband: number, delay = 1): number {
  const f = Math.min(1, Math.max(0, (feedback - 0.08) / 0.34))
  const b = Math.min(1, Math.max(0, sideband / 0.2))
  const d = Math.min(1, Math.max(0, delay / 0.06))
  return f * b * d
}

/** the hues the stream footage lands on, per 30° bin from red (hue histogram of 650 processing frames): mostly
 *  blue, red, cyan and green, seldom yellow or magenta */
const HUE_BINS = [109, 10, 8, 21, 54, 23, 60, 134, 35, 5, 8, 15]
const HUE_SUM = HUE_BINS.reduce((a, b) => a + b, 0)
function footageHue(): number {
  let u = rnd() * HUE_SUM
  for (let i = 0; i < HUE_BINS.length; i++) {
    u -= HUE_BINS[i]
    if (u <= 0) return i * 30 + rnd() * 30
  }
  return 210
}

/** advance the outline colour. wet = processing (wet signal audible) */
export function stepOutline(m: CwoMotion, t: number, wet: boolean, strength: number): void {
  if (!wet || strength < 0.02) {
    if (m.tinted) {
      m.tinted = false
      m.hueGen++
    }
    m.hueUntil = 0
    return
  }
  if (m.tinted && t < m.hueUntil) return
  const s = strength
  // strong: any hue the footage shows; mild: tints drifting around the rest cyan
  m.hue = rnd() < s ? footageHue() : 196 + (rnd() - 0.5) * 140 * Math.max(0.35, s)
  // a gradient along the body: usually small (median ≈ 11–20°), now and then ~90°
  const sp = rnd()
  m.spread = (rnd() < 0.5 ? -1 : 1) * 90 * s * sp * sp
  m.sat = (0.25 + 0.55 * s) * (0.8 + 0.2 * rnd())
  // about a quarter of the frames show the line nearly off
  const off = rnd() < 0.27 * s
  m.val = off ? 0.12 + 0.18 * rnd() : 1 - s * 0.55 * rnd()
  let hold: number
  if (s > 0.5) {
    // median 2 frames, mean ≈ 4 frames (0.136 s)
    hold = rnd() < 0.85 ? (1 + Math.floor(-Math.log(1 - rnd() * 0.999) * 2)) * FRAME : 0.2 + 0.4 * rnd()
  } else {
    // mild: a slow drift of tints over seconds
    hold = 0.15 + 0.35 * rnd() + (0.5 - s) * 1.2 * rnd()
  }
  m.hueUntil = t + Math.min(0.6, hold)
  m.tinted = true
  m.hueGen++
}

/** rotor angle: the shifter's oscillator phase (0..1 turns, from the dsp or integrated here), sampled once per
 *  device frame (30 hz). past a quarter turn per frame the samples alias into a new random arrangement every
 *  frame, which is what the footage shows at any audible shift; just above freq 0 it visibly turns (1–2.5 rev/s). */
export function stepRotor(m: CwoMotion, dt: number, wet: boolean, phase: number | null, hz: number, dir: number): void {
  if (!wet || hz <= 0.001) return
  if (phase === null) m.phase = (m.phase + hz * dt * dir) % 1
  m.rotClock += dt
  if (m.rotClock < FRAME) return
  m.rotClock %= FRAME
  if (hz * FRAME > 0.25) m.rot = rnd() * Math.PI * 2
  else m.rot = (phase === null ? m.phase : phase * dir) * Math.PI * 2
}

/** rumen dashes: tumble while processing, re-scatter every device frame while an encoder turns */
export function stepRumen(m: CwoMotion, t: number, dt: number, wet: boolean, turning: boolean, delay = 1): void {
  if (turning) {
    m.scatterClock += dt
    if (m.scatterClock >= FRAME) {
      m.scatterClock %= FRAME
      for (let i = 0; i < N; i++) {
        m.ang[i] = (rnd() - 0.5) * Math.PI
        m.holdUntil[i] = t + 0.1 + 0.5 * rnd()
        m.spinUntil[i] = 0
      }
    }
    return
  }
  // with delay 00 the angles hold even while processing
  if (!wet || delay < 0.005) return
  for (let i = 0; i < N; i++) {
    if (t < m.spinUntil[i]) {
      m.ang[i] += m.spinRate[i] * dt
      continue
    }
    if (m.holdUntil[i] === 0) m.holdUntil[i] = t + 0.1 + 0.5 * rnd()
    if (t < m.holdUntil[i]) continue
    if (rnd() < 0.2) {
      // a short smooth spin over 3–4 frames
      m.spinRate[i] = (270 + 230 * rnd()) * (Math.PI / 180) * (rnd() < 0.5 ? -1 : 1)
      m.spinUntil[i] = t + (3 + Math.floor(rnd() * 2)) * FRAME
      m.holdUntil[i] = m.spinUntil[i] + 0.1 + 0.5 * rnd()
    } else {
      m.ang[i] = (rnd() - 0.5) * Math.PI
      m.holdUntil[i] = t + 0.1 + 0.5 * rnd()
    }
  }
}

/** throat arrow: off → pre-glow (0.5 s) → on (0.5–0.9 s) → fade (0.1 s). input = input level 0..1 */
export function stepArrow(m: CwoMotion, dt: number, input: number, turning: boolean): void {
  const transient = input > 0.012 && input > m.slowIn * 1.7 + 0.006
  m.slowIn += (input - m.slowIn) * (1 - Math.exp(-dt / 0.35))
  m.arrowT += dt
  switch (m.arrowState) {
    case 0:
      m.arrowK = 0
      if (transient) {
        m.arrowState = 1
        m.arrowT = 0
      }
      break
    case 1:
      m.arrowK = 0.12
      if (m.arrowT >= 0.5) {
        m.arrowState = 2
        m.arrowT = 0
        m.arrowHold = 0.5 + 0.4 * rnd()
      }
      break
    case 2:
      m.arrowK = 1
      if (m.arrowT >= m.arrowHold) {
        m.arrowState = 3
        m.arrowT = 0
      }
      break
    default:
      // 83 → 41 → 36 → rest over ~3 frames
      m.arrowK = m.arrowT < FRAME ? 0.12 : m.arrowT < 2 * FRAME ? 0.05 : 0
      if (m.arrowT >= 0.1) {
        m.arrowState = 0
        m.arrowT = 0
      }
  }
  // the dash pattern flows toward the stomach only while an encoder turns, one step per device frame
  if (turning) {
    m.dashClock += dt
    while (m.dashClock >= FRAME) {
      m.dashClock -= FRAME
      m.dashOffset -= 0.3
    }
  }
}

/** hsv (h degrees, s, v 0..1) → #rrggbb */
export function hsv(h: number, s: number, v: number): string {
  const hh = (((h % 360) + 360) % 360) / 60
  const i = Math.floor(hh)
  const f = hh - i
  const p = v * (1 - s)
  const q = v * (1 - s * f)
  const u = v * (1 - s * (1 - f))
  const [r, g, b] =
    i === 0
      ? [v, u, p]
      : i === 1
        ? [q, v, p]
        : i === 2
          ? [p, v, u]
          : i === 3
            ? [p, q, v]
            : i === 4
              ? [u, p, v]
              : [v, p, q]
  const c = (x: number) =>
    Math.round(x * 255)
      .toString(16)
      .padStart(2, '0')
  return `#${c(r)}${c(g)}${c(b)}`
}
