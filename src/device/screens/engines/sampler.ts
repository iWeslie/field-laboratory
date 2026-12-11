// sampler (synth) and drum sampler: stereo L / R panels in cream with a black, mirrored waveform; outside the
// played region shaded gray. synth: start · loop in · loop out · end markers. drum: each key is a slice of one
// long recording; the last key played is the one shown. per the footage (BgUgYuE1oHY 0:54.8–0:59.5) the
// waveform is static (no playhead, no pulsing); only the markers follow their encoders.
import { clamp, easeOut, scratch, type Frame, type ScreenMemory } from '../draw'
import { K, fillRR, hash, lbl, noteName, num, rr, seg } from '../kit'
import { type DrumScreen, drumScreen } from './drumsrc'

type Ctx = CanvasRenderingContext2D

// geometry measured off the manual's sampler pages
interface Layout {
  x0: number
  x1: number
  /** top of the l and r panels */
  y: readonly [number, number]
  h: number
}
const SYNTH: Layout = { x0: 11.7, x1: 308.3, y: [34.3, 92.7], h: 54.6 }
const DRUM: Layout = { x0: 6.5, x1: 313.5, y: [34.5, 95], h: 56.5 }
const N = 480

/** our own "recording", drawn the way the manual draws a sample: a run of smooth lobes pinched to nothing between
 *  them, quiet ones building to two big hits. (start, end, height) per lobe, positions as a fraction of the panel */
const LOBES = [
  0.1528, 0.1865, 0.061, 0.1865, 0.2315, 0.146, 0.2315, 0.2573, 0.098, 0.2573, 0.2933, 0.268, 0.2933, 0.318, 0.122,
  0.318, 0.3607, 0.854, 0.3607, 0.3831, 0.098, 0.3831, 0.4034, 0.073, 0.4034, 0.4281, 0.122, 0.4281, 0.4506, 0.146,
  0.4506, 0.4753, 0.195, 0.4753, 0.518, 0.268, 0.518, 0.5629, 0.671, 0.5629, 0.5854, 0.22, 0.5854, 0.6112, 0.146,
  0.6112, 0.636, 0.098, 0.636, 0.6528, 0.098, 0.6528, 0.6753, 0.122, 0.6753, 0.6978, 0.073, 0.6978, 0.7315, 0.085,
  0.7315, 0.7539, 0.061, 0.7539, 0.7989, 0.146, 0.7989, 0.8213, 0.098, 0.8213, 0.8494, 0.085,
] as const
const ENV = (() => {
  const a = new Float32Array(N)
  for (let k = 0; k < LOBES.length; k += 3) {
    const u0 = LOBES[k]
    const u1 = LOBES[k + 1]
    // the giant first hit leans forward like an attack
    const lean = LOBES[k + 2] > 0.6 ? 0.42 : 0.5
    for (let i = Math.floor(u0 * N); i <= Math.ceil(u1 * N) && i < N; i++) {
      const t = (i / N - u0) / (u1 - u0)
      if (t < 0 || t > 1) continue
      const tt = t < lean ? (t / lean) * 0.5 : 0.5 + ((t - lean) / (1 - lean)) * 0.5
      a[i] = Math.max(a[i], LOBES[k + 2] * Math.pow(Math.sin(tt * Math.PI), 0.9))
    }
  }
  return a
})()

const PN = 420

/** the drum recording: 24 slices, each a dense run of narrow pointed lobes with a tall transient every few
 *  lobes, fading through the slice (manual p.36: ~90 spikes across the main view, smooth lobes when zoomed) */
