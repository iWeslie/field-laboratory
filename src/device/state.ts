// the virtual op–1 field's visual state, fed by the bus.
// applyDeviceAction is the single entry point (performance cues, midi input, clicks on the virtual device).
// the pure part lives in reduceDevice; key holds, button flashes and timed screen returns wrap around it.
import { create } from 'zustand'
import type {
  ButtonId,
  DeviceAction,
  DeviceMode,
  DeviceVisualState,
  DrumVoice,
  EncoderColor,
  ScreenView,
  Song,
  TapeTrick,
} from '../core/types'
import { bus, type BusEvents } from '../core/bus'
import { transport } from '../audio/transport'
import { KEY_BASE_NOTE, keyIndexForNote } from '../midi/op1map'
import { useApp } from '../state/store'
import {
  DEFAULT_SWEEP,
  forgetPages,
  initialAnim,
  kickLevel,
  live,
  movePage,
  noteStep,
  noteTransport,
  resetLive,
  setEngineOverride,
  setFxOverride,
  startSweep,
  useDeviceAnim,
  type DeviceAnimState,
  type MasterPage,
  type ScreenPage,
  type TrackIndex,
} from './anim'
import { ENCODERS } from '../core/types'

export {
  useDeviceAnim,
  encoderValueAt,
  interpolatedStep,
  syntheticLevel,
  trackSynthetic,
  pageValueAt,
  pageTouched,
  pageRecency,
  pageMoved,
  DEFAULT_SWEEP,
  type DeviceAnimState,
  type MasterPage,
  type ScreenPage,
} from './anim'

export const INITIAL_DEVICE: DeviceVisualState = {
  mode: 'tape',
  track: 0,
  view: 'idle',
  encoders: { blue: 0.5, green: 0.5, white: 0.5, orange: 0.5 },
  buttons: {},
  keys: {},
  playing: false,
  recording: false,
  tapePosition: 0,
  bpm: 120,
  engineName: '',
  fxName: '',
  lastNarration: '',
  // mixer fader levels (volume actions / song track volumes); live meters come from the audio engine
  levels: [0.8, 0.8, 0.8, 0.8],
  focus: 0,
  muted: [false, false, false, false],
}

function freshInitial(): DeviceVisualState {
  return {
    ...INITIAL_DEVICE,
    encoders: { ...INITIAL_DEVICE.encoders },
    buttons: {},
    keys: {},
    levels: [...INITIAL_DEVICE.levels] as DeviceVisualState['levels'],
    muted: [...INITIAL_DEVICE.muted] as DeviceVisualState['muted'],
  }
}

export const useDevice = create<DeviceVisualState>(() => freshInitial())

// ---------------------------------------------------------------- helpers

const KEY_COUNT = 24
const T_BUTTONS: ButtonId[] = ['t1', 't2', 't3', 't4']
/** T1–T4 in synth / drum mode: engine, envelope, fx, lfo */
const SOUND_PAGES: ScreenView[] = ['synth', 'envelope', 'fx', 'lfo']
/** T1–T4 in mixer mode: mixer, eq, master fx, master out. the last three are all the 'master' view
 *  (so the midi / audio sinks land untargeted twists on the master page); anim.masterPage tells them apart */
const MIXER_PAGES: ScreenView[] = ['mixer', 'master', 'master', 'master']
const MASTER_PAGES: (MasterPage | null)[] = [null, 'eq', 'fx', 'out']
const TRICK_BUTTON: Partial<Record<TapeTrick, ButtonId>> = {
  lift: 'lift',
  drop: 'drop',
  split: 'split',
  loop: 'k3',
  tapeStop: 'k4',
  reverse: 'k5',
}
/** how long a tape trick keeps the tape screen up before returning to the previous view */
const TAPE_PEEK_MS = 1600
/** how long an implied button press stays down */
const FLASH_MS = 150

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
const isTrack = (t: unknown): t is TrackIndex => t === 0 || t === 1 || t === 2 || t === 3

/** the song the transport is playing (null when the transport is missing or empty) */
export function transportSong(): Song | null {
  try {
    return transport?.song ?? null
  } catch {
    return null
  }
}

/** the song the device should depict: the transport's, else the library's current one */
export function deviceSong(): Song | null {
  const t = transportSong()
  if (t) return t
  try {
    const app = useApp.getState()
    return app.songs.find((x) => x.id === app.currentSongId) ?? null
  } catch {
    return null
  }
}

