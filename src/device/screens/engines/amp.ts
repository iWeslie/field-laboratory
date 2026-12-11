// amp: a little combo amp (the manual's "fame" script badge on the grille) with vol · comp · tone · drive knobs, a coiled cable
// from the left and the touched value as a big numeral. per the footage (cuVM8fsqJSg 1:40, stream 4:28–9:40)
// the grille never follows the audio; only the cable re-shapes on input transients (single-frame redraws,
// 0.1–0.25 s apart). the tuner (T2 on amp) lives here too.
import { clamp, scratch, type Frame, type ScreenMemory } from '../draw'
import { K, dot, fillRR, hash, lastTouched, lbl, num, seg, strokeRR, two } from '../kit'

type Ctx = CanvasRenderingContext2D

const LABELS = ['VOL', 'COMP', 'TONE', 'DRIVE'] as const
// geometry measured off the manual's amp page
const AX = 102
const AY = 21
const AW = 116
const AH = 123.5
const KY = 45

/** the badge's strokes: the f with its long descender and top hook, then crossbar · a · m · e in one run */
const FAME: readonly (readonly number[])[] = [
  [128.8, 125.5, 133, 119, 138, 111.5, 143, 103, 147.5, 95, 150.5, 91, 153, 90.3, 154.2, 92, 153.4, 94],
  [
    130.5, 107.5, 138, 106.2, 145.5, 104.6, 151, 102, 149, 101.8, 145.5, 104.5, 143.5, 109, 145, 111.5, 148.5, 110, 152,
    104, 150.5, 109.5, 152, 111.8, 154.5, 108, 157.5, 102.5, 159.5, 101.5, 160, 103, 157.5, 111.5, 160.5, 105, 164,
    101.2, 166, 101, 166.3, 103, 164, 111, 167, 106, 170.5, 101, 172.5, 100.8, 172.8, 102.5, 170.5, 110, 172.5, 111.7,
    176, 110.5, 180.5, 106.5, 184.5, 102, 185.5, 98.5, 183.5, 97.5, 180, 99.5, 176.5, 104.5, 176, 109, 178.5, 111, 183,
    110.2, 188, 107.3,
  ],
]

/** a stroke through hand-placed points, smoothed with quadratics through the midpoints */
function script(ctx: Ctx, p: readonly number[]): void {
  ctx.moveTo(p[0], p[1])
  for (let i = 2; i < p.length - 2; i += 2) {
    const last = i === p.length - 4
    ctx.quadraticCurveTo(
      p[i],
      p[i + 1],
      last ? p[i + 2] : (p[i] + p[i + 2]) / 2,
      last ? p[i + 3] : (p[i + 1] + p[i + 3]) / 2,
    )
  }
}

interface Amp {
  shown: number
  /** cable shape: re-rolled on each input transient, held in between */
  seed: number
  rolledAt: number
  prevLevel: number
}

/** a new cable shape on each input transient (a note-on or a jump in level), at most every 0.1 s */
function cableSeed(s: Amp, f: Frame): number {
  const lv = f.levels[f.s.focus] ?? f.level
  const jump = lv - s.prevLevel > 0.12
  s.prevLevel = lv
  if ((f.onsets > 0 || jump) && f.now - s.rolledAt > 100) {
    s.rolledAt = f.now
    s.seed = (s.seed + 1) % 997
  }
  return f.now - s.rolledAt < 2500 ? s.seed : 0
}

/** the coiled cable (13 slanted turns climbing to the right) shifted by (ox, oy); seed 0 = at rest */
function coil(ctx: Ctx, ox: number, oy: number, seed: number): void {
  ctx.strokeStyle = CABLE
  ctx.lineWidth = 1.5
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let k = 0; k < 13; k++) {
    const amt = seed ? (1 - k / 14) * 0.9 : 0
    const x = COIL[k * 2] + ox + (seed ? hash(seed * 13.1 + k) - 0.5 : 0) * amt
    const y = COIL[k * 2 + 1] + oy + (seed ? hash(seed * 7.7 + k * 3.3) - 0.5 : 0) * amt * 1.6
    const dx = k === 0 ? 1.65 : k === 1 ? 1.05 : k === 12 ? 1.2 : 0.55
    const dy = k < 2 ? 3.3 : 3.55
    ctx.moveTo(x - dx, y + dy)
    ctx.lineTo(x + dx, y - dy)
  }
  ctx.stroke()
  ctx.lineCap = 'butt'
}

