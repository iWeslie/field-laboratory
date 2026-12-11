// the two performers of the finger sequencer, drawn 1:1 after the manual's finger pages (guide p.49, measured on
// a grid at 6–25× and hand-placed here; footage 68eUP6sUxsg 0:44 / 2:08 for the motion):
// - synth: a man with a shaggy fringe and cream glasses, in a work jacket (navy left, brown right) with a tie and
//   two flapped pockets, raising both index fingers ("L" hands over coloured cuffs). the fingers dip on the steps.
// - drum: a gorilla behind a small kit (crash on a boom stand, two toms on a t-mount, bass drum with a starburst
//   head, hi-hat), a cowbell up top-left, sticks in two cloud fists. the left one faces front with its sticks
//   low; the right one turns and grins with its sticks up. the playing side flips poses on the hits.
// coordinates are the manual's for the left performer and shift by `ox` for the right one.
import { TAU } from '../draw'
import { K, dot, seg } from '../kit'

type Ctx = CanvasRenderingContext2D

/** the line-art gray of both pages (sampled #999c9a) */
const INK = '#999c9a'
const LW = 0.95

/** a smooth stroke through measured points (quadratic through the midpoints) */
function smooth(ctx: Ctx, p: readonly number[], ox: number): void {
  ctx.moveTo(p[0] + ox, p[1])
  if (p.length === 4) {
    ctx.lineTo(p[2] + ox, p[3])
    return
  }
  for (let i = 2; i < p.length - 2; i += 2) {
    const mx = (p[i] + p[i + 2]) / 2
    const my = (p[i + 1] + p[i + 3]) / 2
    ctx.quadraticCurveTo(
      p[i] + ox,
      p[i + 1],
      i === p.length - 4 ? p[i + 2] + ox : mx + ox,
      i === p.length - 4 ? p[i + 3] : my,
    )
  }
}

function lineStyle(ctx: Ctx, color = INK, lw = LW): void {
  ctx.strokeStyle = color
  ctx.lineWidth = lw
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
}

// ── synth: the man with the glasses ─────────────────────────────────────────────────────────────────────────

/** hair strokes of the left performer (x as on the page, the head centred on x 63) */
const HAIR: readonly (readonly number[])[] = [
  [45.4, 52.1, 47.5, 47.9, 54.2, 42.5, 59.2, 38.3, 62.5, 37.9, 67.5, 40],
  [68.3, 40.7, 73.3, 40.8, 77.1, 44.6, 79.2, 50.8, 81.3, 54.6],
  [47.5, 50.4, 46.3, 54.2, 45, 56.7, 43.2, 57.5],
  [45, 58.8, 45.4, 61.2, 46.7, 62.1],
  [50.8, 54.6, 47.9, 58.3, 48.3, 62.5, 50.4, 65.8],
  [48.8, 60.7, 50.8, 64.6],
  [65, 42.3, 62.1, 47.9, 60.4, 54.2, 56.7, 56.5],
  [59.8, 50.7, 55, 54.2, 50, 58.3],
  [66.3, 41.7, 68.3, 45.8, 69.2, 48.8, 70.8, 50],
  [69.8, 46.3, 72, 47.9, 72.9, 54.2, 74.2, 57.5, 77.5, 59.8, 82.5, 58.8, 85, 57.9],
  [74.2, 53.3, 75, 57.5, 75.8, 60.8],
  [78.5, 54.3, 80.8, 55],
  [79.8, 57.5, 82.1, 57.5],
  [80.8, 60.7, 83.8, 61],
]

