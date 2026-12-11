// pattern (a 16 × 13 step grid with ochre notes on the intersections, a blue cursor and a cream playhead) and
// arpeggio (a staff where the notes appear as they play and scroll left). after research/screens.md §7.
import type { DrumVoice, Song } from '../../../core/types'
import { clamp, scratch, type Frame, type ScreenMemory } from '../draw'
import { K, dot, lbl, num, pill, ring, seg } from '../kit'
import { ROOT, TRIGGERS } from '../../seq/common'
import { ARP_LABELS, ARP_MODES, type ArpEngine } from '../../seq/arpeggio'
import { KEY_BASE_NOTE } from '../../../midi/op1map'
import type { PatternEngine } from '../../seq/pattern'
import type { SeqLive } from './index'
import { holdTag, livePos, voiceOfKey } from './live'

type Ctx = CanvasRenderingContext2D

// geometry measured off the manual's pattern page: 16 cells (17 lines) × 13 rows (14 lines)
const GX0 = 34.7
const GX1 = 284.7
const GY0 = 35.3
const GY1 = 141
const DX = (GX1 - GX0) / 16
const DY = (GY1 - GY0) / 13
const PER = 4

const DRUM_ROW: Record<DrumVoice, number> = {
  crash: 0,
  ride: 1,
  hatOpen: 2,
  hatClosed: 3,
  shaker: 4,
  perc: 4,
  tomHigh: 5,
  clap: 6,
  snare2: 7,
  snare: 8,
  rim: 9,
  tomLow: 10,
  kick2: 11,
  kick: 12,
  fx: 0,
}

interface Bar {
  song: Song | null
  bar: number
  track: number
  /** up to PER rows per step, -1 = none */
  rows: Int8Array
}

function barNotes(m: ScreenMemory, f: Frame, bar: number): Int8Array {
  const b = scratch<Bar>(m, 'pattern', () => ({ song: null, bar: -1, track: -1, rows: new Int8Array(16 * PER) }))
  const t = f.s.focus
  if (b.song === f.song && b.bar === bar && b.track === t) return b.rows
  b.song = f.song
  b.bar = bar
  b.track = t
  b.rows.fill(-1)
  const notes = f.song?.tracks?.[t]?.notes
  if (!notes) return b.rows
  const key = f.song?.key ?? 0
  const s0 = bar * 16
  for (const n of notes) {
    const st = Math.floor(n.step) - s0
    if (st < 0 || st >= 16) continue
    const row = n.drum ? DRUM_ROW[n.drum] : 12 - ((((Math.round(n.pitch) - key) % 12) + 12) % 12)
    for (let k = 0; k < PER; k++) {
      const i = st * PER + k
      if (b.rows[i] === row) break
      if (b.rows[i] < 0) {
        b.rows[i] = row
        break
      }
    }
  }
  return b.rows
}

/** what the grid shows: from the live pattern sequencer (B7), or the song's bar for the show */
interface PatternView {
  len: number
  cursor: number
  /** the playing step, -1 = none */
  cur: number
  swing: number
  hold: boolean
  rows: Int8Array
  /** row the ▶ marks */
  marker: number
}

function keyRow(key: number, drum: boolean): number {
  if (drum) return DRUM_ROW[voiceOfKey(key)]
  const d = key - ROOT
  if (d > 0 && d % 12 === 0) return 0
  return 12 - (((d % 12) + 12) % 12)
}

function liveRows(m: ScreenMemory, e: PatternEngine, drum: boolean): Int8Array {
  const b = scratch<{ rows: Int8Array }>(m, 'patternLive', () => ({ rows: new Int8Array(16 * PER) }))
  b.rows.fill(-1)
  e.data.steps.forEach((keys, st) => {
    if (st >= 16) return
    let k = 0
    for (const key of keys) {
      if (k >= PER) break
      b.rows[st * PER + k++] = keyRow(key, drum)
    }
  })
  return b.rows
}

function patternView(f: Frame, m: ScreenMemory, live: SeqLive | null): PatternView {
  if (live && live.engine.id === 'pattern') {
    const e = live.engine as PatternEngine
    const lead = e.lead()
    return {
      len: e.data.len,
      cursor: e.cursor,
      cur: live.on ? e.stepAt(livePos(live, f.step)) : -1,
      swing: e.data.swing,
      hold: e.data.hold,
      rows: liveRows(m, e, live.drum),
      marker: lead !== null && !live.drum && e.run ? clamp(12 - (lead - ROOT), 0, 12) : 12,
    }
  }
  const step = Math.max(0, f.step)
  const rows = barNotes(m, f, Math.floor(step / 16))
  return {
    len: 4 + Math.round(f.pv[2] * 12),
    cursor: Math.round(f.pv[0] * 15),
    cur: f.s.playing ? Math.floor(step) % 16 : -1,
    swing: 0.25 + f.pv[1] * 0.5,
    hold: true,
    rows,
    marker: rows[0] >= 0 ? rows[0] : 12,
  }
}

