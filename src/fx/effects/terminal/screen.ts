// terminal screen (field guide p. 28): a late-70s all-in-one computer as a gray wireframe (model.ts) inside the
// page's blue-black monitor panel, khz top-left, bits bottom-left, model top-right, the twelve-bar mix ladder.
// motion, as measured on the device (scairmyn's "terminal – no talking") and in TE's launch teaser
// (docs/research/anim-effects.md §9, research/anim-official.md §14):
//  · khz turns the whole computer about its vertical axis, a hard redraw per detent: frontal at ~3.5 khz, the
//    guide's 3/4 view (left side showing) at 12.4, ~35° at 20 khz; below 3.5 it swings the other way (right side
//    showing, ~-60° at 100 hz).
//  · the listing on the tube is the signal: its lines are redrawn every frame (30 fps) while audio plays, their
//    lengths the crushed samples side by side (ramps and triangles); with no audio it holds still.
//  · model tints the listing: blue at 4.4 and up, teal around 3.0, green at 2.0 and below.
//  · bits: at the lowest depths the wireframe dims (the listing, badges and led keep their ink).
//  · numbers jump per detent; below 1 khz the readout switches to hz.
import type { FxDef, FxScreenState } from '../../types'
import { FX_PAL, clamp01, mix } from '../../ui'
import { INK, LEFT, RIGHT, ROW_BOTTOM, ROW_TOP, mixLadder, rateText, readout } from './art'
import { bitDepth, modelIndex, rateHz, type TerminalProbe } from './dsp'
import {
  BADGES,
  BASE,
  BEZEL,
  BOX,
  CAM,
  CORR,
  CRT,
  HOOD,
  KB_COLS,
  KB_ROWS,
  LED,
  LISTING,
  LISTING_MAX,
  P,
  corrWeight,
  deck,
  facing,
  project,
  view,
  type Face,
  type PK,
  type View,
  type V3,
} from './model'

interface Mem {
  len: Float32Array
  acc: number
  frame: number
}

/** the rate encoder position of 3.5 khz (frontal) and of the guide's 12.4 khz */
const U_FRONT = Math.log(35) / Math.log(200)
const U_GUIDE = Math.log(124) / Math.log(200)
const YAW_UP = CAM.th / (U_GUIDE - U_FRONT)
const YAW_DOWN = (60 * Math.PI) / 180 / U_FRONT

export function yawOf(u: number): number {
  return u >= U_FRONT ? (u - U_FRONT) * YAW_UP : (u - U_FRONT) * YAW_DOWN
}

const LW = 0.55
const pa = [0, 0]
const pb = [0, 0]
/** this frame's share of the corner nudges (model.ts CORR) */
let cw = 0

/** a model corner on screen, nudged onto the guide's art near its yaw */
function corner(v: View, k: PK, out: number[]): number[] {
  project(v, P[k], out)
  const c = cw > 0 ? CORR[k] : undefined
  if (c) {
    out[0] += c[0] * cw
    out[1] += c[1] * cw
  }
  return out
}

