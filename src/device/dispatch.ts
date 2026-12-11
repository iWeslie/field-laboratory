// what the virtual OP–1 field does when it is played (parity B1 dispatch + B2 audio bridge). one place for both
// the svg device and the 3d device (and the computer keyboard): gestures from input.ts become
//   1. the device's state (model.ts), then
//   2. what the screen shows (state.ts applyDeviceAction), and
//   3. the same DeviceAction the show sends, handed to every transport sink (transport.cue): the preview engine
//      plays / turns it and the midi out sends it to a connected field — the exact path a show cue takes.
// play / stop / arrows drive the transport itself. rows of docs/parity.md name the device behaviour per gesture;
// what later batches still owe is marked `B<n>` below.
import type {
  ButtonId,
  DeviceAction,
  DeviceMode,
  DrumVoice,
  EncoderColor,
  EncoderPage,
  TapeTrick,
  TrackKind,
} from '../core/types'
import { ENCODERS } from '../core/types'
import { audio } from '../audio/engine'
import { getFx } from '../audio/fxapi'
import { transport } from '../audio/transport'
import { DRUM_NOTES, KEY_BASE_NOTE } from '../midi/op1map'
import { useApp } from '../state/store'
import { input, onGesture, setEncoderValueSource, setSpaceButton, type Gesture } from './input'
import * as M from './model'
import * as P from './presets'
import * as L from './lfo'
import * as Mx from './mixer'
import * as Drum from './drum'
import { noteUndo } from './screens/moments'
import { applyDeviceAction, deviceSong, pageValueAt, screenPageFor, useDevice, useDeviceAnim } from './state'
import * as Tape from './tape/gestures'
import * as Seq from './seq'
import * as Io from './io'
import * as Amp from './amp' // B17
import * as FxPages from './fxpages' // B17
import { wireKeyDetune } from './keytune' // B17
import { powerReady } from './power'

type TrackIndex = 0 | 1 | 2 | 3

const MODE_OF: Partial<Record<ButtonId, DeviceMode>> = { synth: 'synth', drum: 'drum', tape: 'tape', mixer: 'mixer' }
const T_INDEX: Partial<Record<ButtonId, TrackIndex>> = { t1: 0, t2: 1, t3: 2, t4: 3 }
const SOUND_KEY: Partial<Record<ButtonId, number>> = { k1: 0, k2: 1, k3: 2, k4: 3, k5: 4, k6: 5, k7: 6, k8: 7 }
const EDIT_TRICK: Partial<Record<ButtonId, TapeTrick>> = { lift: 'lift', drop: 'drop', split: 'split' }
const DEFAULT_KINDS: TrackKind[] = ['drums', 'bass', 'chords', 'lead']
const FALLBACK_KIT: DrumVoice[] = [
  'kick',
  'kick2',
  'snare',
  'snare2',
  'rim',
  'clap',
  'hatClosed',
  'hatOpen',
  'tomLow',
  'tomHigh',
  'shaker',
  'ride',
  'crash',
  'perc',
  'fx',
]
const MASTER_FX_PARAM = ['fx1', 'fx2', 'fx3', 'fx4'] as const
const EQ_PARAM = ['eqLow', 'eqMid', 'eqHigh'] as const
/** ← / → in tape mode move the head one bar per press (B3 turns this into real rewind / fast forward) */
const BAR = 16

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

// ---------------------------------------------------------------- reaching the sinks

let gate: Promise<unknown> | null = null

/** hand an action to the preview + midi out, like a show cue. the first gesture creates the audio context: actions
 *  wait for it in order (a note off never overtakes its note on) */
export function toSinks(action: DeviceAction): void {
  const send = (): void => {
    try {
      transport.cue(action)
    } catch (err) {
      console.error('[device] cue failed', err)
    }
  }
  if (!gate && audio.ctx?.state === 'running') return send()
  if (!gate) {
    let first: Promise<unknown>
    try {
      first = audio.ensure()
    } catch {
      first = Promise.resolve()
    }
    gate = first.catch(() => undefined)
  }
  const mine = gate.then(send)
  gate = mine
  void mine.then(() => {
    if (gate === mine) gate = null
  })
}

