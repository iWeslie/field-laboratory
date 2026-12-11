// fazer scene, the static layer: every line placed off the live screen as TE shows it (the 1.6 press shot, the
// device in K 2:24–3:24; docs/research/anim-effects.md §10), in 320×160 screen units. the field draws this scene as
// neon tubes: thick strokes, some with a dark core (the chair, the toy's body), filled limbs on the believer.
// drawn once per screen scale into a bitmap (staticLayer); the moving bits live in scene.ts.
import { TAU } from '../../ui'

/** the scene's colours: the photo's cores toned back to what the panel emits (the camera blooms everything to
 *  white); salmon is the guide's own (#EC908B, the teaser text) */
export const FZ = {
  bg: '#0a0b08',
  cyan: '#2fd0cb',
  cream: '#d2e3e3',
  ground: '#2c4f4c',
  salmon: '#ec908b',
  pale: '#efc8c2',
  stickLow: '#4c4547',
  pink: '#dcb0e4',
  navy: '#18309a',
  rail: '#3fd6dc',
  outline: '#34434b',
  white: '#dbe6f0',
  block: '#55dde6',
  magenta: '#cf78dc',
  orange: '#d0704f',
  thread: '#9dbdc0',
  pointer: '#4e8d91',
  frame: '#3c3b47',
  boxDot: '#d6d0c6',
  glyphCyan: '#68c8cb',
  glyphPurple: '#8a64c6',
  glyphGreen: '#4cc39c',
  glyphOrange: '#d6744c',
  iconPurple: '#5e5272',
  iconPink: '#dcb4e2',
  iconWhite: '#d4dad8',
  rim: '#3dd4dc',
  dome: '#dde8e6',
  band: '#e2a6ad',
  slot: '#94636e',
  beam: '#ecbcbb',
} as const

export type G2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export function pen(g: G2D, color: string, lw: number): void {
  g.strokeStyle = color
  g.lineWidth = lw
  g.lineCap = 'round'
  g.lineJoin = 'round'
}

function poly(g: G2D, pts: number[]): void {
  g.moveTo(pts[0], pts[1])
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1])
}

/** a neon tube: the path in `color` at width w, then its dark core */
function tube(g: G2D, build: () => void, color: string, w: number, core: number): void {
  pen(g, color, w)
  g.beginPath()
  build()
  g.stroke()
  if (core <= 0) return
  pen(g, FZ.bg, core)
  g.beginPath()
  build()
  g.stroke()
}

function disc(g: G2D, x: number, y: number, r: number, color: string): void {
  g.fillStyle = color
  g.beginPath()
  g.arc(x, y, r, 0, TAU)
  g.fill()
}

// ---------------------------------------------------------------- left: the believer on the chair

