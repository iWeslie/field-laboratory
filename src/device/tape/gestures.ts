// tape mode on the device (parity B3 tape core + B4 tape editing): what the tape's keys, tricks and encoders do,
// called from the B3/B4 plug-in points of dispatch.ts. each handler returns true when it took the gesture.
//   ●  record (any mode) [M p.39]: hold ● + play keys records from the head (the tape starts with the first key
//      and stops when ● is let go) · ● + ▶ records until ■ · ● while playing punches in (a tap latches, a held ●
//      punches out on release) · shift + ● arms, ▶ then counts in one bar (counting up) and records [M p.41,
//      FW 1.6.0, 1.6.9]
//   ▶ / ■ · shift + ▶ reverse play · shift + ■ grid resolution 1 bar … 1/8 [M p.41]
//   ← / → one bar, held: rewind / fast forward until let go · shift + ← / → the previous / next grid marker ·
//      ■ + ← / → start / end of the last take · tape + ← / → undo / redo, 7 stages [M pp.40–41, NOW]
//   tricks 1 / 2 loop in / out at the head · 3 loop on/off (shift + 3: loop the take under the head) · hold 4
//      break · 5 direction · hold 6 chop · 7 / 8 memo [M p.40]
//   lift / drop / split · shift + lift all, shift + drop merge, shift + split join [M pp.40–41]
//   T1–T4 select, held: solo (monitor) · shift + T1–T4 mute
//   encoders: blue scrub (shift: slide the take) · ochre loop out (shift: in) · gray speed (shift: semitone
//      steps) · orange record level (shift: record pan) [M p.39]
//   B16: tap blue = lift the tape head (blue moves the tape by hand, heard as a scrub; tap again = down) [FW 1.2.5] ·
//      shift + ← / → while looping = move the loop by its length (og) · hold 7 / 8 + lift / drop = that memo's own
//      clipboard [FW 1.2.5] · hold 7 / 8 + turn in mixer mode = memorize the mixer (og) · lifts keep pan / mute
import type { ButtonId, DeviceMode, EncoderColor } from '../../core/types'
import { ENCODERS } from '../../core/types'
import { getFx, setFxParams } from '../../audio/fxapi'
import { bus } from '../../core/bus'
import { audio } from '../../audio/engine'
import { transport } from '../../audio/transport'
import type { Gesture } from '../input'
import * as M from '../model'
import { noteUndo } from '../screens/moments'
import { applyDeviceAction, useDevice, useDeviceAnim } from '../state'
import { act, devicePlay, deviceStop, toSinks } from '../dispatch'
import * as P from './player'
import { startRecording, type Recording } from './recorder'
import { setRecHead } from './runtime'
import * as S from './store'
import { end, takeAt, type TrackIndex } from './takes'
import { blendMemo, HAND_STEPS, movedLoop } from './extras'
import { headLifted, liftHead, lowerHead, scrubBy } from './scrub'
import { wireSave } from './save'

type Press = Extract<Gesture, { kind: 'press' }>
type Release = Extract<Gesture, { kind: 'release' }>
type Hold = Extract<Gesture, { kind: 'hold' }>
type Turn = Extract<Gesture, { kind: 'turn' }>
type Key = Extract<Gesture, { kind: 'key' }>
type Tap = Extract<Gesture, { kind: 'encoderTap' }>

const T_INDEX: Partial<Record<ButtonId, TrackIndex>> = { t1: 0, t2: 1, t3: 2, t4: 3 }
const BAR = 16
/** grid resolutions shift + ■ steps through: 1 bar, 1/2, 1/4, 1/8 note [M p.41] */
export const GRIDS = [16, 8, 4, 2] as const
/** one full knob turn (delta 1) moves the head / a take / a loop point this many steps */
const KNOB_STEPS = 64
export const SPEED_MIN = 0.25
export const SPEED_MAX = 2
const COUNT_IN_BEATS = 4
/** the count-in clicks on the drum track's rim */
const CLICK_PITCH = 60

const model = (): M.DeviceModel => M.useDeviceModel.getState()
const tapeTrack = (): TrackIndex => model().tape.track

function patchTape(p: Partial<M.TapeModel>): void {
  M.useDeviceModel.setState({ tape: { ...model().tape, ...p } })
}

function playing(): boolean {
  try {
    return transport.playing
  } catch {
    return false
  }
}

