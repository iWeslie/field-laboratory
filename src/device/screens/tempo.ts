// tempo (metronome key): song bpm ●—link—● tape speed, the big bpm panel, tape speed ratio panel and, in the
// middle, the sync mode: a swinging pyramid metronome (free), the clock receivers (beat match), ext clock
// (midi / 1/16 sync) or a pocket sync box (po sync). geometry measured off the manual's tempo pages.
import { clamp, type Frame } from './draw'
import { K, dot, fillRR, lbl, num, ring, seg, strokeRR } from './kit'

type Ctx = CanvasRenderingContext2D

const FRAME = K.maroon
const CX = 153
const LABEL = '#5c6467'
const LINK_DIM = '#3b3d3e'

type SyncMode = 'free' | 'beat' | 'midi' | 'po' | 'sixteenth'
const MODES: SyncMode[] = ['free', 'beat', 'midi', 'po', 'sixteenth']

/** what the tempo page shows (parity B8: the device model through mixer/index.ts); null = the knob drawing */
export interface TempoView {
  bpm: number
  speed: number
  sync: SyncMode
  metronome: { on: boolean; level: number; sound: string }
  /** -1 / 0 / 1 while ← / → nudge */
  nudge: number
  /** the last tap of a tap tempo (ms), the sound picker's last turn (ms) */
  tapAt: number
  soundAt: number
}

let source: () => TempoView | null = () => null

export function setTempoScreenSource(f: () => TempoView | null): void {
  source = f
}
const MODE_TEXT: Record<SyncMode, [string, string?]> = {
  free: ['FREE'],
  beat: ['BEAT', 'MATCH'],
  midi: ['MIDI', 'SYNC'],
  po: ['PO', 'SYNC'],
  sixteenth: ['1/16', 'SYNC'],
}
const LINK_INK: Record<SyncMode, string> = { free: LINK_DIM, beat: K.ochre, midi: K.red, po: K.ochre, sixteenth: K.red }

/** B14: live clock traffic for the link [M p.52]: 'received' = midi sync is receiving a clock (orange), 'sent' = a
 *  master clock is going out (ochre), null = neither */
export type LinkTraffic = 'sent' | 'received' | null
let linkSource: (() => LinkTraffic) | null = null

export function setTempoLinkSource(f: (() => LinkTraffic) | null): void {
  linkSource = f
}

/** the link's ink: from live traffic when it is known (beat match and po sync keep their own: their clock is the device's),
 *  else from the mode */
function linkInk(mode: SyncMode): string {
  if (!linkSource) return LINK_INK[mode]
  let t: LinkTraffic = null
  try {
    t = linkSource()
  } catch {
    t = null
  }
  if (t === 'received') return K.red
  if (mode === 'po' || mode === 'sixteenth') return LINK_INK[mode]
  if (t === 'sent' || mode === 'beat') return K.ochre
  return LINK_DIM
}

function metronome(ctx: Ctx, f: Frame, beats: number, on: boolean): void {
  // narrow pyramid
  ctx.strokeStyle = K.cream
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(CX - 16.5, 88)
  ctx.lineTo(CX - 3.5, 38)
  ctx.lineTo(CX + 3.5, 38)
  ctx.lineTo(CX + 16.5, 88)
  ctx.closePath()
  ctx.stroke()
  // pendulum: like the header icon (4AJYRaAMsI0 0:29.5–0:31.9) it flips between two lean poses every 1/8 while
  // playing — two poses, no swing in between; the weight slides down as the tempo rises
  const swing = f.s.playing && on ? (Math.floor(beats * 2) % 2 === 0 ? -0.3 : 0.3) : 0
  const px = CX + 1.5
  const py = 85
  const len = 45
  const sx = Math.sin(swing)
  const cy = Math.cos(swing)
  seg(ctx, px, py, px + sx * len, py - cy * len, K.red, 1.3)
  const wk = 0.38 + clamp((f.s.bpm - 60) / 140) * 0.3
  dot(ctx, px + sx * len * (1 - wk), py - cy * len * (1 - wk), 2.6, '#b9bbb0')
  ctx.fillStyle = '#7a2520'
  ctx.beginPath()
  ctx.arc(px, py + 0.5, 3.4, Math.PI, 0)
  ctx.fill()
}