export function drawAmp(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  const s = scratch<Amp>(m, 'amp', () => ({ shown: 3, seed: 0, rolledAt: -1e9, prevLevel: 0 }))
  const t = lastTouched(f.pt)
  if (t >= 0) s.shown = t

  // coiled cable from the left: thirteen long slanted turns climbing an almost straight line, a kink, then the
  // loose run to the plug. turn centres measured off the manual's amp page
  coil(ctx, 0, 0, cableSeed(s, f))
  ctx.strokeStyle = CABLE
  ctx.lineCap = 'round'
  ctx.lineWidth = 1.05
  ctx.beginPath()
  ctx.moveTo(55.2, 47.3)
  ctx.lineTo(58.8, 42.7)
  ctx.lineTo(59.7, 46.3)
  ctx.bezierCurveTo(61.7, 47.6, 64.2, 47.1, 66, 45.8)
  ctx.quadraticCurveTo(67.4, 45.1, 70.5, 45)
  ctx.stroke()
  ctx.lineCap = 'butt'
  // input jack, then the plug: strain relief, body, striped red sleeve and tip
  dot(ctx, 113.6, KY, 3.7, '#050505')
  ctx.fillStyle = PLUG
  ctx.fillRect(69.7, 43.4, 7, 3.2)
  fillRR(ctx, 76.3, 41.8, 19.3, 6.4, 1.6, PLUG)
  ctx.fillStyle = CABLE
  ctx.fillRect(95.5, 43, 12.4, 4)
  ctx.beginPath()
  ctx.moveTo(107.9, 43.6)
  ctx.lineTo(110.6, 43.6)
  ctx.arc(110.6, KY, 1.4, -Math.PI / 2, Math.PI / 2)
  ctx.lineTo(107.9, 46.4)
  ctx.fill()
  ctx.fillStyle = '#5d2019'
  ctx.fillRect(101.3, 43, 1.1, 4)
  ctx.fillRect(105.4, 43, 1.1, 4)

  // cabinet: a strap between two mounts, the body, feet
  ctx.strokeStyle = MAROON
  ctx.lineWidth = 1.2
  ctx.beginPath()
  for (const x0 of [128.7, 181.7]) {
    ctx.moveTo(x0, AY)
    ctx.arcTo(x0, 18.3, x0 + 4, 18.3, 1.4)
    ctx.arcTo(x0 + 8.2, 18.3, x0 + 8.2, AY, 1.4)
    ctx.lineTo(x0 + 8.2, AY)
  }
  ctx.moveTo(135.2, 18.3)
  ctx.bezierCurveTo(142, 15, 150, 14.9, 160.2, 14.9)
  ctx.bezierCurveTo(170.4, 14.9, 178.4, 15, 185.2, 18.3)
  ctx.stroke()
  strokeRR(ctx, AX, AY, AW, AH, 3, MAROON, 1.2)
  ctx.fillStyle = MAROON
  ctx.fillRect(112.5, 147, 10.5, 4)
  ctx.fillRect(197, 147, 10.5, 4)

  // control strip: the touched knob's name lights cream
  for (let i = 0; i < 4; i++) lbl(ctx, LABELS[i], LABEL_X[i], 31.6, i === s.shown ? K.cream : '#3a3f40', 8.1, 'center')
  fillRR(ctx, 105.5, 35.5, 109, 19, 1, '#1c2123')
  dot(ctx, 113.6, KY, 3.7, '#050505')
  // re-draw the plug tip into the jack over the strip
  ctx.fillStyle = CABLE
  ctx.beginPath()
  ctx.moveTo(105.5, 43)
  ctx.lineTo(107.9, 43)
  ctx.lineTo(107.9, 43.6)
  ctx.lineTo(110.6, 43.6)
  ctx.arc(110.6, KY, 1.4, -Math.PI / 2, Math.PI / 2)
  ctx.lineTo(107.9, 46.4)
  ctx.lineTo(107.9, 47)
  ctx.lineTo(105.5, 47)
  ctx.fill()
  ctx.fillStyle = '#5d2019'
  ctx.fillRect(105.4, 43, 1.1, 4)
  for (let i = 0; i < 4; i++) knob(ctx, 130.3 + i * 20.2, KY, f.pv[i], i)
  dot(ctx, 207, 39.4, 1.95, '#dc3c2a')
  dot(ctx, 207, 44.3, 1.95, '#a9acaa')
  dot(ctx, 207, 49.2, 1.95, '#a9acaa')

  // grille: 12 × 9 red squares, static
  ctx.fillStyle = GRILLE
  ctx.beginPath()
  for (let r = 0; r < 9; r++) for (let c = 0; c < 12; c++) ctx.roundRect(105.5 + c * 9.27, 57 + r * 9.55, 6, 6, 0.8)
  ctx.fill()
  // the "fame" script badge across the grille (cream strokes in a red keyline), hand-placed off the manual
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (const [color, lw] of [
    ['#d94a30', 6.2],
    [K.cream, 2.9],
  ] as const) {
    ctx.strokeStyle = color
    ctx.lineWidth = lw
    ctx.beginPath()
    for (const st of FAME) script(ctx, st)
    ctx.stroke()
  }
  ctx.lineCap = 'butt'

  // the touched knob's value, big; the input jack icon top-right
  num(ctx, two(f.pv[s.shown]), 264, 90, 23, f.pt[s.shown] > 0.1 ? K.white : K.cream, 'center', 1.1)
  seg(ctx, 296, 14, 296, 27, '#5c6467', 1)
  fillRR(ctx, 293.8, 27, 4.4, 8.5, 0.8, '#4a2c3c')
  ctx.fillStyle = K.red
  ctx.fillRect(293.8, 28.4, 4.4, 1.2)
  ctx.fillStyle = '#2e2e2c'
  ctx.fillRect(294.6, 35.5, 2.8, 4.5)
}

