// envelope (T2): the synth adsr after the manual (navy attack / sustain / release, ochre decay, guide lines at
// each breakpoint), the drum envelope for the drum track. a cream rider dot runs the curve for each note.
import { clamp, scratch, type Frame, type ScreenMemory } from './draw'
import { ENC, K, dashed, dot, ring, seg } from './kit'
import { drawTuner } from './engines/amp'
import { drawPlayMode } from './presets'

type Ctx = CanvasRenderingContext2D

// geometry measured off the manual's envelope pages
const X0 = 38
const X1 = 281.3
const BASE = 138.7
const TOP = 28.7
/** the manual's darker line tones */
const NAVY = '#3d5978'
const OCHRE = '#7e5f3c'
const RIDERS = 8

interface Riders {
  key: Int8Array
  t0: Float64Array
  off: Float64Array
  n: number
}

/** curve points: start, peak, sustain start, release start, end (x, y pairs) */
const P = new Float32Array(10)

function riders(m: ScreenMemory): Riders {
  return scratch(m, 'env', () => ({
    key: new Int8Array(RIDERS).fill(-1),
    t0: new Float64Array(RIDERS),
    off: new Float64Array(RIDERS),
    n: 0,
  }))
}

/** spawn riders on new notes, mark releases */
function trackRiders(r: Riders, f: Frame): void {
  for (let j = 0; j < f.onsets; j++) {
    const slot = r.n++ % RIDERS
    r.key[slot] = f.onsetKeys[j]
    r.t0[slot] = f.now
    r.off[slot] = -1
  }
  for (let i = 0; i < RIDERS; i++) {
    if (r.key[i] < 0 || r.off[i] >= 0) continue
    if (f.s.keys[r.key[i]] === undefined) r.off[i] = f.now
  }
}

/** quadratic bezier coordinate */
const qb = (a: number, c: number, b: number, u: number): number =>
  (1 - u) * (1 - u) * a + 2 * (1 - u) * u * c + u * u * b

const hot = (f: Frame, i: number, dim: string): string => (f.pt[i] > 0.08 ? ENC[i] : dim)
const lw = (f: Frame, i: number): number => 1.05 + f.pt[i] * 0.7

export function drawEnvelope(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  // T2 on the amp is its tuner
  if (f.engine === 'amp') return drawTuner(ctx, f, m)
  if (
    f.s.focus === 0 ||
    f.engine === 'dbox' ||
    f.engine === 'drum sampler' ||
    (f.engine === 'dsynth' && f.s.mode === 'drum')
  )
    return drawDrumEnvelope(ctx, f, m)
  // hold shift: the play mode page [M p.22]
  if (f.s.buttons.shift && drawPlayMode(ctx, f)) return
  const a = f.pv[0]
  const d = f.pv[1]
  const s = f.pv[2]
  const rl = f.pv[3]
  let wa = 10 + a * 90
  let wd = 10 + d * 82
  let wr = 10 + rl * 78
  const room = X1 - X0
  const used = wa + wd + wr
  if (used > room - 40) {
    const k = (room - 40) / used
    wa *= k
    wd *= k
    wr *= k
  }
  const ys = BASE - clamp(s) * (BASE - TOP)
  P[0] = X0
  P[1] = BASE
  P[2] = X0 + wa
  P[3] = TOP
  P[4] = P[2] + wd
  P[5] = ys
  P[8] = X1
  P[9] = BASE
  P[6] = X1 - wr
  P[7] = ys

  // baseline + guide lines at each breakpoint
  seg(ctx, X0, BASE, X1, BASE, '#1a2634', 1)
  for (let k = 1; k < 4; k++) seg(ctx, P[k * 2], P[k * 2 + 1], P[k * 2], BASE, '#1a2027', 1)
  ctx.lineCap = 'round'
  // attack: convex rise
  ctx.strokeStyle = hot(f, 0, NAVY)
  ctx.lineWidth = lw(f, 0)
  ctx.beginPath()
  ctx.moveTo(P[0], P[1])
  ctx.quadraticCurveTo(P[0] + (P[2] - P[0]) * 0.1, P[3] + (P[1] - P[3]) * 0.12, P[2], P[3])
  ctx.stroke()
  // decay: concave fall to the sustain level
  ctx.strokeStyle = hot(f, 1, OCHRE)
  ctx.lineWidth = lw(f, 1)
  ctx.beginPath()
  ctx.moveTo(P[2], P[3])
  ctx.quadraticCurveTo(P[2], P[5], P[4], P[5])
  ctx.stroke()
  // sustain
  ctx.strokeStyle = hot(f, 2, NAVY)
  ctx.lineWidth = lw(f, 2)
  ctx.beginPath()
  ctx.moveTo(P[4], P[5])
  ctx.lineTo(P[6], P[7])
  ctx.stroke()
  // release
  ctx.strokeStyle = hot(f, 3, NAVY)
  ctx.lineWidth = lw(f, 3)
  ctx.beginPath()
  ctx.moveTo(P[6], P[7])
  ctx.quadraticCurveTo(P[6], P[9], P[8], P[9])
  ctx.stroke()
  ctx.lineCap = 'butt'
  dot(ctx, P[0], P[1], 3, NAVY)
  dot(ctx, P[2], P[3], 3, f.pt[0] > 0.08 ? K.blue : OCHRE)
  dot(ctx, P[4], P[5], 3, OCHRE)
  dot(ctx, P[6], P[7], 3, NAVY)
  dot(ctx, P[8], P[9], 3, NAVY)

  // riders: one per sounding voice
  const r = riders(m)
  trackRiders(r, f)
  const ta = 0.03 + a * a * 1.6
  const td = 0.05 + d * d * 1.8
  const tr = 0.06 + rl * rl * 2.4
  for (let i = 0; i < RIDERS; i++) {
    if (r.key[i] < 0) continue
    const age = (f.now - r.t0[i]) / 1000
    let x: number
    let y: number
    if (r.off[i] >= 0 && (f.now - r.off[i]) / 1000 >= 0) {
      const u = (f.now - r.off[i]) / 1000 / tr
      if (u >= 1) {
        r.key[i] = -1
        continue
      }
      x = qb(P[6], P[6], P[8], u)
      y = qb(P[7], P[9], P[9], u)
    } else if (age < ta) {
      const u = age / ta
      x = qb(P[0], P[0] + (P[2] - P[0]) * 0.1, P[2], u)
      y = qb(P[1], P[3] + (P[1] - P[3]) * 0.12, P[3], u)
    } else if (age < ta + td) {
      const u = (age - ta) / td
      x = qb(P[2], P[2], P[4], u)
      y = qb(P[3], P[5], P[5], u)
    } else {
      // hold: drift along the sustain toward the release point
      const u = 1 - Math.exp(-(age - ta - td) * 0.8)
      x = P[4] + (P[6] - P[4]) * u
      y = P[5]
    }
    ring(ctx, x, y, 5.5, 'rgba(211,212,198,0.25)', 1)
    dot(ctx, x, y, 2.4, K.cream)
  }
}