/** what a lift takes along of the mixer: levels (merge drop [FW 1.5.6]) + pans and mutes (B16 [FW 1.2.5]) */
function levels(): S.LiftMix {
  const mx = model().mixer
  return { levels: [...mx.level] as S.Quad, pans: [...mx.pan] as S.Quad, muted: [...mx.muted] }
}

/** the loop region when the loop is on (edits act on it), else null */
function loopRegion(): [number, number] | null {
  const { loop } = model().tape
  return loop.on && loop.in !== null && loop.out !== null && loop.out > loop.in ? [loop.in, loop.out] : null
}

/** the lane flash and the trick's key light for an edit (screen only: the edit itself is what you hear) */
function showEdit(trick: 'lift' | 'drop' | 'split'): void {
  applyDeviceAction({ type: 'tape', trick })
}

// ---------------------------------------------------------------- transport + recording

let recording: Recording | null = null
let recMode: 'latch' | 'hold' | 'keys' | null = null
let starting = false
/** the recording started the tape (hold ● + keys): letting go of ● stops it again */
let startedTape = false

function whenPlaying(ms = 2500): Promise<boolean> {
  return new Promise((res) => {
    const t0 = performance.now()
    const poll = (): void => {
      if (playing()) return res(true)
      if (performance.now() - t0 > ms) return res(false)
      setTimeout(poll, 15)
    }
    poll()
  })
}

/** ▶ (forward, or reverse when the tape's direction is reversed) */
function play(): void {
  if (P.running() === 'reverse') return
  if (model().tape.reverse) {
    P.startRun('reverse', -1)
    return
  }
  P.stopRun()
  P.ensureTapeSong()
  devicePlay()
}

async function beginRecord(mode: 'latch' | 'hold' | 'keys', onStarted?: () => void): Promise<void> {
  if (recording || starting) return
  starting = true
  try {
    const track = tapeTrack()
    const source = useDevice.getState().focus
    if (P.running()) P.stopRun()
    if (!playing()) {
      startedTape = mode === 'keys'
      P.ensureTapeSong()
      devicePlay(true)
      if (!(await whenPlaying())) return
    }
    applyDeviceAction({ type: 'transport', state: 'record' })
    await audio.ensure().catch(() => undefined)
    const rec = startRecording(track, source, S.useTape.getState().recLevel, S.useTape.getState().recPan)
    if (!rec) return
    recording = rec
    recMode = mode
    P.gateNotes(source)
    S.setRec({ track, from: P.head() })
    setRecHead(() => rec.head())
    onStarted?.()
  } finally {
    starting = false
  }
}

/** finish the recording in progress: its audio goes on the tape (one undo stage) */
async function endRecord(stopTape = false): Promise<void> {
  const rec = recording
  recording = null
  recMode = null
  P.gateNotes(null)
  S.setRec(null)
  setRecHead(null)
  const stop = stopTape || startedTape
  startedTape = false
  if (stop && playing()) deviceStop()
  else if (playing()) applyDeviceAction({ type: 'transport', state: 'play' })
  if (!rec) return
  const takes = await rec.finish()
  S.recordTakes(rec.track, takes)
}

let countTimer: ReturnType<typeof setTimeout> | null = null
let clickTimers: ReturnType<typeof setTimeout>[] = []

function cancelCountIn(): void {
  if (countTimer) clearTimeout(countTimer)
  countTimer = null
  for (const t of clickTimers) clearTimeout(t)
  clickTimers = []
  if (S.useTape.getState().countIn) S.setCountIn(null)
}

/** ▶ while armed: one bar of count-in at the tape's tempo, then the recording [M p.41, FW 1.6.0, 1.6.9] */
function countIn(): void {
  cancelCountIn()
  if (!S.useTape.getState().countInOn) {
    void beginRecord('latch')
    return
  }
  P.ensureTapeSong()
  const bpm = transport.song ? transport.tempo : model().tempo.bpm
  const beatMs = 60000 / (bpm > 0 ? bpm : 120)
  S.setCountIn({ at: performance.now(), beatMs, beats: COUNT_IN_BEATS })
  void audio.ensure().catch(() => undefined)
  for (let b = 0; b < COUNT_IN_BEATS; b++) {
    clickTimers.push(
      setTimeout(() => audio.audition(0, 'drums', CLICK_PITCH, b === 0 ? 120 : 80, 'rim', 80), b * beatMs),
    )
  }
  countTimer = setTimeout(() => {
    countTimer = null
    clickTimers = []
    S.setCountIn(null)
    void beginRecord('latch')
  }, COUNT_IN_BEATS * beatMs)
}