function believer(g: G2D): void {
  // ground line and the stick leaning across it (pale above the ground, a dim shadow below)
  pen(g, FZ.ground, 1.1)
  g.beginPath()
  g.moveTo(27, 130.5)
  g.lineTo(99, 130.5)
  g.stroke()
  pen(g, FZ.stickLow, 1.2)
  g.beginPath()
  g.moveTo(84.6, 130.2)
  g.lineTo(73.6, 142.6)
  g.stroke()
  pen(g, FZ.pale, 1.8)
  g.beginPath()
  g.moveTo(105.6, 106.4)
  g.lineTo(86.2, 128.2)
  g.stroke()

  // the chair: back post with its bend, the front post, both feet curling up at the toe, the seat
  tube(
    g,
    () => {
      poly(g, [59.6, 88.6, 52, 95.6, 52, 127, 66.4, 127])
      g.quadraticCurveTo(68.6, 127, 69.6, 124.8)
      poly(g, [76.2, 104.8, 76.2, 127, 85.4, 127])
      g.quadraticCurveTo(87.6, 127, 88.6, 124.9)
    },
    FZ.cream,
    4.2,
    1.0,
  )
  pen(g, FZ.cream, 2)
  g.beginPath()
  g.moveTo(54, 104.6)
  g.lineTo(76.2, 104.6)
  g.stroke()

  // the lap: filled, the left hip curving down to the seat, the knee bulging out to the right
  g.fillStyle = FZ.cyan
  g.beginPath()
  poly(g, [64.5, 86, 64.5, 88.5])
  g.quadraticCurveTo(64.3, 92.4, 61.6, 94.6)
  poly(g, [60.4, 100.6, 61.4, 102.6, 73.6, 102.6])
  g.quadraticCurveTo(78.6, 98.6, 80.2, 93)
  g.quadraticCurveTo(80.6, 88.4, 75.6, 86)
  g.closePath()
  g.fill()
  pen(g, FZ.cyan, 2.2)
  g.stroke()
  // the lap's dark folds
  pen(g, FZ.bg, 1.0)
  g.beginPath()
  g.moveTo(66.4, 91)
  g.lineTo(63.4, 99.6)
  g.moveTo(77, 89.8)
  g.quadraticCurveTo(76.4, 94.4, 72.8, 98.4)
  g.stroke()
  disc(g, 63, 101.3, 0.75, FZ.bg)

  // torso: two walls and the thick spine between them (the gaps read as dark slits)
  pen(g, FZ.cyan, 2.4)
  g.beginPath()
  g.moveTo(64.5, 74.4)
  g.lineTo(64.5, 88.6)
  g.moveTo(75.5, 74.6)
  g.lineTo(75.5, 86.2)
  g.stroke()
  pen(g, FZ.cyan, 6.3)
  g.lineCap = 'butt'
  g.beginPath()
  g.moveTo(70.2, 71.6)
  g.lineTo(70.3, 93.4)
  g.stroke()

  // arms: the left one a long tapered wing, the right one out and up to the toy
  g.fillStyle = FZ.cyan
  g.beginPath()
  poly(g, [40.6, 69.8, 62, 69.9, 62, 75.1, 41, 71.7])
  g.arc(40.7, 70.75, 0.95, Math.PI / 2, (3 * Math.PI) / 2)
  g.closePath()
  g.fill()
  pen(g, FZ.cyan, 3)
  g.beginPath()
  poly(g, [71, 72.3, 88.3, 72.3, 95.4, 61.8])
  g.stroke()
  pen(g, FZ.cyan, 2.4)
  g.beginPath()
  g.moveTo(86.2, 52.8)
  g.lineTo(88.6, 55.6)
  g.stroke()

  // head: a ring with the eye ring tucked against its right side
  pen(g, FZ.cyan, 2.2)
  g.beginPath()
  g.arc(67.6, 64.6, 8.1, 0, TAU)
  g.stroke()
  g.beginPath()
  g.arc(71, 65.2, 2.5, 0, TAU)
  g.stroke()

  // the pink tongue at the chest
  g.fillStyle = FZ.pink
  g.beginPath()
  g.ellipse(81, 77.7, 2.9, 1.55, -0.08, 0, TAU)
  g.fill()

  // the toy craft: a tube body nose up-left, a straight wing across it
  tube(
    g,
    () => {
      g.moveTo(91.8, 46.8)
      g.lineTo(101.8, 63.6)
    },
    FZ.pale,
    4.0,
    0,
  )
  pen(g, FZ.bg, 1.0)
  g.beginPath()
  g.moveTo(92.9, 48.9)
  g.lineTo(97.4, 56.6)
  g.stroke()
  pen(g, FZ.pale, 2.4)
  g.beginPath()
  g.moveTo(85.6, 59.2)
  g.lineTo(109.2, 55)
  g.stroke()
}

// ---------------------------------------------------------------- top: the phaser gun, its beam and the ring

/** where the beam leaves the gun, the ring (the notch), and the squiggle's span after it */
export const BEAM = { y: 44, x0: 203.5, ringX: 252.6, ringY: 44.5, sqX0: 255.8, sqX1: 304.2, sqY: 44.3 } as const

