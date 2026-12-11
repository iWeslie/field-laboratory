// the "hero" screen of te's product renders: the tape page mid-song, as every te shot shows it. drawn 1:1 against
// render-ref crops/top-07-screen-glass.png, measured in oled units (320 × 160; the reel centres pin the scale at
// 2.33 crop px a unit): track 3 selected, the counter at 2:29:15, ▶ over the blue |:|, the copper loop over a
// full-width tick ruler, takes on four lanes (the selected one red · blue · red, the others tape brown), the input
// meter up. it is a photograph, not the device: te's still frame and nothing else — no clock, nothing read from or
// written to the device store — so the screen holds the picture (and the view renders nothing) until someone plays
// the device and the live screen takes over. te's render departs from the manual's tape page (device/screens/tape.ts)
// in places — the lower half sits ≈ 2.5 units higher, the tape path is brown, the numeral wider, the counter's colons
// faint and blue — so the hero draws its own deck with the screen kit.
import { spaced } from '../device/screens/digits'
import { dot, num, ring, seg } from '../device/screens/kit'
import { HUB, RING, RL, RR } from '../device/screens/reels'
import { timecodeText } from '../device/screens/tape'

type Ctx = CanvasRenderingContext2D

/** the oled's logical size (device/screens/draw.ts W × H) */
const LW = 320
const LH = 160
const TAU = Math.PI * 2

/** inks as the screen texture holds them. the look's display white balance (look/materials.ts: per-channel gains
 *  taking the manual's cream to te's warm white) lifts them onto te's render, whose values through the glass are in
 *  the comments; the thin marks are set from the inverse of those gains */
const INK = {
  // te's unlit oled is black through the glass (#040405 where no glare falls), a shade under the screens' bg
  black: '#000000',
  cream: '#c9cbba', // #dddbd0 … #f3f1e7
  steel: '#a4a9a3', // rollers #bcbec0
  spoke: '#aab1aa', // #c3c6c8
  playhead: '#aeb5ae', // #c8cbcd
  pack: '#4a423c', // #584f48
  path: '#4a3d31', // the tape between the rollers is brown: #57463d
  tickDim: '#54463d', // the counter's dim ticks #5d4c43
  marker: '#647882', // |:| under the transport glyph #6d7f8f
  colon: '#7a8f98', // the counter's colons, small and faint #8da1b3
  glyph: '#4b5355', // the synth meander #565e65
  loop: '#9f7045', // the loop #b77e53
  rec: '#ea2b12', // input meter #f62d0d
  meterTrack: '#250918', // #2d1021
  brown: '#2c221c', // other tracks' takes #352922
  red: '#ec2410', // #ef2813
  blue: '#2b6493', // #3471ab
} as const

/** te's still: 2:29:15 (24 frames a second) */
const SEC0 = 2 * 60 + 29 + 15.5 / 24
/** the loop on te's still (x), the head at 160 */
const LOOP_A = 91.1
const LOOP_B = 226.0
const HEAD = 160.15
/** te's input level: the bar stands 13.8 units over the meter's foot (crop y 251.5 … 283) */
const LEVEL = 0.147

// ---------------------------------------------------------------- reels

/** the hub's hole (reels.ts draws the same reel) */
const HOLE = 10.8
/** te's spoke stops short of the ring */
const SPOKE = 30.5
/** te's packs: the left reel wound to 28.3, the right one bare (its hub only) */
const PACK_L = 28.3
/** te's still: the first notch of each hub and its spoke (canvas radians; the right spoke sits between notches) */
const NOTCH_L = -0.14
const SPOKE_L = -0.165
const NOTCH_R = 0.11
const SPOKE_R = 1.163

function reel(ctx: Ctx, x: number, y: number, pack: number, notch: number, spoke: number): void {
  if (pack > HUB + 0.4) dot(ctx, x, y, pack, INK.pack)
  ring(ctx, x, y, RING, INK.cream, 1.3)
  const c = Math.cos(spoke)
  const s = Math.sin(spoke)
  seg(ctx, x - c * SPOKE, y - s * SPOKE, x + c * SPOKE, y + s * SPOKE, INK.spoke, 1.1)
  dot(ctx, x, y, HUB, INK.cream)
  dot(ctx, x, y, HOLE, INK.black)
  // three round-ended tabs cut outward from the hole into the hub
  ctx.strokeStyle = INK.black
  ctx.lineWidth = 1.75
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let k = 0; k < 3; k++) {
    const a = notch + (k * TAU) / 3
    ctx.moveTo(x + Math.cos(a) * 10, y + Math.sin(a) * 10)
    ctx.lineTo(x + Math.cos(a) * 12.6, y + Math.sin(a) * 12.6)
  }
  ctx.stroke()
  ctx.lineCap = 'butt'
  dot(ctx, x, y, 2.2, INK.cream)
}