function stop(): void {
  cancelCountIn()
  if (recording) void endRecord(true)
  if (S.useTape.getState().brake) unbrake()
  P.stopRun()
  deviceStop()
}

// ---------------------------------------------------------------- head moves

function seekBar(dir: -1 | 1): void {
  const at = P.head()
  const next = dir < 0 ? Math.ceil(at / BAR - 1.001) * BAR : Math.floor(at / BAR + 1) * BAR
  P.seekTo(next)
}

/** shift + ← / →: the previous / next marker at the grid resolution [M p.41, FW 1.7.0 sends song position] */
function seekGrid(dir: -1 | 1): void {
  const g = model().tape.grid || BAR
  const at = P.head()
  const next = dir < 0 ? Math.ceil(at / g - 1.001) * g : Math.floor(at / g + 1e-6 + 1) * g
  P.seekTo(next)
}

/** ■ + → : the end of the last take (■ + ←: the start) */
export function jumpTarget(to: 'start' | 'end'): number {
  if (to === 'start') return 0
  const e = S.tapeEnd()
  return e > 0 ? e : Math.max(0, transport.endStep - 1)
}

let windFromPlay = false

function wind(dir: -1 | 1): void {
  windFromPlay = playing()
  P.startRun('wind', dir)
}

function unwind(): void {
  if (P.running() !== 'wind') return
  P.stopRun()
  if (windFromPlay) devicePlay()
  windFromPlay = false
}

// ---------------------------------------------------------------- tricks

function setLoopPoint(which: 'in' | 'out', step: number): void {
  M.setLoopPoint(which, step)
  P.applyLoop()
}

function toggleLoop(): void {
  const { loop, grid } = model().tape
  if (loop.in === null || loop.out === null || loop.out <= loop.in) {
    // no loop points yet: the bar under the head
    const g = grid || BAR
    const a = Math.floor(P.head() / g) * g
    patchTape({ loop: { in: a, out: a + BAR, on: loop.on } })
  }
  M.toggleLoop()
  P.applyLoop()
}

/** shift + 3: loop the take under the head */
function loopTake(): void {
  const lane = S.useTape.getState().lanes[tapeTrack()]
  const i = takeAt(lane, P.head())
  if (i < 0) return
  patchTape({ loop: { in: lane[i].start, out: end(lane[i]), on: true } })
  P.applyLoop()
}

function brake(): void {
  S.setBrake(true)
  applyDeviceAction({ type: 'tape', trick: 'tapeStop' })
  toSinks({ type: 'tape', trick: 'tapeStop', amount: 64 })
  P.brakeAudio(true)
}

function unbrake(): void {
  S.setBrake(false)
  toSinks({ type: 'tape', trick: 'speed', amount: model().tape.speed })
  P.brakeAudio(false)
}

/** trick 5: the tape's direction (latching) [M p.40] */
function reverse(): void {
  const r = P.running()
  if (r === 'reverse') {
    patchTape({ reverse: false })
    P.stopRun()
    devicePlay()
    return
  }
  if (playing()) {
    patchTape({ reverse: true })
    P.startRun('reverse', -1)
    return
  }
  patchTape({ reverse: !model().tape.reverse })
}

// memo M1 / M2 (tricks 7 / 8): hold M and turn to store the tape encoders, hold M alone to recall them while held,
// both held: the blend of the two [M p.40]
interface MemoHold {
  turned: boolean
  recalled: boolean
  before: S.Memo
  /** B16: turned in mixer mode: the memory holds the mixer's values */
  mixer: boolean
  /** B16: used for lift / drop while held: no memory, no recall */
  clip: boolean
}
const memoHeld: [MemoHold | null, MemoHold | null] = [null, null]

/** B16: the mixer pages' values now (levels / pans, eq, master fx, master out) */
function mixerNow(): S.MixerMemo {
  const mx = model().mixer
  let fx: S.Quad = [0.5, 0.5, 0.5, 0.5]
  try {
    const f = getFx('master')
    if (f.id !== 'none') fx = [...f.params].slice(0, 4).map((v) => v ?? 0.5) as S.Quad
  } catch {
    /* no fx host */
  }
  return {
    level: [...mx.level] as S.Quad,
    pan: [...mx.pan] as S.Quad,
    eq: { low: mx.eq.low, mid: mx.eq.mid, high: mx.eq.high, amount: mx.eq.amount },
    out: { left: mx.out.left, right: mx.out.right, drive: mx.out.drive, release: mx.out.release },
    fx,
  }
}