/** show an action on the device and play it: the local twin of a show cue */
export function act(action: DeviceAction): void {
  applyDeviceAction(action)
  toSinks(action)
}

// ---------------------------------------------------------------- transport

let playGuard: () => boolean = () => false

/** boot.ts: true while a tape session owns the transport (a local ▶ must not restart the field's tape) */
export function setPlayGuard(f: () => boolean): void {
  playGuard = f
}

function playing(): boolean {
  try {
    return transport.playing
  } catch {
    return false
  }
}

/** ▶: play the tape (the loaded song, else the library's current one) */
export function devicePlay(record = false): void {
  if (record) applyDeviceAction({ type: 'transport', state: 'record' })
  if (playing()) return
  let song = transport.song
  if (!song) {
    const s = deviceSong()
    if (s) {
      transport.load(s)
      song = s
    }
  }
  if (!song || playGuard()) {
    // nothing on the tape: the deck still answers (reels, ▶)
    if (!record) applyDeviceAction({ type: 'transport', state: 'play' })
    return
  }
  void transport.play()
}

/** ■ */
export function deviceStop(): void {
  M.setArmed(false)
  if (playing()) transport.stop()
  else applyDeviceAction({ type: 'transport', state: 'stop' })
}

function seekBy(steps: number): void {
  if (!transport.song) return
  const at = transport.position()
  const next = steps < 0 ? Math.ceil(at / BAR - 1.001) * BAR : Math.floor(at / BAR + 1) * BAR
  const end = Math.max(0, transport.endStep - 1)
  transport.seek(Math.max(0, Math.min(end, next)))
}

function jump(to: 'start' | 'end'): void {
  act({ type: 'jump', to })
  if (!transport.song) return
  // B3: the end is the end of the last take
  transport.seek(Tape.jumpTarget(to))
}

// ---------------------------------------------------------------- sounds

function slots(): readonly number[] {
  try {
    return useApp.getState().settings.slots
  } catch {
    return [8, 0, 1, 2]
  }
}

function trackKind(t: TrackIndex): TrackKind {
  return deviceSong()?.tracks?.[t]?.kind ?? DEFAULT_KINDS[t]
}

function drumVoiceForKey(index: number): DrumVoice {
  const note = KEY_BASE_NOTE + index
  for (const [voice, n] of Object.entries(DRUM_NOTES)) if (n === note) return voice as DrumVoice
  return FALLBACK_KIT[index % FALLBACK_KIT.length]
}

/** the device's one live sound moves to `track` (preview track + program change on a connected field) */
function focus(track: TrackIndex): void {
  const s = useDevice.getState()
  if (s.focus === track) return
  const tapeTrack = s.track
  act({ type: 'focus', track })
  // a focus cue also selects the show's tape track; a mode key on the device does not
  if (useDevice.getState().track !== tapeTrack) useDevice.setState({ track: tapeTrack })
}

/** synth / drum: the mode's current slot becomes the live sound, so the keys play it [M pp.6,35] */
function selectMode(mode: DeviceMode): void {
  if (mode === 'synth' || mode === 'drum') focus(M.instrumentTrack(mode, slots()))
  act({ type: 'mode', mode })
  if (mode === 'synth' || mode === 'drum') P.afterSelect(mode) // B5: the slot's preset is the live sound
}

/** sound keys 1–8 in synth / drum mode: that slot's sound (B5 loads stored presets into unmapped slots) */
function selectSlot(mode: 'synth' | 'drum', slot: number): void {
  M.selectSlot(mode, slot)
  const t = M.trackForSlot(mode, slot, slots())
  if (t !== null) {
    focus(t)
    act({ type: 'mode', mode })
  }
  P.afterSelect(mode) // B5: unmapped slots load their stored preset onto the mode's track
}