const SLICE = 1920
const DN = 24 * SLICE
const DRUM_ENV = (() => {
  const a = new Float32Array(DN)
  for (let sl = 0; sl < 24; sl++) {
    const h0 = 0.75 + hash(sl * 3.7) * 0.25
    let x = sl * SLICE + 4
    let next = 0
    for (let k = 0; x < (sl + 1) * SLICE - 26; k++) {
      const w = 17 + hash(sl * 9.1 + k * 0.7) * 14
      const fade = 1 - 0.4 * ((x - sl * SLICE) / SLICE)
      const big = k === next
      if (big) next = k + 5 + Math.floor(hash(sl * 1.9 + k) * 8)
      const r = hash(sl + k * 1.3)
      const h = h0 * fade * (big ? 0.62 + 0.38 * hash(k + sl * 2.1) : 0.1 + 0.42 * r * r)
      for (let i = Math.floor(x); i <= Math.ceil(x + w) && i < DN; i++) {
        const t = (i - x) / w
        if (t >= 0 && t <= 1) a[i] = Math.max(a[i], h * Math.pow(Math.sin(t * Math.PI), 1.7))
      }
      x += w
    }
  }
  return a
})()
/** the header's overview strip: the peak of each of its 156 bins */
const OVERVIEW = (() => {
  const o = new Float32Array(156)
  const per = DN / 156
  for (let i = 0; i < 156; i++)
    for (let j = Math.floor(i * per); j < (i + 1) * per; j++) o[i] = Math.max(o[i], DRUM_ENV[j])
  return o
})()

/** an envelope at a fractional sample position */
function envAt(src: number, env: Float32Array = ENV): number {
  const n = env.length
  const i = Math.max(0, Math.min(n - 2, Math.floor(src)))
  const k = src - i
  return env[i] + (env[i + 1] - env[i]) * k
}

function wave(
  ctx: Ctx,
  PX0: number,
  PW: number,
  cy: number,
  amp: number,
  z0: number,
  z1: number,
  env: Float32Array,
): void {
  const NN = env.length
  ctx.beginPath()
  ctx.moveTo(PX0, cy)
  for (let i = 0; i < PN; i++)
    ctx.lineTo(PX0 + (i / (PN - 1)) * PW, cy - envAt((z0 + (i / (PN - 1)) * (z1 - z0)) * (NN - 1), env) * amp)
  for (let i = PN - 1; i >= 0; i--)
    ctx.lineTo(PX0 + (i / (PN - 1)) * PW, cy + envAt((z0 + (i / (PN - 1)) * (z1 - z0)) * (NN - 1), env) * amp)
  ctx.closePath()
  ctx.fill()
}

function panel(
  ctx: Ctx,
  L: Layout,
  p: number,
  a: number,
  b: number,
  gain: number,
  z0 = 0,
  z1 = 1,
  env: Float32Array = ENV,
  g0 = -1,
  g1 = 1,
  wedge = 0,
): void {
  const NN = env.length
  const PX0 = L.x0
  const PX1 = L.x1
  const PW = PX1 - PX0
  const PH = L.h
  const y = L.y[p]
  fillRR(ctx, PX0, y, PW, PH, 4, '#c9cbba')
  ctx.save()
  rr(ctx, PX0, y, PW, PH, 4)
  ctx.clip()
  ctx.fillStyle = '#999c9a'
  ctx.fillRect(PX0, y, a * PW, PH)
  ctx.fillRect(PX0 + b * PW, y, PW - b * PW, PH)
  if (wedge > 0) {
    // the attack fade: a gray wedge rising from the in marker, behind the waveform
    const xm = PX0 + clamp(a) * PW
    ctx.beginPath()
    ctx.moveTo(xm, y + PH)
    ctx.lineTo(xm + PW * wedge, y)
    ctx.lineTo(xm, y)
    ctx.closePath()
    ctx.fill()
  }
  const cy = y + PH / 2
  ctx.fillStyle = '#0a0b08'
  // the previous frame's waveform as a faint ghost while the view stretches (lcd persistence on the footage)
  if (g0 >= 0) {
    ctx.globalAlpha = 0.35
    wave(ctx, PX0, PW, cy, (PH / 2) * gain, g0, g1, env)
    ctx.globalAlpha = 1
  }
  wave(ctx, PX0, PW, cy, (PH / 2) * gain, z0, z1, env)
  seg(ctx, PX0, cy, PX1, cy, '#0a0b08', 1)
  ctx.restore()
  lbl(ctx, p ? 'R' : 'L', PX0 + 4, y + 11.5, '#1a1a1a', 10, 'left')
}