/** B16: a mixer memory back on the mixer, heard (levels / pans to the tracks, the eq bands, master fx, out stage) */
function applyMixer(m: S.MixerMemo): void {
  for (let i = 0; i < 4; i++) {
    const t = i as TrackIndex
    M.setLevel(t, m.level[i])
    M.setPan(t, m.pan[i])
    act({ type: 'volume', track: t, value: m.level[i] })
    act({ type: 'pan', track: t, value: m.pan[i] })
  }
  const mx = model().mixer
  M.useDeviceModel.setState({ mixer: { ...mx, eq: { ...mx.eq, ...m.eq }, out: { ...mx.out, ...m.out } } })
  const anim = useDeviceAnim.getState()
  useDeviceAnim.setState({ master: { ...anim.master, eqLow: m.eq.low, eqMid: m.eq.mid, eqHigh: m.eq.high } })
  const bands = [m.eq.low, m.eq.mid, m.eq.high]
  bands.forEach((v, i) => toSinks({ type: 'encoder', encoder: ENCODERS[i], value: v, duration: 0.06, page: 'eq' }))
  try {
    if (getFx('master').id !== 'none') setFxParams('master', [...m.fx], 0.06)
  } catch {
    /* no fx host */
  }
}

function memoNow(withMixer = false): S.Memo {
  const t = S.useTape.getState()
  const m: S.Memo = { speed: model().tape.speed, recLevel: t.recLevel, recPan: t.recPan }
  if (withMixer) m.mixer = mixerNow()
  return m
}

function applyMemo(m: S.Memo): void {
  setSpeed(m.speed)
  S.setRecLevel(m.recLevel)
  S.setRecPan(m.recPan)
  recording?.setLevel(m.recLevel, m.recPan)
  if (m.mixer) applyMixer(m.mixer)
}

function memoRecall(slot: 0 | 1): void {
  const h = memoHeld[slot]
  if (!h || h.turned || h.clip) return
  const [a, b] = S.useTape.getState().memo
  const other = memoHeld[slot === 0 ? 1 : 0]
  if (a && b && other) {
    applyMemo(blendMemo(a, b))
    h.recalled = true
    return
  }
  const m = slot === 0 ? a : b
  if (!m) return
  applyMemo(m)
  h.recalled = true
}

function memoRelease(slot: 0 | 1): void {
  const h = memoHeld[slot]
  memoHeld[slot] = null
  if (!h || h.clip) return
  if (h.turned) S.setMemo(slot, memoNow(h.mixer))
  else if (h.recalled) {
    const other = memoHeld[slot === 0 ? 1 : 0]
    if (other?.recalled) {
      // the other M is still held: back to just its memory
      const m = S.useTape.getState().memo[slot === 0 ? 1 : 0]
      if (m) applyMemo(m)
      other.before = h.before
    } else applyMemo(h.before)
  }
}

// ---------------------------------------------------------------- speed

export function setSpeed(v: number): void {
  const sp = Math.max(SPEED_MIN, Math.min(SPEED_MAX, v))
  M.setTapeSpeed(sp)
  P.applySpeed()
}

const speedKnob = (sp: number): number => (sp - SPEED_MIN) / (SPEED_MAX - SPEED_MIN)

// ---------------------------------------------------------------- B16: memo clipboards, loop move

/** hold 7 / 8 + lift / drop: that memo's clipboard [FW 1.2.5] (null = the main clipboard). the memo key then
 *  neither stores nor recalls its parameters (a recall already running goes back now) */
function memoClipSlot(): 0 | 1 | null {
  const slot = memoHeld[0] ? 0 : memoHeld[1] ? 1 : null
  if (slot === null) return null
  const h = memoHeld[slot]!
  if (h.recalled && !h.clip) applyMemo(h.before)
  h.clip = true
  h.recalled = false
  return slot
}