/** the preview gets a key's sound ready: the shown song's sounds while nothing plays, the preset on the track */
function prepareKey(track: TrackIndex): void {
  // auditions follow the shown song's sounds while nothing plays
  if (!playing()) {
    const song = deviceSong()
    if (song) audio.prepareAudition(song)
  }
  P.beforeKey(track) // B6: the preview plays the preset loaded on that track
}

/** keys held right now → what they started (the octave can change while a key is down) */
const sounding = new Map<number, { track: TrackIndex; pitch: number; drum?: DrumVoice }>()

function playKey(index: number, down: boolean): void {
  if (!down) {
    const n = sounding.get(index)
    if (!n) return
    sounding.delete(index)
    const off = (): void => act({ type: 'noteOff', track: n.track, pitch: n.pitch, drum: n.drum })
    if (!Io.deferOff(index, off)) off() // B12: midi sustain (cc 64) holds the note
    return
  }
  Io.takeDeferred(index)
  const track = useDevice.getState().focus
  const drums = trackKind(track) === 'drums'
  const drum = drums ? drumVoiceForKey(index) : undefined
  const pitch = KEY_BASE_NOTE + index + (drums ? 0 : 12 * M.useDeviceModel.getState().octave.synth)
  const prev = sounding.get(index)
  if (prev) act({ type: 'noteOff', track: prev.track, pitch: prev.pitch, drum: prev.drum })
  sounding.set(index, { track, pitch, drum })
  if (drums) Drum.keyDown(index) // B10: the key becomes the drum kit's edit target (again = confirm)
  prepareKey(track)
  act({ type: 'noteOn', track, pitch, velocity: Io.keyVelocity(), drum }) // B12: velocity modes
}

// ---------------------------------------------------------------- encoders

const SOUND_PAGES: Partial<Record<string, M.SoundPage>> = {
  engine: 'engine',
  envelope: 'envelope',
  fx: 'fx',
  lfo: 'lfo',
}

function soundMode(): 'synth' | 'drum' {
  return trackKind(useDevice.getState().focus) === 'drums' ? 'drum' : 'synth'
}

/** what the page's knob shows now: where a turn starts from */
function pageBase(page: string, color: EncoderColor, i: number): number {
  const s = useDevice.getState()
  switch (page) {
    case 'fx':
      return getFx(s.focus).params[i] ?? 0.5
    case 'masterFx': {
      const m = getFx('master')
      return m.id !== 'none' ? (m.params[i] ?? 0.5) : useDeviceAnim.getState().master[MASTER_FX_PARAM[i]]
    }
    case 'eq':
      return i < 3 ? useDeviceAnim.getState().master[EQ_PARAM[i]] : pageValueAt('eq', color)
    case 'mixer':
      return s.levels[i]
    default:
      return pageValueAt(page as Parameters<typeof pageValueAt>[0], color)
  }
}