// ---------------------------------------------------------------- the upper half

/** the selected track's numeral: te's "3" is wider than the manual's figures (ink 11.3–31.3 × 12.3–32.7) */
function numeral(ctx: Ctx): void {
  const sx = 1.3
  ctx.save()
  ctx.translate(21.15, 0)
  ctx.scale(sx, 1)
  num(ctx, '3', 0, 12.5, 20.3, INK.cream, 'center', 1.6 / Math.sqrt(sx))
  ctx.restore()
}

/** the counter, cell by cell where te sets it (a 1 keeps its digit's cell), the colons two faint blue points */
const DIGIT_X = [139.1, 155.75, 165.9, 183.3, 193.45] as const
const COLON_X = [147.65, 174.2] as const
function counter(ctx: Ctx, sec: number): void {
  const digits = timecodeText(sec).replace(/:/g, '')
  const off = digits.length - DIGIT_X.length
  for (let i = 0; i < DIGIT_X.length; i++)
    spaced(ctx, digits[i + off] ?? '0', DIGIT_X[i], 14.5, 10.9, INK.cream, 10.2, 'center', 1.4)
  for (const x of COLON_X) {
    dot(ctx, x, 17.05, 0.55, INK.colon)
    dot(ctx, x, 21.75, 0.55, INK.colon)
  }
  // five dim ticks under it and the bright one, just right of the middle
  for (let i = 0; i < 5; i++) seg(ctx, 141.6 + i * 9.3, 33.8, 141.6 + i * 9.3, 40.7, INK.tickDim, 1)
  seg(ctx, 163.2, 32.9, 163.2, 41.5, INK.cream, 1.1)
}

/** ▶ (corners a touch round) and te's |:| under it, in the screen's blue */
function transport(ctx: Ctx): void {
  ctx.fillStyle = INK.cream
  ctx.strokeStyle = INK.cream
  ctx.lineWidth = 0.6
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(154.9, 54.9)
  ctx.lineTo(165.0, 60.6)
  ctx.lineTo(154.9, 66.3)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.lineJoin = 'miter'
  seg(ctx, 156.1, 77.6, 156.1, 88.3, INK.marker, 1.15)
  seg(ctx, 163.4, 77.6, 163.4, 88.3, INK.marker, 1.15)
  dot(ctx, 159.95, 80.35, 0.6, INK.marker)
  dot(ctx, 159.95, 85.1, 0.6, INK.marker)
}

/** pack → roller → over the ring roller → head → ring roller → roller → the right hub, then the head itself */
function tapePath(ctx: Ctx): void {
  const aL = 1.95
  const aR = 0.8
  ctx.strokeStyle = INK.path
  ctx.lineWidth = 1
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(RL.x + Math.cos(aL) * PACK_L, RL.y + Math.sin(aL) * PACK_L)
  ctx.lineTo(93.0, 108)
  ctx.moveTo(95.4, 108)
  ctx.lineTo(118.1, 102.56)
  ctx.moveTo(118.1, 103.45)
  ctx.lineTo(153.6, 108.06)
  ctx.moveTo(166.7, 108.06)
  ctx.lineTo(202.2, 103.45)
  ctx.moveTo(202.2, 102.56)
  ctx.lineTo(224.5, 108)
  ctx.moveTo(227.1, 108)
  ctx.lineTo(RR.x + Math.cos(aR) * HUB, RR.y + Math.sin(aR) * HUB)
  ctx.stroke()
  ctx.lineJoin = 'miter'
  dot(ctx, 95.4, 108, 3.3, INK.steel)
  dot(ctx, 224.5, 108, 3.3, INK.steel)
  for (const x of [118.1, 202.2]) {
    dot(ctx, x, 105.9, 4.1, INK.black)
    ring(ctx, x, 105.9, 4.7, INK.steel, 1.3)
  }
  // the head: its face sags a little under the tape, the gap slit up its middle
  ctx.fillStyle = INK.cream
  ctx.beginPath()
  ctx.moveTo(153.5, 97.75)
  ctx.lineTo(166.8, 97.75)
  ctx.lineTo(166.8, 108.35)
  ctx.quadraticCurveTo(160.15, 109.55, 153.5, 108.35)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = INK.black
  ctx.fillRect(159.55, 102.9, 1.2, 7)
}