function manHead(ctx: Ctx, ox: number, dy: number): void {
  ctx.save()
  ctx.translate(ox, dy)
  // the face (black, it hides the collar behind the chin)
  ctx.fillStyle = K.bg
  ctx.beginPath()
  ctx.moveTo(53, 60)
  ctx.lineTo(74, 60)
  ctx.lineTo(71.6, 67.6)
  ctx.lineTo(70.4, 74.5)
  ctx.quadraticCurveTo(69.8, 78.2, 66.8, 78.4)
  ctx.lineTo(60.5, 78.4)
  ctx.quadraticCurveTo(56.8, 78.4, 56.2, 74.5)
  ctx.closePath()
  ctx.fill()
  lineStyle(ctx)
  ctx.beginPath()
  ctx.moveTo(53.2, 63.8)
  ctx.quadraticCurveTo(55.5, 69, 56.2, 74.5)
  ctx.quadraticCurveTo(56.8, 78.4, 60.5, 78.4)
  ctx.lineTo(66.8, 78.4)
  ctx.quadraticCurveTo(69.8, 78.2, 70.4, 74.5)
  ctx.lineTo(71.6, 67.6)
  ctx.moveTo(74.2, 61.2)
  ctx.lineTo(73.2, 65)
  // smile under the glasses
  ctx.moveTo(60.8, 66)
  ctx.quadraticCurveTo(63.7, 67.6, 66.5, 66)
  ctx.stroke()
  seg(ctx, 60.2, 72.5, 67.5, 72.5, K.red, 0.9)
  // glasses: two cream lenses on a bridge, black pupils
  ctx.fillStyle = K.cream
  ctx.beginPath()
  ctx.roundRect(50.7, 56.7, 11.4, 7.3, [1.6, 1.6, 2.6, 3])
  ctx.roundRect(65, 56.7, 12.1, 6.9, [1.6, 1.6, 3, 2.6])
  ctx.fill()
  seg(ctx, 62, 59.4, 65, 59.4, K.cream, 0.9)
  dot(ctx, 58.5, 60.2, 1.5, K.bg)
  dot(ctx, 72.7, 60.2, 1.5, K.bg)
  // the shaggy hair
  lineStyle(ctx)
  ctx.beginPath()
  for (const h of HAIR) smooth(ctx, h, 0)
  ctx.stroke()
  ctx.restore()
}

/** the work jacket: rounded shoulders tapering to the waist, notched lapels, the tie, two flapped pockets */
function jacket(ctx: Ctx, ox: number, fill: string): void {
  ctx.save()
  ctx.translate(ox, 0)
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.moveTo(41.2, 82.4)
  ctx.quadraticCurveTo(41.3, 79.2, 44.6, 79)
  ctx.lineTo(81.4, 79.2)
  ctx.quadraticCurveTo(84.5, 79.5, 84.4, 82.6)
  ctx.lineTo(83.3, 93.3)
  ctx.lineTo(79.2, 108.3)
  ctx.lineTo(77.5, 115.3)
  ctx.lineTo(49.7, 115.3)
  ctx.lineTo(45.8, 108.3)
  ctx.lineTo(42.5, 93.3)
  ctx.closePath()
  ctx.fill()
  lineStyle(ctx, K.bg, 0.8)
  ctx.beginPath()
  // notched lapels down to the v (p.49 at 16×)
  ctx.moveTo(51.4, 77.4)
  ctx.lineTo(49.4, 84)
  ctx.lineTo(55.8, 82.8)
  ctx.lineTo(63, 99)
  ctx.lineTo(71.1, 82.8)
  ctx.lineTo(77, 84)
  ctx.lineTo(74.9, 77.6)
  // the shirt's neckline and collar points
  ctx.moveTo(57.2, 76.6)
  ctx.quadraticCurveTo(59.5, 83.5, 63.3, 83.4)
  ctx.quadraticCurveTo(67.5, 83, 69.4, 76.6)
  ctx.moveTo(63.3, 83.4)
  ctx.lineTo(60.2, 88.4)
  ctx.lineTo(63, 99)
  ctx.lineTo(68, 88.7)
  ctx.lineTo(63.3, 83.4)
  // placket
  ctx.moveTo(63, 99)
  ctx.lineTo(63, 115.3)
  // pockets with their flaps (the right one mirrored about x 63.5)
  for (const m of [1, -1]) {
    const X = (x: number): number => (m > 0 ? x : 126.5 - x)
    ctx.moveTo(X(45.5), 89.7)
    ctx.lineTo(X(55.3), 89.2)
    ctx.lineTo(X(55), 98.5)
    ctx.quadraticCurveTo(X(54.8), 100, X(53), 100)
    ctx.lineTo(X(48.5), 99.5)
    ctx.quadraticCurveTo(X(47), 99.3, X(46.8), 98)
    ctx.closePath()
    ctx.moveTo(X(45.5), 90.6)
    ctx.lineTo(X(50.8), 92.5)
    ctx.lineTo(X(55.3), 90)
  }
  ctx.stroke()
  // the tie's knot and edges in the line gray
  lineStyle(ctx, INK, 0.85)
  ctx.beginPath()
  ctx.moveTo(62.4, 85.6)
  ctx.lineTo(65.2, 85.2)
  ctx.moveTo(63.7, 85.6)
  ctx.lineTo(61.4, 92.4)
  ctx.moveTo(63.9, 85.6)
  ctx.lineTo(66.1, 92.4)
  ctx.stroke()
  ctx.restore()
}