/** song length in steps (≥ 1) */
export function songSteps(song: Song | null): number {
  return song && Number.isFinite(song.bars) && song.bars > 0 ? song.bars * 16 : 0
}

/**
 * key index 0..23 a note lights up. drums: op–1 drum note − 53 (24 slots).
 * melodic: midi/op1map's mapping at octave 0, folded by octaves into the visible two octaves.
 */
export function keyIndexFor(track: number, pitch: number, drum?: DrumVoice): number | null {
  if (!Number.isFinite(pitch)) return null
  const p = Math.round(pitch)
  if (track === 0 || drum !== undefined) return (((p - KEY_BASE_NOTE) % KEY_COUNT) + KEY_COUNT) % KEY_COUNT
  let idx: number | null = null
  try {
    idx = keyIndexForNote(p, 0)
  } catch {
    idx = null
  }
  if (idx !== null && Number.isInteger(idx) && idx >= 0 && idx < KEY_COUNT) return idx
  let i = p - KEY_BASE_NOTE
  while (i < 0) i += 12
  while (i >= KEY_COUNT) i -= 12
  return i
}

/** which T key reads as "current" for a state: tape track, sound page or mixer page */
export function activeTrackKey(s: Pick<DeviceVisualState, 'mode' | 'view' | 'track'>): number {
  if (s.mode === 'tape') return s.track
  if (s.mode === 'mixer') {
    if (s.view === 'mixer') return 0
    if (s.view === 'master') {
      const p = useDeviceAnim.getState().masterPage
      return p === 'eq' ? 1 : p === 'fx' ? 2 : 3
    }
    if (s.view === 'fx') return 2
    return -1
  }
  if (s.view === 'synth' || s.view === 'drum') return 0
  const i = SOUND_PAGES.indexOf(s.view)
  return i
}

function modeForTrack(t: TrackIndex): DeviceMode {
  return t === 0 ? 'drum' : 'synth'
}

/** the parameter page an untargeted encoder twist lands on, from what the screen shows */
export function screenPageFor(view: ScreenView, mode: DeviceMode, masterPage: MasterPage): ScreenPage {
  switch (view) {
    case 'envelope':
      return 'envelope'
    case 'fx':
      return mode === 'mixer' ? 'masterFx' : 'fx'
    case 'lfo':
      return 'lfo'
    case 'master':
      return masterPage === 'eq' ? 'eq' : masterPage === 'out' ? 'out' : 'masterFx'
    case 'mixer':
      return 'mixer'
    case 'tape':
      return 'tape'
    case 'tempo':
      return 'tempo'
    case 'sequencer':
      return 'seq'
    default:
      return 'engine'
  }
}

/** pages that belong to the focused instrument (they forget their knobs when the instrument changes) */
const SOUND_SCREEN_PAGES: ScreenPage[] = ['engine', 'envelope', 'fx', 'lfo', 'seq']

function trackEngine(song: Song | null, t: TrackIndex): string | null {
  const override = useDeviceAnim.getState().engines[t]
  if (override) return override
  return song?.tracks?.[t]?.engine ?? null
}

function trackFx(song: Song | null, t: TrackIndex): string | null {
  const override = useDeviceAnim.getState().fxs[t]
  if (override) return override
  return song?.tracks?.[t]?.fx ?? null
}

// ---------------------------------------------------------------- pure reducer

/**
 * the state change one action causes (null = nothing to change).
 * engine/fx names on focus come from `song` + cue overrides; everything else is self-contained.
 */