function marker(ctx: Ctx, L: Layout, u: number, color: string, glow: number, line = color): void {
  const x = L.x0 + u * (L.x1 - L.x0)
  const top = L.y[0]
  const bot = L.y[1] + L.h
  seg(ctx, x, top, x, bot, line, 1.1 + glow)
  ctx.fillStyle = color
  ctx.fillRect(x - 6.3, top - 3.3, 12.6, 3.3)
  ctx.fillRect(x - 6.3, bot, 12.6, 3.3)
}

/** the synth sampler's shifted layer (direction · fine tune · loop fade · gain) and the zoomed marker, from the
 *  loaded preset (parity B6); the defaults when nothing is loaded */
let samplerState: (focus: number) => { alt: readonly number[]; zoom: number | null; finer?: boolean } = () => ({
  alt: [0, 0.5, 0.3, 0.5],
  zoom: null,
})
export function setSamplerState(f: typeof samplerState): void {
  samplerState = f
}

const ZOOM_SPAN = 1 / 5

export function drawSampler(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  const start = 0.03 + f.pv[0] * 0.3
  const end = 0.66 + f.pv[3] * 0.32
  const loopIn = start + (end - start) * f.pv[1] * 0.6
  const loopOut = loopIn + (end - loopIn) * (0.3 + f.pv[2] * 0.7)
  const st = samplerState(f.s.focus)
  const alt = st.alt
  const shift = !!f.s.buttons.shift
  // B15: the direction's four detents carry the loop on / off (▶ loop · ▶ once · ◀ once · ◀ loop)
  const step = Math.max(0, Math.min(3, Math.round(clamp(alt[0] ?? 0) * 3)))
  const reverse = step >= 2
  const looping = step === 0 || step === 3
  const fade = clamp(alt[2] ?? 0.3)
  const gainDb = Math.round(((alt[3] ?? 0.5) - 0.5) * 24)

  // zoom (tap an encoder): the panels close in around that marker over a few frames; a tap again goes back
  const z = scratch(m, 'szoom', () => ({ which: -1, at: -1e9, w0: 0, w1: 1 }))
  const which = st.zoom ?? -1
  if (which !== z.which) {
    z.which = which
    z.at = f.t
  }
  const marks = [start, loopIn, loopOut, end]
  let w0 = 0
  let w1 = 1
  const k = easeOut((f.t - z.at) / ZOOM_S)
  if (which >= 0) {
    const t0 = clamp(marks[which] - ZOOM_SPAN / 2, 0, 1 - ZOOM_SPAN)
    w0 = t0 * k
    w1 = 1 + (t0 + ZOOM_SPAN - 1) * k
    z.w0 = w0
    z.w1 = w1
  } else if (z.w1 - z.w0 < 0.999) {
    // zooming back out
    w0 = z.w0 * (1 - k)
    w1 = z.w1 + (1 - z.w1) * k
    if (k >= 1) {
      z.w0 = 0
      z.w1 = 1
    }
  }
  const map = (u: number): number => (u - w0) / (w1 - w0)

  const L = SYNTH
  const PW = L.x1 - L.x0
  if (which >= 0) {
    // the zoom view's header: a thin overview of the whole sample with the shown window in cream
    ctx.fillStyle = '#5c6467'
    for (let i = 0; i < 140; i++) {
      const v = 0.6 + 5.2 * ENV[Math.floor((i / 140) * (N - 1))]
      ctx.fillRect(90 + i, 19 - v, 0.7, v * 2)
    }
    fillRR(ctx, 90 + w0 * 140, 11, Math.max(2, (w1 - w0) * 140), 16, 1.5, 'rgba(201,203,186,0.35)')
    seg(
      ctx,
      90 + marks[which] * 140,
      10,
      90 + marks[which] * 140,
      28,
      ['#3d5978', '#7e5f3c', '#6f787e', '#dc3c2a'][which],
      1.2,
    )
  } else {
    // top bar: direction, tune, fade, gain (sizes measured off the manual's sampler page); shift lights them
    // (the shifted knobs set exactly these)
    const lit = (base: string, hot: string, i: number): string => (shift || f.pt[i] > 0.1 ? hot : base)
    ctx.fillStyle = lit('#3d5978', K.blue, 0)
    ctx.beginPath()
    if (reverse) {
      ctx.moveTo(24.7, 12)
      ctx.lineTo(13.3, 18.35)
      ctx.lineTo(24.7, 24.7)
    } else {
      ctx.moveTo(13.3, 12)
      ctx.lineTo(24.7, 18.35)
      ctx.lineTo(13.3, 24.7)
    }
    ctx.closePath()
    ctx.fill()
    // B15: loop off = play once to the end: a stop bar after the arrow (the drum sampler's →| grammar)
    if (!looping) {
      const bx = reverse ? 10.6 : 27.4
      seg(ctx, bx, 12, bx, 24.7, lit('#3d5978', K.blue, 0), 1.6)
    }
    const tc = lit(K.ochreDim, K.ochre, 1)
    // fine tune in cents, the finer part (hundredths) in brackets like the manual's TUNE 34 (56); lit while finer
    const cents = ((alt[1] ?? 0.5) - 0.5) * 200
    const whole = Math.trunc(cents)
    const hundredths = Math.min(99, Math.round(Math.abs(cents - whole) * 100))
    lbl(ctx, 'TUNE', 55.3, 24, tc, 15.3)
    const sign = cents < 0 ? '-' : '+'
    const w = num(ctx, `${sign}${Math.abs(whole)}`, 98.7, 12.7, 11.3, tc, 'left', 1)
    num(ctx, `(${String(hundredths).padStart(2, '0')})`, 98.7 + w + 6, 12.7, 11.3, st.finer ? K.cream : tc, 'left', 1)
    const fc = shift ? K.white : '#a9acaa'
    lbl(ctx, 'FADE', 192.3, 24, fc, 15.3)
    num(ctx, String(Math.round(fade * 9)), 234.7, 12.7, 11.3, fc, 'left', 1)
    lbl(ctx, `${gainDb >= 0 ? '+' : ''}${gainDb}`, 305.3, 24, shift ? '#ff5b3f' : '#dc3c2a', 16, 'right')
  }

  const gain = 0.9 * Math.pow(10, gainDb / 40)
  for (let p = 0; p < 2; p++) {
    panel(ctx, L, p, map(start), map(end), Math.min(1, gain), w0, w1)
    if (!looping) continue // B15: no loop, no loop fade wedge
    // loop fade wedge at the loop-out side (its width follows the fade)
    const xo = L.x0 + map(loopOut) * PW
    const ww = (8 + fade * 50) / (w1 - w0)
    ctx.save()
    rr(ctx, L.x0, L.y[p], PW, L.h, 4)
    ctx.clip()
    ctx.fillStyle = '#999c9a'
    ctx.beginPath()
    ctx.moveTo(xo - ww, L.y[p])
    ctx.lineTo(xo, L.y[p])
    ctx.lineTo(xo, L.y[p] + L.h)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  const show = (u: number): boolean => u >= -0.01 && u <= 1.01
  if (show(map(start))) marker(ctx, L, map(start), '#283b51', f.pt[0], '#3d5978')
  // B15: with the loop off the loop markers sink back (they still move, they just don't loop)
  if (!looping) ctx.globalAlpha = 0.45
  if (show(map(loopIn))) marker(ctx, L, map(loopIn), '#7e5f3c', f.pt[1])
  if (show(map(loopOut))) marker(ctx, L, map(loopOut), '#6f787e', f.pt[2])
  ctx.globalAlpha = 1
  if (show(map(end))) marker(ctx, L, map(end), '#dc3c2a', f.pt[3])
}

// ---------------------------------------------------------------- drum sampler

interface Dsm {
  key: number
  /** zoom: when it began (frame time), which marker (1 in · 2 out, 0 = main view), last frame's window */
  zoomAt: number
  which: number
  pw0: number
  pw1: number
}

const ZOOM = 6
const ZOOM_S = 0.18

/** the shifted header (manual p.36, zoomed shot): ▶ direction, the l◯r pan knob, the fade, the gain */
function shiftedHeader(ctx: Ctx, f: Frame): void {
  ctx.fillStyle = '#3d5978'
  ctx.beginPath()
  ctx.moveTo(60, 12.6)
  ctx.lineTo(70.6, 18.6)
  ctx.lineTo(60, 24.6)
  ctx.closePath()
  ctx.fill()
  const oc = '#91724d'
  ctx.strokeStyle = oc
  ctx.lineWidth = 1.1
  ctx.beginPath()
  ctx.arc(129.5, 18.6, 5.2, 0, Math.PI * 2)
  ctx.stroke()
  const a = -Math.PI / 2 + (f.pv[1] - 0.5) * 4.4
  seg(ctx, 129.5, 18.6, 129.5 + Math.cos(a) * 4.2, 18.6 + Math.sin(a) * 4.2, oc, 1.1)
  lbl(ctx, 'L', 119.5, 21.4, oc, 6.5, 'right')
  lbl(ctx, 'R', 139.8, 21.4, oc, 6.5, 'left')
  lbl(ctx, 'ATTACK', 172, 25, '#a9acaa', 15.3)
  num(ctx, '3', 236, 12.8, 11.3, '#a9acaa', 'left', 1)
  lbl(ctx, '+5', 311, 25, '#dc3c2a', 16, 'right')
}

export function drawDrumSampler(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  // B10: a loaded kit draws its selected key's part, points and settings
  const d = drumScreen(f.s.focus, f.now)
  if (d?.engine === 'drum sampler') return drawKitSampler(ctx, f, m, d)
  const s = scratch<Dsm>(m, 'dsampler', () => ({ key: 9, zoomAt: -1e9, which: 0, pw0: 0, pw1: 1 }))
  // playing a key selects it: the view cuts to its slice
  for (let j = 0; j < f.onsets; j++) s.key = f.onsetKeys[j]
  const a = s.key / 24
  const b = (s.key + 1) / 24
  const L = DRUM
  const PW = L.x1 - L.x0
  // top bar: the key, its tuning, an overview strip with the slice, play mode (laid out like the manual)
  num(ctx, noteName(53 + s.key), 9.5, 12, 15, '#a9acaa', 'left', 1.3)
  if (f.s.buttons.shift) shiftedHeader(ctx, f)
  else {
    const tc = f.pt[0] > 0.1 ? K.blue : '#4c7497'
    ctx.fillStyle = tc
    ctx.beginPath()
    ctx.ellipse(49.5, 23.5, 3.4, 3, -0.3, 0, Math.PI * 2)
    ctx.fill()
    seg(ctx, 52.5, 23, 52.5, 12.5, tc, 1.4)
    num(ctx, `+${(f.pv[0] * 24 - 12).toFixed(2)}`.replace('+-', '-'), 56, 12.5, 14.5, tc, 'left', 1.3)
    // a fine spiky trace: each bin's mean level as a short tick about the line
    ctx.strokeStyle = '#b0b2a8'
    ctx.lineWidth = 0.7
    ctx.beginPath()
    for (let i = 0; i < 156; i++) {
      const v = 0.3 + 4.8 * Math.pow(OVERVIEW[i], 2.4)
      ctx.moveTo(144 + i * 0.85, 19.5 - v)
      ctx.lineTo(144 + i * 0.85, 19.5 + v * 0.8)
    }
    ctx.moveTo(144, 19.5)
    ctx.lineTo(276, 19.5)
    ctx.stroke()
    seg(ctx, 287.5, 20, 303, 20, '#dc3c2a', 1.6)
    seg(ctx, 309, 12, 309, 28, '#dc3c2a', 1.6)
    ctx.fillStyle = '#dc3c2a'
    ctx.beginPath()
    ctx.moveTo(301, 14.5)
    ctx.lineTo(307.5, 20)
    ctx.lineTo(301, 25.5)
    ctx.fill()
  }

  // main view: this key's slice with a thin margin either side. turning the in (ochre) or out (gray) encoder
  // zooms onto that marker: the waveform stretches about it over ~5 frames with a ghost (BgUgYuE1oHY 0:56.9),
  // then the marker follows the encoder; the view cuts back once the encoder rests
  const touched = Math.max(f.pt[1], f.pt[2])
  if (touched < 0.05) s.which = 0
  else if (s.which === 0 && touched > 0.9) {
    s.which = f.pt[1] >= f.pt[2] ? 1 : 2
    s.zoomAt = f.t
  }
  const za = Math.max(0, a - (b - a) * 0.1)
  const zb = Math.min(1, b + (b - a) * 0.1)
  let w0 = za
  let w1 = zb
  let k = 0
  if (s.which) {
    k = easeOut((f.t - s.zoomAt) / ZOOM_S)
    const u = s.which === 1 ? a : b
    const span = (zb - za) / ZOOM
    const at = s.which === 1 ? 0.29 : 0.71
    w0 = za + (u - span * at - za) * k
    w1 = zb + (u + span * (1 - at) - zb) * k
  }
  const ua = (a - w0) / (w1 - w0)
  const ub = (b - w0) / (w1 - w0)
  const moving = k > 0 && k < 1
  for (let p = 0; p < 2; p++)
    panel(ctx, L, p, ua, ub, 0.95, w0, w1, DRUM_ENV, moving ? s.pw0 : -1, s.pw1, s.which === 1 ? 0.36 * k : 0)
  s.pw0 = w0
  s.pw1 = w1
  if (ua >= -0.01 && ua <= 1.01) marker(ctx, L, ua, '#8a6a44', f.pt[1])
  if (ub >= -0.01 && ub <= 1.01) marker(ctx, L, ub, '#5d676b', f.pt[2])
}

// ---------------------------------------------------------------- drum sampler with a loaded kit (parity B10)

interface Ksm {
  /** the window shown (fractions of the recording), eased toward its target */
  w0: number
  w1: number
  key: number
}

/** play mode icons in the header's corner: →| play to the out point (the manual's), gate |▶| and loop ↻ (ours) */
function playIcon(ctx: Ctx, play: string, color: string): void {
  if (play === 'end') {
    seg(ctx, 287.5, 20, 303, 20, color, 1.6)
    seg(ctx, 309, 12, 309, 28, color, 1.6)
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(301, 14.5)
    ctx.lineTo(307.5, 20)
    ctx.lineTo(301, 25.5)
    ctx.fill()
    return
  }
  if (play === 'gate') {
    seg(ctx, 287, 12, 287, 28, color, 1.6)
    seg(ctx, 309, 12, 309, 28, color, 1.6)
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(293, 14)
    ctx.lineTo(303.5, 20)
    ctx.lineTo(293, 26)
    ctx.fill()
    return
  }
  ctx.strokeStyle = color
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.arc(298, 20, 7, -Math.PI * 0.35, Math.PI * 1.45)
  ctx.stroke()
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(301.5, 9.8)
  ctx.lineTo(306.5, 15.5)
  ctx.lineTo(299, 16.2)
  ctx.fill()
}

export function drawKitSampler(ctx: Ctx, f: Frame, m: ScreenMemory, d: DrumScreen): void {
  const k = d.sampler
  const pk = d.peaks
  if (!k || !pk) return
  const s = scratch<Ksm>(m, 'ksampler', () => ({ w0: 0, w1: 1, key: -1 }))
  const shift = !!f.s.buttons.shift
  const a = Math.min(k.in, k.out)
  const b = Math.max(k.in, k.out)
  // the window: the key's part with a margin, or the zoomed point (tap ochre / gray) [M p.36]
  const part = Math.max(0.002, b - a)
  let t0 = a - part * 0.12
  let t1 = b + part * 0.12
  if (d.zoom) {
    const u = d.zoom === 'in' ? a : b
    const span = Math.max(0.0012, part / ZOOM)
    const at = d.zoom === 'in' ? 0.29 : 0.71
    t0 = u - span * at
    t1 = u + span * (1 - at)
  }
  if (s.key !== d.key) {
    // a new key cuts straight to its part
    s.key = d.key
    s.w0 = t0
    s.w1 = t1
  } else {
    const ease = Math.min(1, (f.dt / ZOOM_S) * 2.2)
    s.w0 += (t0 - s.w0) * ease
    s.w1 += (t1 - s.w1) * ease
  }
  const w0 = s.w0
  const w1 = s.w1
  const ua = (a - w0) / (w1 - w0)
  const ub = (b - w0) / (w1 - w0)
  const confirm = f.now - d.confirmAt < 260
  const lit = (i: number): boolean => f.pt[i] > 0.1

  // top bar: the key, then tuning · overview · play mode; shifted: direction · pan · fade · gain
  num(ctx, noteName(53 + d.key), 9.5, 12, 15, confirm ? K.white : '#a9acaa', 'left', 1.3)
  // the key's choke group, small under its name (ours: the manual draws none)
  if (k.choke) lbl(ctx, `G${k.choke}`, 10, 31.5, '#697377', 5.5, 'left')
  if (shift) {
    const dc = d.shiftTouched[0] > 0.1 ? K.blue : '#3d5978'
    ctx.fillStyle = dc
    ctx.beginPath()
    if (k.reverse) {
      ctx.moveTo(70.6, 12.6)
      ctx.lineTo(60, 18.6)
      ctx.lineTo(70.6, 24.6)
    } else {
      ctx.moveTo(60, 12.6)
      ctx.lineTo(70.6, 18.6)
      ctx.lineTo(60, 24.6)
    }
    ctx.closePath()
    ctx.fill()
    const oc = d.shiftTouched[1] > 0.1 ? K.ochre : '#91724d'
    ctx.strokeStyle = oc
    ctx.lineWidth = 1.1
    ctx.beginPath()
    ctx.arc(129.5, 18.6, 5.2, 0, Math.PI * 2)
    ctx.stroke()
    const ang = -Math.PI / 2 + k.pan * 2.2
    seg(ctx, 129.5, 18.6, 129.5 + Math.cos(ang) * 4.2, 18.6 + Math.sin(ang) * 4.2, oc, 1.1)
    const stack = k.channel !== 'stereo'
    lbl(ctx, stack ? 'A' : 'L', 119.5, 21.4, stack && k.channel === 'a' ? K.white : oc, 6.5, 'right')
    lbl(ctx, stack ? 'B' : 'R', 139.8, 21.4, stack && k.channel === 'b' ? K.white : oc, 6.5, 'left')
    const gc = d.shiftTouched[2] > 0.1 ? K.white : '#a9acaa'
    lbl(ctx, k.fadeMode === 'attack' ? 'ATTACK' : 'RELEASE', 172, 25, gc, 15.3)
    num(ctx, String(Math.round(k.fade * 9)), k.fadeMode === 'attack' ? 236 : 248, 12.8, 11.3, gc, 'left', 1)
    lbl(
      ctx,
      `${k.gain >= 0 ? '+' : ''}${Math.round(k.gain)}`,
      311,
      25,
      d.shiftTouched[3] > 0.1 ? '#ff5b3f' : '#dc3c2a',
      16,
      'right',
    )
  } else {
    const tc = lit(0) || d.fine ? K.blue : '#4c7497'
    ctx.fillStyle = tc
    ctx.beginPath()
    ctx.ellipse(49.5, 23.5, 3.4, 3, -0.3, 0, Math.PI * 2)
    ctx.fill()
    seg(ctx, 52.5, 23, 52.5, 12.5, tc, 1.4)
    const tune = k.tune + k.fine / 100
    num(ctx, `${tune >= 0 ? '+' : '-'}${Math.abs(tune).toFixed(2)}`, 56, 12.5, 14.5, tc, 'left', 1.3)
    // fine tuning (tap blue): the cents underlined
    if (d.fine) seg(ctx, 98, 30, 128, 30, tc, 1)
    // the overview: the whole recording, the key's part in cream
    ctx.lineWidth = 0.7
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass ? K.cream : '#6d706a'
      ctx.beginPath()
      for (let i = 0; i < 156; i++) {
        const u = (i + 0.5) / 156
        const inside = u >= a && u <= b
        if (inside !== !!pass) continue
        let pv = 0
        const j0 = Math.floor((i / 156) * pk.left.length)
        const j1 = Math.floor(((i + 1) / 156) * pk.left.length)
        for (let j = j0; j < j1; j += 8) pv = Math.max(pv, pk.left[j])
        const v = 0.3 + 4.8 * Math.pow(pv, 1.6)
        ctx.moveTo(144 + i * 0.85, 19.5 - v)
        ctx.lineTo(144 + i * 0.85, 19.5 + v * 0.8)
      }
      ctx.stroke()
    }
    seg(ctx, 144, 19.5, 276, 19.5, '#6d706a', 0.7)
    playIcon(ctx, k.play, lit(3) ? '#ff5b3f' : '#dc3c2a')
  }

  // the l / r (or stacked a / b) panels
  const L = DRUM
  const PW = L.x1 - L.x0
  const gain = Math.min(1, 0.9 * Math.pow(10, k.gain / 40))
  for (let p = 0; p < 2; p++) {
    const used = k.channel === 'stereo' || (k.channel === 'a' ? p === 0 : p === 1)
    ctx.globalAlpha = used ? 1 : 0.35
    panel(ctx, L, p, ua, ub, gain, w0, w1, p ? pk.right : pk.left)
    ctx.globalAlpha = 1
    if (k.channel !== 'stereo') {
      fillRR(ctx, L.x0 + 1.5, L.y[p] + 1.5, 10, 12, 2, '#c9cbba')
      lbl(ctx, p ? 'B' : 'A', L.x0 + 4, L.y[p] + 11.5, '#1a1a1a', 10, 'left')
    }
    // the fade: a gray wedge rising from the in point (attack) or falling to the out point (release)
    if (k.fade > 0.01) {
      const ww = k.fade * (ub - ua) * PW
      const y = L.y[p]
      ctx.save()
      rr(ctx, L.x0, y, PW, L.h, 4)
      ctx.clip()
      ctx.globalAlpha = 0.55
      ctx.fillStyle = '#999c9a'
      ctx.beginPath()
      const xm = L.x0 + (k.fadeMode === 'attack' ? ua : ub) * PW
      ctx.moveTo(xm, y + L.h)
      ctx.lineTo(xm + (k.fadeMode === 'attack' ? ww : -ww), y)
      ctx.lineTo(xm, y)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
  }
  const mk = (u: number, color: string, glow: number): void => {
    if (u >= -0.01 && u <= 1.01) marker(ctx, L, u, confirm ? K.white : color, glow)
  }
  mk(ua, '#8a6a44', Math.min(1, f.pt[1] + (d.zoom === 'in' ? 0.6 : 0)))
  mk(ub, '#5d676b', Math.min(1, f.pt[2] + (d.zoom === 'out' ? 0.6 : 0)))
}
