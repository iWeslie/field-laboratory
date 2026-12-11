// spring's screen, drawn after the 1.7 guide (p.27): two coil springs (L over R) between square anchors in the cross
// layout — tone left, turns top, damping bottom, mix right, no numerals. it moves the way the device does (son wu's
// spring video, docs/research/anim-effects.md §8), every change a hard per-detent redraw:
//   mix     — the loops' amplitude: at 0 both springs are straight wires, the loops grow out of ripples as it rises
//   turns   — the loop count over a fixed span: 4 open, cusped arcs at the bottom of the range, the guide's 17 tight
//             loops at the default, a few more above it
//   damping — the loops shrink along the coil from the left anchor to the right; at the top the right half is flat
//   tone    — nothing visible (the device shows none)
//   audio   — the sound running through each coil swells its loops a little (a few px of jitter while playing);
//             silent, the springs are still.
// the guide's picture is the default (turns 45, damping 38, mix 30), so the knob → picture curves are anchored there.
import type { FxDef, FxScreenState } from '../../types'
import { FX_PAL, clamp01 } from '../../ui'
import { drawText } from '../../../device/screens/type'
import { SPRING_BUCKETS, springGeometry, type SpringProbe } from './dsp'
import { LEAD_L, LEAD_R, buildCoil, newCoil, traceCoil, type CoilPts } from './coil'

const Y_L = 65.6 // coil centre lines (anchor centres in the guide)
const Y_R = 94.6
const HIST = 128
/** the defaults the guide's picture shows */
const TURNS0 = 0.45
const DAMP0 = 0.38
const MIX0 = 0.3
/** how much the passing sound swells a loop (device: 1–3 px of jitter on 23-px loops) */
const SWELL = 0.16

interface Mem {
  hist: Float32Array // level per frame, newest at head (fallback without a worklet)
  head: number
  envL: Float32Array // smoothed sound along each coil, 0..1
  envR: Float32Array
  ampL: Float32Array // loop amplitude along each coil
  ampR: Float32Array
  cl: CoilPts
  cr: CoilPts
}

function mem(s: FxScreenState): Mem {
  let m = s.mem.spring as Mem | undefined
  if (!m) {
    m = {
      hist: new Float32Array(HIST),
      head: 0,
      envL: new Float32Array(SPRING_BUCKETS),
      envR: new Float32Array(SPRING_BUCKETS),
      ampL: new Float32Array(SPRING_BUCKETS),
      ampR: new Float32Array(SPRING_BUCKETS),
      cl: newCoil(),
      cr: newCoil(),
    }
    s.mem.spring = m
  }
  return m
}

/** fallback when no dsp runs: the input level history, run along the coil over a few frames */
function synth(m: Mem, out: Float32Array, delayMs: number, dt: number, lag: number): void {
  const framesPerCoil = Math.max(2, delayMs / 1000 / Math.max(1 / 240, dt))
  for (let j = 0; j < SPRING_BUCKETS; j++) {
    const back = (j / (SPRING_BUCKETS - 1)) * framesPerCoil + lag
    const i0 = Math.floor(back)
    const f = back - i0
    const a = m.hist[(m.head - i0 + HIST * 4) % HIST]
    const b = m.hist[(m.head - i0 - 1 + HIST * 4) % HIST]
    out[j] = a + (b - a) * f
  }
}

/** loops drawn for the turns knob: 4 at 0 (device minimum), the guide's 17 at the default, 21 at the top */
export function springLoops(turns: number): number {
  const t = clamp01(turns)
  return Math.round(t <= TURNS0 ? 4 + (13 * t) / TURNS0 : 17 + (4 * (t - TURNS0)) / (1 - TURNS0))
}

/** loop amplitude for the mix knob: flat at 0, the guide's loops at the default, a little taller at the top */
export function springAmp(mixV: number): number {
  const v = clamp01(mixV)
  return v <= MIX0 ? v / MIX0 : 1 + (0.12 * (v - MIX0)) / (1 - MIX0)
}

/** decay rate along the coil for the damping knob: none up to the default, the right half nearly flat at the top */
export function springDecay(damp: number): number {
  const k = clamp01((damp - DAMP0) / (1 - DAMP0))
  return 4.6 * Math.pow(k, 1.25)
}

function amplitudes(out: Float32Array, env: Float32Array, a0: number, kd: number): void {
  for (let j = 0; j < SPRING_BUCKETS; j++) {
    const u = j / (SPRING_BUCKETS - 1)
    out[j] = a0 * Math.exp(-kd * u) * (1 + SWELL * env[j])
  }
}

export function drawSpring(g: CanvasRenderingContext2D, s: FxScreenState, def: FxDef): void {
  const m = mem(s)
  const [, turns, damp, mx] = s.params
  const pr = s.probe as SpringProbe | null
  // the sound along each coil (newest at the input anchor, left)
  m.head = (m.head + 1) % HIST
  m.hist[m.head] = clamp01(s.level * 1.3)
  if (pr) {
    for (let j = 0; j < SPRING_BUCKETS; j++) {
      m.envL[j] += (pr.wavL[j] - m.envL[j]) * 0.6
      m.envR[j] += (pr.wavR[j] - m.envR[j]) * 0.6
    }
  } else {
    const geo = springGeometry(turns)
    synth(m, m.envL, geo.delayMs, s.dt, 0)
    synth(m, m.envR, geo.delayMs * 1.07, s.dt, 0.5)
  }
  const a0 = springAmp(mx)
  const kd = springDecay(damp)
  amplitudes(m.ampL, m.envL, a0, kd)
  amplitudes(m.ampR, m.envR, a0, kd)
  const loops = springLoops(turns)
  buildCoil(m.cl, Y_L, loops, m.ampL)
  buildCoil(m.cr, Y_R, loops, m.ampR)

  // the coils, in the guide's wire grey
  g.save()
  g.lineCap = 'butt'
  g.lineJoin = 'bevel' // dense points: bevel looks the same and rasterises faster
  g.strokeStyle = FX_PAL.value
  g.lineWidth = 0.8
  g.beginPath()
  traceCoil(g, m.cl, Y_L)
  traceCoil(g, m.cr, Y_R)
  g.stroke()
  g.restore()

  // square anchors (9.4 in the guide): ochre for L, orange for R
  const sz = 9.4
  g.fillStyle = FX_PAL.ochre
  g.fillRect(LEAD_L - sz, Y_L - sz / 2, sz, sz)
  g.fillRect(LEAD_R, Y_L - sz / 2, sz, sz)
  g.fillStyle = FX_PAL.orange
  g.fillRect(LEAD_L - sz, Y_R - sz / 2, sz, sz)
  g.fillRect(LEAD_R, Y_R - sz / 2, sz, sz)
  drawText(g, 'l', 264.2, 62.3, 6.1, FX_PAL.value, { align: 'left', lw: 0.95 })
  drawText(g, 'r', 264.2, 91.8, 6.1, FX_PAL.value, { align: 'left', lw: 0.95 })

  // the cross of labels in the guide's places (no numerals and no highlight on this screen)
  drawText(g, def.params[1].label, 162.95, 18.1, 10.6, FX_PAL.ochre, { align: 'center' })
  drawText(g, def.params[0].label, 17.9, 74.45, 10.6, FX_PAL.blue)
  drawText(g, def.params[3].label, 302.7, 74.4, 10.6, FX_PAL.orange, { align: 'right' })
  drawText(g, def.params[2].label, 163.25, 130.9, 10.6, FX_PAL.value, { align: 'center' })
}