/** shift + ← / → while the loop is on: the loop moves one loop length, the head with it (og) */
function moveLoop(dir: -1 | 1): boolean {
  const { loop } = model().tape
  if (!loop.on) return false
  const next = movedLoop(loop, dir, P.tapeLength())
  if (!next) return loop.in !== null && loop.out !== null
  const by = next.in - (loop.in as number)
  patchTape({ loop: { ...loop, in: next.in, out: next.out } })
  P.applyLoop()
  const h = P.head()
  P.seekTo(Math.max(next.in, Math.min(next.out - 1e-3, h + by)))
  return true
}

// ---------------------------------------------------------------- the handlers dispatch.ts calls

/** transport keys in every mode, the tape's keys in tape mode, tricks in tape + mixer mode */
export function press(g: Press, mode: DeviceMode): boolean {
  const id = g.id
  const held = new Set(g.held)
  // B16: a transport key puts the lifted head back down first (▶ then plays from where the hand left it)
  if (headLifted() && (id === 'play' || id === 'stop' || id === 'record' || id === 'left' || id === 'right'))
    lowerHead()
  switch (id) {
    case 'play':
      if (held.has('record')) {
        // ● + ▶: record now, until ■
        if (recording) return true
        cancelCountIn()
        void beginRecord('latch')
        return true
      }
      if (S.useTape.getState().countIn) return true
      if (model().tape.armed) {
        M.setArmed(false)
        countIn()
        return true
      }
      play()
      return true
    case 'stop':
      stop()
      return true
    case 'record':
      if (recording) {
        if (recMode === 'latch') void endRecord()
        return true
      }
      // while the tape plays: punch in. stopped: the deck shows red while ● is held, keys then start the take
      if (playing()) void beginRecord('hold')
      return true
    default:
      break
  }

  const trick = mode === 'tape' || mode === 'mixer'
  switch (id) {
    case 'k1':
    case 'k2':
      if (!trick) return false
      setLoopPoint(id === 'k1' ? 'in' : 'out', P.head())
      return true
    case 'k3':
      if (!trick) return false
      toggleLoop()
      return true
    case 'k4':
      if (!trick) return false
      brake()
      return true
    case 'k5':
      if (!trick) return false
      reverse()
      return true
    case 'k6':
      if (!trick) return false
      // chop: the beat under the head repeats, locked to the tempo, while held
      act({ type: 'tape', trick: 'loop', amount: 64 })
      return true
    case 'k7':
    case 'k8':
      if (!trick) return false
      memoHeld[id === 'k7' ? 0 : 1] = {
        turned: false,
        recalled: false,
        before: memoNow(true),
        mixer: false,
        clip: false,
      }
      return true
    default:
      break
  }

  if (mode !== 'tape') return false
  const track = tapeTrack()
  switch (id) {
    case 'lift':
      if (S.lift(track, P.head(), loopRegion(), levels(), memoClipSlot())) showEdit('lift')
      return true
    case 'drop': {
      const at = P.head()
      const len = S.drop(track, at, memoClipSlot())
      if (len > 0) {
        showEdit('drop')
        // the head moves on past what was dropped (repeated drops line up) [M p.40]
        if (!playing()) P.seekTo(at + len)
      }
      return true
    }
    case 'split':
      if (S.splitAt(track, P.head())) showEdit('split')
      return true
    case 'left':
    case 'right':
      seekBar(id === 'left' ? -1 : 1)
      return true
    default:
      return false
  }
}

/** shift + a key */
export function shifted(id: ButtonId, mode: DeviceMode): boolean {
  switch (id) {
    case 'play':
      // shift + ▶: play reverse [M p.41] (this play only; trick 5 latches the direction)
      if (P.running() !== 'reverse') P.startRun('reverse', -1)
      return true
    case 'stop': {
      // shift + ■: grid resolution [M p.41]
      const g = model().tape.grid
      const i = GRIDS.indexOf(g as (typeof GRIDS)[number])
      patchTape({ grid: GRIDS[(i + 1) % GRIDS.length] })
      return true
    }
    default:
      break
  }
  if (id === 'k3' && (mode === 'tape' || mode === 'mixer')) {
    loopTake()
    return true
  }
  if (mode !== 'tape') return false
  const track = tapeTrack()
  switch (id) {
    case 'left':
    case 'right':
      if (headLifted()) lowerHead()
      // B16: while looping the loop moves by its length (og); else the previous / next grid marker
      if (!moveLoop(id === 'left' ? -1 : 1)) seekGrid(id === 'left' ? -1 : 1)
      return true
    case 'lift':
      if (S.liftAll(track, P.head(), loopRegion(), levels(), memoClipSlot())) showEdit('lift')
      return true
    case 'drop': {
      const at = P.head()
      const len = S.mergeDrop(track, at, memoClipSlot())
      if (len > 0) {
        showEdit('drop')
        if (!playing()) P.seekTo(at + len)
      }
      return true
    }
    case 'split':
      if (S.joinAt(track, P.head())) showEdit('split')
      return true
    case 't1':
    case 't2':
    case 't3':
    case 't4': {
      // shift + T: mute that track
      const t = T_INDEX[id]!
      const muted = !useDevice.getState().muted[t]
      M.setMuted(t, muted)
      act({ type: 'mute', track: t, muted })
      return true
    }
    default:
      return false
  }
}

