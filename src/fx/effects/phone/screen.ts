// phone screen (field guide p. 26): the field telephone drawn in art.ts / parts.ts, the tone gauge top-left, gsm
// bottom-left, baud top-right and telemetry bottom-right. motion, as measured on the device (son wu's phone
// tutorial, docs/research/anim-effects.md §7):
//  · keypad: while audio plays the handset "dials" — one key at a time goes hollow (a thin ochre outline) for
//    ~3 frames and comes back over ~2, about 10 presses a second on a busy signal, 1–2 on a sparse one. with no
//    audio the pad freezes as it is (a key caught mid-press stays hollow).
//  · gsm tag: lit (the guide's filled ochre plate) while the gsm encoder turns, otherwise a dim brown plate —
//    switched, not faded.
//  · glitch flicker: the whole drawing dims for a single frame now and then (2:46.10, 2:46.30) — we fire it on
//    the dsp's baud glitch events, at most every 0.2 s.
//  · tone needle, numbers: jump with the encoders. lcd "031", cord, other tags: static.
import type { FxDef, FxScreenState } from '../../types'
import { drawText } from '../../../device/screens/type'
import { FX_PAL, clamp01, fxDigits, fxGauge, mix, two } from '../../ui'
import { INK, KEYS, LW, key, layers } from './art'
import type { PhoneProbe } from './dsp'
import { cord, lamps, latch, lcd, leaders, panel, port, tag } from './parts'

interface Mem {
  /** per key: seconds since its last press (large = idle) */
  age: Float32Array
  acc: number
  last: number
  presses: number
  /** last seen glitch count, seconds since the last flicker, flicker time left, synthetic glitch clock */
  glitches: number
  since: number
  flick: number
  gacc: number
}

/** press hold + release (s) */
const HOLD = 0.1
const RELEASE = 0.07

export function drawPhone(def: FxDef, g: CanvasRenderingContext2D, s: FxScreenState): void {
  const m = memOf(s)
  const pr = s.probe as PhoneProbe | null
  const dt = Math.min(0.1, Math.max(0, s.dt))
  const lvl = pr ? Math.max(pr.in, pr.out) : s.level

  // ---------------------------------------------------------------- keypad dialling (audio only)
  const live = s.playing && lvl > 0.02
  if (live) {
    // presses per second follow the signal: ~1–2 on a quiet line, ~10 on a busy one
    const rate = 1 + 11 * clamp01((lvl - 0.04) / 0.45)
    m.acc += dt * rate
    while (m.acc >= 1) {
      m.acc -= 1
      m.presses++
      let k = Math.floor(hash01(m.presses * 7 + 3) * 16)
      if (k === m.last) k = (k + 1 + Math.floor(hash01(m.presses) * 15)) % 16
      m.last = k
      m.age[k] = 0
    }
    for (let i = 0; i < 16; i++) m.age[i] += dt
  }

  // ---------------------------------------------------------------- glitch flicker (one frame, ≥ 0.2 s apart)
  m.since += dt
  m.flick = Math.max(0, m.flick - dt)
  let event = false
  if (pr) {
    event = pr.glitches !== m.glitches
    m.glitches = pr.glitches
  } else if (live) {
    m.gacc += dt * 5 * s.params[2] * s.params[2]
    if (m.gacc >= 1) {
      m.gacc -= 1
      event = true
    }
  }
  if (event && live && s.params[2] > 0.005 && m.since >= 0.2) {
    m.since = 0
    m.flick = 1 / 30
  }

  corners(def, g, s)

  // ---------------------------------------------------------------- the telephone
  const L = layers()
  g.save()
  g.lineCap = 'round'
  g.lineJoin = 'round'
  // cabinet, frame, tube
  g.fillStyle = INK.strap
  g.fill(L.strap)
  g.strokeStyle = INK.body
  g.lineWidth = LW.body
  g.stroke(L.body)
  g.stroke(L.strapEdges)
  g.lineWidth = 2.2
  g.stroke(L.base)
  g.lineWidth = LW.thin
  g.stroke(L.bodyThin)
  g.strokeStyle = INK.key
  g.stroke(L.keyInk)
  lamps(g)
  panel(g)
  latch(g)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.strokeStyle = INK.hand
  g.lineWidth = LW.thin
  g.stroke(L.handThin)
  g.lineWidth = LW.hand
  g.stroke(L.washer)
  g.fillStyle = INK.bg
  g.fillRect(178.0, 20.9, 5.1, 3.8)
  g.lineWidth = 0.95
  g.stroke(L.post)
  cord(g)
  // the handset covers what is behind it
  g.fillStyle = INK.bg
  g.fill(L.silhouette)
  g.strokeStyle = INK.hand
  g.lineWidth = LW.hand
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.stroke(L.hand)
  for (let i = 0; i < 16; i++) {
    const a = m.age[i]
    const hollow = a < HOLD + RELEASE * 0.5
    key(g, KEYS[i][0], KEYS[i][1], hollow)
  }
  lcd(g)
  port(g)
  leaders(g)
  g.restore()

  // tags: tone (blue), baud (pale), telemetry (red) always lit; gsm lit while its encoder turns
  tag(g, 'T', 82.1, 80.3, 8.4, 8.2, INK.tagBlue)
  tag(g, 'B', 222.2, 65.1, 8.4, 8.2, INK.pale)
  tag(g, 'T', 222.2, 92.5, 8.4, 8.2, INK.red)
  // gsm: a hard switch — lit while detents keep coming (< 0.35 s apart), a dim plate otherwise
  const on = s.touched[1] > 0 && (1 - s.touched[1]) * 1.5 < 0.35
  tag(
    g,
    'GSM',
    138.0,
    92.4,
    20.9,
    8.2,
    on ? INK.ochre : mix(INK.bg, INK.ochre, 0.3),
    on ? INK.bg : mix(INK.bg, FX_PAL.ochre, 0.08),
  )

  // glitch flicker: the whole drawing (tags included) drops to ~65 % for the frame
  if (m.flick > 0) {
    g.fillStyle = INK.bg
    g.globalAlpha = 0.35
    g.fillRect(80, 10, 158, 134)
    g.globalAlpha = 1
  }
}