export function reduceDevice(
  s: DeviceVisualState,
  a: DeviceAction,
  song: Song | null = null,
): Partial<DeviceVisualState> | null {
  switch (a.type) {
    case 'mode':
      return { mode: a.mode, view: a.mode }

    case 'track': {
      if (!isTrack(a.track)) return null
      if (s.mode === 'tape') return { track: a.track, view: 'tape' }
      if (s.mode === 'mixer') return { view: MIXER_PAGES[a.track] }
      return { view: a.track === 0 ? s.mode : SOUND_PAGES[a.track] }
    }

    case 'focus': {
      if (!isTrack(a.track)) return null
      const mode = modeForTrack(a.track)
      const patch: Partial<DeviceVisualState> = { focus: a.track, track: a.track, mode, view: mode }
      const engine = trackEngine(song, a.track)
      const fx = trackFx(song, a.track)
      if (engine) patch.engineName = engine
      if (fx) patch.fxName = fx
      return patch
    }

    case 'button': {
      const held = !!s.buttons[a.button]
      if (a.down === held) return null
      const buttons = { ...s.buttons }
      if (a.down) buttons[a.button] = true
      else delete buttons[a.button]
      return { buttons }
    }

    case 'encoder': {
      if (!(a.encoder in s.encoders)) return null
      return { encoders: { ...s.encoders, [a.encoder]: clamp01(a.value) } }
    }

    case 'noteOn': {
      const idx = keyIndexFor(a.track, a.pitch, a.drum)
      if (idx === null) return null
      const keys = { ...s.keys }
      if (a.velocity > 0) keys[idx] = Math.min(127, Math.max(1, Math.round(a.velocity)))
      else delete keys[idx]
      return { keys }
    }

    case 'noteOff': {
      const idx = keyIndexFor(a.track, a.pitch, a.drum)
      if (idx === null || s.keys[idx] === undefined) return null
      const keys = { ...s.keys }
      delete keys[idx]
      return { keys }
    }

    case 'transport':
      if (a.state === 'play') return { playing: true }
      if (a.state === 'record') return { playing: true, recording: true }
      return { playing: false, recording: false }

    case 'tape':
      return s.view === 'tape' ? null : { view: 'tape' }

    case 'screen':
      return s.view === a.view ? null : { view: a.view }

    case 'engine':
      return a.track === s.focus || a.track === s.track ? { engineName: a.engine } : null

    case 'fx':
      return a.track === s.focus || a.track === s.track ? { fxName: a.fx } : null

    case 'volume': {
      if (!isTrack(a.track)) return null
      const levels = [...s.levels] as DeviceVisualState['levels']
      levels[a.track] = clamp01(a.value)
      return { levels }
    }

    case 'mute': {
      if (!isTrack(a.track)) return null
      const muted = [...s.muted] as DeviceVisualState['muted']
      muted[a.track] = !!a.muted
      return { muted }
    }

    case 'pan':
      return null

    case 'narrate':
      return { lastNarration: String(a.text ?? '') }

    case 'master':
    case 'masterFx':
      return s.view === 'master' ? null : { view: 'master' }

    case 'jump': {
      if (a.to === 'start') return { tapePosition: 0 }
      if (a.to === 'end') return { tapePosition: 1 }
      const len = songSteps(song)
      if (!len || a.step === undefined || !Number.isFinite(a.step)) return null
      return { tapePosition: clamp01(a.step / len) }
    }

    default:
      return null
  }
}

// ---------------------------------------------------------------- held keys (reference counted)

type NoteSource = 'act' | 'bus'

/** note id → the key it lights + how many times it is currently held */
const held = new Map<string, { index: number; count: number }>()
/** key index → number of notes holding it */
const keyCount = new Map<number, number>()

function noteId(src: NoteSource, track: number, pitch: number, drum?: DrumVoice): string {
  return `${src}:${track}:${drum ?? ''}:${Math.round(pitch)}`
}

function setKey(index: number, velocity: number | null): void {
  const s = useDevice.getState()
  if (velocity === null) {
    if (s.keys[index] === undefined) return
    const keys = { ...s.keys }
    delete keys[index]
    useDevice.setState({ keys })
    return
  }
  const v = Math.min(127, Math.max(1, Math.round(velocity)))
  if (s.keys[index] === v) return
  useDevice.setState({ keys: { ...s.keys, [index]: v } })
}

function press(id: string, index: number, velocity: number): void {
  const h = held.get(id)
  if (h && h.index === index) h.count++
  else held.set(id, { index, count: 1 })
  keyCount.set(index, (keyCount.get(index) ?? 0) + 1)
  setKey(index, velocity)
}

function release(id: string): void {
  const h = held.get(id)
  if (!h) return
  h.count--
  if (h.count <= 0) held.delete(id)
  const c = (keyCount.get(h.index) ?? 1) - 1
  if (c <= 0) {
    keyCount.delete(h.index)
    setKey(h.index, null)
  } else {
    keyCount.set(h.index, c)
  }
}