/** tape + ← / → */
export function undoRedo(dir: 'undo' | 'redo'): void {
  if (dir === 'undo') {
    M.noteTapeUndo()
    if (S.undo()) noteUndo()
  } else {
    M.noteTapeRedo()
    S.redo()
  }
}

export function hold(g: Hold, mode: DeviceMode): void {
  if (g.ms > 1000) return
  if (
    mode === 'tape' &&
    (g.id === 'left' || g.id === 'right') &&
    !g.shift &&
    !g.held.includes('tape') &&
    !g.held.includes('stop')
  )
    wind(g.id === 'left' ? -1 : 1)
  if (mode === 'tape' && !g.shift) {
    const t = T_INDEX[g.id]
    if (t !== undefined) solo(t)
  }
  if (g.id === 'k7') memoRecall(0)
  if (g.id === 'k8') memoRecall(1)
}

export function release(g: Release): void {
  switch (g.id) {
    case 'left':
    case 'right':
      unwind()
      return
    case 'record':
      if (recMode === 'hold' && g.tap) recMode = 'latch'
      else if (recMode === 'hold' || recMode === 'keys') void endRecord()
      return
    case 'k4':
      if (S.useTape.getState().brake) unbrake()
      return
    case 'k6':
      act({ type: 'tape', trick: 'loop', amount: 0 })
      return
    case 'k7':
      memoRelease(0)
      return
    case 'k8':
      memoRelease(1)
      return
    default: {
      const t = T_INDEX[g.id]
      if (t !== undefined && S.useTape.getState().solo === t) unsolo()
    }
  }
}

/** hold ● + a key: the take starts with the key (it sounds again once the tape rolls, so the take has it) */
export function key(g: Key, retrigger: () => void): void {
  if (!g.down || recording || starting || !g.held.includes('record')) return
  void beginRecord('keys', retrigger)
}

// ---------------------------------------------------------------- solo

function solo(t: TrackIndex): void {
  S.setSolo(t)
  for (let i = 0; i < 4; i++) toSinks({ type: 'mute', track: i as TrackIndex, muted: i !== t })
}

function unsolo(): void {
  S.setSolo(null)
  const muted = model().mixer.muted
  for (let i = 0; i < 4; i++) toSinks({ type: 'mute', track: i as TrackIndex, muted: muted[i] })
}

// ---------------------------------------------------------------- encoders on the tape page

let scrubTimer: ReturnType<typeof setTimeout> | null = null
let scrubTo: number | null = null
const frac: Partial<Record<string, number>> = {}

/** whole steps out of a knob delta (fractions carry over) */
function steps(key: string, delta: number): number {
  const v = (frac[key] ?? 0) + delta * KNOB_STEPS
  const n = Math.trunc(v)
  frac[key] = v - n
  return n
}

function scrub(by: number): void {
  if (!playing()) {
    P.seekTo(P.head() + by)
    return
  }
  // playing: one jump per moment (each jump re-syncs every sink)
  scrubTo = (scrubTo ?? P.head()) + by
  if (scrubTimer) return
  scrubTimer = setTimeout(() => {
    scrubTimer = null
    if (scrubTo !== null) P.seekTo(scrubTo)
    scrubTo = null
  }, 70)
}

function knob(color: EncoderColor, value: number, dragging: boolean, shift: boolean): void {
  applyDeviceAction({
    type: 'encoder',
    encoder: color,
    value: Math.max(0, Math.min(1, value)),
    duration: dragging ? 0.03 : 0.12,
    shift: shift || undefined,
  })
}

/** B16: every turn (dispatch.ts, before the pages take it): a held memo key memorizes what is turned, in tape mode
 *  the tape encoders, in mixer mode the mixer's pages (og: press mixer, T1–T4, hold M1, turn encoders) */
