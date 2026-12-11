// finger: the centre ui (erase · swing slider · 8 × 4 pattern dots · join cross · mini keys · hold) flanked by
// two performers (finger-people.ts: the glasses men in synth mode, the gorillas at their kits in drum mode).
// geometry measured off the manual's finger pages (p.49). motion after 68eUP6sUxsg 0:44 / 2:08: a hollow cream
// square steps over the dots one column per 1/16 with no tween; in drum mode only the playing side's gorilla
// moves: it flips its stick pose and bobs on each hit, opens its mouth and lights the bass-drum starburst on
// each kick (≈0.1 s, the burst grows over 2 frames).
import { scratch, type Frame, type ScreenMemory } from '../draw'
import { K, dot, fillRR, lbl, pill, seg } from '../kit'
import { fingerPerson, gorilla } from './finger-people'
import { FINGER_MODES, FINGER_STEPS, type FingerEngine } from '../../seq/finger'
import type { SeqLive } from './index'
import { holdTag, livePos } from './live'

type Ctx = CanvasRenderingContext2D

interface Finger {
  last: number
  /** finger taps: left person l/r, right person l/r */
  tap: Float32Array
  /** drum mode: when the playing side last hit / kicked (frame time, s) */
  hitAt: number
  kickAt: number
  hitSide: number
}

const DASH = [5, 3.2]
const NO_DASH: number[] = []
/** black keys sit over these gaps of the 7 white keys (c# d# · f# g# a#) */
const BLACK_AT = [1, 2, 4, 5, 6] as const

/** the mini keyboard: a gray bar of round black keys over seven capsule white keys (the selected one lit) */
function miniKeys(ctx: Ctx, sel: number): void {
  fillRR(ctx, 127.5, 121, 64.5, 8.5, 1.5, '#a9acaa')
  for (const b of BLACK_AT) dot(ctx, 127.5 + b * 9.21, 125.25, 3.4, '#0a0b08')
  for (let k = 0; k < 7; k++) {
    const x = 128 + k * 9.21
    fillRR(ctx, x, 130.5, 8.6, 18.5, 1.5, '#a9acaa')
    ctx.strokeStyle = '#6d7072'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(x + 1.6, 132.5, 5.4, 14.5, 2.7)
    if (k === sel) {
      ctx.fillStyle = K.cream
      ctx.fill()
    }
    ctx.stroke()
  }
}

function joinCross(ctx: Ctx, label: string): void {
  ctx.strokeStyle = K.red
  ctx.lineWidth = 1.3
  ctx.beginPath()
  ctx.moveTo(151, 68.5)
  ctx.lineTo(168.5, 68.5)
  ctx.lineTo(168.5, 80)
  ctx.lineTo(179, 80)
  ctx.lineTo(179, 97)
  ctx.lineTo(168.5, 97)
  ctx.lineTo(168.5, 107.5)
  ctx.lineTo(151, 107.5)
  ctx.lineTo(151, 97)
  ctx.lineTo(141, 97)
  ctx.lineTo(141, 80)
  ctx.lineTo(151, 80)
  ctx.closePath()
  ctx.stroke()
  lbl(ctx, label, 160, 92.5, K.cream, 11, 'center')
}