export function drawTerminal(def: FxDef, g: CanvasRenderingContext2D, s: FxScreenState): void {
  const [pRate, pBits, pModel, pMix] = s.params
  const pr = s.probe as TerminalProbe | null
  const m = memOf(s)
  const hz = rateHz(pRate)
  const bits = bitDepth(pBits)
  const model = modelIndex(pModel)

  g.fillStyle = INK.panel
  g.fillRect(10.3, 8.6, 299.4, 137.2)

  // ---------------------------------------------------------------- listing state (30 fps while audio plays)
  const lvl = pr ? Math.max(pr.in, pr.out) : s.level
  if (s.playing && lvl > 0.015) {
    m.acc += Math.min(0.1, Math.max(0, s.dt))
    if (m.acc >= 1 / 30) {
      m.acc %= 1 / 30
      m.frame++
      listing(m, pr, lvl, s.t)
    }
  }

  // ---------------------------------------------------------------- the computer
  const v = view(yawOf(pRate))
  cw = corrWeight(v.th)
  const dim = 0.35 + 0.65 * clamp01((bits - 2) / 1.2)
  const line = dim >= 0.999 ? INK.line : mix(INK.panel, INK.line, dim)
  g.save()
  g.lineWidth = LW
  g.lineJoin = 'round'
  g.lineCap = 'round'
  g.strokeStyle = line
  const deckOn = facing(v, BASE[5])
  const bandOn = facing(v, BASE[4])
  solid(g, v, BASE)
  if (bandOn) badges(g, v)
  if (deckOn) keyboard(g, v)
  solid(g, v, BOX)
  // the guide's art also draws the box's right flank where it meets the deck (bB → bF), seen through the lid
  g.beginPath()
  seg(g, v, P.bB, P.bF)
  g.stroke()
  solid(g, v, HOOD)
  // the hood's neck fill stops on the base's top edges; give them back their full width where they show
  g.beginPath()
  if (facing(v, HOOD[0])) edge(g, v, 'H', 'I')
  if (facing(v, HOOD[1])) edge(g, v, 'J', 'H2')
  if (facing(v, HOOD[2])) edge(g, v, 'I', 'J')
  g.stroke()
  if (facing(v, HOOD[2])) tube(g, v, m, model, line)
  g.restore()

  // ---------------------------------------------------------------- readouts
  const [rl, rv] = rateText(hz)
  readout(g, rl, rv, LEFT, ROW_TOP, INK.khz, s.touched[0], 'left')
  readout(g, def.params[1].label, bits.toFixed(1), LEFT, ROW_BOTTOM, FX_PAL.ochre, s.touched[1], 'left')
  readout(g, def.params[2].label, model.toFixed(1), RIGHT, ROW_TOP, INK.model, s.touched[2], 'right')
  mixLadder(g, pMix)
}

function memOf(s: FxScreenState): Mem {
  const m = s.mem as unknown as Partial<Mem>
  if (!m.len) {
    m.len = Float32Array.from(LISTING, (l) => l[1])
    m.acc = 0
    m.frame = 0
  }
  return m as Mem
}

/** new line lengths: the newest crushed samples side by side (probe), or a synthetic sideways wave */
function listing(m: Mem, pr: TerminalProbe | null, lvl: number, t: number): void {
  const n = LISTING.length
  for (let i = 0; i < n; i++) {
    let a: number
    if (pr) a = Math.abs(pr.held[16 - n + i]) * 1.6
    else {
      const ph = t * 5.3 + m.frame * 0.9
      a = lvl * 1.5 * Math.abs(Math.sin(ph + i * 0.55)) * (0.55 + 0.45 * Math.sin(ph * 0.37 + i * 1.3))
    }
    m.len[i] = 1.2 + (LISTING_MAX - 1.2) * clamp01(a)
  }
}

/** the visible faces of one solid: blacked out, then outlined */
function solid(g: CanvasRenderingContext2D, v: View, faces: Face[]): void {
  for (const f of faces) {
    if (!facing(v, f)) continue
    poly(g, v, f.fill ?? f.stroke)
    g.fillStyle = INK.panel
    g.fill()
    if (f.fill) poly(g, v, f.stroke)
    g.stroke()
  }
}

function poly(g: CanvasRenderingContext2D, v: View, keys: readonly PK[]): void {
  g.beginPath()
  for (let i = 0; i < keys.length; i++) {
    corner(v, keys[i], pa)
    if (i === 0) g.moveTo(pa[0], pa[1])
    else g.lineTo(pa[0], pa[1])
  }
  g.closePath()
}

function edge(g: CanvasRenderingContext2D, v: View, a: PK, b: PK): void {
  corner(v, a, pa)
  corner(v, b, pb)
  g.moveTo(pa[0], pa[1])
  g.lineTo(pb[0], pb[1])
}