/** fully release every held note whose id matches */
function releaseWhere(match: (id: string) => boolean): void {
  for (const [id, h] of [...held]) {
    if (!match(id)) continue
    for (let i = h.count; i > 0; i--) release(id)
  }
}

function releaseAllKeys(): void {
  held.clear()
  keyCount.clear()
  if (Object.keys(useDevice.getState().keys).length) useDevice.setState({ keys: {} })
}

// ---------------------------------------------------------------- implied button presses

/** buttons pressed by a flash (not by an explicit button action) → release timer */
const flashes = new Map<ButtonId, number>()

function flashTargets(a: DeviceAction): ButtonId[] {
  switch (a.type) {
    case 'mode':
      return [a.mode]
    case 'track':
      return isTrack(a.track) ? [T_BUTTONS[a.track]] : []
    case 'focus':
      return isTrack(a.track) ? [modeForTrack(a.track)] : []
    case 'transport':
      return [a.state]
    case 'tape': {
      const b = TRICK_BUTTON[a.trick]
      return b ? [b] : []
    }
    case 'screen':
      return a.view === 'tempo' ? ['metronome'] : a.view === 'sequencer' ? ['sequencer'] : []
    case 'jump':
      return a.to === 'start' ? ['stop', 'left'] : a.to === 'end' ? ['stop', 'right'] : []
    default:
      return []
  }
}

function setButton(id: ButtonId, down: boolean): void {
  const patch = reduceDevice(useDevice.getState(), { type: 'button', button: id, down })
  if (patch) useDevice.setState(patch)
}

/** briefly press a button the action implies, unless someone is already holding it */
function flash(id: ButtonId): void {
  const existing = flashes.get(id)
  if (existing === undefined && useDevice.getState().buttons[id]) return
  if (existing !== undefined) clearTimeout(existing)
  setButton(id, true)
  const timer = setTimeout(() => {
    if (flashes.get(id) !== timer) return
    flashes.delete(id)
    setButton(id, false)
  }, FLASH_MS)
  flashes.set(id, timer)
}

function cancelFlash(id: ButtonId): void {
  const t = flashes.get(id)
  if (t === undefined) return
  window.clearTimeout(t)
  flashes.delete(id)
}

function clearFlashes(): void {
  for (const t of flashes.values()) window.clearTimeout(t)
  flashes.clear()
}

// ---------------------------------------------------------------- screen peeks
// a tape trick flips to the tape screen, a master cue to the master screen, for a moment; then the screen
// returns to where the performer was (unless the mode owns that screen, or someone navigated meanwhile)

/** how long a master-section cue keeps its screen up outside mixer mode */
const MASTER_PEEK_MS = 2400

let peekTimer = 0
let peekBack: ScreenView | null = null
let peekShown: ScreenView | null = null

function modeOwns(mode: DeviceMode, view: ScreenView): boolean {
  return (mode === 'tape' && view === 'tape') || (mode === 'mixer' && view === 'master')
}

function cancelPeek(): void {
  window.clearTimeout(peekTimer)
  peekBack = null
  peekShown = null
}

function peekView(s: DeviceVisualState, show: ScreenView, ms: number): void {
  if (modeOwns(s.mode, show)) {
    cancelPeek()
    return
  }
  // already peeking: keep the original view to come back to
  if (peekShown === null || s.view !== peekShown) peekBack = s.view !== show ? s.view : null
  peekShown = show
  window.clearTimeout(peekTimer)
  peekTimer = window.setTimeout(() => {
    const now = useDevice.getState()
    if (peekShown && now.view === peekShown && peekBack && !modeOwns(now.mode, peekShown))
      useDevice.setState({ view: peekBack })
    peekBack = null
    peekShown = null
  }, ms)
}

function setMasterPage(p: MasterPage): void {
  if (useDeviceAnim.getState().masterPage !== p) useDeviceAnim.setState({ masterPage: p })
}

const MASTER_ENC: Record<string, EncoderColor> = {
  fx1: 'blue',
  fx2: 'green',
  fx3: 'white',
  fx4: 'orange',
  eqLow: 'blue',
  eqMid: 'green',
  eqHigh: 'white',
}

// ---------------------------------------------------------------- public api