/** the device's finger sequencer: pattern A's dots and playhead, the play mode, the lit pattern key, A / B */
function drawFingerLive(ctx: Ctx, f: Frame, m: ScreenMemory, live: SeqLive, e: FingerEngine): void {
  const s = scratch<Finger>(m, 'fingerLive', () => ({
    last: -1,
    tap: new Float32Array(4),
    hitAt: -1e9,
    kickAt: -1e9,
    hitSide: 0,
  }))
  const drums = live.drum
  const d = e.data
  const pos = livePos(live, f.step)
  const a = e.active[0] ?? e.sel
  const pa = e.pat(a)
  const playing = live.on && e.active.length > 0
  const decay = Math.exp(-f.dt * 9)
  for (let i = 0; i < 4; i++) s.tap[i] *= decay
  const abs = Math.floor(pos - e.origin)
  if (playing && abs !== s.last) {
    s.last = abs
    e.active.forEach((p, side) => {
      const st = e.pat(p).steps[e.stepAt(pos, p)] ?? []
      if (!st.length) return
      if (drums) {
        s.hitAt = f.t
        s.hitSide = side
        if (st.includes(0) || st.includes(1)) s.kickAt = f.t
      } else s.tap[side * 2 + (abs % 2 === 0 ? 0 : 1)] = 1
    })
  }

  pill(ctx, 'ERASE', 12, 10.5, 40, 12.5, f.s.buttons.shift ? '#3d5978' : '#283b51', '#b0b8c0', 11.5)
  holdTag(ctx, d.hold, 274, 10.5, 34, 12.5, 11.5)
  seg(ctx, 122, 16.5, 197, 16.5, '#3a3530', 1)
  dot(ctx, 122 + ((d.swing - 0.25) / 0.5) * 75, 16.5, 3.1, f.pt[1] > 0.1 ? K.ochre : '#8a6a44')
  const cur = playing ? e.stepAt(pos, a) : -1
  for (let i = 0; i < FINGER_STEPS; i++) {
    const x = 127 + (i % 8) * 9.36
    const y = 31.5 + Math.floor(i / 8) * 9.5
    if (i === cur) {
      ctx.strokeStyle = K.cream
      ctx.lineWidth = 1.1
      ctx.strokeRect(x - 3.9, y - 3.9, 7.8, 7.8)
    } else dot(ctx, x, y, 3.1, i >= pa.len ? '#1c1e1f' : pa.steps[i].length ? K.cream : '#363a3b')
  }
  joinCross(ctx, FINGER_MODES[d.mode] ?? 'JOIN')
  lbl(ctx, '-|', 128, 117, K.red, 10, 'left')
  lbl(ctx, '+|', 191.5, 117, '#8a6a44', 10, 'right')
  miniKeys(ctx, e.sel)
  dot(ctx, 117.5, 136, 3, '#3e4446')
  dot(ctx, 201.5, 136, 3, '#3e4446')

  if (drums) {
    const since = f.t - s.hitAt
    const kSince = f.t - s.kickAt
    for (let w = 0; w < 2; w++) {
      const on = playing && s.hitSide === w
      const hit = on && since < 0.1
      const kick = on && kSince < 0.1
      const up = (w === 1) !== hit
      gorilla(
        ctx,
        w * 192,
        {
          up,
          grin: w === 1 && !kick,
          oh: kick,
          bob: hit ? 1 : 0,
          burst: kick ? (kSince < 0.04 ? 0.6 : 1) : playing ? 0 : 1,
        },
        w === 0,
      )
    }
    return
  }
  for (let w = 0; w < 2; w++) {
    fingerPerson(ctx, w * 195, w ? '#7e5f3c' : '#283b51', w ? K.ochre : '#3d5978', s.tap[w * 2], s.tap[w * 2 + 1])
    const p = w === 0 ? a : (e.active[1] ?? -1)
    const x0 = w ? 213 : 17
    const len = p >= 0 ? e.pat(p).len : 0
    // the pattern length as dashes (one per step), the edit cursor under pattern A
    ctx.setLineDash(DASH)
    if (len) seg(ctx, x0, 123.5, x0 + 90 * Math.min(1, len / 16), 123.5, '#a9acaa', 1.2)
    ctx.setLineDash(NO_DASH)
    if (w === 0 && len) {
      const ux = x0 + (e.cursor / Math.max(1, Math.min(16, len))) * 84 * Math.min(1, len / 16)
      seg(ctx, ux, 126.5, ux + 6, 126.5, K.cream, 1.4)
    }
    const on = playing && e.active[w] !== undefined
    pill(ctx, w ? 'B' : 'A', x0 - 0.5, 128, 90.5, 16, on ? '#283b51' : '#2a2826', on ? K.cream : '#0e0e0c', 15)
  }
}