export function noteTurn(g: Turn, mode: DeviceMode): void {
  for (const slot of [0, 1] as const) {
    const h = memoHeld[slot]
    if (!h || h.clip || !g.held.includes(slot === 0 ? 'k7' : 'k8')) continue
    h.turned = true
    if (mode === 'mixer') h.mixer = true
  }
}

/** B16: a tap on an encoder of the tape page: blue lifts / lowers the tape head [FW 1.2.5] */
export function encoderTap(g: Tap): boolean {
  if (g.color !== 'blue' || g.shift) return false
  if (headLifted()) {
    if (lowerHead()) devicePlay()
  } else liftHead()
  return true
}

/** B16: the head down without playing on (power off, a tape switch) */
export function dropHead(): void {
  if (headLifted()) lowerHead()
}

export function turn(g: Turn): boolean {
  if (g.held.includes('k7') && memoHeld[0]) memoHeld[0].turned = true
  if (g.held.includes('k8') && memoHeld[1]) memoHeld[1].turned = true
  const tape = model().tape
  switch (g.color) {
    case 'blue': {
      if (headLifted() && !g.shift) {
        // B16: the lifted head: the tape moves by hand, heard as a scrub
        scrubBy(g.delta * HAND_STEPS)
        knob('blue', g.value, g.dragging, false)
        return true
      }
      const n = steps(g.shift ? 'slide' : 'scrub', g.delta)
      knob('blue', g.value, g.dragging, g.shift)
      if (!n) return true
      if (g.shift) S.slideAt(tapeTrack(), P.head(), n)
      else scrub(n)
      return true
    }
    case 'green': {
      const n = steps(g.shift ? 'in' : 'out', g.delta)
      knob('green', g.value, g.dragging, g.shift)
      if (!n) return true
      const h = P.head()
      const which = g.shift ? 'in' : 'out'
      const cur = tape.loop[which] ?? (which === 'in' ? Math.floor(h / BAR) * BAR : Math.floor(h / BAR) * BAR + BAR)
      let next = Math.max(0, cur + n)
      if (which === 'out' && tape.loop.in !== null) next = Math.max(tape.loop.in + 1, next)
      if (which === 'in' && tape.loop.out !== null) next = Math.min(tape.loop.out - 1, next)
      setLoopPoint(which, next)
      return true
    }
    case 'white': {
      let sp = tape.speed
      if (g.shift) {
        const n = steps('semi', g.delta / 2)
        if (n) sp = Math.pow(2, Math.round(12 * Math.log2(sp) + n) / 12)
      } else sp = sp + g.delta * (SPEED_MAX - SPEED_MIN)
      setSpeed(sp)
      knob('white', speedKnob(model().tape.speed), g.dragging, g.shift)
      return true
    }
    case 'orange': {
      const t = S.useTape.getState()
      if (g.shift) S.setRecPan(t.recPan + g.delta * 2)
      else S.setRecLevel(t.recLevel + g.delta)
      const t2 = S.useTape.getState()
      recording?.setLevel(t2.recLevel, t2.recPan)
      knob('orange', g.shift ? (t2.recPan + 1) / 2 : t2.recLevel, g.dragging, g.shift)
      return true
    }
    default:
      return false
  }
}

// ---------------------------------------------------------------- wiring

let wired = false

export function wireTape(): void {
  if (wired) return
  wired = true
  P.wireTapePlayer()
  wireSave() // B16: the tape, its clipboard, the mixer and the 8 tapes survive a reload / power cycle
  // B16: leaving the tape screen puts a lifted head back down (a tape that was playing plays on)
  useDevice.subscribe((s, prev) => {
    if (s.view !== prev.view && s.view !== 'tape' && headLifted() && lowerHead()) devicePlay()
  })
  // someone else stopped the tape (the page, a show): a recording in progress ends there
  bus.on('transport:state', ({ playing: on }) => {
    if (!on && recording && !starting) void endRecord()
  })
  // a new song on the tape: loop points and speed start over
  S.useTape.subscribe((s, prev) => {
    if (s.songId !== prev.songId) {
      patchTape({ loop: { in: null, out: null, on: false }, speed: 1, reverse: false })
      P.applyLoop()
    }
  })
}

/** for tests and the screen: is a recording running */
export function isRecording(): boolean {
  return !!recording
}
