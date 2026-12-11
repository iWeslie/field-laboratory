// standard midi file export: format 1, ppq 96 (1 step = 24 ticks), a tempo / marker track + T1–T4.
// 'daw' target: general midi (drums on ch 10, melodic tracks on ch 1–3).
// 'op1' target: everything on one channel with the field's drum keys, ready to play into the device.
import type { DrumVoice, PitchClass, ScaleId, Song, Track, TrackKind } from '../core/types'
import { DRUM_NOTES, GM_DRUM_NOTES } from './op1map'
import { foldPitch } from './routing'

export const PPQ = 96
export const TICKS_PER_STEP = PPQ / 4

export interface MidiFileOptions {
  /** 'daw' (default): general midi channels + drum notes. 'op1': one channel, field drum keys. */
  target?: 'daw' | 'op1'
  /** op1 target: the device channel (default 1) */
  channel?: number
  /** op1 target: per-voice drum key overrides (settings.drumMap) */
  drumMap?: Partial<Record<DrumVoice, number>>
  /** op1 target: semitones added to melodic notes (settings.transpose) */
  transpose?: number
}

// ---------------------------------------------------------------- byte helpers

class Bytes {
  readonly b: number[] = []
  u8(v: number): this {
    this.b.push(v & 0xff)
    return this
  }
  u16(v: number): this {
    return this.u8(v >> 8).u8(v)
  }
  u32(v: number): this {
    return this.u8(v >>> 24)
      .u8(v >>> 16)
      .u8(v >>> 8)
      .u8(v)
  }
  ascii(s: string): this {
    for (let i = 0; i < s.length; i++) this.u8(s.charCodeAt(i))
    return this
  }
  bytes(a: ArrayLike<number>): this {
    for (let i = 0; i < a.length; i++) this.u8(a[i])
    return this
  }
  vlq(v: number): this {
    return this.bytes(vlq(v))
  }
}

/** variable length quantity (big endian, 7 bits per byte) */
export function vlq(value: number): number[] {
  let v = Math.max(0, Math.min(0x0fffffff, Math.floor(value)))
  const out = [v & 0x7f]
  v >>>= 7
  while (v > 0) {
    out.unshift((v & 0x7f) | 0x80)
    v >>>= 7
  }
  return out
}

const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s)

// ---------------------------------------------------------------- timing

/** the transport's swing: odd 16ths are late by swing * half a step. off-grid times are warped linearly
 *  inside each 8th so the order of events never changes. */
export function swingStep(step: number, swing: number): number {
  const d = Math.max(0, Math.min(1, swing || 0)) * 0.5
  if (d === 0 || !Number.isFinite(step)) return step
  const pair = Math.floor(step / 2) * 2
  const pos = step - pair
  return pair + (pos <= 1 ? pos * (1 + d) : 1 + d + (pos - 1) * (1 - d))
}

const toTicks = (step: number, swing: number): number =>
  Math.max(0, Math.round(swingStep(step, swing) * TICKS_PER_STEP))

// ---------------------------------------------------------------- events

interface Ev {
  tick: number
  /** ordering at equal ticks: meta 0, program 1, cc 2, note off 3, note on 4 */
  order: number
  data: number[]
}

const meta = (tick: number, type: number, payload: ArrayLike<number>): Ev => ({
  tick,
  order: 0,
  data: [0xff, type, ...vlq(payload.length), ...Array.from(payload)],
})
const text = (tick: number, type: number, s: string): Ev => meta(tick, type, utf8(s))

function chunk(events: Ev[], endTick: number): number[] {
  const sorted = [...events].sort((a, b) => a.tick - b.tick || a.order - b.order)
  const body = new Bytes()
  let last = 0
  for (const e of sorted) {
    body.vlq(e.tick - last).bytes(e.data)
    last = e.tick
  }
  body.vlq(Math.max(0, endTick - last)).bytes([0xff, 0x2f, 0x00])
  return new Bytes().ascii('MTrk').u32(body.b.length).bytes(body.b).b
}

// ---------------------------------------------------------------- key signature