/** reduce one action into the device store (also used for local clicks on the virtual device) */
export function applyDeviceAction(action: DeviceAction): void {
  if (!action || typeof action !== 'object' || typeof action.type !== 'string') return
  const before = useDevice.getState()
  const anim = useDeviceAnim.getState()

  switch (action.type) {
    case 'noteOn': {
      if (!isTrack(action.track)) return
      const id = noteId('act', action.track, action.pitch, action.drum)
      if (!(action.velocity > 0)) {
        release(id)
        return
      }
      const idx = keyIndexFor(action.track, action.pitch, action.drum)
      if (idx === null) return
      if (anim.keyTrack !== action.track) useDeviceAnim.setState({ keyTrack: action.track })
      kickLevel(action.track, action.velocity)
      press(id, idx, action.velocity)
      return
    }
    case 'noteOff':
      if (isTrack(action.track)) release(noteId('act', action.track, action.pitch, action.drum))
      return
    case 'button':
      cancelFlash(action.button)
      break
    case 'encoder': {
      const dur =
        action.duration !== undefined && Number.isFinite(action.duration) ? Math.max(0, action.duration) : DEFAULT_SWEEP
      const page: ScreenPage = action.page ?? screenPageFor(before.view, before.mode, anim.masterPage)
      startSweep(action.encoder, action.value, dur, undefined, page)
      if (anim.sweep[action.encoder] !== dur)
        useDeviceAnim.setState({ sweep: { ...anim.sweep, [action.encoder]: dur } })
      // a twist on a master page shows that page (the macros ride master fx / eq from any screen)
      if (action.page === 'masterFx' || action.page === 'eq') {
        setMasterPage(action.page === 'eq' ? 'eq' : 'fx')
        peekView(before, 'master', MASTER_PEEK_MS)
        if (before.view !== 'master') useDevice.setState({ view: 'master' })
      }
      break
    }
    case 'pan': {
      if (!isTrack(action.track)) return
      const pan = [...anim.pan] as typeof anim.pan
      pan[action.track] = Number.isFinite(action.value) ? Math.min(1, Math.max(-1, action.value)) : 0
      useDeviceAnim.setState({ pan })
      return
    }
    case 'master': {
      if (!(action.param in anim.master)) return
      const v = clamp01(action.value)
      // restore cues that change nothing must not yank the screen
      if (Math.abs(anim.master[action.param] - v) < 0.002) return
      useDeviceAnim.setState({ master: { ...anim.master, [action.param]: v } })
      const isEq = action.param.startsWith('eq')
      movePage(isEq ? 'eq' : 'masterFx', MASTER_ENC[action.param] ?? 'blue', v, 0.1)
      setMasterPage(isEq ? 'eq' : 'fx')
      peekView(before, 'master', MASTER_PEEK_MS)
      break
    }
    case 'masterFx':
      if (anim.masterFx !== action.fx) useDeviceAnim.setState({ masterFx: action.fx })
      setMasterPage('fx')
      peekView(before, 'master', MASTER_PEEK_MS)
      break
    case 'volume':
      if (isTrack(action.track)) movePage('mixer', ENCODERS[action.track], clamp01(action.value), 0.1)
      break
    case 'engine':
      if (isTrack(action.track)) setEngineOverride(action.track, action.engine)
      break
    case 'fx':
      if (isTrack(action.track)) setFxOverride(action.track, action.fx)
      break
    case 'tape':
      useDeviceAnim.setState({ trick: { trick: action.trick, amount: action.amount ?? 1, at: performance.now() } })
      peekView(before, 'tape', TAPE_PEEK_MS)
      break
    case 'focus':
      // the device's one instrument moved: notes of the old focus are no longer shown
      if (isTrack(action.track)) releaseWhere((id) => id.startsWith('bus:') && !id.startsWith(`bus:${action.track}:`))
      if (isTrack(action.track) && action.track !== before.focus) forgetPages(SOUND_SCREEN_PAGES)
      cancelPeek()
      break
    case 'track': {
      const mp = before.mode === 'mixer' && isTrack(action.track) ? MASTER_PAGES[action.track] : null
      if (mp) setMasterPage(mp)
      cancelPeek()
      break
    }
    case 'mode':
    case 'screen':
      cancelPeek()
      break
    default:
      break
  }

  const patch = reduceDevice(useDevice.getState(), action, transportSong() ?? deviceSong())
  if (patch) useDevice.setState(patch)
  for (const id of flashTargets(action)) flash(id)
}