export function drawPattern(ctx: Ctx, f: Frame, m: ScreenMemory, live: SeqLive | null = null): void {
  const v = patternView(f, m, live)
  const { len, cursor, cur, rows } = v
  pill(ctx, 'ERASE', 12, 12, 40.3, 12.3, f.s.buttons.shift ? '#3d5978' : '#283b51', '#b0b8c0', 11.2)
  num(ctx, `${Math.round(v.swing * 100)}%`, 86, 11, 14.3, f.pt[1] > 0.1 ? K.ochre : '#7e5f3c', 'left', 1.1)
  holdTag(ctx, v.hold, 274, 12, 34, 12.3)

  // grid: active steps in slate, steps past the length in maroon
  const xLen = GX0 + (len - 1) * DX
  ctx.lineWidth = 1
  ctx.strokeStyle = '#465055'
  ctx.beginPath()
  for (let r = 0; r <= 13; r++) {
    ctx.moveTo(GX0, GY0 + r * DY)
    ctx.lineTo(Math.min(GX1, xLen), GY0 + r * DY)
  }
  for (let c = 0; c < Math.min(17, len); c++) {
    ctx.moveTo(GX0 + c * DX, GY0)
    ctx.lineTo(GX0 + c * DX, GY1)
  }
  ctx.stroke()
  if (len <= 16) {
    ctx.strokeStyle = '#4a2c3c'
    ctx.beginPath()
    for (let r = 0; r <= 13; r++) {
      ctx.moveTo(xLen, GY0 + r * DY)
      ctx.lineTo(GX1, GY0 + r * DY)
    }
    for (let c = len; c <= 16; c++) {
      ctx.moveTo(GX0 + c * DX, GY0)
      ctx.lineTo(GX0 + c * DX, GY1)
    }
    ctx.stroke()
  }
  for (let c = 4; c <= 12; c += 4) seg(ctx, GX0 + c * DX, GY0, GX0 + c * DX, GY1, c < len ? '#b0b2a8' : '#5a4450', 1)
  // the step cursor: a blue line, with a cream ▲ under the grid while it plays; it jumps a column per step with
  // no tween (LeK3fo5WRcw 2:00). stopped, it sits at the edit position
  const cc = cur >= 0 && f.pt[0] < 0.1 ? cur : cursor
  const cx = GX0 + cc * DX
  seg(ctx, cx, GY0, cx, GY1, f.pt[0] > 0.1 ? K.blue : K.blueMid, 1.2)
  if (cur >= 0) {
    const px = GX0 + cur * DX
    ctx.fillStyle = K.cream
    ctx.beginPath()
    ctx.moveTo(px, GY1 + 2.2)
    ctx.lineTo(px + 2.6, GY1 + 6.4)
    ctx.lineTo(px - 2.6, GY1 + 6.4)
    ctx.closePath()
    ctx.fill()
  }
  // row marker: the transposing key's row (the root row at rest)
  const my = GY0 + v.marker * DY
  ctx.fillStyle = '#c9cbba'
  ctx.beginPath()
  ctx.moveTo(GX0 - 8.7, my - 2.7)
  ctx.lineTo(GX0 - 3.7, my)
  ctx.lineTo(GX0 - 8.7, my + 2.7)
  ctx.fill()
  for (let st = 0; st < 16; st++) {
    for (let k = 0; k < PER; k++) {
      const r = rows[st * PER + k]
      if (r < 0) break
      const x = GX0 + st * DX
      const y = GY0 + r * DY
      const hit = st === cur
      dot(ctx, x, y, hit ? 3 : 2.3, hit ? K.white : st >= len ? '#c9cbba' : '#7e5f3c')
    }
  }
}

// ---------------------------------------------------------------- arpeggio

const DIA = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]
const SHARP = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0]
const STAFF_BOTTOM = 96.8
const LINE = 9.75
const NOTES = 40
const NOTE_VALUES = [
  ['1', '4'],
  ['1', '8'],
  ['1', '16'],
  ['1', '32'],
] as const
const MODES = ['ALL', 'FIRST', 'LAST', 'RAND'] as const