/** an "L" hand: the index finger up, the thumb out toward the body, three curled fingers as slanted loops on
 *  the outer side, over a coloured cuff. (x, y) = the index finger's base; m = 1 left hand, −1 right hand;
 *  tap 0..1 dips the hand and folds the finger */
function lHand(ctx: Ctx, x: number, y: number, m: number, tap: number, cuff: string): void {
  ctx.save()
  ctx.translate(x, y + tap * 2.6)
  ctx.scale(m, 1)
  ctx.fillStyle = cuff
  ctx.beginPath()
  ctx.ellipse(0.8, 7.3, 5, 2.4, -0.15, 0, TAU)
  ctx.fill()
  lineStyle(ctx, INK, 0.9)
  ctx.fillStyle = K.bg
  const top = -13.6 + tap * 7
  ctx.beginPath()
  ctx.moveTo(-1.4, -4)
  ctx.lineTo(-1.4, top)
  ctx.arc(-0.05, top, 1.35, Math.PI, 0)
  ctx.lineTo(2, -0.6)
  ctx.lineTo(7.4, -4.4)
  ctx.arc(7.9, -3.5, 1, -2.1, 1)
  ctx.lineTo(5.75, 1.6)
  ctx.quadraticCurveTo(4.6, 3.6, 4.2, 5.2)
  ctx.quadraticCurveTo(4, 6.4, 1.6, 6.5)
  ctx.lineTo(-6.75, 6.3)
  ctx.quadraticCurveTo(-9.6, 5, -9.9, -0.5)
  ctx.lineTo(-8.3, -4)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  // the curled fingers, nearest the index finger first so the outer ones overlap them
  for (const [cx, cy] of [
    [-3, -4.9],
    [-5.2, -3.4],
    [-7.7, -1.5],
  ] as const) {
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(0.5)
    ctx.beginPath()
    ctx.roundRect(-0.95, -2.8, 1.9, 5.6, 0.95)
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}

/** synth mode: the man with the glasses, his two raised index fingers tapping the steps */
export function fingerPerson(ctx: Ctx, ox: number, coat: string, cuff: string, tapL: number, tapR: number): void {
  jacket(ctx, ox, coat)
  manHead(ctx, ox, 0)
  lHand(ctx, ox + 27, 95, 1, tapL, cuff)
  lHand(ctx, ox + 100, 95, -1, tapR, cuff)
}

// ── drum: the gorillas ──────────────────────────────────────────────────────────────────────────────────────

const STAND = '#999c9a'
const SHELL = '#566064'
const RIM = '#6c777c'
const HEAD = '#37342e'
const BRASS = '#7e5f3c'

/** a fist round a stick: a cloud with three knuckle bumps, the thumb curled in front (manual p.49, 25×) */
const FIST = [
  -1.6, -6.2, -0.8, -7.6, 0.8, -7.8, 2.2, -6.8, 3.2, -5.4, 4.8, -5, 6.6, -3.4, 7, -1, 6.2, 1.2, 4.4, 2.6, 4.2, 3.8, 3.4,
  5.8, 1.2, 7.8, -1.6, 7.8, -3.6, 6.2, -6, 4.2, -7, 1.8, -6.6, 0, -6.4, -1.6, -5.2, -2.8, -4.2, -2.2, -4.4, -3.6, -3.2,
  -4.8, -1.8, -4.8, -1.6, -6.2,
]
const THUMB = [3.2, -4.8, 0.4, -3, -0.4, -0.6, 0.8, 1.2, 2.6, 1, 3.8, -0.2]
const CURL = [-3.2, 3.6, -1.8, 4.6, -1, 3.6, -1.2, 2.6, 0, 2.4, 1, 2.2]

function fist(ctx: Ctx, x: number, y: number, m: number, sx: number, sy: number, ex: number, ey: number): void {
  // the stick first (the fist covers its butt), with its bead tip
  seg(ctx, sx, sy, ex, ey, BRASS, 1.7)
  dot(ctx, ex, ey, 1.25, BRASS)
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(m * 1.1, 1.1)
  ctx.fillStyle = K.bg
  lineStyle(ctx, INK, 1)
  ctx.beginPath()
  smooth(ctx, FIST, 0)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  smooth(ctx, THUMB, 0)
  smooth(ctx, CURL, 0)
  ctx.stroke()
  ctx.restore()
}

/** a cowbell: a concave-sided bell with a handle, rotated by a */
function bell(ctx: Ctx, x: number, y: number, a: number, color: string): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(a)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(-1.6, -6.6)
  ctx.lineTo(1.6, -6.6)
  ctx.quadraticCurveTo(2.2, 3, 5.8, 5.6)
  ctx.quadraticCurveTo(6.2, 6.4, 5.4, 6.6)
  ctx.lineTo(-5.4, 6.6)
  ctx.quadraticCurveTo(-6.2, 6.4, -5.8, 5.6)
  ctx.quadraticCurveTo(-2.2, 3, -1.6, -6.6)
  ctx.fill()
  seg(ctx, 0, -6.6, 0, -10.6, color, 1.2)
  ctx.restore()
}