function din(ctx: Ctx, x: number, y: number, r: number, ink: string, lw: number): void {
  ctx.strokeStyle = ink
  ctx.lineWidth = lw
  ctx.beginPath()
  // the ring with a notch at the bottom
  const g = 0.16
  ctx.arc(x, y, r, Math.PI / 2 + g, Math.PI / 2 - g + Math.PI * 2)
  ctx.lineTo(x + Math.sin(g) * r * 0.9, y + r + 2.2)
  ctx.lineTo(x - Math.sin(g) * r * 0.9, y + r + 2.2)
  ctx.closePath()
  ctx.stroke()
  for (let k = 0; k < 5; k++) {
    const a = Math.PI * 0.95 + (k / 4) * Math.PI * 1.1
    dot(ctx, x + Math.cos(a) * r * 0.58, y + Math.sin(a) * r * 0.58 + r * 0.08, r * 0.1 + 0.3, ink)
  }
}

/** what receives the clock (static on the device, no beat blink) */
function receivers(ctx: Ctx): void {
  // tape: two reels on a band
  ring(ctx, 145.5, 46.25, 6.4, K.cream, 1.1)
  ring(ctx, 160, 46.25, 6.4, K.cream, 1.1)
  seg(ctx, 145.5, 52.65, 160, 52.65, K.cream, 1.1)
  din(ctx, 152.5, 72, 7.4, K.cream, 1.1)
  // sequencer dots
  dot(ctx, 144.5, 97.5, 1.5, K.cream)
  dot(ctx, 149.5, 92.8, 1.5, K.cream)
  dot(ctx, 155, 97.5, 1.5, K.cream)
  dot(ctx, 160.5, 97.5, 1.5, K.cream)
}

function extClock(ctx: Ctx): void {
  lbl(ctx, 'EXT CLOCK', CX, 47, K.cream, 10, 'center')
  din(ctx, CX, 72, 14, '#a9acaa', 1.1)
}

/** a pocket sync box: our own small device glyph (hanger, display, 4 × 4 keys) */
function pocket(ctx: Ctx): void {
  const x = CX - 13
  const y = 44
  strokeRR(ctx, CX - 6, 36, 12, 6, 2.5, '#a9acaa', 1.4)
  fillRR(ctx, x, y, 26, 42, 2, '#566064')
  fillRR(ctx, x + 3, y + 4, 20, 8, 1, '#a9acaa')
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      strokeRR(ctx, x + 3.5 + c * 5, y + 16 + r * 6, 3.4, 3.4, 0.8, '#2a3e56', 0.9)
    }
  }
}