const LABEL_X = [120.5, 144.2, 170, 195.8] as const
const CABLE = '#dc3c2a'
/** coil turn centres (x, y), left to right */
const COIL = [
  13.67, 74.27, 17.37, 72.57, 20.77, 70.37, 24.07, 67.87, 27.27, 65.37, 30.57, 62.87, 33.67, 60.37, 36.97, 57.87, 40.17,
  55.47, 43.42, 52.97, 46.42, 50.27, 49.42, 47.77, 52.77, 45.87,
] as const
const PLUG = '#482b3b'
const MAROON = '#482b3b'
const GRILLE = '#b9292b'
/** the amp's knob tones (the manual's darker encoder colours) */
const KNOB = ['#3d5978', '#7e5f3c', '#999c9a', '#b9292b'] as const

/** a knob as the amp draws it: a teardrop cap in the encoder colour whose tip is the pointer (cream mark),
 *  a black collar and a coloured centre */
function knob(ctx: Ctx, x: number, y: number, v: number, i: number): void {
  const a = (-225 + clamp(v) * 270) * (Math.PI / 180)
  const r = 6.4
  const d = 8.5
  const b = Math.acos(r / d)
  const outer = KNOB[i]
  ctx.fillStyle = outer
  ctx.beginPath()
  ctx.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d)
  ctx.arc(x, y, r, a + b, a - b + Math.PI * 2)
  ctx.closePath()
  ctx.fill()
  dot(ctx, x, y, 4.6, '#0a0b0a')
  dot(ctx, x, y, 3.1, KNOB[i])
  seg(ctx, x + Math.cos(a) * 7.5, y + Math.sin(a) * 7.5, x + Math.cos(a) * 4.8, y + Math.sin(a) * 4.8, K.cream, 1.3)
}

