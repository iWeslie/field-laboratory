// nitro scene, redrawn off the guide (p. 26, measured at 10 px/pt on the 320×160 grid): a night drive from the
// driver's seat — the roof line and mirror mount, the rear-view mirror (a city skyline spilling past its frame,
// the car behind, two glare stripes), the dashboard sweep in dark maroon, the gear stick with its Q knob, and the
// right-hand console (radio lamps, slot). all static on the device except the radio lamps (see screen.ts).
import { drawText } from '../../../device/screens/type'
import { FX_PAL, TAU } from '../../ui'

const ROOF = '#1a1f21'
const DASH = '#261a1e'
const OCHRE = FX_PAL.ochre

// ---------------------------------------------------------------- roof + mirror mount

export function cabin(g: CanvasRenderingContext2D): void {
  g.save()
  g.lineJoin = 'round'
  g.lineCap = 'butt'
  g.strokeStyle = ROOF
  g.lineWidth = 1.3
  g.beginPath()
  g.moveTo(10.2, 8.75)
  g.lineTo(16.5, 9.15)
  g.lineTo(69.8, 16.83)
  g.lineTo(131.8, 16.83)
  g.moveTo(182.2, 16.83)
  g.lineTo(246.7, 16.83)
  g.lineTo(302.5, 9.15)
  g.lineTo(309.5, 8.75)
  g.stroke()
  // the mount: a trapezoid hanging off the roof
  g.beginPath()
  g.moveTo(131.2, 14.42)
  g.lineTo(182.7, 14.42)
  g.lineTo(177.3, 19.25)
  g.lineTo(136.7, 19.25)
  g.closePath()
  g.stroke()
  g.restore()
}

// ---------------------------------------------------------------- the rear-view mirror

type Box = [number, number, number, number, string] // x0 y0 x1 y1 fill (bottoms run to the street line)
const STREET = 45.7
const CITY: Box[] = [
  // the low band, past both ends of the frame
  [107.1, 40.2, 109.9, STREET, '#2e4258'],
  [109.9, 43.1, 113.6, STREET, '#1d2429'],
  [113.6, 42.2, 118.2, STREET, '#1d2429'],
  [118.2, 42.9, 123.0, STREET, '#1d2429'],
  [127.6, 41.4, 132.7, STREET, '#1d2429'],
  [132.7, 42.4, 137.8, STREET, '#1d2429'],
  [196.9, 42.6, 202.5, STREET, '#151c20'],
  [202.5, 43.6, 209.2, STREET, '#151c20'],
  [209.2, 42.9, 213.3, STREET, '#10171a'],
  [213.3, 43.9, 217.8, STREET, '#10171a'],
  // towers, back to front
  [125.2, 32.3, 129.0, STREET, '#1b2733'],
  [123.6, 30.5, 125.3, 43.6, '#3d5978'],
  [129.7, 39.0, 130.9, STREET, '#3d5978'],
  [137.7, 34.0, 141.2, STREET, '#34506e'],
  [145.6, 29.8, 148.2, STREET, '#1b2733'],
  [144.1, 28.4, 145.7, STREET, '#3d5978'],
  [148.6, 32.0, 154.5, STREET, '#1b2733'],
  [155.6, 37.6, 159.4, STREET, '#1b2733'],
  [155.6, 37.6, 156.5, STREET, '#3d5978'],
  [166.0, 33.2, 168.0, STREET, '#2a3540'],
  [163.6, 31.5, 166.0, STREET, '#5d6e7b'],
  [168.0, 38.5, 172.1, STREET, '#1b2733'],
  [172.1, 33.4, 175.2, STREET, '#3d5978'],
  [175.2, 36.8, 182.3, STREET, '#1b2733'],
  [182.3, 32.0, 184.1, STREET, '#3d5978'],
  [184.1, 39.6, 188.6, STREET, '#1b2733'],
  // warm-lit blocks low down
  [122.7, 43.4, 127.7, 46.1, '#4a3e36'],
  [188.6, 41.0, 192.5, 46.4, '#4a4038'],
  [192.5, 40.3, 195.5, 46.6, '#4a4038'],
  [195.8, 41.3, 197.0, 46.4, '#4a4038'],
]