/** the synth meander at the left edge (tape-lanes.ts modeGlyph), where te's sits: 1.45 units higher */
function meander(ctx: Ctx): void {
  ctx.strokeStyle = INK.glyph
  ctx.lineWidth = 1.25
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const yT = 93
  const yB = 101.65
  const p = 4.05
  const r = p / 2
  const x0 = 17.35
  ctx.beginPath()
  ctx.moveTo(x0, 100.75)
  ctx.lineTo(x0, yB)
  for (let k = 0; k < 3; k++) {
    const xa = x0 + k * 2 * p
    ctx.arc(xa + r, yB, r, Math.PI, 0, true)
    ctx.lineTo(xa + p, yT)
    ctx.arc(xa + p + r, yT, r, Math.PI, 0)
    ctx.lineTo(xa + 2 * p, k < 2 ? yB : 93.95)
  }
  ctx.stroke()
  ctx.lineCap = 'butt'
  ctx.lineJoin = 'miter'
}

/** input meter: the record level dot high on its track, te's input bar at the bottom */
function meter(ctx: Ctx): void {
  const y0 = 17.9
  const y1 = 111.5
  seg(ctx, 303.7, y0, 303.7, y1, INK.meterTrack, 1.4)
  seg(ctx, 303.7, y1 - LEVEL * (y1 - y0), 303.7, y1, INK.rec, 1.5)
  dot(ctx, 303.7, 45.8, 3.85, INK.rec)
}

// ---------------------------------------------------------------- the lower half

const LANE_X0 = 10
const LANE_X1 = 309.7
/** the bar ruler: cream ticks every 20.66 units right across, under the loop's ends */
const TICK_X = 19.4
const TICK_PITCH = 20.657
const RULER_Y = 119.85
/** four lanes, 5 apart: where each track's first take starts and its first splice on te's still. takes run 83.9
 *  units (they do not line up with the ticks in te's render either) */
const LANE_TOP = 126.35
const LANE_STEP = 5
const LANE_H = 3.7
const TAKE = 83.9
const SPLICE = 1.1
const LANES = [
  { from: 47.3, cut: 130.76 },
  { from: 46.45, cut: 130.12 },
  { from: 43.5, cut: 127.55 },
  { from: 45.2, cut: 128.62 },
] as const
/** the selected track (te shows "3"): its first take red, the next blue, the rest red */
const SEL = 2

function take(ctx: Ctx, a: number, b: number, y: number, fill: string): void {
  const x1 = Math.max(LANE_X0, a)
  const x2 = Math.min(LANE_X1, b)
  if (x2 <= x1) return
  ctx.fillStyle = fill
  ctx.fillRect(x1, y, x2 - x1, LANE_H)
}

/** everything on the tape as te's still has it */
function lower(ctx: Ctx): void {
  // the loop: a copper line between a ring (start) and a dot (end), the ruler's ticks over the line
  seg(ctx, LOOP_A, RULER_Y, LOOP_B, RULER_Y, INK.loop, 1.15)
  for (let x = TICK_X; x < LANE_X1; x += TICK_PITCH) seg(ctx, x, 116.65, x, 123.05, INK.cream, 1.05)
  dot(ctx, LOOP_A, RULER_Y, 3.85, INK.black)
  ring(ctx, LOOP_A, RULER_Y, 3.2, INK.loop, 1.25)
  dot(ctx, LOOP_B, RULER_Y, 3.65, INK.loop)

  for (let t = 0; t < LANES.length; t++) {
    const y = LANE_TOP + t * LANE_STEP
    const { from, cut } = LANES[t]
    const ink = (k: number): string => (t !== SEL ? INK.brown : k === 1 ? INK.blue : INK.red)
    take(ctx, from, cut - SPLICE / 2, y, ink(0))
    for (let k = 1; cut + (k - 1) * TAKE < LANE_X1; k++) {
      const a = cut + (k - 1) * TAKE
      take(ctx, a + SPLICE / 2, a + TAKE - SPLICE / 2, y, ink(k))
    }
  }
  seg(ctx, HEAD, 111, HEAD, 148, INK.playhead, 1.1)
}

// ---------------------------------------------------------------- the screen

/** te's still frame into a backing store of bw × bh device pixels (any size, 2:1). it never changes: one draw per
 *  backing store is enough */
export function drawHero(ctx: CanvasRenderingContext2D, bw: number, bh: number): void {
  ctx.setTransform(bw / LW, 0, 0, bh / LH, 0, 0)
  ctx.globalAlpha = 1
  ctx.lineCap = 'butt'
  ctx.setLineDash([])
  ctx.fillStyle = INK.black
  ctx.fillRect(0, 0, LW, LH)

  numeral(ctx)
  counter(ctx, SEC0)
  reel(ctx, RL.x, RL.y, PACK_L, NOTCH_L, SPOKE_L)
  reel(ctx, RR.x, RR.y, HUB, NOTCH_R, SPOKE_R)
  transport(ctx)
  tapePath(ctx)
  meander(ctx)
  meter(ctx)
  lower(ctx)
}
