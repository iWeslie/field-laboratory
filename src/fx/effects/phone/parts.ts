// the phone illustration's small parts (field guide p. 26), hand-placed in screen units like art.ts: the lcd
// figures, the grip port, the coiled cord, the switch panel, the window lamps, the latch ring and the callout tags.
import { drawText } from '../../../device/screens/type'
import { INK, LW } from './art'

const TAU = Math.PI * 2

// the handset's front face frame: u along the top edge, v down the left edge, origin at its top-left corner
const FU = [0.922, 0.385] as const
const FV = [-0.317, 0.948] as const
const FO = [120.4, 25.8] as const

/** the lcd's "031": rounded seven-segment-ish figures in the face's sheared frame (static on the device) */
export function lcd(g: CanvasRenderingContext2D): void {
  g.save()
  g.transform(FU[0], FU[1], FV[0], FV[1], FO[0], FO[1])
  g.strokeStyle = INK.red
  g.lineWidth = 0.95
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.beginPath()
  // 0: a rounded oval 2.9 × 3.7
  g.roundRect(3.85, 2.22, 2.9, 3.7, 1.35)
  // 3: top arc, a short middle tick, the lower bowl
  const x3 = 9.05
  const t3 = 2.3
  const m3 = 4.15
  const b3 = 6.0
  g.moveTo(x3, t3 + 0.75)
  g.arcTo(x3, t3, x3 + 1.3, t3, 0.95)
  g.arcTo(x3 + 2.6, t3, x3 + 2.6, t3 + 0.95, 0.95)
  g.arcTo(x3 + 2.6, m3, x3 + 1.4, m3, 0.9)
  g.lineTo(x3 + 0.85, m3)
  g.moveTo(x3 + 1.4, m3)
  g.arcTo(x3 + 2.6, m3, x3 + 2.6, m3 + 0.95, 0.9)
  g.arcTo(x3 + 2.6, b3, x3 + 1.3, b3, 0.95)
  g.arcTo(x3, b3, x3, b3 - 0.9, 0.95)
  g.lineTo(x3, b3 - 0.75)
  // 1
  g.moveTo(14.13, 2.5)
  g.lineTo(14.13, 6.15)
  g.stroke()
  g.restore()
}

/** the grip's port: an ochre ring */
export function port(g: CanvasRenderingContext2D): void {
  g.beginPath()
  g.ellipse(115.05, 103.6, 1.3, 1.95, 0.28, 0, TAU)
  g.strokeStyle = INK.ochre
  g.lineWidth = 1.0
  g.stroke()
}

/** the red coiled cord: a straight drop from the grip, four loops, then a lazy loop on the floor */
export function cord(g: CanvasRenderingContext2D): void {
  // shadow on the cabinet's foot
  g.beginPath()
  g.moveTo(119.6, 129.9)
  g.quadraticCurveTo(121.3, 129.0, 121.3, 124.4)
  g.strokeStyle = INK.shadow
  g.lineWidth = LW.cord
  g.lineCap = 'round'
  g.stroke()
  g.beginPath()
  g.moveTo(113.68, 116.0)
  g.lineTo(113.68, 119.2)
  const cx = 113.68
  const rx = 3.1
  const ry = 0.95
  for (let k = 0; k < 4; k++) {
    const cy = 120.16 + k * 3.88
    // over the top from the centre, round the left, back along the bottom to the right
    g.ellipse(cx, cy, rx, ry, 0, -Math.PI / 2 - (k === 0 ? 0 : 0.35), Math.PI * 0.12, true)
    // the descent on the right to the next loop
    const ex = cx + rx * Math.cos(Math.PI * 0.12)
    const ey = cy + ry * Math.sin(Math.PI * 0.12)
    if (k < 3) g.bezierCurveTo(ex + 1.5, ey + 0.6, ex + 1.5, ey + 2.6, cx + 0.6, cy + 3.88 - ry - 0.05)
    else g.bezierCurveTo(ex + 0.9, ey + 0.6, ex + 0.6, ey + 1.6, 115.9, 135.3)
  }
  g.lineTo(113.4, 138.1)
  g.lineTo(106.2, 140.6)
  g.bezierCurveTo(103.2, 141.7, 99.0, 141.6, 98.7, 139.0)
  g.bezierCurveTo(98.6, 137.6, 100.0, 136.9, 101.6, 136.2)
  g.lineTo(109.1, 133.3)
  g.strokeStyle = INK.red
  g.lineJoin = 'round'
  g.stroke()
}