let frame: Path2D | null = null
/** the frame: a rounded rectangle whose long sides bow out (top 24.83 at the middle, 25.6 at the corners) */
function mirrorFrame(): Path2D {
  if (frame) return frame
  const p = new Path2D()
  p.moveTo(118.5, 25.6)
  p.quadraticCurveTo(157, 24.05, 195.5, 25.6)
  p.quadraticCurveTo(200.3, 26.0, 200.3, 30.6)
  p.lineTo(200.3, 43.6)
  p.quadraticCurveTo(200.3, 48.2, 195.5, 48.6)
  p.quadraticCurveTo(157, 51.2, 118.5, 48.6)
  p.quadraticCurveTo(113.7, 48.2, 113.7, 43.6)
  p.lineTo(113.7, 30.6)
  p.quadraticCurveTo(113.7, 26.0, 118.5, 25.6)
  p.closePath()
  frame = p
  return p
}

export function mirror(g: CanvasRenderingContext2D): void {
  for (const [x0, y0, x1, y1, c] of CITY) {
    g.fillStyle = c
    g.fillRect(x0, y0, x1 - x0, y1 - y0)
  }
  // the car behind: its roof lights, body and headlights
  g.fillStyle = '#a9aba6'
  g.fillRect(146.6, 40.6, 9.3, 1.8)
  g.fillStyle = FX_PAL.red
  g.fillRect(157.2, 40.6, 9.3, 1.8)
  g.fillStyle = '#4c6c8f'
  g.beginPath()
  g.moveTo(148.2, 43.1)
  g.lineTo(164.8, 43.1)
  g.lineTo(169.2, 47.5)
  g.lineTo(143.8, 47.5)
  g.closePath()
  g.fill()
  g.fillStyle = '#d4d5ca'
  g.fillRect(143.8, 48.0, 6.7, 1.1)
  g.fillRect(162.5, 48.0, 6.7, 1.1)
  // glare: two stripes across the glass
  const fr = mirrorFrame()
  g.save()
  g.clip(fr)
  g.globalAlpha = 0.3
  g.fillStyle = '#6d8fb8'
  g.beginPath()
  g.moveTo(177.7, 24)
  g.lineTo(187.7, 24)
  g.lineTo(161.2, 50.5)
  g.lineTo(151.2, 50.5)
  g.closePath()
  g.moveTo(190.0, 24)
  g.lineTo(192.6, 24)
  g.lineTo(166.1, 50.5)
  g.lineTo(163.5, 50.5)
  g.closePath()
  g.fill()
  g.restore()
  g.strokeStyle = '#38526e'
  g.lineWidth = 1.06
  g.stroke(fr)
}

// ---------------------------------------------------------------- dashboard

export function dashboard(g: CanvasRenderingContext2D): void {
  g.save()
  g.lineJoin = 'round'
  g.lineCap = 'butt'
  g.lineWidth = 1.3
  g.strokeStyle = DASH
  g.beginPath()
  // the sweep: two lines leaving the cluster, dropping right — the upper one runs on across to the console,
  // the lower one turns straight down beside the gear
  g.moveTo(10.2, 91.9)
  g.arcTo(99.9, 91.9, 133.1, 110.5, 5)
  g.arcTo(133.1, 110.5, 307.5, 110.5, 5)
  g.lineTo(307.5, 110.5)
  g.moveTo(10.2, 95.4)
  g.arcTo(98.9, 95.4, 123.9, 117.9, 4)
  g.arcTo(123.9, 117.9, 123.9, 139.8, 5)
  g.lineTo(123.9, 139.8)
  // the console's top line and its left wall
  g.moveTo(307.5, 114.4)
  g.arcTo(130.7, 114.4, 126.6, 140, 2.5)
  g.lineTo(126.6, 140)
  // the gear box: a short left corner, the top, the right wall leaning out
  g.moveTo(135.3, 120.4)
  g.arcTo(135.6, 118.2, 177.7, 118.2, 2)
  g.arcTo(177.95, 118.2, 180.05, 139.8, 2)
  g.lineTo(180.05, 139.8)
  // two hooked handles left of the gear
  g.moveTo(131.7, 122.05)
  g.arcTo(138.9, 122.05, 138.2, 129.2, 1.2)
  g.lineTo(138.2, 129.2)
  g.moveTo(130.6, 131.6)
  g.arcTo(137.3, 131.6, 136.5, 138.7, 1.2)
  g.lineTo(136.5, 138.7)
  // vents right of the gear
  for (let i = 0; i < 5; i++) {
    const y = 120.4 + 4.3 * i
    g.moveTo(178.3 + 0.09 * (y - 118.9), y)
    g.lineTo(192.3 + 0.5 * i, y)
  }
  // the lower console lip
  g.moveTo(209.5, 146)
  g.arcTo(207.85, 132.9, 301.1, 132.9, 1.6)
  g.arcTo(301.1, 132.9, 306.4, 146, 1.6)
  g.lineTo(306.4, 146)
  g.stroke()
  g.restore()
}