// the page's own corner grid (measured at 10 px/unit): label caps 7.2 with ink tops at 14.4 / 84.6, figures 23.2 tall
// at 28.2 / 98.4 and set 3.5 % wider than the shared face, the left column centred on 37, the right flush to 302.4;
// the tone gauge hub at (37, 48.6), ticks out to r 20.25
const CAP = 7.2
const FIG = 23.2
const FIG_SX = 1.035
/** this page sets its labels a little looser than the shared face (0.30 cap) */
const TRACK = 0.36

function corners(def: FxDef, g: CanvasRenderingContext2D, s: FxScreenState): void {
  const p = s.params
  drawText(g, def.params[0].label, 37, 14.4, CAP, FX_PAL.blue, { align: 'center', track: TRACK })
  fxGauge(g, p[0], 37, 48.6, 20.25, FX_PAL.blue)
  figure(g, def.params[1].label, two(p[1]), 37, 84.6, FX_PAL.ochre, s.touched[1], 'center')
  figure(g, def.params[2].label, two(p[2]), 302.4, 14.4, FX_PAL.gray, s.touched[2], 'right')
  figure(g, def.params[3].label, two(p[3]), 302.4, 84.6, FX_PAL.orange, s.touched[3], 'right')
}

function figure(
  g: CanvasRenderingContext2D,
  label: string,
  v: string,
  x: number,
  top: number,
  color: string,
  touched: number,
  align: 'center' | 'right',
): void {
  drawText(g, label, x, top, CAP, color, { align, track: TRACK })
  g.save()
  g.translate(x, 0)
  g.scale(FIG_SX, 1)
  fxDigits(g, v, 0, top + 13.8, FIG, touched > 0.05 ? mix(FX_PAL.value, FX_PAL.white, touched) : FX_PAL.value, align)
  g.restore()
}

function memOf(s: FxScreenState): Mem {
  const m = s.mem as unknown as Partial<Mem>
  if (!m.age) {
    m.age = new Float32Array(16).fill(9)
    m.acc = 0
    m.last = -1
    m.presses = 0
    m.glitches = 0
    m.since = 9
    m.flick = 0
    m.gacc = 0
  }
  return m as Mem
}

/** deterministic 0..1 hash of an integer */
function hash01(n: number): number {
  let h = Math.imul(n | 0, 0x9e3779b1)
  h ^= h >>> 15
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  return ((h >>> 0) % 10007) / 10007
}