function tom(ctx: Ctx, x0: number, x1: number, top: number, bot: number): void {
  const cx = (x0 + x1) / 2
  ctx.fillStyle = SHELL
  ctx.beginPath()
  ctx.moveTo(x0, top + 0.5)
  ctx.quadraticCurveTo(cx, top - 0.6, x1, top + 0.2)
  ctx.lineTo(x1 + 0.4, bot)
  ctx.lineTo(x0 + 0.6, bot)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = RIM
  ctx.beginPath()
  ctx.ellipse(cx + 0.5, bot + 0.6, (x1 - x0) / 2 + 0.2, 2.1, -0.05, 0, TAU)
  ctx.fill()
  lineStyle(ctx, K.bg, 0.7)
  ctx.beginPath()
  for (const k of [0.25, 0.75]) {
    const x = x0 + (x1 - x0) * k
    ctx.moveTo(x, top + 0.6)
    ctx.lineTo(x, top + 2.4)
    ctx.moveTo(x + 0.3, bot - 2.6)
    ctx.lineTo(x + 0.3, bot - 0.8)
  }
  ctx.stroke()
}

/** the kit (left performer's coordinates + ox); kick = seconds since the last kick (∞ = none), shown = whether
 *  the starburst is up */
function kit(ctx: Ctx, ox: number, burst: number): void {
  ctx.save()
  ctx.translate(ox, 0)
  // crash on its boom stand
  lineStyle(ctx, STAND, 1)
  ctx.beginPath()
  ctx.moveTo(45.7, 85.4)
  ctx.lineTo(39.3, 107.9)
  ctx.moveTo(37.9, 100)
  ctx.lineTo(42.1, 101.4)
  ctx.lineTo(42.1, 137.9)
  ctx.lineTo(35, 140.7)
  ctx.moveTo(42.1, 137.9)
  ctx.lineTo(48.6, 140.7)
  // tom mount
  ctx.moveTo(60, 101.1)
  ctx.lineTo(69.3, 101.1)
  ctx.moveTo(60, 99.8)
  ctx.lineTo(60, 102.4)
  ctx.moveTo(69.3, 99.8)
  ctx.lineTo(69.3, 102.4)
  ctx.moveTo(64.3, 101.1)
  ctx.lineTo(64.3, 113.6)
  // hi-hat stand
  ctx.moveTo(88.6, 90.3)
  ctx.lineTo(88.6, 130.7)
  ctx.lineTo(84.6, 132.9)
  ctx.moveTo(88.6, 130.7)
  ctx.lineTo(94.6, 134)
  ctx.moveTo(88.6, 114)
  ctx.lineTo(91.9, 114)
  ctx.stroke()
  dot(ctx, 37.9, 100, 1.5, SHELL)
  dot(ctx, 91.9, 114, 1.5, SHELL)
  tom(ctx, 47.3, 61, 95.2, 106.4)
  tom(ctx, 67.1, 81.2, 94.4, 106)
  // bass drum: the shell behind with its band marks, the dark head in front
  dot(ctx, 65, 128.6, 14, SHELL)
  lineStyle(ctx, K.bg, 0.9)
  ctx.beginPath()
  for (const a of [2.35, 2.85, 3.4, 3.95]) {
    ctx.moveTo(65 + Math.cos(a) * 10.5, 128.6 + Math.sin(a) * 10.5)
    ctx.lineTo(65 + Math.cos(a) * 14.2, 128.6 + Math.sin(a) * 14.2)
  }
  ctx.stroke()
  dot(ctx, 69.6, 132.1, 14.1, HEAD)
  if (burst > 0) {
    lineStyle(ctx, K.cream, 0.9)
    ctx.beginPath()
    for (const a of [-1.66, -0.44, 0.61, 1.66, 2.62, 3.58]) {
      const r0 = 2.2 * burst
      const r1 = 4.7 * burst
      ctx.moveTo(69.6 + Math.cos(a) * r0, 129.3 + Math.sin(a) * r0)
      ctx.lineTo(69.6 + Math.cos(a) * r1, 129.3 + Math.sin(a) * r1)
    }
    ctx.stroke()
  }
  // hi-hat pair
  ctx.fillStyle = BRASS
  ctx.beginPath()
  ctx.moveTo(82, 99.4)
  ctx.quadraticCurveTo(84, 98.6, 88.6, 96.2)
  ctx.quadraticCurveTo(93, 98.4, 97.9, 98.8)
  ctx.lineTo(97.9, 99.8)
  ctx.lineTo(82, 99.9)
  ctx.closePath()
  ctx.moveTo(82, 101.4)
  ctx.lineTo(97.9, 101.3)
  ctx.lineTo(97.9, 102.3)
  ctx.quadraticCurveTo(93, 102.8, 88.6, 104.8)
  ctx.quadraticCurveTo(84, 102.6, 82, 102.1)
  ctx.closePath()
  ctx.fill()
  // crash cymbal on top of its stand
  ctx.beginPath()
  ctx.ellipse(45.4, 85.7, 11.1, 4.6, -0.2, 0, TAU)
  ctx.fill()
  dot(ctx, 45.7, 85.4, 0.9, K.bg)
  ctx.restore()
}

