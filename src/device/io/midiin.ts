// the virtual device as a midi target (parity B12): what the field's midi table says it receives on its channel
// [MIDI], acted on like the device's own controls — engine / envelope / effect / lfo knobs (cc 46–61), randomize /
// reset (62 / 63), sustain (64), master effect (70–73), the master compressor (74–77), record level (78), octave
// (79), prev / next bar (82 / 83), jump start / end (84 / 85), loop in / out / toggle (86–88), the master eq
// (90–92), mode (93), slot select (102), tape stop / play (104 / 105), all notes off (123), program change 0–15
// (synth / drum slots), pitch bend, the mixer (cc 7 / 9 / 10 on channels 1–4), and midi start starting an armed recording [FW 1.4.2]. cc 80 / 81 (tempo,
// metronome) stay with the mixer layer, cc 1–4 with the midi lfo. incoming changes are applied to the preview only
// (never sent back out). com → sys → midi → OTHER filters cc / program change / bend, CLOCK the armed start.
// B14: notes on the device channel play the live sound (preview only: the device has no midi thru) at their own
// pitch over the whole midi range and their velocity, or go into the live sequencer like a key press (its notes then
// reach the midi out); NOTES filters them. clock / start / stop / continue / song position are sync.ts.
import type { ButtonId, DeviceAction, EncoderColor } from '../../core/types'
import { ENCODERS } from '../../core/types'
import { audio, modPort } from '../../audio/engine'
import { setFxParams, getFx } from '../../audio/fxapi'
import { bus } from '../../core/bus'
import { DEVICE_CC, MASTER_PARAM_CC } from '../../midi/op1map'
import { movePage } from '../anim'
import { input } from '../input'
import * as M from '../model'
import { bend, liveTrack, modeOfTrack, randomize, revert, soundParam } from '../presets/live'
import * as Drum from '../drum'
import { keyKnobs } from '../drum/audio'
import { useDrumUi } from '../drum/store'
import { applyDeviceAction, useDevice, useDeviceAnim } from '../state'
import { useApp } from '../../state/store'
import { seekTo, head, applyLoop } from '../tape/player'
import { jumpTarget } from '../tape/gestures'
import { setRecLevel } from '../tape/store'
import { compressorFromCc, passes } from './pure'
import { io } from './store'
import { noteOf, prepareTrack, seqKey } from '../seq/runtime'
import { KEY_BASE_NOTE } from '../../midi/op1map'
import { audio as audioEngine } from '../../audio/engine'

export interface MidiInHost {
  act(a: DeviceAction): void
  play(): void
}

let host: MidiInHost = { act: () => {}, play: () => {} }

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0)
const comp: (number | null)[] = [null, null, null, null]
let sustain = false
const deferred = new Map<number, () => void>()

/** a preview-only cue (the virtual device follows; nothing goes back out to midi) */
function preview(a: DeviceAction): void {
  try {
    audio.sink.cue?.(a, now())
  } catch {
    /* not ready */
  }
}

function soundMode(): M.SoundMode {
  const t = useDevice.getState().focus as M.TrackIndex
  return modeOfTrack(t) ?? (t === 0 ? 'drum' : 'synth')
}

/** press + release a device key, as if it were pressed */
function tapButton(id: ButtonId): void {
  input.button(id, true, 'midi', 'midi-in')
  input.button(id, false, 'midi', 'midi-in')
}

function soundPage(page: M.SoundPage, i: number, v: number): void {
  const mode = soundMode()
  const t = liveTrack(mode)
  const color = ENCODERS[i] as EncoderColor
  if (page === 'engine' && mode === 'drum') {
    // the drum engine page edits the selected key (B10): a turn by the difference
    const p = M.currentPreset('drum')
    const kit = Drum.kitOf(p)
    const cur = keyKnobs(kit, useDrumUi.getState().key, useDrumUi.getState().fine)[i]
    Drum.turn(
      { kind: 'turn', color, value: v, delta: v - cur, dragging: false, shift: false, held: [] },
      'engine',
      'drum',
    )
    return
  }
  soundParam(mode, page, i, v, t)
  movePage(page, color, v, 0.05)
  if (page === 'fx' && getFx(t).id !== 'none') {
    const params = [...getFx(t).params] as [number, number, number, number]
    params[i] = v
    setFxParams(t, params, 0.03)
  }
}

/** sustain (cc 64): note offs wait while it is down. dispatch.ts asks before letting a key go */
export function deferOff(index: number, off: () => void): boolean {
  if (!sustain) return false
  deferred.set(index, off)
  return true
}

/** a key went down again while held by sustain: its old note off goes first */
export function takeDeferred(index: number): void {
  const f = deferred.get(index)
  if (f) {
    deferred.delete(index)
    f()
  }
}

function setSustain(on: boolean): void {
  sustain = on
  if (on) return
  const offs = [...deferred.values()]
  deferred.clear()
  for (const f of offs) f()
}

