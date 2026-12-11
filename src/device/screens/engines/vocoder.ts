// vocoder: a side-profile head (waveform · formant) and a head seen from above (bands · mix), with two fans of
// rays that light per vocoder band. the mouth reddens with the input. our own line drawings, proportions
// measured off the manual's vocoder page.
import { clamp, type Frame, type ScreenMemory } from '../draw'
import { K, dot, fillRR, lbl, num, seg } from '../kit'

type Ctx = CanvasRenderingContext2D

/** smooth curve through points (x, y, x, y …): catmull-rom turned into cubic béziers */
function curve(ctx: Ctx, p: readonly number[], move = true): void {
  const n = p.length / 2
  if (move) ctx.moveTo(p[0], p[1])
  for (let i = 0; i < n - 1; i++) {
    const i0 = Math.max(0, i - 1)
    const i3 = Math.min(n - 1, i + 2)
    const x1 = p[i * 2]
    const y1 = p[i * 2 + 1]
    const x2 = p[i * 2 + 2]
    const y2 = p[i * 2 + 3]
    ctx.bezierCurveTo(
      x1 + (x2 - p[i0 * 2]) / 6,
      y1 + (y2 - p[i0 * 2 + 1]) / 6,
      x2 - (p[i3 * 2] - x1) / 6,
      y2 - (p[i3 * 2 + 1] - y1) / 6,
      x2,
      y2,
    )
  }
}

// ---- the profile (all in screen units)
/** the hair's outer line: left of the parting (its back half is the red waveform arc), and right of it */
const HAIR_L = [103.1, 39.2, 96, 39.5, 88.3, 41.1, 81.1, 45.4] as const
const HAIR_L_RED = [81.1, 45.4, 75.9, 51.6, 71.1, 60.2, 69.7, 67.9, 71.1, 75.5, 73, 83.2, 75.4, 90.4] as const
const HAIR_R = [
  103.8, 39.2, 111.3, 39.6, 117, 41.6, 120.8, 43, 124.7, 43.5, 127.5, 45.9, 129.9, 49.2, 130.2, 51.1, 129, 52.6,
] as const
/** skull and face down to the upper lip */
const FACE = [
  80.2, 54.5, 84.5, 48.7, 92.1, 44.9, 102.7, 43.8, 111.3, 44.9, 118.9, 48.3, 123.7, 51.6, 126.6, 56.4, 128.5, 62.1,
  128.7, 66.9, 127.7, 70.3,
] as const
/** brow → nose → upper lip are straight runs on the manual */
const NOSE = [127.7, 70.3, 130.4, 77.5, 133.3, 83.7, 130.4, 85.6, 127.7, 87, 127.4, 88.5, 128.7, 89.7] as const
/** lower lip, chin and jaw back toward the ear */
const JAW = [
  129, 91.8, 127.7, 93.5, 128, 96.6, 127.1, 99, 125.2, 100.9, 121.8, 102, 118, 101.4, 113.2, 99.5, 108.4, 96.6,
] as const
const NECK = [118.5, 101.9, 116.1, 105.2, 115.1, 109, 116.1, 113.8, 118.2, 117.6, 118.5, 119.6] as const
/** back of the skull: red along the waveform's reach, then the nape in ochre */
const BACK_RED = [
  80.2, 54.5, 76.8, 61.2, 75.1, 69.8, 75.9, 77.5, 78.7, 85.1, 81.6, 91.8, 83.1, 98.5, 82.6, 105.7,
] as const
const NAPE = [82.6, 105.7, 81.1, 111, 79.2, 117.2, 79, 119.6] as const
const EAR = [101.4, 74.1, 98.4, 72.7, 95.5, 74.1, 95, 77.5, 96.4, 81.3, 97.4, 84.6, 98.8, 85.9, 101.7, 84.6] as const

// ---- the head from above
const TOP_HEAD = [
  213.5, 54.7, 230.8, 59.4, 240.7, 63.6, 245.6, 68.5, 247, 75.5, 250.8, 79.3, 247, 82.6, 246.3, 88.2, 240.7, 95.2,
  230.8, 99.4, 213.5, 104.5,
] as const
const TOP_BACK = [214, 100.8, 205.5, 98, 197.8, 91, 195, 79.8, 197.8, 68.5, 205.5, 61.5, 214, 58.6] as const
const HC = { x: 225.2, y: 79.8 }

function profile(ctx: Ctx, och: string, red: string): void {
  ctx.lineWidth = 1.15
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.strokeStyle = och
  ctx.beginPath()
  curve(ctx, HAIR_L)
  curve(ctx, HAIR_R)
  curve(ctx, FACE)
  ctx.moveTo(NOSE[0], NOSE[1])
  for (let i = 2; i < NOSE.length; i += 2) ctx.lineTo(NOSE[i], NOSE[i + 1])
  curve(ctx, JAW)
  curve(ctx, NECK)
  curve(ctx, NAPE)
  curve(ctx, EAR)
  ctx.stroke()
  ctx.strokeStyle = red
  ctx.beginPath()
  curve(ctx, HAIR_L_RED)
  curve(ctx, BACK_RED)
  ctx.stroke()
  ctx.lineCap = 'butt'
  // shoulders baseline, the spine with its dot, the eye
  seg(ctx, 79, 119.6, 118.5, 119.6, och, 1.15)
  seg(ctx, 101.7, 92.3, 101.7, 119.6, och, 1.15)
  dot(ctx, 101.7, 111.9, 2.2, och)
  seg(ctx, 116.5, 71.7, 118.9, 70.6, och, 1)
  seg(ctx, 118.2, 72.7, 119.9, 74.6, och, 1)
}