function gun(g: G2D): void {
  // the dim outline bracket around the top and the back
  pen(g, FZ.outline, 1)
  g.beginPath()
  g.moveTo(199, 31.2)
  g.lineTo(146, 31.2)
  g.quadraticCurveTo(140, 31.2, 135.6, 35.4)
  g.lineTo(133.1, 38.6)
  g.lineTo(133.5, 45)
  g.stroke()
  // the navy body
  g.fillStyle = FZ.navy
  g.fillRect(140.5, 38.3, 61, 13.4)
  // the top rail turning down into the muzzle
  pen(g, FZ.rail, 2)
  g.beginPath()
  g.moveTo(141, 35.4)
  g.lineTo(200.4, 35.4)
  g.quadraticCurveTo(203.4, 35.4, 203.4, 38.4)
  g.lineTo(203.4, 42.4)
  g.stroke()
  // trigger guard, grip, and the little hook under the front
  pen(g, FZ.cyan, 1.9)
  g.beginPath()
  g.moveTo(157.2, 44.6)
  g.lineTo(157.2, 50.4)
  g.quadraticCurveTo(157.2, 53.2, 154.2, 53.2)
  g.lineTo(142.6, 53.2)
  g.quadraticCurveTo(139.5, 53.2, 138.7, 50.1)
  g.moveTo(187.6, 50.2)
  g.quadraticCurveTo(188.8, 53.6, 192, 53.6)
  g.lineTo(195.4, 53.6)
  g.quadraticCurveTo(197.6, 53.6, 197.6, 52)
  g.quadraticCurveTo(197.6, 50.6, 194, 50.9)
  g.stroke()
  pen(g, FZ.cyan, 2)
  g.beginPath()
  g.moveTo(152.4, 53.8)
  g.lineTo(136.2, 72.6)
  g.stroke()
  // the two display blocks
  g.fillStyle = FZ.white
  g.fillRect(161.6, 43.6, 8.4, 6.6)
  g.fillStyle = FZ.block
  g.fillRect(177.5, 43.4, 12.6, 5.6)
  pen(g, FZ.navy, 0.8)
  g.lineCap = 'butt'
  g.beginPath()
  g.moveTo(162.4, 46.9)
  g.lineTo(169.2, 46.9)
  g.moveTo(181.7, 44)
  g.lineTo(181.7, 48.4)
  g.moveTo(185.8, 44)
  g.lineTo(185.8, 48.4)
  g.stroke()
  // the beam and its ring
  pen(g, FZ.magenta, 2)
  g.beginPath()
  g.moveTo(BEAM.x0, BEAM.y)
  g.lineTo(BEAM.ringX - 2.6, BEAM.y)
  g.stroke()
  pen(g, FZ.magenta, 1.6)
  g.beginPath()
  g.ellipse(BEAM.ringX, BEAM.ringY, 2.4, 4.9, 0, 0, TAU)
  g.stroke()
}

// ---------------------------------------------------------------- centre: the drop line and the onlookers

function onlookers(g: G2D): void {
  disc(g, 167.6, 66, 1.7, FZ.orange)
  disc(g, 167.6, 78, 1.8, FZ.cyan)
  pen(g, FZ.thread, 1.5)
  g.beginPath()
  g.moveTo(167.6, 80.4)
  g.lineTo(167.6, 93.4)
  g.stroke()
  // the adult, looking through something on a stick
  pen(g, FZ.pointer, 1)
  g.beginPath()
  g.moveTo(171.1, 100.4)
  g.lineTo(180.5, 100.4)
  g.moveTo(183.4, 100.4)
  g.arc(182, 100.4, 1.4, 0, TAU)
  g.stroke()
  person(g, 167.6, 100, 3.5, 105.6, 121, 6.6, 5.4, 1.9)
  // the child
  person(g, 191, 113.6, 2.5, 117.4, 127, 5, 3.5, 1.3)
}

/** an outlined figure: head (cx, hy, hr), torso from top to hip (width tw), arms as long ovals beside it, legs to
 *  the ground with white feet */
function person(
  g: G2D,
  cx: number,
  hy: number,
  hr: number,
  top: number,
  hip: number,
  tw: number,
  armR: number,
  armW: number,
): void {
  const half = tw / 2
  pen(g, FZ.cyan, hr > 3 ? 1.9 : 1.6)
  g.beginPath()
  g.arc(cx, hy, hr, 0, TAU)
  g.moveTo(cx - half, hip)
  g.lineTo(cx - half, top + half * 0.8)
  g.quadraticCurveTo(cx - half, top, cx, top)
  g.quadraticCurveTo(cx + half, top, cx + half, top + half * 0.8)
  g.lineTo(cx + half, hip)
  g.closePath()
  const ay = (top + hip) / 2 + armR * 0.1
  g.moveTo(cx - half - armW * 0.4 + armW, ay)
  g.ellipse(cx - half - armW * 0.4, ay, armW, armR, 0, 0, TAU)
  g.moveTo(cx + half + armW * 0.4 + armW, ay - armR * 0.15)
  g.ellipse(cx + half + armW * 0.4, ay - armR * 0.15, armW, armR, 0, 0, TAU)
  g.stroke()
  const foot = 137
  const lx0 = cx - half * 0.68
  const rx0 = cx + half * 0.75
  g.lineWidth = hr > 3 ? 1.9 : 1.6
  g.beginPath()
  g.moveTo(lx0, hip)
  g.lineTo(lx0 - half * 0.3, foot - 0.2)
  g.moveTo(rx0, hip)
  g.lineTo(rx0 + half * 0.43, foot - 0.2)
  g.stroke()
  disc(g, lx0 - half * 0.3, foot, 1, FZ.white)
  disc(g, rx0 + half * 0.43, foot, 1, FZ.white)
}

// ---------------------------------------------------------------- right: the glyph panel's frame + icons

/** readout anchors in the panel: the orange one on top, then three in a row */
export const PANEL = {
  top: [254.4, 69.2],
  row: [
    [233.8, 76.6],
    [254.6, 76.6],
    [279.4, 76.6],
  ],
} as const