export function drawTempo(ctx: Ctx, f: Frame): void {
  let v: TempoView | null = null
  try {
    v = source()
  } catch {
    v = null
  }
  const bpm = v ? v.bpm : f.s.bpm > 0 ? f.s.bpm : 120
  const speed = v ? v.speed : 0.5 + f.pv[2]
  const mode = v ? v.sync : MODES[Math.min(MODES.length - 1, Math.floor(clamp(f.pv[1]) * MODES.length))]
  const metroOn = v ? v.metronome.on : true
  const metroLevel = v ? v.metronome.level : f.pv[3]
  const beats = f.step / 4
  const tapGlow = v ? clamp(1 - (f.now - v.tapAt) / 250) : 0

  // header: song bpm ●—link—● tape speed, the metronome glyph at the far right
  lbl(ctx, 'SONG BPM', 21.3, 21.2, f.pt[0] > 0.1 ? '#6f9cd0' : K.blueMid, 15.2)
  const link = linkInk(mode) // B14
  // the link dots and the numerals hold still (no clock blink on the device)
  dot(ctx, 104, 15.5, 3.5, link)
  seg(ctx, 104, 15.5, 135, 15.5, link, 1)
  lbl(ctx, 'LINK', 151.5, 20, link === LINK_DIM ? '#4a4d4e' : link, 12.4, 'center')
  seg(ctx, 167, 15.5, 197, 15.5, link, 1)
  dot(ctx, 197, 15.5, 3.5, link)
  lbl(ctx, 'TAPE SPEED', 203.7, 21.2, '#b9bbb4', 14.4)
  // the metronome glyph: a dark-red pyramid (its foot squared off) round a bright pendulum
  ctx.strokeStyle = '#8e2626'
  ctx.lineWidth = 0.85
  ctx.lineJoin = 'miter'
  ctx.beginPath()
  ctx.moveTo(300.4, 20.1)
  ctx.lineTo(300.4, 18.6)
  ctx.lineTo(303.4, 10.4)
  ctx.lineTo(305.1, 10.4)
  ctx.lineTo(308.1, 18.6)
  ctx.lineTo(308.1, 20.1)
  ctx.closePath()
  ctx.stroke()
  // its pendulum flips between two lean poses every 1/8 while playing, upright when stopped
  const lean = f.s.playing && metroOn ? (Math.floor(beats * 2) % 2 === 0 ? -0.42 : 0.42) : 0
  const tx = 304.2 + Math.sin(lean) * 7.1
  const ty = 19.9 - Math.cos(lean) * 7.1
  seg(ctx, 304.2, 19.9, tx, ty, '#dc3c2a', 0.9)
  dot(ctx, tx, ty, 1.6, '#dc3c2a')
  // metronome level
  seg(ctx, 304.2, 25, 304.2, 149, '#4a2c3c', 1.2)
  if (metroLevel > 0.01) seg(ctx, 304.2, 149 - metroLevel * 124, 304.2, 149, metroOn ? '#dc3c2a' : '#5a2a2c', 1.2)
  // the metronome sound (shift + orange): its name by the level bar for a moment
  if (v && f.now - v.soundAt < 1500) lbl(ctx, v.metronome.sound.toUpperCase(), 299, 40, K.red, 8.5, 'right', 400)

  // left panel: song bpm (huge, blue) over play bpm
  strokeRR(ctx, 12, 25, 99.5, 125, 0.5, FRAME, 1)
  seg(ctx, 12, 88, 111.5, 88, FRAME, 1)
  // a fine bpm keeps its tenth ("120.5"); a tap lights the numerals
  const bpmText = Math.abs(bpm - Math.round(bpm)) < 0.05 ? String(Math.round(bpm)) : bpm.toFixed(1)
  num(
    ctx,
    bpmText,
    62,
    39,
    bpmText.length > 3 ? 27 : 33,
    f.pt[0] > 0.1 || tapGlow > 0 ? '#6f9cd0' : K.blueMid,
    'center',
    1.3 + tapGlow * 0.5,
  )
  lbl(ctx, 'PLAY BPM', 62, 108.7, LABEL, 14.8, 'center')
  // a whole play bpm reads "137" (the device), otherwise one decimal ("176.8", the manual)
  const play = bpm * speed * (1 + 0.04 * (v?.nudge ?? 0))
  num(
    ctx,
    Math.abs(play - Math.round(play)) < 0.05 ? String(Math.round(play)) : play.toFixed(1),
    62.5,
    120,
    17,
    K.value,
    'center',
    1.1,
  )

  // right panel: the tape speed ratio + physical speeds
  strokeRR(ctx, 194.5, 25, 99, 125, 0.5, FRAME, 1)
  seg(ctx, 194.5, 88, 293.5, 88, FRAME, 1)
  seg(ctx, 194.5, 117, 293.5, 117, FRAME, 1)
  seg(ctx, 244, 88, 244, 150, FRAME, 1)
  const whole = Math.floor(speed)
  const tenth = Math.round((speed - whole) * 10) % 10
  // a whole ratio reads "1:1" (the device at 137 bpm), else "1.4:1" (the manual)
  num(ctx, tenth ? `${whole}.${tenth}:1` : `${whole}:1`, 244, 39, 33, f.pt[2] > 0.1 ? K.white : K.value, 'center', 1.3)
  num(ctx, (19 * speed).toFixed(0), 219.5, 97.5, 10.5, K.value, 'center', 1)
  lbl(ctx, 'CMS', 268.7, 108.5, LABEL, 16, 'center')
  num(ctx, (7.5 * speed).toFixed(1), 219.5, 127.5, 11.5, K.value, 'center', 1)
  lbl(ctx, 'IPS', 269.3, 139.3, LABEL, 16, 'center')

  // centre: what the sync mode looks like, its name in an ochre pill
  if (mode === 'free') metronome(ctx, f, beats, metroOn)
  else if (mode === 'beat') receivers(ctx)
  else if (mode === 'po') pocket(ctx)
  else extClock(ctx)
  strokeRR(ctx, 114.5, 117, 76.5, 32.5, 4, f.pt[1] > 0.1 ? K.ochre : '#7a5f3e', 1.4)
  const [l1, l2] = MODE_TEXT[mode]
  if (l2) {
    lbl(ctx, l1, 152.5, 132, K.cream, 14.5, 'center')
    lbl(ctx, l2, 152.5, 145, K.cream, 14.5, 'center')
  } else lbl(ctx, l1, 152.5, 138.5, K.cream, 14.5, 'center')
}