function turn(g: Extract<Gesture, { kind: 'turn' }>): void {
  const s = useDevice.getState()
  const anim = useDeviceAnim.getState()
  const page = screenPageFor(s.view, s.mode, anim.masterPage)
  const i = ENCODERS.indexOf(g.color)
  const duration = g.dragging ? 0.03 : 0.12
  const knob = (value: number): void =>
    applyDeviceAction({ type: 'encoder', encoder: g.color, value, duration, shift: g.shift || undefined })

  Tape.noteTurn(g, s.mode) // B16: a held memo key memorizes the turn (tape encoders; the mixer in mixer mode)
  if (Io.turn(g, page, s.mode)) return // B11/B12: input, output, com, guide, tape browser
  if (Seq.turn(g, page)) return // B7: the sequencer browser, the sequencer page's knobs
  if (P.turn(g, page, s.mode)) return // B5 browsers, B6 shifted layers (play mode, sampler, fine)
  if (L.turn(g, page, s.mode) || Mx.turn(g, page)) return // B9 lfo page; B8 tempo / eq / master out, master browser
  if (Drum.turn(g, page, s.mode)) return // B10: the drum engine page edits the selected key
  if (FxPages.turn(g, page, soundMode(), toSinks)) return // B17: shift + turn on the fx pages = fine

  if (page === 'mixer') {
    const t = i as TrackIndex
    if (g.shift) {
      // shift + turn: pan [M p.43]
      const pan = Math.max(-1, Math.min(1, anim.pan[t] + g.delta * 2))
      M.setPan(t, pan)
      knob((pan + 1) / 2)
      act({ type: 'pan', track: t, value: pan })
      return
    }
    const level = clamp01(s.levels[t] + g.delta)
    M.setLevel(t, level)
    knob(level)
    act({ type: 'volume', track: t, value: level })
    return
  }

  const value = clamp01(pageBase(page, g.color, i) + g.delta)
  knob(value)
  const soundPage = SOUND_PAGES[page]
  if (soundPage) {
    // shifted layers (play mode, sampler direction, dbox osc 2 …) are B6: the knob turns, nothing else
    if (g.shift) return
    P.pageTurn(soundMode(), soundPage, i, value, s.focus) // B6: the preset + its live sound
    toSinks({ type: 'encoder', encoder: g.color, value, duration, page: soundPage as EncoderPage, track: s.focus })
    return
  }
  if (page === 'masterFx' || page === 'eq') {
    if (!g.shift) toSinks({ type: 'encoder', encoder: g.color, value, duration, page })
    return
  }
  // B3: the tape page's encoders (scrub / slide, loop out / in, speed, record level / pan)
  if (page === 'tape' && Tape.turn(g)) return
  // tempo (B8), sequencer (B7), master out (B8): the screen follows the knob
}

function encoderTap(g: Extract<Gesture, { kind: 'encoderTap' }>): void {
  const s = useDevice.getState()
  const page = screenPageFor(s.view, s.mode, useDeviceAnim.getState().masterPage)
  applyDeviceAction({ type: 'encoderPress', encoder: g.color, shift: g.shift || undefined })
  if (Io.encoderTap(g, page, s.mode)) return // B11/B12: fm scan, mixdown taps, com taps, tape browser
  if (Seq.encoderTap(g, page)) return // B7: the sequencer browser's confirm
  if (P.encoderTap(g, page, s.mode)) return // B5 browser confirm, B6 sampler zoom
  if (L.encoderTap(g, page, s.mode) || Mx.encoderTap(g, page)) return // B9 value shape; B8 mute, eq toggles, tap tempo, metronome
  if (Drum.encoderTap(g, page, s.mode)) return // B10: drum sampler zoom / fine / channel / fade, choke groups
  if (page === 'tape' && Tape.encoderTap(g)) return // B16: tap blue = lift / lower the tape head
  if (page === 'mixer' && g.shift) {
    // shift + tap: centre the pan [FW 1.5.6]
    const t = ENCODERS.indexOf(g.color) as TrackIndex
    M.setPan(t, 0)
    act({ type: 'pan', track: t, value: 0 })
  }
  // B3 tape, B6 sampler zoom, B8 tap tempo / metronome on-off, B9 lfo shape: later batches hook in here
}

// ---------------------------------------------------------------- buttons

function shifted(id: ButtonId, mode: DeviceMode): void {
  if (P.shifted(id, mode)) return // B5 browsers / revert / randomize, B6 pitch bend
  switch (id) {
    case 'record':
      // shift + ●: arm the tape; ▶ starts the recording [M p.41]
      M.setArmed(!M.useDeviceModel.getState().tape.armed)
      return
    case 'left':
    case 'right':
      // shift + ← / →: the previous / next bar marker in tape mode [M p.41] (B3: grid-aware beat markers)
      if (mode === 'tape') seekBy(id === 'left' ? -BAR : BAR)
      return
    case 't1':
    case 't2':
    case 't3':
    case 't4':
      // shift + T1–T4 in the mixer: mute [M p.43]
      if (mode === 'mixer') {
        const t = T_INDEX[id]!
        const muted = !useDevice.getState().muted[t]
        M.setMuted(t, muted)
        act({ type: 'mute', track: t, muted })
      }
      // B5: engine / fx / lfo browsers in synth / drum mode
      return
    default:
      // B5 presets (shift + 1–8, shift + synth / drum revert, shift + drop randomize), B3 (shift + ▶ / ■), B4
      // (shift + lift / drop / split), B8 (shift + mixer), B11 (shift + input / output / help), B12 (shift + tape)
      return
  }
}