function drawDrumEnvelope(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  const atk = f.pv[0]
  const gain = f.pv[1]
  const rel = f.pv[2]
  const timing = f.pv[3]
  const mid = 94
  dashed(ctx, 38.7, mid, 282, mid, '#2c4562', 7.3, 3.4, 1.1)
  const xs = 39
  const peakY = mid - (14 + gain * 50)
  const xp = xs + 20 + atk * 80
  const xh = xp + 20 + timing * 100
  const relY = mid - (8 + gain * 33)
  const xe = Math.min(282, xh + 30 + rel * 150)
  ctx.lineCap = 'round'
  ctx.strokeStyle = f.pt[0] > 0.08 ? K.blue : NAVY
  ctx.lineWidth = 1.05 + f.pt[0] * 0.6
  ctx.beginPath()
  ctx.moveTo(xs, mid)
  ctx.quadraticCurveTo(xp, mid, xp, peakY)
  ctx.stroke()
  seg(ctx, xp, peakY, xp, mid, '#2a2e30', 1)
  seg(ctx, xp, mid, xh, mid, hot(f, 3, OCHRE), 1.05 + f.pt[3] * 0.6)
  seg(ctx, xh, mid, xh, relY, '#2a2e30', 1)
  ctx.strokeStyle = hot(f, 2, OCHRE)
  ctx.lineWidth = 1.05 + f.pt[2] * 0.6
  ctx.beginPath()
  ctx.moveTo(xh, relY)
  ctx.quadraticCurveTo(xh + (xe - xh) * 0.28, mid, xe, mid)
  ctx.stroke()
  ctx.lineCap = 'butt'
  dot(ctx, xs, mid, 3.1, NAVY)
  dot(ctx, xp, peakY, 3.1, NAVY)
  dot(ctx, xp, mid, 3.1, OCHRE)
  dot(ctx, xh, mid, 3.1, OCHRE)
  dot(ctx, xh, relY, 3.1, OCHRE)
  dot(ctx, xe, mid, 3.1, OCHRE)

  // each hit runs the shape quickly
  const r = riders(m)
  trackRiders(r, f)
  for (let i = 0; i < RIDERS; i++) {
    if (r.key[i] < 0) continue
    const u = (f.now - r.t0[i]) / 520
    if (u >= 1) {
      r.key[i] = -1
      continue
    }
    let x: number
    let y: number
    if (u < 0.25) {
      const k = u / 0.25
      x = qb(xs, xp, xp, k)
      y = qb(mid, mid, peakY, k)
    } else if (u < 0.5) {
      x = xp + (xh - xp) * ((u - 0.25) / 0.25)
      y = mid
    } else {
      const k = (u - 0.5) / 0.5
      x = qb(xh, xh + (xe - xh) * 0.28, xe, k)
      y = qb(relY, mid, mid, k)
    }
    dot(ctx, x, y, 2.3, K.cream)
  }
}