/** the gorilla facing front: jaw, ears, cranium, the cream eye patch, brows, a small red mouth (or an "o") */
function frontHead(ctx: Ctx, oh: boolean): void {
  ctx.fillStyle = K.bg
  lineStyle(ctx, INK, 1)
  ctx.beginPath()
  ctx.moveTo(82.4, 58.4)
  ctx.quadraticCurveTo(85.4, 57, 85.2, 53.4)
  ctx.quadraticCurveTo(84.6, 48.4, 80.4, 48.4)
  ctx.quadraticCurveTo(78.6, 48.6, 77.9, 49.3)
  ctx.quadraticCurveTo(75.4, 43, 70, 42.9)
  ctx.quadraticCurveTo(64.4, 43, 61.3, 49.6)
  ctx.quadraticCurveTo(60.4, 48.2, 58.2, 48)
  ctx.quadraticCurveTo(54.4, 47.8, 54.3, 51.4)
  ctx.quadraticCurveTo(54.3, 55.6, 58.8, 57.4)
  ctx.quadraticCurveTo(52.4, 61.5, 52.8, 68)
  ctx.quadraticCurveTo(53.5, 79.5, 69.5, 79.4)
  ctx.quadraticCurveTo(86.5, 79.2, 86.5, 68)
  ctx.quadraticCurveTo(86.4, 61.2, 80.2, 57.8)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = K.cream
  ctx.beginPath()
  ctx.moveTo(63.6, 53.8)
  ctx.quadraticCurveTo(63.2, 49.5, 65.4, 48.2)
  ctx.quadraticCurveTo(67.5, 46.6, 69.6, 47.4)
  ctx.quadraticCurveTo(70.6, 47.8, 71.2, 48.3)
  ctx.quadraticCurveTo(72.4, 47.2, 74, 47.6)
  ctx.quadraticCurveTo(76.4, 48.6, 76.2, 51.4)
  ctx.quadraticCurveTo(76, 54.6, 72.5, 55)
  ctx.lineTo(67, 55.1)
  ctx.quadraticCurveTo(63.8, 55, 63.6, 53.8)
  ctx.fill()
  dot(ctx, 67.1, 51.1, 1.65, K.bg)
  dot(ctx, 71.2, 51.1, 1.65, K.bg)
  seg(ctx, 66.6, 56.4, 68, 58, BRASS, 0.9)
  seg(ctx, 72.6, 56.4, 71, 57.9, BRASS, 0.9)
  lineStyle(ctx, K.red, 0.95)
  ctx.beginPath()
  if (oh) ctx.ellipse(69.8, 70.8, 1.6, 1.9, 0, 0, TAU)
  else {
    ctx.moveTo(67.1, 71.4)
    ctx.lineTo(72.6, 70.4)
    ctx.lineTo(72.9, 71.6)
  }
  ctx.stroke()
}