function press(g: Extract<Gesture, { kind: 'press' }>): void {
  const id = g.id
  if (id === 'shift') return
  const s = useDevice.getState()
  const held = new Set(g.held)
  if (Amp.press(g, s.mode)) return // B17: the input key on the amp picks its source
  if (Io.press(g, s.mode, s.view)) return // B11/B12: input / output / com / help keys, their screens, shift + tape
  if (Seq.press(g, s.mode, s.view)) return // B7: sequencer key / browser, ● and shift + ← on the sequencer screen
  if (P.press(id, g.shift, s.mode, s.view)) return // B5: browser confirm, T3 / T4 again = fx / lfo on-off
  if (Mx.press(g, s.mode, s.view)) return // B8: shift + mixer sound path, master fx T3, tempo nudge

  // chords first
  if ((id === 'left' || id === 'right') && held.has('tape')) {
    // tape + ← / →: undo / redo, 7 stages [M p.40] (B4)
    return Tape.undoRedo(id === 'left' ? 'undo' : 'redo')
  }
  if ((id === 'left' || id === 'right') && held.has('stop')) return jump(id === 'left' ? 'start' : 'end')

  // B3/B4: shift + ▶ / ■ / ← / → / lift / drop / split / 3 / T in tape mode
  if (g.shift) return void (Tape.shifted(id, s.mode) || shifted(id, s.mode))

  const mode = MODE_OF[id]
  if (mode) return selectMode(mode)

  const t = T_INDEX[id]
  if (t !== undefined) {
    if (s.mode === 'tape') M.setTapeTrack(t)
    return applyDeviceAction({ type: 'track', track: t })
  }

  // B3/B4: ▶ ■ ● (record, count-in) in every mode; tricks 1–8 in tape + mixer mode; edit keys and arrows in tape mode
  if (Tape.press(g, s.mode)) return

  // sound keys 1–8 in synth / drum mode load that slot's preset [M p.9] (B5); in tape / mixer mode they are the
  // tape tricks, taken by Tape.press above
  const slot = SOUND_KEY[id]
  if (slot !== undefined) {
    if (s.mode === 'synth' || s.mode === 'drum') selectSlot(s.mode, slot)
    return
  }

  const edit = EDIT_TRICK[id]
  if (edit) {
    // lift / drop / split edit the tape in tape mode only [M p.40] (B4: clipboard; B5: copy / paste in browsers)
    if (s.mode === 'tape') act({ type: 'tape', trick: edit })
    return
  }

  switch (id) {
    case 'play': {
      const armed = M.useDeviceModel.getState().tape.armed
      if (armed) M.setArmed(false)
      return devicePlay(armed)
    }
    case 'stop':
      return deviceStop()
    case 'record':
      // ● is active in every mode [M p.39]; capture is B3
      return applyDeviceAction({ type: 'transport', state: s.recording ? 'stop' : 'record' })
    case 'left':
    case 'right':
      if (s.mode === 'synth' || s.mode === 'drum') {
        // octave down / up [M p.40] (the octave pill on screen is B6)
        if (s.mode === 'synth') P.octave(M.shiftOctave('synth', id === 'left' ? -1 : 1))
        return
      }
      if (s.mode === 'tape') seekBy(id === 'left' ? -BAR : BAR)
      // B8: nudge on the tempo screen
      return
    case 'metronome':
      return act({ type: 'screen', view: s.view === 'tempo' ? s.mode : 'tempo' })
    case 'sequencer':
      // B7 runs the sequencer; the screen toggles now
      return act({ type: 'screen', view: s.view === 'sequencer' ? s.mode : 'sequencer' })
    default:
      // help / input / output: B11 (io/); the blank key does nothing
      return
  }
}