// ---------------------------------------------------------------- tuner (T2 on amp)

interface Tuner {
  /** the note heard last (midi), when it was last heard */
  note: number
  at: number
  /** when the signal was last pitched (the letter dims ≤ 0.33 s later) */
  quietAt: number
  /** shown deviation (cents), smoothed */
  cents: number
}

/** what the tuner hears (B17): the input's pitch (Hz, null = nothing pitched) and its level 0..1 */
export interface TunerReading {
  hz: number | null
  level: number
}

let tunerSource: (() => TunerReading | null) | null = null

/** the device layer feeds the tuner from the input (device/amp) */
export function setTunerSource(f: (() => TunerReading | null) | null): void {
  tunerSource = f
}

const NOTE_LETTER = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B']
const SHARP = [false, true, false, true, false, false, true, false, true, false, true, false]
// the arc measured off the manual's tuner: a circle through (83, 70), (160, 37), (238.5, 70)
const ARC_CX = 160
const ARC_CY = 145.2
const ARC_R = 108.2
const ARC_HALF = 0.79

/**
 * the tuner pedal: the cable plugged into its input, TUNER window, the note letter, the red ♭–♯ arc with the cream
 * ball at the cents position (every frame, hidden without pitch) and the two ramps (the side to tune toward lit).
 * the pitch is detected on the device's input (B17: audio/pitch.ts through device/amp).
 */
export function drawTuner(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  const s = scratch<Tuner>(m, 'tuner', () => ({ note: 52, at: -1e9, quietAt: -1e9, cents: 0 }))
  const amp = scratch<Amp>(m, 'amp', () => ({ shown: 3, seed: 0, rolledAt: -1e9, prevLevel: 0 }))
  let r: TunerReading | null = null
  try {
    r = tunerSource?.() ?? null
  } catch {
    r = null
  }
  if (r && r.hz && Number.isFinite(r.hz) && r.hz > 0) {
    const mm = 69 + 12 * Math.log2(r.hz / 440)
    const note = Math.round(mm)
    const cents = (mm - note) * 100
    // a new note jumps; the same note glides (the ball settles, as a tuner's needle does)
    s.cents = note === s.note && f.now - s.quietAt < 400 ? s.cents + (cents - s.cents) * 0.35 : cents
    s.note = note
    s.at = f.now
    s.quietAt = f.now
  }
  const lv = r ? r.level : 0

  // jack icon (input) + its level tick
  seg(ctx, 22.5, 14, 22.5, 21.5, '#5c6467', 1)
  strokeRR(ctx, 20.5, 21.5, 4.2, 12.5, 0.8, '#5c4250', 1)
  ctx.fillStyle = K.red
  ctx.fillRect(20.5, 27.5, 4.2, 1.2)
  ctx.fillStyle = '#2e2e2c'
  ctx.fillRect(21, 34, 3.2, 6)
  ctx.fillStyle = '#c03228'
  ctx.fillRect(33.6, 29 + 8 * (1 - clamp(lv * 1.4)), 1.2, 8 * clamp(lv * 1.4))

  // cable into the pedal's input box
  coil(ctx, 1, 2, cableSeed(amp, f))
  ctx.strokeStyle = CABLE
  ctx.lineCap = 'round'
  ctx.lineWidth = 1.05
  ctx.beginPath()
  ctx.moveTo(56.5, 46.5)
  ctx.lineTo(59.5, 42.5)
  ctx.lineTo(60.5, 45.5)
  ctx.bezierCurveTo(63, 46.2, 66, 44.6, 70.5, 44.5)
  ctx.stroke()
  ctx.lineCap = 'butt'
  fillRR(ctx, 70, 42, 7, 4.6, 1, PLUG)
  fillRR(ctx, 76, 40.8, 19.5, 7, 1.6, PLUG)
  ctx.fillStyle = CABLE
  ctx.fillRect(95.5, 42.3, 1.6, 4.4)
  strokeRR(ctx, 98.5, 38.5, 23, 11.5, 0, '#4a2f3d', 1.1)

  // the pedal
  strokeRR(ctx, 122, 20.5, 77, 123.5, 2.6, '#4a2f3d', 1.2)
  fillRR(ctx, 125.3, 24, 69.5, 43.5, 0.5, '#1d2526')
  seg(ctx, 160, 24, 160, 46, '#0c1011', 1)
  lbl(ctx, 'TUNER', 160, 61.6, '#c8382b', 10.7, 'center')
  const quiet = (f.now - s.quietAt) / 1000
  const letter = NOTE_LETTER[((s.note % 12) + 12) % 12]
  if (s.at > 0) {
    const ink = quiet < 0.33 ? K.cream : '#3b3f40'
    num(ctx, letter, 160, 85.5, 39, ink, 'center', 1.15)
    if (SHARP[((s.note % 12) + 12) % 12]) lbl(ctx, '#', 182, 96, ink, 11, 'left')
  }

  // the arc, ♭ / ♯, ramps
  ctx.strokeStyle = '#d23a2c'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(ARC_CX, ARC_CY, ARC_R, -Math.PI / 2 - ARC_HALF, -Math.PI / 2 + ARC_HALF)
  ctx.stroke()
  flat(ctx, 103.5, 62, '#d23a2c')
  sharp(ctx, 209.5, 65.5, '#d23a2c')
  const show = quiet < 0.33 && s.at > 0
  const off = show ? s.cents : 0
  ramp(ctx, 65.5, 89, 1, show && off > 2 ? K.cream : '#383c3d')
  ramp(ctx, 255, 89, -1, show && off < -2 ? K.cream : '#383c3d')
  if (show) {
    // ±50 cents spans the arc; the ball sits on the line, a ring around it when in tune
    const a = -Math.PI / 2 + clamp(off / 50, -1, 1) * ARC_HALF
    const bx = ARC_CX + Math.cos(a) * ARC_R
    const by = ARC_CY + Math.sin(a) * ARC_R
    dot(ctx, bx, by, 6.1, K.bg)
    if (Math.abs(off) < 3) {
      ctx.strokeStyle = K.cream
      ctx.lineWidth = 0.9
      ctx.beginPath()
      ctx.arc(bx, by, 6.1, 0, Math.PI * 2)
      ctx.stroke()
    }
    dot(ctx, bx, by, 4.5, K.cream)
  }
}