function seg(g: CanvasRenderingContext2D, v: View, a: V3, b: V3): void {
  project(v, a, pa)
  project(v, b, pb)
  g.moveTo(pa[0], pa[1])
  g.lineTo(pb[0], pb[1])
}

/** a row edge's slope position at u */
function rowT(r: number, u: number): number {
  const [u0, t0, u1, t1] = KB_ROWS[r]
  return t0 + ((u - u0) * (t1 - t0)) / (u1 - u0)
}

function keyboard(g: CanvasRenderingContext2D, v: View): void {
  g.beginPath()
  for (let r = 0; r < 4; r++) {
    const cols = KB_COLS[r]
    const uL = cols[0]
    const uR = cols[cols.length - 1]
    seg(g, v, deck(uL, rowT(r, uL)), deck(uR, rowT(r, uR)))
    seg(g, v, deck(uL, rowT(r + 1, uL)), deck(uR, rowT(r + 1, uR)))
    for (const u of cols) seg(g, v, deck(u, rowT(r, u)), deck(u, rowT(r + 1, u)))
  }
  g.stroke()
}

function badges(g: CanvasRenderingContext2D, v: View): void {
  g.fillStyle = INK.badge
  for (const b of BADGES) {
    g.beginPath()
    for (let i = 0; i < 4; i++) {
      project(v, b[i], pa)
      if (i === 0) g.moveTo(pa[0], pa[1])
      else g.lineTo(pa[0], pa[1])
    }
    g.closePath()
    g.fill()
  }
}

const cp: number[][] = CRT.map(() => [0, 0])
const bz: number[][] = BEZEL.map(() => [0, 0])

/** the hood front: the rounded bezel, the tube, the power led and the listing */
function tube(g: CanvasRenderingContext2D, v: View, m: Mem, model: number, line: string): void {
  // bezel
  for (let i = 0; i < 4; i++) project(v, BEZEL[i], bz[i])
  g.beginPath()
  const r = 1.3
  g.moveTo((bz[3][0] + bz[0][0]) / 2, (bz[3][1] + bz[0][1]) / 2)
  for (let i = 0; i < 4; i++) {
    const c = bz[i]
    const n = bz[(i + 1) % 4]
    g.arcTo(c[0], c[1], n[0], n[1], r)
  }
  g.closePath()
  g.strokeStyle = line
  g.stroke()
  // tube: a smooth closed curve through the measured outline
  for (let i = 0; i < CRT.length; i++) project(v, CRT[i], cp[i])
  const n = cp.length
  g.beginPath()
  g.moveTo((cp[n - 1][0] + cp[0][0]) / 2, (cp[n - 1][1] + cp[0][1]) / 2)
  for (let i = 0; i < n; i++) {
    const a = cp[i]
    const b = cp[(i + 1) % n]
    g.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
  }
  g.closePath()
  g.stroke()
  // power led
  project(v, LED, pa)
  g.fillStyle = INK.led
  g.beginPath()
  g.arc(pa[0], pa[1], 0.6, 0, Math.PI * 2)
  g.fill()
  // listing
  g.strokeStyle = textInk(model)
  g.lineWidth = 1.2
  g.lineCap = 'round'
  g.beginPath()
  for (let i = 0; i < LISTING.length; i++) {
    const [o] = LISTING[i]
    seg(g, v, o, [o[0] + m.len[i], o[1], o[2]])
  }
  g.stroke()
  g.lineWidth = LW
}

/** the listing's ink by model: blue ≥ 4.4, teal at 3.0, green ≤ 2.0 */
function textInk(model: number): string {
  if (model >= 4.4) return INK.text
  if (model >= 3.0) return mix(INK.textTeal, INK.text, (model - 3.0) / 1.4)
  if (model > 2.0) return mix(INK.textGreen, INK.textTeal, model - 2.0)
  return INK.textGreen
}