function onCc(cc: number, value: number, channel: number): void {
  const v = value / 127
  if (cc >= 46 && cc <= 49) return soundPage('engine', cc - 46, v)
  if (cc >= 50 && cc <= 53) return soundPage('envelope', cc - 50, v)
  if (cc >= 54 && cc <= 57) return soundPage('fx', cc - 54, v)
  if (cc >= 58 && cc <= 61) return soundPage('lfo', cc - 58, v)
  if (cc >= 70 && cc <= 73) {
    const i = cc - 70
    preview({ type: 'encoder', encoder: ENCODERS[i], value: v, page: 'masterFx' })
    return
  }
  if (cc >= 74 && cc <= 77) {
    comp[cc - 74] = value
    const port = modPort()
    if (port) port.master.setCompressor(compressorFromCc(comp), port.ctx.currentTime)
    return
  }
  if (cc === MASTER_PARAM_CC.eqLow || cc === MASTER_PARAM_CC.eqMid || cc === MASTER_PARAM_CC.eqHigh) {
    const i = cc - MASTER_PARAM_CC.eqLow
    const key = (['low', 'mid', 'high'] as const)[i]
    const m = M.useDeviceModel.getState().mixer
    M.useDeviceModel.setState({ mixer: { ...m, eq: { ...m.eq, [key]: v } } })
    const anim = useDeviceAnim.getState()
    const p = (['eqLow', 'eqMid', 'eqHigh'] as const)[i]
    useDeviceAnim.setState({ master: { ...anim.master, [p]: v } })
    preview({ type: 'encoder', encoder: ENCODERS[i], value: v, page: 'eq' })
    return
  }
  switch (cc) {
    case DEVICE_CC.randomize:
      if (value >= 64) randomize(soundMode())
      return
    case DEVICE_CC.reset:
      if (value >= 64) revert(soundMode())
      return
    case DEVICE_CC.sustain:
      return setSustain(value >= 64)
    case DEVICE_CC.tapeRecLevel:
      return setRecLevel(v)
    case DEVICE_CC.octave: {
      const o = Math.round(clamp01(v) * 8 - 4)
      const cur = M.useDeviceModel.getState().octave.synth
      if (o !== cur) M.shiftOctave('synth', o - cur)
      return
    }
    case DEVICE_CC.prevBar:
    case DEVICE_CC.nextBar:
      if (value >= 64) seekTo(Math.max(0, (Math.round(head() / 16) + (cc === DEVICE_CC.prevBar ? -1 : 1)) * 16))
      return
    case DEVICE_CC.jumpStart:
    case DEVICE_CC.jumpEnd:
      if (value >= 64) seekTo(jumpTarget(cc === DEVICE_CC.jumpStart ? 'start' : 'end'))
      return
    case DEVICE_CC.loopIn:
    case DEVICE_CC.loopOut:
      if (value >= 64) {
        M.setLoopPoint(cc === DEVICE_CC.loopIn ? 'in' : 'out', head())
        applyLoop()
      }
      return
    case DEVICE_CC.loopToggle:
      if (value >= 64) {
        M.toggleLoop()
        applyLoop()
      }
      return
    case DEVICE_CC.mode:
      return tapButton(value >= 64 ? 'drum' : 'synth')
    case DEVICE_CC.slotSelect: {
      if (channel < 1 || channel > 8) return
      const mode = useDevice.getState().mode
      if (mode !== 'synth' && mode !== 'drum') tapButton(soundMode())
      return tapButton(`k${channel}` as ButtonId)
    }
    case DEVICE_CC.tapeStop:
      if (value >= 64) tapButton('stop')
      return
    case DEVICE_CC.tapePlay:
      if (value >= 64) tapButton('play')
      return
    case DEVICE_CC.allNotesOff:
      setSustain(false)
      input.releaseAll()
      for (const n of [...inNotes.keys()]) onNote(n, 0, false)
      return
    default:
      return
  }
}

function onProgram(p: number): void {
  if (p < 0 || p > 15) return
  const mode = p >= 8 ? 'drum' : 'synth'
  if (useDevice.getState().mode !== mode) tapButton(mode)
  tapButton(`k${(p % 8) + 1}` as ButtonId)
}

// ---------------------------------------------------------------- notes (B14)

interface InNote {
  /** taken by the live sequencer as this key */
  seq: number | null
  track: M.TrackIndex
  pitch: number
  drum?: ReturnType<typeof noteOf>['drum']
}

const inNotes = new Map<number, InNote>()
/** sustain's deferred offs share the keys' map: midi notes sit above the keyboard's indices */
const NOTE_KEY = 1000