export function drawFinger(ctx: Ctx, f: Frame, m: ScreenMemory, live: SeqLive | null = null): void {
  if (live && live.engine.id === 'finger') return drawFingerLive(ctx, f, m, live, live.engine as FingerEngine)
  const s = scratch<Finger>(m, 'finger', () => ({
    last: -1,
    tap: new Float32Array(4),
    hitAt: -1e9,
    kickAt: -1e9,
    hitSide: 0,
  }))
  const drums = f.s.focus === 0
  const step = Math.max(0, Math.floor(f.step))
  const p = f.info?.pitch[f.s.focus]
  const decay = Math.exp(-f.dt * 9)
  for (let i = 0; i < 4; i++) s.tap[i] *= decay
  const side = Math.floor(step / 16) % 2
  if (f.s.playing && step !== s.last) {
    s.last = step
    if (drums) {
      const bits = f.info?.drums[step] ?? 0
      if (bits) {
        s.hitAt = f.t
        s.hitSide = side
      }
      if (bits & 1) s.kickAt = f.t
    } else if (p && step < p.length && p[step] >= 0) {
      const who = Math.floor(step / 2) % 2
      s.tap[who * 2 + (step % 2)] = 1
    }
  }

  // centre ui
  pill(ctx, 'ERASE', 12, 10.5, 40, 12.5, '#283b51', '#b0b8c0', 11.5)
  pill(ctx, 'HOLD', 274, 10.5, 34, 12.5, K.red, '#120c0e', 11.5)
  seg(ctx, 122, 16.5, 197, 16.5, '#3a3530', 1)
  dot(ctx, 122 + f.pv[1] * 75, 16.5, 3.1, f.pt[1] > 0.1 ? K.ochre : '#8a6a44')
  const win = Math.floor(step / 32) * 32
  for (let i = 0; i < 32; i++) {
    const x = 127 + (i % 8) * 9.36
    const y = 31.5 + Math.floor(i / 8) * 9.5
    const k = win + i
    const has = drums ? ((f.info?.drums[k] ?? 0) & 7) !== 0 : !!p && k < p.length && p[k] >= 0
    if (f.s.playing && k === step) {
      ctx.strokeStyle = K.cream
      ctx.lineWidth = 1.1
      ctx.strokeRect(x - 3.9, y - 3.9, 7.8, 7.8)
    } else dot(ctx, x, y, 3.1, has ? K.cream : '#363a3b')
  }
  // join cross
  ctx.strokeStyle = K.red
  ctx.lineWidth = 1.3
  ctx.beginPath()
  ctx.moveTo(151, 68.5)
  ctx.lineTo(168.5, 68.5)
  ctx.lineTo(168.5, 80)
  ctx.lineTo(179, 80)
  ctx.lineTo(179, 97)
  ctx.lineTo(168.5, 97)
  ctx.lineTo(168.5, 107.5)
  ctx.lineTo(151, 107.5)
  ctx.lineTo(151, 97)
  ctx.lineTo(141, 97)
  ctx.lineTo(141, 80)
  ctx.lineTo(151, 80)
  ctx.closePath()
  ctx.stroke()
  lbl(ctx, 'JOIN', 160, 92.5, K.cream, 11, 'center')
  lbl(ctx, '-|', 128, 117, K.red, 10, 'left')
  lbl(ctx, '+|', 191.5, 117, '#8a6a44', 10, 'right')
  miniKeys(ctx, Math.floor(step / 16) % 7)
  dot(ctx, 117.5, 136, 3, '#3e4446')
  dot(ctx, 201.5, 136, 3, '#3e4446')

  // the performers
  if (drums) {
    const since = f.t - s.hitAt
    const kSince = f.t - s.kickAt
    for (let w = 0; w < 2; w++) {
      const live = f.s.playing && s.hitSide === w
      const hit = live && since < 0.1
      const kick = live && kSince < 0.1
      // the manual's poses: left front + sticks low, right grinning + sticks up; a hit flips them
      const up = (w === 1) !== hit
      gorilla(
        ctx,
        w * 192,
        {
          up,
          grin: w === 1 && !kick,
          oh: kick,
          bob: hit ? 1 : 0,
          burst: kick ? (kSince < 0.04 ? 0.6 : 1) : f.s.playing ? 0 : 1,
        },
        w === 0,
      )
    }
    return
  }
  for (let w = 0; w < 2; w++) {
    fingerPerson(ctx, w * 195, w ? '#7e5f3c' : '#283b51', w ? K.ochre : '#3d5978', s.tap[w * 2], s.tap[w * 2 + 1])
    // pattern length line with the edit cursor, and the a / b pill
    const x0 = w ? 213 : 17
    ctx.setLineDash(DASH)
    seg(ctx, x0, 123.5, x0 + 90, 123.5, '#a9acaa', 1.2)
    ctx.setLineDash(NO_DASH)
    const len = 4 + Math.round(f.pv[2] * 12)
    const cu = Math.round(f.pv[0] * (len - 1))
    const ux = x0 + (cu / Math.max(1, len - 1)) * 84
    seg(ctx, ux, 126.5, ux + 6, 126.5, K.cream, 1.4)
    const active = side === w
    pill(ctx, w ? 'B' : 'A', x0 - 0.5, 128, 90.5, 16, active ? '#283b51' : '#2a2826', active ? K.cream : '#0e0e0c', 15)
  }
}