const MAJOR_SHARPS: Record<number, number> = {
  0: 0,
  1: -5,
  2: 2,
  3: -3,
  4: 4,
  5: -1,
  6: 6,
  7: 1,
  8: -4,
  9: 3,
  10: -2,
  11: 5,
}
const MINOR_SCALES: ScaleId[] = ['minor', 'dorian', 'phrygian', 'harmonicMinor', 'pentatonicMinor', 'blues']

/** [sharps/flats (-7..7), 0 major / 1 minor] */
export function keySignature(key: PitchClass, scale: ScaleId): [number, number] {
  const minor = MINOR_SCALES.includes(scale)
  const relMajor = minor ? (key + 3) % 12 : key
  return [MAJOR_SHARPS[relMajor] ?? 0, minor ? 1 : 0]
}

// ---------------------------------------------------------------- tracks

const GM_PROGRAM: Record<TrackKind, number | null> = {
  drums: null,
  bass: 38, // synth bass 1
  chords: 4, // electric piano 1
  pad: 89, // warm pad
  lead: 80, // square lead
  arp: 81, // saw lead
}

function tempoTrack(song: Song, endTick: number): number[] {
  const bpm = Number.isFinite(song.bpm) && song.bpm > 0 ? song.bpm : 120
  const mpqn = Math.max(1, Math.min(0xffffff, Math.round(60_000_000 / bpm)))
  const [sf, mi] = keySignature(song.key, song.scale)
  const events: Ev[] = [
    text(0, 0x03, song.title?.trim() || 'untitled'),
    text(
      0,
      0x01,
      `field laboratory · ${song.styleId}${song.description ? ` · ${song.description}` : ''}`.slice(0, 240),
    ),
    meta(0, 0x51, [(mpqn >> 16) & 0xff, (mpqn >> 8) & 0xff, mpqn & 0xff]),
    meta(0, 0x58, [4, 2, 24, 8]),
    meta(0, 0x59, [sf & 0xff, mi]),
  ]
  for (const s of song.sections ?? []) {
    if (Number.isFinite(s.startBar) && s.startBar >= 0)
      events.push(text(s.startBar * 16 * TICKS_PER_STEP, 0x06, s.name))
  }
  return chunk(events, endTick)
}

interface TrackPlan {
  channel: number
  noteFor: (pitch: number, drum: DrumVoice | undefined) => number
  setup: Ev[]
}

function planTrack(track: Track, melodicIndex: number, opts: MidiFileOptions): TrackPlan {
  if (opts.target === 'op1') {
    const channel = clampChannel(opts.channel ?? 1)
    const transpose = opts.transpose ?? 0
    return {
      channel,
      setup: [],
      noteFor: (pitch, drum) => {
        if (drum) return validNote(opts.drumMap?.[drum]) ?? DRUM_NOTES[drum] ?? pitch
        if (track.kind === 'drums') return pitch
        return foldPitch(pitch + transpose + 12 * (track.octave || 0))
      },
    }
  }
  if (track.kind === 'drums') {
    const channel = 10
    return {
      channel,
      setup: mixSetup(track, channel),
      noteFor: (pitch, drum) => (drum ? (GM_DRUM_NOTES[drum] ?? pitch) : pitch),
    }
  }
  const channel = Math.min(16, 1 + melodicIndex)
  const program = GM_PROGRAM[track.kind]
  const setup = mixSetup(track, channel)
  if (program !== null) setup.unshift({ tick: 0, order: 1, data: [0xc0 | (channel - 1), program] })
  return { channel, setup, noteFor: (pitch) => pitch }
}

function mixSetup(track: Track, channel: number): Ev[] {
  const s = channel - 1
  const vol = Math.round(Math.max(0, Math.min(1, Number.isFinite(track.volume) ? track.volume : 0.8)) * 127)
  const pan = Math.round(((Math.max(-1, Math.min(1, Number.isFinite(track.pan) ? track.pan : 0)) + 1) / 2) * 127)
  return [
    { tick: 0, order: 2, data: [0xb0 | s, 7, vol] },
    { tick: 0, order: 2, data: [0xb0 | s, 10, pan] },
  ]
}