/** a note from outside: the live sequencer takes it as a key, else the live sound plays it */
function onNote(note: number, velocity: number, down: boolean): void {
  if (!down) {
    const n = inNotes.get(note)
    if (!n) return
    inNotes.delete(note)
    if (n.seq !== null) {
      seqKey(n.seq, false, false, 0)
      return
    }
    const off = (): void => preview({ type: 'noteOff', track: n.track, pitch: n.pitch, drum: n.drum })
    if (!deferOff(NOTE_KEY + note, off)) off()
    return
  }
  if (inNotes.has(note)) onNote(note, 0, false)
  takeDeferred(NOTE_KEY + note)
  const mode = soundMode()
  // the key it would be: synth notes keep their pitch whatever the octave, drum notes wrap onto the kit's 24 keys
  const key = note - KEY_BASE_NOTE - (mode === 'synth' ? 12 * M.useDeviceModel.getState().octave.synth : 0)
  const vel = Math.max(1, Math.min(127, velocity))
  if (seqKey(key, true, false, vel)) {
    inNotes.set(note, { seq: key, track: 0, pitch: note })
    return
  }
  const track = useDevice.getState().focus as M.TrackIndex
  const { pitch, drum } = noteOf(key, mode)
  inNotes.set(note, { seq: null, track, pitch, drum })
  prepareTrack(track)
  try {
    if (audioEngine.ctx?.state !== 'running') void audioEngine.ensure().catch(() => undefined)
  } catch {
    /* no audio */
  }
  preview({ type: 'noteOn', track, pitch, velocity: vel, drum })
}

/** tests: what midi notes are down */
export function notesIn(): { note: number; seq: boolean; pitch: number; drum?: string }[] {
  return [...inNotes].map(([note, n]) => ({ note, seq: n.seq !== null, pitch: n.pitch, drum: n.drum }))
}

function onMessage(e: { data: number[]; text?: string }): void {
  const d = e?.data
  if (!Array.isArray(d) || !d.length || (e.text ?? '').endsWith('· echo')) return
  const st = d[0]
  const sys = io().sys
  if (st >= 0xf0) return
  const type = st & 0xf0
  const channel = (st & 0x0f) + 1
  if ((type === 0x90 || type === 0x80) && d.length >= 3) {
    if (!passes(sys.notes, 'in') || (channel !== sys.outChannel && channel !== deviceChannel())) return
    onNote(d[1], d[2], type === 0x90 && d[2] > 0)
    return
  }
  if (!passes(sys.other, 'in')) return
  if (type === 0xb0 && d.length >= 3 && (d[1] === 7 || d[1] === 9 || d[1] === 10)) {
    // the mixer: cc 7 volume · 9 mute · 10 pan on channels 1–4 = tape tracks 1–4 [MIDI]
    const t = trackChannels().indexOf(channel)
    if (t >= 0) mixerCc(t as M.TrackIndex, d[1], d[2])
    return
  }
  if (type === 0xb0 && d.length >= 3) {
    // cc 102 picks the slot by its channel; everything else on the device channel only
    if (d[1] !== DEVICE_CC.slotSelect && channel !== sys.outChannel && channel !== deviceChannel()) return
    if (d[1] >= 1 && d[1] <= 4) return // the midi lfo
    if (d[1] === DEVICE_CC.tempo || d[1] === DEVICE_CC.metronome) return // the mixer layer
    onCc(d[1], d[2], channel)
  } else if (type === 0xc0 && d.length >= 2) {
    if (channel === deviceChannel()) onProgram(d[1])
  } else if (type === 0xe0 && d.length >= 3) {
    if (channel === deviceChannel()) bend(((d[2] << 7) | d[1]) / 8192 - 1)
  }
}

function trackChannels(): readonly number[] {
  try {
    return useApp.getState().settings.trackChannels ?? [1, 2, 3, 4]
  } catch {
    return [1, 2, 3, 4]
  }
}

/** a mixer cc onto the model, the screen and the preview (not echoed back out) */
function mixerCc(t: M.TrackIndex, cc: number, value: number): void {
  let a: DeviceAction
  if (cc === 7) {
    M.setLevel(t, value / 127)
    a = { type: 'volume', track: t, value: value / 127 }
  } else if (cc === 9) {
    M.setMuted(t, value >= 64)
    a = { type: 'mute', track: t, muted: value >= 64 }
  } else {
    const pan = Math.max(-1, Math.min(1, (value - 64) / 63))
    M.setPan(t, pan)
    a = { type: 'pan', track: t, value: pan }
  }
  applyDeviceAction(a)
  preview(a)
}

let channelOf: () => number = () => 1

function deviceChannel(): number {
  try {
    return channelOf()
  } catch {
    return 1
  }
}

let wired = false

export function wireMidiIn(h: MidiInHost, channel: () => number): void {
  host = h
  channelOf = channel
  if (wired) return
  wired = true
  bus.on('midi:raw', onMessage) // B14: unthrottled (the monitor's feed drops messages past 60 a second)
}

/** tests: feed a message as if it came in */
export function receive(data: number[]): void {
  onMessage({ data, text: '' })
}

/** tests */
export function sustainOn(): boolean {
  return sustain
}
