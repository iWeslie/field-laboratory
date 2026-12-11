// cwo screen: the guide's cow (p. 23) with its four stomachs, redrawn 1:1 as our own vectors (cow.ts), animated the
// way the device animates it (motion.ts). the corners are the shared four-encoder frame: freq gauge, delay,
// feedback, sideband ladder. everything snaps per encoder detent; at rest with no sound the scene is still.
import type { FxDef, FxScreenState } from '../../types'
import { FX_PAL, fxCorners, two } from '../../ui'
import {
  ARROW_DASHED,
  ARROW_SHAFT,
  EYE,
  GROUND_TICKS,
  HOOF_SPANS,
  LINE_W,
  OUTLINE_STROKES,
  ORGAN_W,
  SY,
  TUBE_DOWN,
  TUBE_UP,
  strokesPath,
} from './cow'
import { freqHz } from './dsp'
import { newMotion, hsv, stepArrow, stepOutline, stepRotor, stepRumen, tintStrength, type CwoMotion } from './motion'
import { arrowColor, drawArrow, drawBook, drawGround, drawGut, drawRumen, drawStomachs, hash, type G } from './organs'

interface Paths {
  outline: Path2D
  eye: Path2D
  tubes: Path2D
  dashed: Path2D
  shaft: Path2D
}

interface CwoMem {
  paths?: Paths
  mo: CwoMotion
  /** quantized params + the state copy handed to the corner frame */
  qp: [number, number, number, number]
  cs: FxScreenState
  groundKey: string
  ground: [number, number][]
  grad: CanvasGradient | null
  gradGen: number
}

/** the outline colour at rest: the guide's slate line (the device shows it as a pale cyan-white) */
const REST = FX_PAL.gray
/** brightness of a processing tint at full value: the footage's brightest tints reach the numerals, the median sits
 *  at ≈ 60 % of them (the readouts here are value ≈ 0.6) */
const TINT_V = 0.55

function mem(s: FxScreenState): CwoMem {
  const m = s.mem as unknown as CwoMem
  if (!m.mo) {
    m.mo = newMotion()
    m.qp = [0, 0, 0, 0]
    m.cs = { ...s }
    m.groundKey = ''
    m.ground = []
    m.grad = null
    m.gradGen = -1
  }
  if (!m.paths && typeof Path2D !== 'undefined') {
    m.paths = {
      outline: strokesPath(OUTLINE_STROKES),
      eye: new Path2D(EYE),
      tubes: strokesPath([TUBE_UP, TUBE_DOWN]),
      dashed: strokesPath([ARROW_DASHED]),
      shaft: strokesPath([ARROW_SHAFT]),
    }
  }
  return m
}

/** the ground strip: the guide's ticks at delay 12 · feedback 48; any other pair of readouts lays a different static
 *  strip (the device re-lays it in one frame when delay or feedback change, never with the sound) */
function ground(m: CwoMem, delay: string, feedback: string): [number, number][] {
  const key = delay + feedback
  if (key === m.groundKey) return m.ground
  m.groundKey = key
  if (key === '1248') {
    m.ground = GROUND_TICKS.map(([x, y]) => [x, y])
    return m.ground
  }
  const seed = Number(key) * 7.31
  const tops = [141.3, 139.75, 138.2]
  const out: [number, number][] = []
  for (let i = 0; i < GROUND_TICKS.length + 4; i++) {
    const base = i < GROUND_TICKS.length ? GROUND_TICKS[i][0] : 30 + hash(seed + i) * 260
    const x = base + (hash(seed + i * 3.7) - 0.5) * 9
    if (x < 12 || x > 306 || HOOF_SPANS.some(([a, b]) => x > a && x < b)) continue
    if (hash(seed + i * 5.3) < 0.12) continue
    const r = hash(seed + i * 1.9)
    out.push([Math.round(x * 20) / 20, tops[r < 0.5 ? 0 : r < 0.88 ? 1 : 2]])
  }
  m.ground = out
  return out
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

export function drawCwo(def: FxDef, g: G, s: FxScreenState): void {
  const m = mem(s)
  const P = m.paths
  const mo = m.mo
  const dt = Math.min(0.1, Math.max(0, s.dt))
  // values move per encoder detent (00–99), never in between
  for (let i = 0; i < 4; i++) m.qp[i] = Math.round(Math.min(1, Math.max(0, s.params[i])) * 99) / 99
  const [pf, pd, pfb, ps] = m.qp
  const pr = s.probe

  // ---- live inputs
  const wetLv = pr ? (num(pr.wet) ?? num(pr.out) ?? 0) : s.level * 0.5
  const inLv = pr ? (num(pr.in) ?? 0) : s.level * 0.25
  const wet = wetLv > 0.004
  const turning = s.touched[0] > 0.93 || s.touched[1] > 0.93 || s.touched[2] > 0.93 || s.touched[3] > 0.93
  const dir = ps < 0.5 ? -1 : 1
  stepOutline(mo, s.t, wet, tintStrength(pfb, ps, pd))
  stepRotor(mo, dt, wet, pr ? num(pr.phase) : null, (pr ? num(pr.shift) : null) ?? freqHz(pf), dir)
  stepRumen(mo, s.t, dt, wet, turning, pd)
  stepArrow(mo, dt, inLv, turning)

  // ---- corners (the shared frame, fed the stepped values)
  const cs = m.cs
  cs.t = s.t
  cs.dt = s.dt
  cs.params = m.qp
  cs.touched = s.touched
  cs.level = s.level
  cs.probe = s.probe
  cs.bpm = s.bpm
  cs.playing = s.playing
  cs.master = s.master
  cs.mem = s.mem
  fxCorners(g, def, cs, { blue: 'gauge' })
  if (!P) return

  g.save()
  g.scale(1, SY)
  drawGround(g, ground(m, two(pd), two(pfb)))

  // ---- outline
  let line: string | CanvasGradient = REST
  if (mo.tinted) {
    if (m.gradGen !== mo.hueGen || !m.grad) {
      const v = TINT_V * mo.val
      const gr = g.createLinearGradient(68, 0, 238, 0)
      gr.addColorStop(0, hsv(mo.hue - mo.spread / 2, mo.sat, v))
      gr.addColorStop(0.5, hsv(mo.hue, mo.sat, v))
      gr.addColorStop(1, hsv(mo.hue + mo.spread / 2, mo.sat, v))
      m.grad = gr
      m.gradGen = mo.hueGen
    }
    line = m.grad
  }
  g.lineCap = 'butt'
  g.lineJoin = 'round'
  g.strokeStyle = line
  g.lineWidth = LINE_W
  g.stroke(P.outline)
  g.fillStyle = FX_PAL.cream
  g.fill(P.eye)

  // ---- throat
  g.strokeStyle = FX_PAL.violetGray
  g.lineWidth = ORGAN_W
  g.stroke(P.tubes)
  drawArrow(g, P.dashed, P.shaft, arrowColor(mo.arrowK), mo.dashOffset)

  // ---- stomachs
  drawRumen(g, mo.ang)
  drawStomachs(g, mo.rot)
  drawBook(g)
  drawGut(g)
  g.restore()
}