function panel(g: G2D): void {
  pen(g, FZ.frame, 1.1)
  g.beginPath()
  g.moveTo(292, 61)
  g.lineTo(224.5, 61)
  g.quadraticCurveTo(222.2, 61, 222.2, 63.3)
  g.lineTo(222.2, 84.7)
  g.quadraticCurveTo(222.2, 87, 224.5, 87)
  g.lineTo(292, 87)
  g.stroke()
  disc(g, 219.8, 66.2, 1.1, FZ.boxDot)
  disc(g, 219.8, 77.6, 1.1, FZ.boxDot)
  // the icons under the readouts: a dim bar, a pink blob, a white ring
  pen(g, FZ.iconPurple, 1.4)
  g.beginPath()
  g.moveTo(231.2, 83.6)
  g.lineTo(236.2, 83.6)
  g.stroke()
  g.fillStyle = FZ.iconPink
  g.beginPath()
  g.ellipse(254.2, 83.5, 1.9, 1.3, 0, 0, TAU)
  g.fill()
  pen(g, FZ.iconWhite, 1.2)
  g.beginPath()
  g.arc(279.4, 83.6, 1.7, 0, TAU)
  g.stroke()
}

// ---------------------------------------------------------------- the saucer (moves: drawn live)

/** rest position: the rim's centre (the press shot); the rim runs 224…279, the dome tops out at 113.5 */
export const SAUCER = { x: 251.5, y: 124.6, under: 5.4 } as const

/** the saucer with its rim centre at (x, y), alpha a */
export function saucer(g: CanvasRenderingContext2D, x: number, y: number, a = 1): void {
  const dx = x - SAUCER.x
  const dy = y - SAUCER.y
  g.save()
  g.globalAlpha *= a
  g.translate(dx, dy)
  // dome: cream, the salmon band across its foot with a dark slot
  g.beginPath()
  g.moveTo(238.2, 121.2)
  g.bezierCurveTo(239.8, 115.8, 243.2, 112.8, 251.4, 112.6)
  g.bezierCurveTo(259.6, 112.8, 263, 115.8, 264.6, 121.2)
  g.closePath()
  g.fillStyle = FZ.dome
  g.fill()
  g.save()
  g.clip()
  g.fillStyle = FZ.band
  g.fillRect(236, 117.4, 31, 4)
  g.fillStyle = FZ.slot
  g.fillRect(248.6, 118.4, 6, 1.7)
  g.restore()
  // the rim: a flat lens, sharp tips, a shallow keel underneath
  pen(g, FZ.rim, 2)
  g.beginPath()
  g.moveTo(224, 124)
  g.bezierCurveTo(229.6, 121.6, 235, 120.9, 241, 120.8)
  g.lineTo(262, 120.8)
  g.bezierCurveTo(268, 120.9, 273.4, 121.6, 279, 124)
  g.bezierCurveTo(272, 126.6, 265.6, 127.8, 258.6, 128.8)
  g.lineTo(251.5, 130)
  g.lineTo(244.4, 128.8)
  g.bezierCurveTo(237.4, 127.8, 231, 126.6, 224, 124)
  g.closePath()
  g.stroke()
  g.restore()
}

// ---------------------------------------------------------------- static layer cache

export function drawStatic(g: G2D): void {
  g.save()
  believer(g)
  gun(g)
  onlookers(g)
  panel(g)
  g.restore()
}

export interface StaticCache {
  scale: number
  bmp: OffscreenCanvas | HTMLCanvasElement
}

/** blit the static scene, rendering it once per device-pixel scale */
export function staticLayer(g: CanvasRenderingContext2D, mem: { layer?: StaticCache }): void {
  const tr = g.getTransform()
  const scale = Math.round(Math.hypot(tr.a, tr.b) * 100) / 100
  if (!mem.layer || mem.layer.scale !== scale) {
    const w = Math.max(1, Math.ceil(320 * scale))
    const h = Math.max(1, Math.ceil(160 * scale))
    let bmp: OffscreenCanvas | HTMLCanvasElement
    if (typeof OffscreenCanvas !== 'undefined') bmp = new OffscreenCanvas(w, h)
    else {
      bmp = document.createElement('canvas')
      bmp.width = w
      bmp.height = h
    }
    const c = bmp.getContext('2d') as G2D | null
    if (c) {
      c.setTransform(scale, 0, 0, scale, 0, 0)
      drawStatic(c)
    }
    mem.layer = { scale, bmp }
  }
  g.drawImage(mem.layer.bmp, 0, 0, 320, 160)
}