/** the switch panel's parts: switch square feet, the red toggle, gray + blue knobs, the drawer with its ochre bar */
export function panel(g: CanvasRenderingContext2D): void {
  // the switch's two feet under its square housing
  block(g, 185.1, 98.0, 1.6, 2.6, INK.body, 0, 0)
  block(g, 187.1, 97.4, 1.6, 2.6, INK.body, 0, 0)
  // red toggle (two slots), gray + blue knobs (one notch each, open to the right)
  block(g, 189.3, 93.1, 3.4, 4.6, INK.red, 2, 0.4)
  block(g, 192.55, 96.2, 2.9, 3.9, INK.hand, 1, 0.62)
  block(g, 192.65, 87.2, 2.9, 3.6, INK.blue, 1, 0.62)
  // drawer
  g.strokeStyle = INK.hand
  g.lineWidth = LW.thin
  g.lineCap = 'round'
  g.beginPath()
  g.moveTo(181.8, 104.2)
  g.lineTo(195.1, 99.3)
  g.lineTo(195.1, 105.3)
  g.moveTo(192.6, 100.4)
  g.lineTo(195.1, 101.7)
  g.moveTo(192.6, 104.0)
  g.lineTo(195.1, 105.3)
  g.moveTo(181.8, 109.5)
  g.lineTo(195.1, 104.6)
  g.moveTo(181.8, 111.2)
  g.lineTo(196.6, 105.8)
  g.stroke()
  g.strokeStyle = INK.ochre
  g.lineWidth = 1.5
  g.lineCap = 'butt'
  g.beginPath()
  g.moveTo(181.8, 106.7)
  g.lineTo(195.1, 101.8)
  g.stroke()
}

/** a small rounded block leaning with the face (top edge slope −0.25), cut by `slots` dark slits that start at
 *  `from` of its width and run out to 0.88 (or through the right edge for a notch, from ≥ 0.6) */
function block(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  slots: number,
  from: number,
): void {
  const sk = -0.25
  g.save()
  g.transform(1, sk, 0, 1, 0, -sk * x)
  g.fillStyle = fill
  g.beginPath()
  g.roundRect(x, y, w, h, Math.min(0.75, w * 0.3))
  g.fill()
  g.fillStyle = INK.bg
  const to = from >= 0.6 ? 1.05 : 0.88
  for (let i = 0; i < slots; i++) {
    const sy = y + (h * (i + 1)) / (slots + 1) - 0.28
    g.fillRect(x + w * from, sy, w * (to - from), 0.56)
  }
  g.restore()
}

/** the window's two blue lamps */
export function lamps(g: CanvasRenderingContext2D): void {
  g.strokeStyle = INK.blue
  g.lineWidth = 0.95
  g.beginPath()
  g.ellipse(155.62, 110.5, 0.98, 1.27, 0.2, 0, TAU)
  g.moveTo(156.6, 114.2)
  g.ellipse(155.6, 114.2, 0.98, 1.27, 0.2, 0, TAU)
  g.stroke()
}

/** the latch: the slot's shadow strip and the pale ring hanging in it (the slot outline is in art.ts) */
export function latch(g: CanvasRenderingContext2D): void {
  g.fillStyle = INK.key
  g.beginPath()
  g.roundRect(184.7, 64.6, 0.95, 10.9, 0.45)
  g.fill()
  g.beginPath()
  g.ellipse(183.7, 73.75, 1.15, 1.6, 0, 0, TAU)
  g.strokeStyle = INK.pale
  g.lineWidth = 0.8
  g.stroke()
}

/** a callout tag: a filled square (or a word plate) with black bold capitals */
export function tag(
  g: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  ink: string = INK.bg,
): void {
  g.fillStyle = fill
  g.fillRect(x, y, w, h)
  // the plates' bold capitals: a heavier pen and a wider set than the screen labels
  const cap = s.length > 1 ? 5.4 : 5.6
  const sx = s.length > 1 ? 1.15 : 1.12
  g.save()
  g.translate(x + w / 2, 0)
  g.scale(sx, 1)
  drawText(g, s, 0, y + (h - cap) / 2, cap, ink, {
    align: 'center',
    lw: s.length > 1 ? 0.95 : 1.05,
    track: s.length > 1 ? 0.42 : undefined,
  })
  g.restore()
}

/** leader lines + arrowheads of the four tags */
export function leaders(g: CanvasRenderingContext2D): void {
  g.lineWidth = LW.thin
  g.lineCap = 'butt'
  g.lineJoin = 'miter'
  g.strokeStyle = INK.hand
  g.beginPath()
  // tone: from the blue tag down, across to the grip
  g.moveTo(86.3, 88.6)
  g.lineTo(86.3, 94.3)
  g.lineTo(95.5, 103.4)
  g.lineTo(104.8, 103.4)
  // baud: from the latch to the "b" tag
  g.moveTo(189.6, 70.0)
  g.lineTo(222.1, 70.0)
  g.stroke()
  g.strokeStyle = INK.body
  g.beginPath()
  g.moveTo(202.6, 96.6)
  g.lineTo(222.2, 96.6)
  g.stroke()
  g.fillStyle = INK.hand
  g.beginPath()
  g.moveTo(104.4, 103.4)
  g.lineTo(108.2, 101.2)
  g.lineTo(108.2, 105.6)
  g.closePath()
  g.fill()
  g.fillStyle = INK.body
  g.beginPath()
  g.moveTo(203.6, 96.6)
  g.lineTo(200.6, 94.5)
  g.lineTo(200.6, 98.7)
  g.closePath()
  g.fill()
}