export function drawVocoder(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  void m
  const och = f.pt[1] > 0.1 ? K.ochre : '#8a6a44'
  const red = '#dc3c2a'
  lbl(ctx, 'WAVEFORM', 101.7, 27.7, f.pt[0] > 0.1 ? K.blue : '#4c7497', 10.8, 'center')
  profile(ctx, och, f.pt[0] > 0.1 ? K.orange : red)
  dot(ctx, 101.7, 79.8, 2.3, red)
  const lv = clamp(f.level * 1.2)
  dot(ctx, 123, 90.4, 2.3 + lv * 1.2, lv > 0.2 ? K.orange : red)
  fillRR(ctx, 96.9, 50.8, 13.7, 14.4, 2, '#15202c')
  num(ctx, String(Math.round(f.pv[0] * 9)), 103.75, 53.6, 8.8, f.pt[0] > 0.1 ? K.blue : '#4c7497', 'center', 1.1)
  fillRR(ctx, 136.3, 75.3, 17.4, 14.4, 2, '#1d2020')
  num(ctx, String(Math.round(f.pv[1] * 9)), 145, 78.1, 8.8, och, 'center', 1.1)
  lbl(ctx, 'FORMANT', 102.7, 140.3, och, 11, 'center')

  // the head from above, bracketed in red
  lbl(ctx, 'MIX', 225, 39, f.pt[3] > 0.1 ? K.orange : red, 12.5, 'center')
  ctx.strokeStyle = och
  ctx.lineWidth = 1.15
  ctx.lineJoin = 'round'
  ctx.beginPath()
  curve(ctx, TOP_HEAD)
  ctx.lineTo(214, 100.8)
  curve(ctx, TOP_BACK, false)
  ctx.closePath()
  ctx.stroke()
  seg(ctx, 227.8, 60.8, 234.4, 60.8, och, 1)
  seg(ctx, 227.8, 98.5, 234.4, 98.5, och, 1)
  ctx.strokeStyle = f.pt[3] > 0.1 ? K.orange : red
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(214.6, 79.3, 24.3, (105 * Math.PI) / 180, (255 * Math.PI) / 180)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(222, 79.3, 27, (-64 * Math.PI) / 180, (-39 * Math.PI) / 180)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(222, 79.3, 27, (39 * Math.PI) / 180, (64 * Math.PI) / 180)
  ctx.stroke()
  fillRR(ctx, 205.3, 73.4, 12.5, 13, 2, '#1d2020')
  num(ctx, String(Math.round(f.pv[2] * 9)), 211.55, 75.7, 8.8, f.pt[2] > 0.1 ? K.white : K.gray, 'center', 1.1)
  dot(ctx, HC.x, HC.y, 2.3, red)
  lbl(ctx, 'BANDS', 223, 127.8, f.pt[2] > 0.1 ? K.gray : '#5c6467', 10.5, 'center')

  // rays round the head: an upper fan of strokes and a lower fan of arcs, one per band, lit by its energy
  ctx.lineWidth = 1.2
  for (let i = 0; i < 8; i++) {
    const e = clamp(f.spec[Math.min(63, 4 + i * 3)] * 1.5)
    const a = ((-41 + i * 4.94) * Math.PI) / 180
    const r0 = 42.6 - (i / 7) * 3.4
    const r1 = 64.5 - (i / 7) * 1.2
    seg(
      ctx,
      HC.x + Math.cos(a) * r0,
      HC.y + Math.sin(a) * r0,
      HC.x + Math.cos(a) * r1,
      HC.y + Math.sin(a) * r1,
      e > 0.35 ? '#8a3a56' : '#4a2c3c',
      1.2,
    )
  }
  for (let i = 0; i < 9; i++) {
    const e = clamp(f.spec[Math.min(63, 32 + i * 3)] * 1.5)
    ctx.strokeStyle = e > 0.35 ? '#8a3a56' : i === 8 ? '#2e1c26' : '#4a2c3c'
    ctx.beginPath()
    ctx.arc(HC.x, HC.y, 40 + i * 2.9, (1 * Math.PI) / 180, (46 * Math.PI) / 180)
    ctx.stroke()
  }

  // the input source: a little fm radio (antenna, dial, speaker grille) with its level
  const rc = '#4a2c3c'
  fillRR(ctx, 289.9, 19.4, 12.4, 20.3, 1.6, '#1a1214')
  ctx.strokeStyle = rc
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(289.9, 19.4, 12.4, 20.3, 1.6)
  ctx.stroke()
  seg(ctx, 300.8, 19.4, 291.9, 15.8, rc, 1)
  dot(ctx, 291.9, 15.8, 1.1, rc)
  ctx.beginPath()
  ctx.arc(297.9, 23.9, 2.5, 0, Math.PI * 2)
  ctx.stroke()
  seg(ctx, 296.9, 23.9, 298.9, 23.9, red, 1)
  seg(ctx, 291.7, 21.3, 291.7, 25.6, rc, 0.8)
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) dot(ctx, 291.9 + c * 2.75, 29.2 + r * 2.6, 0.95, rc)
  seg(ctx, 305.7, 17.2, 305.7, 39.7, '#22161b', 1.2)
  seg(ctx, 305.7, 39.7, 305.7, 39.7 - Math.max(1.5, 22.5 * lv), red, 1.2)
}