/** the gorilla turned to its right, grinning: the wide cream grin with its stitches */
function grinHead(ctx: Ctx): void {
  ctx.fillStyle = K.bg
  lineStyle(ctx, INK, 1)
  ctx.beginPath()
  ctx.moveTo(54.4, 58.6)
  ctx.quadraticCurveTo(52.4, 66, 55, 72.5)
  ctx.quadraticCurveTo(58.5, 78.2, 67.5, 78)
  ctx.quadraticCurveTo(78.5, 77.5, 81.4, 72)
  ctx.quadraticCurveTo(82.8, 66.5, 81.2, 62)
  ctx.quadraticCurveTo(80.6, 60.5, 80.9, 60.4)
  ctx.quadraticCurveTo(86.6, 60.2, 87.5, 55.7)
  ctx.quadraticCurveTo(87.8, 50.6, 83.8, 48.6)
  ctx.quadraticCurveTo(79.8, 47.4, 77.3, 52.6)
  ctx.quadraticCurveTo(78.4, 46.2, 75.1, 43.6)
  ctx.quadraticCurveTo(71.5, 40.6, 65.1, 42.9)
  ctx.lineTo(60.1, 45.7)
  ctx.quadraticCurveTo(57, 45, 55.4, 47.2)
  ctx.quadraticCurveTo(53, 51.5, 54.4, 58.6)
  ctx.fill()
  ctx.stroke()
  // the inner ear
  lineStyle(ctx, '#4a4e50', 0.9)
  ctx.beginPath()
  ctx.moveTo(83.6, 51.2)
  ctx.quadraticCurveTo(80.6, 51.6, 80.6, 55.6)
  ctx.moveTo(80.8, 53.4)
  ctx.lineTo(83.2, 53.2)
  ctx.stroke()
  ctx.fillStyle = K.cream
  ctx.beginPath()
  ctx.moveTo(59.2, 52)
  ctx.quadraticCurveTo(58.4, 47, 62, 46.3)
  ctx.quadraticCurveTo(64.6, 45.6, 66, 46.6)
  ctx.quadraticCurveTo(68.2, 45.2, 70, 46.6)
  ctx.quadraticCurveTo(72, 48.5, 71.4, 51.5)
  ctx.quadraticCurveTo(70.8, 53.8, 67.5, 53.6)
  ctx.lineTo(61.5, 53.5)
  ctx.quadraticCurveTo(59.4, 53.4, 59.2, 52)
  // the grin
  ctx.moveTo(52.8, 60.6)
  ctx.quadraticCurveTo(59, 62.4, 65.1, 62.1)
  ctx.quadraticCurveTo(72, 61, 77.4, 62.6)
  ctx.quadraticCurveTo(78.6, 66.5, 75.8, 70)
  ctx.quadraticCurveTo(72.5, 73.6, 66, 73.2)
  ctx.quadraticCurveTo(57.5, 72.4, 54.2, 68)
  ctx.quadraticCurveTo(52.4, 64.5, 52.8, 60.6)
  ctx.fill()
  dot(ctx, 63, 49.7, 1.5, K.bg)
  dot(ctx, 67.6, 49.7, 1.5, K.bg)
  seg(ctx, 61.4, 53.6, 62.3, 55.7, BRASS, 0.9)
  seg(ctx, 65.1, 55.7, 67.1, 56.4, BRASS, 0.9)
  // stitches: an x and four +
  lineStyle(ctx, K.bg, 0.85)
  ctx.beginPath()
  ctx.moveTo(55, 64.1)
  ctx.lineTo(56.8, 65.9)
  ctx.moveTo(56.8, 64.1)
  ctx.lineTo(55, 65.9)
  ctx.moveTo(55.9, 65)
  for (const [x, y] of [
    [59.4, 66.7],
    [64.1, 67.9],
    [68.7, 68.1],
    [73, 67.6],
  ] as const) {
    ctx.lineTo(x + 1.1, y)
    ctx.moveTo(x - 1.1, y)
    ctx.lineTo(x + 1.1, y)
    ctx.moveTo(x, y - 1.2)
    ctx.lineTo(x, y + 1.2)
    ctx.moveTo(x + 1.1, y)
  }
  ctx.stroke()
}