interface Arp {
  t: Float64Array
  pitch: Int16Array
  n: number
  lastStep: number
}

/** the trigger pattern: four slots, a dot for a hit and a dash for a pause (manual p.48 `●–●●`) */
function triggerSlots(ctx: Ctx, mask: number, x0: number, y: number, ink: string, dim: string): void {
  for (let k = 0; k < 4; k++) {
    const x = x0 + k * 8.4
    if ((mask >> (3 - k)) & 1) dot(ctx, x, y, 3, k === 0 ? ink : dim)
    else seg(ctx, x - 3.2, y, x + 3.2, y, dim, 1.2)
  }
}

/** a note on the staff at x (pitch as midi) */
function staffNote(ctx: Ctx, x: number, pitch: number): void {
  const pc = ((pitch % 12) + 12) % 12
  const d = 7 * Math.floor(pitch / 12) + DIA[pc]
  let y = STAFF_BOTTOM - (d - 37) * (LINE / 2)
  while (y < STAFF_BOTTOM - 4 * LINE - 14) y += (7 * LINE) / 2
  while (y > STAFF_BOTTOM + 12) y -= (7 * LINE) / 2
  const c = K.cream
  ctx.fillStyle = c
  ctx.beginPath()
  ctx.ellipse(x, y, 2.3, 1.9, -0.35, 0, Math.PI * 2)
  ctx.fill()
  seg(ctx, x + 1.9, y - 0.4, x + 1.9, y - 10.5, c, 1)
  if (SHARP[pc]) {
    seg(ctx, x - 12.5, y - 1.3, x - 7.5, y - 2.1, c, 0.9)
    seg(ctx, x - 12.5, y + 1.5, x - 7.5, y + 0.7, c, 0.9)
    seg(ctx, x - 11, y - 4.2, x - 11, y + 3.8, c, 0.9)
    seg(ctx, x - 9, y - 4.6, x - 9, y + 3.4, c, 0.9)
  }
}