/** the radio: two rows of lamps (the guide's ochre · blue · gray · dim) and three gray bars; `red` = how many
 *  lamps from the left glow red instead (the filters ringing on q), 0..8 */
const RADIO: [number, number, string | null, string | null][] = [
  // x0, x1, top row, bottom row (null = dim)
  [209.5, 216.2, OCHRE, null],
  [219.1, 225.6, '#273a50', '#273a50'],
  [241.5, 254.5, OCHRE, null],
  [257.4, 264.0, OCHRE, OCHRE],
  [266.9, 273.6, OCHRE, OCHRE],
  [276.5, 283.2, OCHRE, OCHRE],
  [286.1, 292.6, null, null],
]
export function radio(g: CanvasRenderingContext2D, red: number): void {
  const dim = '#36332d'
  for (let i = 0; i < RADIO.length; i++) {
    const [x0, x1, a, b] = RADIO[i]
    const hot = i < red
    g.fillStyle = hot ? FX_PAL.red : (a ?? dim)
    g.fillRect(x0, 121.1, x1 - x0, 1.4)
    g.fillStyle = hot && b ? FX_PAL.red : (b ?? dim)
    g.fillRect(x0, 123.85, x1 - x0, 1.4)
  }
  g.fillStyle = '#313536'
  g.fillRect(231.3, 121.1, 1.3, 4.15)
  g.fillRect(234.1, 121.1, 1.4, 4.15)
  g.fillRect(237.0, 121.1, 1.3, 4.15)
  // the slot and its dot
  g.fillStyle = '#10171a'
  g.beginPath()
  g.roundRect(240.75, 137.05, 37.05, 8.0, 2.8)
  g.fill()
  g.fillStyle = FX_PAL.bg
  g.beginPath()
  g.arc(258.85, 141.06, 2.62, 0, TAU)
  g.fill()
}

// ---------------------------------------------------------------- gear stick

/** the Q knob (r 10.95, #767f82) on its capsule shaft, a ring at the base, the boot drawn in outline */
export function gearStick(g: CanvasRenderingContext2D): void {
  g.save()
  g.lineCap = 'round'
  g.lineJoin = 'round'
  // boot: a rounded trapezoid with two creases running down from the ring
  g.strokeStyle = '#1a1f21'
  g.lineWidth = 1.3
  g.beginPath()
  g.moveTo(156.7, 125.2)
  g.arcTo(164.8, 125.2, 168.7, 142.4, 2.8)
  g.arcTo(168.7, 142.4, 145.0, 142.4, 3.6)
  g.arcTo(145.0, 142.4, 148.65, 125.2, 3.6)
  g.arcTo(148.65, 125.2, 164.8, 125.2, 2.8)
  g.closePath()
  // the skirt under it
  g.moveTo(144.7, 137.4)
  g.quadraticCurveTo(144.4, 144.9, 149.2, 144.9)
  g.lineTo(164.4, 144.9)
  g.quadraticCurveTo(169.2, 144.9, 168.9, 137.4)
  g.moveTo(153.0, 132.6)
  g.lineTo(148.0, 139.6)
  g.moveTo(160.5, 132.6)
  g.lineTo(165.5, 139.6)
  g.stroke()
  // ring
  g.strokeStyle = '#5d6569'
  g.lineWidth = 1.4
  g.beginPath()
  g.arc(156.75, 127.8, 4.55, 0, TAU)
  g.stroke()
  // shaft: a capsule outline, open into the knob
  g.strokeStyle = '#5f686c'
  g.lineWidth = 1.31
  g.beginPath()
  g.moveTo(154.785, 103)
  g.lineTo(154.785, 127.6)
  g.arc(156.75, 127.6, 1.965, Math.PI, 0, true)
  g.lineTo(158.715, 103)
  g.stroke()
  g.fillStyle = '#767f82'
  g.beginPath()
  g.arc(156.75, 93.6, 10.95, 0, TAU)
  g.fill()
  g.restore()
  drawText(g, 'Q', 156.95, 88.05, 9.65, FX_PAL.cream, { align: 'center', lw: 0.95 })
}