/** ♭: a stem and a closed bowl */
function flat(ctx: Ctx, x: number, y: number, c: string): void {
  ctx.strokeStyle = c
  ctx.lineWidth = 1.05
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x, y + 10)
  ctx.lineTo(x + 4.8, y + 10)
  ctx.arcTo(x + 7.4, y + 10, x + 7.4, y + 7.4, 2.6)
  ctx.lineTo(x + 7.4, y + 7.6)
  ctx.arcTo(x + 7.4, y + 5, x + 4.8, y + 5, 2.6)
  ctx.lineTo(x, y + 5)
  ctx.stroke()
}

/** ♯: two verticals, two horizontals */
function sharp(ctx: Ctx, x: number, y: number, c: string): void {
  seg(ctx, x - 2, y - 5, x - 2, y + 5, c, 1)
  seg(ctx, x + 2, y - 5, x + 2, y + 5, c, 1)
  seg(ctx, x - 5, y - 1.8, x + 5, y - 1.8, c, 1)
  seg(ctx, x - 5, y + 1.8, x + 5, y + 1.8, c, 1)
}

/** a tuning ramp: a filled right triangle on a short bar; dir 1 = pointing left (flat end), -1 mirrored */
function ramp(ctx: Ctx, x: number, y: number, dir: number, c: string): void {
  ctx.fillStyle = c
  ctx.beginPath()
  ctx.moveTo(x, y - 1)
  ctx.lineTo(x + dir * 12.3, y - 11.5)
  ctx.lineTo(x + dir * 12.3, y - 1)
  ctx.closePath()
  ctx.fill()
  ctx.fillRect(dir > 0 ? x + 12 : x - 24, y - 1.9, 12, 1.3)
}