export function drawArpeggio(ctx: Ctx, f: Frame, m: ScreenMemory, live: SeqLive | null = null): void {
  const e = live && live.engine.id === 'arpeggio' ? (live.engine as ArpEngine) : null
  const shift = !!f.s.buttons.shift
  if (e && live) {
    const d = e.data
    num(ctx, ARP_LABELS[d.nv] ?? '1/16', 21.3, 7, 14.3, f.pt[0] > 0.1 && !shift ? K.blue : '#3d5978', 'left', 1.15)
    lbl(ctx, ARP_MODES[d.mode] ?? 'ALL', 102, 21.3, f.pt[1] > 0.1 && !shift ? K.ochre : '#7e5f3c', 20.4, 'left')
    triggerSlots(ctx, TRIGGERS[d.trig] ?? 15, 194, 14.3, '#c9cbba', '#5d676b')
    holdTag(ctx, d.hold, 273.7, 8, 34.3, 12.7)
    for (let l = 0; l < 5; l++) seg(ctx, 10.3, STAFF_BOTTOM - l * LINE, 309.3, STAFF_BOTTOM - l * LINE, '#383c3e', 1.2)
    // the notes as they are heard, written at the right edge and scrolling left ≈9 px per 1/16
    const pos = livePos(live, f.step)
    const oct = 0
    for (const n of e.played) {
      const age = pos - n.at
      if (age < 0) continue
      const x = 292 - age * 9.2
      if (x < 14) continue
      staffNote(ctx, x, KEY_BASE_NOTE + n.key + oct)
    }
    // shifted parameters: dim, lit while shift is held
    const lit = (c: string, dim: string): string => (shift ? c : dim)
    num(ctx, String(d.gate), 21.3, 133.7, 14.3, lit(K.blue, '#2c4a6a'), 'left', 1.15)
    lbl(ctx, 'NOTE', 44.7, 139.3, lit(K.blue, '#2c4a6a'), 8.6, 'left', 500)
    lbl(ctx, 'LENGTH', 44.7, 147.7, lit(K.blue, '#2c4a6a'), 8.6, 'left', 500)
    lbl(ctx, 'TYPE', 94.3, 148, lit(K.ochre, '#33322c'), 19.4, 'left')
    ring(ctx, 147.3, 141.3, 7.2, lit(K.ochre, '#33322c'), 1.2)
    num(ctx, String(d.type + 1), 147.3, 137.2, 8.2, lit(K.ochre, '#33322c'), 'center', 1.1)
    // pause / skip: the wedge leans left for pause, right for skip, its height the chance
    const w = Math.abs(d.pause) / 10
    const ink = lit('#a9acaa', '#22344a')
    seg(ctx, 193, 145.3, 217.7, 145.3, ink, 1.2)
    if (w > 0) {
      ctx.fillStyle = ink
      ctx.beginPath()
      if (d.pause > 0) {
        ctx.moveTo(205.3, 145.3 - 10 * w)
        ctx.lineTo(217.7, 145.3)
        ctx.lineTo(205.3, 145.3)
      } else {
        ctx.moveTo(205.3, 145.3)
        ctx.lineTo(193, 145.3)
        ctx.lineTo(205.3, 145.3 - 10 * w)
      }
      ctx.closePath()
      ctx.fill()
    }
    lbl(ctx, 'SWING', 267, 140, lit(K.red, '#4a2c3c'), 9.5, 'right', 500)
    num(ctx, `${Math.round(d.swing * 100)}%`, 271.3, 133, 15, lit(K.red, '#4a2c3c'), 'left', 1.15)
    return
  }

  const a = scratch<Arp>(m, 'arp', () => ({
    t: new Float64Array(NOTES),
    pitch: new Int16Array(NOTES),
    n: 0,
    lastStep: -1,
  }))
  const step = Math.floor(Math.max(0, f.step))
  const p = f.info?.pitch[f.s.focus]
  if (f.s.playing && step !== a.lastStep) {
    a.lastStep = step
    const v = p && step < p.length ? p[step] : -1
    if (v >= 0) {
      const i = a.n++ % NOTES
      a.t[i] = f.now
      a.pitch[i] = v
    }
  }
  const nv = NOTE_VALUES[Math.min(3, Math.floor(f.pv[0] * 4))]
  num(ctx, `${nv[0]}/${nv[1]}`, 21.3, 7, 14.3, f.pt[0] > 0.1 ? K.blue : '#3d5978', 'left', 1.15)
  lbl(ctx, MODES[Math.min(3, Math.floor(f.pv[1] * 4))], 102, 21.3, f.pt[1] > 0.1 ? K.ochre : '#7e5f3c', 20.4, 'left')
  triggerSlots(
    ctx,
    TRIGGERS[Math.min(TRIGGERS.length - 1, Math.floor(f.pv[2] * TRIGGERS.length))] ?? 15,
    194,
    14.3,
    '#c9cbba',
    '#5d676b',
  )
  pill(ctx, 'HOLD', 273.7, 8, 34.3, 12.7, '#dc3c2a', '#120c0e', 11.2)

  for (let l = 0; l < 5; l++) seg(ctx, 10.3, STAFF_BOTTOM - l * LINE, 309.3, STAFF_BOTTOM - l * LINE, '#383c3e', 1.2)
  const stepMs = 60000 / Math.max(30, f.s.bpm) / 4
  for (let i = 0; i < NOTES; i++) {
    if (a.n === 0 || (a.n < NOTES && i >= a.n)) continue
    const age = (f.now - a.t[i]) / stepMs
    // written at the right edge, scrolled left smoothly at ≈9 px per 1/16 (≈0.2 screen widths/s at 90 bpm,
    // _o80Bh5GBX4 0:30 / 2:56), gone at the left edge ≈4.5 s later
    const x = 292 - age * 9.2
    if (x < 14) continue
    staffNote(ctx, x, a.pitch[i])
  }

  // shifted parameters, dim
  num(ctx, '12', 21.3, 133.7, 14.3, '#2c4a6a', 'left', 1.15)
  lbl(ctx, 'NOTE', 44.7, 139.3, '#2c4a6a', 8.6, 'left', 500)
  lbl(ctx, 'LENGTH', 44.7, 147.7, '#2c4a6a', 8.6, 'left', 500)
  lbl(ctx, 'TYPE', 94.3, 148, '#33322c', 19.4, 'left')
  ring(ctx, 147.3, 141.3, 7.2, '#33322c', 1.2)
  num(ctx, '2', 147.3, 137.2, 8.2, '#33322c', 'center', 1.1)
  // the gate shape: a held line that drops off
  ctx.fillStyle = '#22344a'
  ctx.beginPath()
  ctx.moveTo(205.3, 135.3)
  ctx.lineTo(217.7, 145.3)
  ctx.lineTo(205.3, 145.3)
  ctx.closePath()
  ctx.fill()
  seg(ctx, 193, 145.3, 217.7, 145.3, '#22344a', 1.2)
  lbl(ctx, 'SWING', 267, 140, '#4a2c3c', 9.5, 'right', 500)
  num(ctx, '56%', 271.3, 133, 15, '#4a2c3c', 'left', 1.15)
}