function noteTrack(song: Song, track: Track, plan: TrackPlan, endTick: number): number[] {
  const label = `T${track.index + 1} ${track.kind}`
  const events: Ev[] = [text(0, 0x03, label), text(0, 0x04, String(track.engine ?? track.kind)), ...plan.setup]
  const st = plan.channel - 1
  // per pitch: the previous note, so a retrigger never leaves a stray note off inside the new note
  const last = new Map<number, { on: number; off: Ev }>()
  const notes = [...(track.notes ?? [])]
    .filter((n) => Number.isFinite(n.step) && n.step >= 0 && Number.isFinite(n.length))
    .sort((a, b) => a.step - b.step)
  for (const n of notes) {
    const pitch = Math.max(0, Math.min(127, Math.round(plan.noteFor(n.pitch, n.drum))))
    const velocity = Math.max(1, Math.min(127, Math.round(n.velocity) || 1))
    const on = toTicks(n.step, song.swing)
    const off = Math.max(on + 1, toTicks(n.step + Math.max(0, n.length), song.swing))
    const prev = last.get(pitch)
    if (prev && prev.on === on) {
      // same key, same tick: one note, the longer of the two
      prev.off.tick = Math.max(prev.off.tick, off)
      continue
    }
    if (prev && prev.off.tick > on) prev.off.tick = on
    const offEv: Ev = { tick: off, order: 3, data: [0x80 | st, pitch, 0] }
    events.push({ tick: on, order: 4, data: [0x90 | st, pitch, velocity] }, offEv)
    last.set(pitch, { on, off: offEv })
  }
  return chunk(events, endTick)
}

const clampChannel = (c: number): number => Math.max(1, Math.min(16, Math.round(c) || 1))
const validNote = (n: unknown): number | null =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 127 ? n : null

/** last tick any note of the song reaches */
function lastNoteTick(song: Song): number {
  let end = 0
  for (const t of song.tracks ?? []) {
    for (const n of t.notes ?? []) {
      if (Number.isFinite(n.step) && Number.isFinite(n.length))
        end = Math.max(end, toTicks(n.step + Math.max(0, n.length), song.swing))
    }
  }
  return end
}

// ---------------------------------------------------------------- public

export function songToMidiFile(song: Song, opts: MidiFileOptions = {}): Uint8Array {
  const bars = Number.isFinite(song.bars) && song.bars > 0 ? song.bars : 0
  const endTick = Math.max(bars * 16 * TICKS_PER_STEP, lastNoteTick(song))
  const tracks = (song.tracks ?? []).slice(0, 4)
  const chunks: number[][] = [tempoTrack(song, endTick)]
  let melodic = 0
  for (const track of tracks) {
    const plan = planTrack(track, melodic, opts)
    if (track.kind !== 'drums') melodic++
    chunks.push(noteTrack(song, track, plan, endTick))
  }
  const header = new Bytes().ascii('MThd').u32(6).u16(1).u16(chunks.length).u16(PPQ).b
  const size = header.length + chunks.reduce((n, c) => n + c.length, 0)
  const out = new Uint8Array(new ArrayBuffer(size))
  out.set(header, 0)
  let o = header.length
  for (const c of chunks) {
    out.set(c, o)
    o += c.length
  }
  return out
}

// latin accents only; kana voicing marks recompose below
const LATIN_MARKS = new RegExp('[\\u0300-\\u036f]', 'g')

/** "Café Tapes №2" -> "cafe-tapes-no2" (keeps cjk letters) */
export function songSlug(title: string): string {
  const slug = (title ?? '')
    .normalize('NFKD')
    .replace(LATIN_MARKS, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return slug || 'song'
}

/** triggers a browser download "<slug>.mid" */
export function downloadSongMidi(song: Song, opts: MidiFileOptions = {}): void {
  const bytes = songToMidiFile(song, opts)
  const copy = new Uint8Array(new ArrayBuffer(bytes.length))
  copy.set(bytes)
  const blob = new Blob([copy], { type: 'audio/midi' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${songSlug(song.title)}${opts.target === 'op1' ? '-op1' : ''}.mid`
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