export function resetDevice(): void {
  clearFlashes()
  cancelPeek()
  held.clear()
  keyCount.clear()
  const fresh = freshInitial()
  useDevice.setState(fresh, true)
  useDeviceAnim.setState(initialAnim(), true)
  resetLive(fresh.encoders)
  lastSongId = null
}

// ---------------------------------------------------------------- bus bridge

let bridgeOff: (() => void) | null = null
let lastSongId: string | null = null

function onBusNote(n: BusEvents['note']): void {
  if (!n || !isTrack(n.track)) return
  const id = noteId('bus', n.track, n.pitch, n.drum)
  if (!n.on) {
    release(id)
    return
  }
  kickLevel(n.track, n.velocity)
  // the device is monotimbral: the keys show what the focused instrument plays
  if (n.track !== useDevice.getState().focus) return
  const idx = keyIndexFor(n.track, n.pitch, n.drum)
  if (idx === null) return
  if (useDeviceAnim.getState().keyTrack !== n.track) useDeviceAnim.setState({ keyTrack: n.track })
  press(id, idx, n.velocity)
}

function onTransportState({ playing, step }: BusEvents['transport:state']): void {
  noteTransport(playing, step)
  const s = useDevice.getState()
  if (!playing) {
    // nothing sounds after a stop: drop every held key (late note-offs are harmless)
    releaseAllKeys()
    if (s.playing || s.recording) useDevice.setState({ playing: false, recording: false })
    return
  }
  const patch: Partial<DeviceVisualState> = { playing: true }
  const song = transportSong()
  if (song) {
    if (song.id !== lastSongId) {
      lastSongId = song.id
      forgetPages(['engine', 'envelope', 'fx', 'lfo', 'masterFx', 'eq', 'seq', 'mixer'])
      const fresh = initialAnim()
      useDeviceAnim.setState({
        engines: fresh.engines,
        fxs: fresh.fxs,
        masterFx: null,
        pan: song.tracks.map((t) => (Number.isFinite(t.pan) ? t.pan : 0)) as [number, number, number, number],
      })
    }
    if (Number.isFinite(song.bpm) && song.bpm > 0) patch.bpm = song.bpm
    const len = songSteps(song)
    if (len && Number.isFinite(step)) patch.tapePosition = clamp01(step / len)
    const engine = trackEngine(song, s.focus)
    const fx = trackFx(song, s.focus)
    if (engine) patch.engineName = engine
    if (fx) patch.fxName = fx
    if (Array.isArray(song.tracks) && song.tracks.length === 4) {
      patch.levels = song.tracks.map((t) => clamp01(t.volume ?? 0.8)) as DeviceVisualState['levels']
      patch.muted = song.tracks.map((t) => !!t.muted) as DeviceVisualState['muted']
    }
  }
  if (s.view === 'idle' || s.view === 'boot') patch.view = s.mode
  useDevice.setState(patch)
}

function onTransportStep({ step }: BusEvents['transport:step']): void {
  if (!Number.isFinite(step)) return
  noteStep(step)
  const s = useDevice.getState()
  const patch: Partial<DeviceVisualState> = {}
  const len = songSteps(transportSong())
  if (len) {
    const pos = clamp01(step / len)
    if (Math.abs(pos - s.tapePosition) > 1e-5) patch.tapePosition = pos
  }
  // a step while we think we're stopped: the start event was missed
  if (!s.playing) {
    let playing = false
    try {
      playing = !!transport?.playing
    } catch {
      playing = false
    }
    if (playing) {
      patch.playing = true
      live.playing = true
    }
  }
  if (Object.keys(patch).length) useDevice.setState(patch)
}

/** subscribe bus -> device store. returns unsubscribe. called once from boot(). */
export function startDeviceBridge(): () => void {
  if (bridgeOff) return bridgeOff
  const offs = [
    bus.on('device:action', applyDeviceAction),
    bus.on('device:input', applyDeviceAction),
    bus.on('note', onBusNote),
    bus.on('transport:state', onTransportState),
    bus.on('transport:step', onTransportStep),
  ]
  const off = (): void => {
    for (const f of offs) f()
    releaseWhere((id) => id.startsWith('bus:'))
    if (bridgeOff === off) bridgeOff = null
  }
  bridgeOff = off
  return off
}