export interface GorillaPose {
  /** sticks raised (the manual's right gorilla) or low (its left one) */
  up: boolean
  /** turned and grinning, else facing front */
  grin: boolean
  /** front face only: the open red "o" */
  oh: boolean
  /** head drop in px (a 1-px bob on the hits) */
  bob: number
  /** 0 = no starburst, else its size 0..1 */
  burst: number
}

/** drum mode: one gorilla at its kit; ox = 0 left, 192 right; bell brown + tilted (left) or gray (right) */
export function gorilla(ctx: Ctx, ox: number, p: GorillaPose, brassBell: boolean): void {
  if (brassBell) bell(ctx, ox + 24, 39.6, 0.29, BRASS)
  else bell(ctx, ox + 18.4, 40, 0, HEAD)
  kit(ctx, ox, p.burst)
  ctx.save()
  ctx.translate(ox, p.bob)
  if (p.grin) grinHead(ctx)
  else frontHead(ctx, p.oh)
  ctx.restore()
  if (p.up) {
    fist(ctx, ox + 39, 42.5, 1, ox + 43.7, 39.3, ox + 59.4, 29.7)
    fist(ctx, ox + 100.9, 52.9, -1, ox + 96.6, 45.7, ox + 85.9, 32.9)
  } else {
    fist(ctx, ox + 26.8, 78.6, 1, ox + 30.2, 73.4, ox + 41.4, 58.6)
    fist(ctx, ox + 116, 85, -1, ox + 113, 86.4, ox + 95, 91.7)
  }
}