function handle(g: Gesture): void {
  if (!powerReady() && g.kind !== 'release') return // B16: switched off (or still booting): no input
  switch (g.kind) {
    case 'visual':
      return applyDeviceAction({ type: 'button', button: g.id, down: g.down })
    case 'press':
      return press(g)
    case 'key':
      if (Io.key(g)) return // B11: sampling takes the keys
      // B3: hold ● + a key records from the head
      Tape.key(g, () => {
        if (sounding.has(g.index)) playKey(g.index, true)
      })
      if (Seq.key(g)) return // B7: the live sequencer takes the key
      return playKey(g.index, g.down)
    case 'turn':
      return turn(g)
    case 'encoderTap':
      return encoderTap(g)
    case 'hold':
      if (Io.hold(g)) return // B11: hold help = the battery
      if (Mx.hold(g, useDevice.getState().view)) return // B8: ← / → held on the tempo page nudge
      // B3 (held ← / → wind, held T solo), B4 (memo recall); B5 hold 1–8 2 s = snapshot (synth / drum mode)
      P.gesture(g, useDevice.getState().mode)
      return Tape.hold(g, useDevice.getState().mode)
    case 'release':
      Io.release(g) // B11: a tap on help = the quick help
      Mx.release(g) // B8: the nudge ends
      P.gesture(g, useDevice.getState().mode) // B6: a bend arrow springs back
      return Tape.release(g)
    default:
      return
  }
}

// ---------------------------------------------------------------- the device's default behaviour

let wired = false

/** connect the input layer to the device (idempotent; the controllers call it, boot.ts too) */
export function wireDevice(): void {
  if (wired) return
  wired = true
  onGesture(handle)
  P.wirePresets({ act, toSinks, selectSlot })
  Tape.wireTape()
  Mx.wireMixer({ act, toSinks, play: () => devicePlay(), stop: deviceStop }) // B8
  L.wireLfoLayer({ act, toSinks }) // B9
  Drum.wireDrum()
  Seq.wireSeq({ act, prepare: prepareKey })
  Io.wireIo({ act, toSinks, play: () => devicePlay(), stop: deviceStop }) // B11/B12
  Amp.wireAmp() // B17: the amp engine + tuner
  wireKeyDetune() // B17: keyboard detune
  setEncoderValueSource((c) => useDevice.getState().encoders[c] ?? 0.5)
  setSpaceButton(() => (playing() ? 'stop' : 'play'))
  // the live sound moved (a show's focus cue, midi, a mode key): the model follows
  useDevice.subscribe((s, prev) => {
    if (s.focus !== prev.focus) M.noteFocus(s.focus, slots())
  })
  // a song on the tape: the mixer, the tempo and the mapped presets follow it
  const seed = (): void => M.seedFromSong(deviceSong(), slots())
  useApp.subscribe((s, prev) => {
    if (s.currentSongId !== prev.currentSongId || s.transport.songId !== prev.transport.songId) seed()
  })
  seed()
}

/** a musical key on the device (svg, 3d, qwerty) */
export function defaultKey(index: number, down: boolean): void {
  wireDevice()
  input.key(index, down)
}

/** a button on the device */
export function defaultButton(id: ButtonId, down: boolean, pointer?: number | string): void {
  wireDevice()
  input.button(id, down, 'pointer', pointer)
}

/** an encoder's new raw value (a drag, the wheel, arrow keys) */
export function defaultEncoder(color: EncoderColor, value: number, dragging = false): void {
  wireDevice()
  input.encoderTurn(color, value, dragging)
}
