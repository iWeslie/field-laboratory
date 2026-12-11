// the device's preset → the live sound (parity B5/B6): a slot's preset reaches the preview track that plays the
// mode's sound (engine + effect through the same cues the show sends, the engine knobs / envelope / play mode as
// the track's sound), and the screen's pages show the preset's knobs. loading, saving, reverting, randomizing,
// the T3 / T4 module toggles and the shifted page layers all go through here.
import type { DeviceAction, DrumEngineId, FxId, SynthEngineId, TrackKind } from '../../core/types'
import { ENCODERS } from '../../core/types'
import { audio } from '../../audio/engine'
import { getFx, setFxBypass, setFxParams } from '../../audio/fxapi'
import type { Quad, SoundSpec } from '../../audio/sound'
import { defaultFxParams } from '../../fx/registry'
import { midi } from '../../midi/midi'
import { DEVICE_CC } from '../../midi/op1map'
import { useApp } from '../../state/store'
import { movePage } from '../anim'
import { noteLocalSwap } from '../screens/moments'
import * as M from '../model'
import { deviceSong, useDevice, useDeviceAnim } from '../state'
import { randomized, specOf } from './pure'
import { kitPages, pushKit } from '../drum/audio'
import { addSnapshot, markSaved, markSavedOnce, savedPreset } from './store'

type TrackIndex = M.TrackIndex
type SoundMode = M.SoundMode

/** what the dispatcher lends us (bound once in wireDevice; keeps this module free of an import cycle) */
export interface Host {
  act(a: DeviceAction): void
  toSinks(a: DeviceAction): void
}

let host: Host = { act: () => {}, toSinks: () => {} }

export function bindHost(h: Host): void {
  host = h
}

export function slots(): readonly number[] {
  try {
    return useApp.getState().settings.slots
  } catch {
    return [8, 0, 1, 2]
  }
}

const DEFAULT_KINDS: TrackKind[] = ['drums', 'bass', 'chords', 'lead']

export function trackKind(t: TrackIndex): TrackKind {
  return deviceSong()?.tracks?.[t]?.kind ?? DEFAULT_KINDS[t]
}

/** the track that plays a mode's sound */
export function liveTrack(mode: SoundMode): TrackIndex {
  return M.instrumentTrack(mode, slots())
}

/** the sound mode a track plays now (null when the track carries neither mode's sound) */
export function modeOfTrack(t: TrackIndex): SoundMode | null {
  if (liveTrack('synth') === t && trackKind(t) !== 'drums') return 'synth'
  if (liveTrack('drum') === t) return 'drum'
  return null
}

const specs = new WeakMap<M.SoundPreset, SoundSpec>()

function specFor(p: M.SoundPreset, t: TrackIndex): SoundSpec {
  let s = specs.get(p)
  if (!s) {
    s = specOf(p, deviceSong()?.tracks?.[t]?.engine)
    specs.set(p, s)
  }
  return s
}

/** the preset's sound on its track (the preview): a synth preset's engine sound, a drum preset's kit (B10) */
function pushAudio(mode: SoundMode, t: TrackIndex, p: M.SoundPreset): void {
  if (mode === 'drum') return pushKit(t, p)
  if (trackKind(t) === 'drums') return
  const spec = specFor(p, t)
  if (audio.soundOf(t) !== spec) audio.setSound(t, spec)
}

/** before a key plays on track t: its preset's sound is the one the preview uses (a song load resets it) */
export function ensureSound(t: TrackIndex): void {
  const mode = modeOfTrack(t)
  if (mode) pushAudio(mode, t, M.currentPreset(mode))
}

/** the shown pages follow the preset (engine knobs, envelope); a while ago, so nothing lights up */
function pushPages(p: M.SoundPreset): void {
  const at = (typeof performance !== 'undefined' ? performance.now() : 0) - 5000
  ENCODERS.forEach((c, i) => {
    movePage('engine', c, p.params.engine[i], 0, at)
    movePage('envelope', c, p.params.envelope[i], 0, at)
  })
}

/** the mode's current preset becomes the live sound: engine, effect (+ on / off), knobs, screen */
export function syncSound(mode: SoundMode): void {
  const t = liveTrack(mode)
  const p = M.currentPreset(mode)
  if (p.engine) {
    const shown = useDeviceAnim.getState().engines[t] ?? deviceSong()?.tracks?.[t]?.engine ?? null
    if (shown !== p.engine) noteLocalSwap()
    if (shown !== p.engine) host.act({ type: 'engine', track: t, engine: p.engine as SynthEngineId | DrumEngineId })
  }
  if (p.fx) {
    const slot = getFx(t)
    if (slot.id !== p.fx) {
      noteLocalSwap()
      host.act({ type: 'fx', track: t, fx: p.fx })
      if (p.fx !== 'none') setFxParams(t, [...p.params.fx] as Quad, 0.01)
    }
    if (slot.bypass !== !p.fxOn) setFxBypass(t, !p.fxOn)
  }
  pushAudio(mode, t, p)
  if (useDevice.getState().focus === t) {
    pushPages(p)
    if (mode === 'drum') kitPages(p) // B10: the engine page shows the selected key
  }
}

/** a remote-control cc to a connected field (randomize / reset patch) */
function sendDeviceCc(controller: number): void {
  try {
    const st = useApp.getState()
    if (!midi.connected || !st.settings.sendCC) return
    midi.cc(st.settings.deviceChannel, controller, 127)
  } catch {
    /* no midi */
  }
}

/** load a preset into a slot (browser, snapshot); it becomes the saved version */
export function loadPreset(mode: SoundMode, slot: number, preset: M.SoundPreset): void {
  const fx = preset.fx
  const full: M.SoundPreset =
    fx && fx !== 'none' && !preset.params.fx.some((v) => v !== 0.5)
      ? { ...preset, params: { ...preset.params, fx: [...defaultFxParams(fx)] as Quad } }
      : preset
  M.setPreset(mode, slot, full)
  markSaved(mode, slot, full)
  if (M.useDeviceModel.getState()[mode].slot === slot) syncSound(mode)
}

/** hold 1–8 for 2 s: a snapshot of that slot's sound in the snapshot folder [M p.10] */
export function saveSnapshot(mode: SoundMode, slot: number): void {
  const p = M.useDeviceModel.getState()[mode].presets[slot]
  if (!p) return
  const snap = addSnapshot(mode, p, slot + 1)
  markSaved(mode, slot, { ...p, name: snap.name })
}

/** shift + synth / drum: back to the saved preset, edits gone [M p.41] */
export function revert(mode: SoundMode): void {
  const slot = M.useDeviceModel.getState()[mode].slot
  const saved = savedPreset(mode, slot)
  if (saved) {
    M.setPreset(mode, slot, saved)
    syncSound(mode)
  }
  sendDeviceCc(DEVICE_CC.reset)
}

/** shift + drop: randomize the loaded preset [M p.9, FW 1.6.0] */
export function randomize(mode: SoundMode): void {
  const slot = M.useDeviceModel.getState()[mode].slot
  const p = M.currentPreset(mode)
  markSavedOnce(mode, slot, p)
  M.setPreset(mode, slot, randomized(p))
  syncSound(mode)
  const t = liveTrack(mode)
  const fx = getFx(t)
  if (fx.id !== 'none') setFxParams(t, [...M.currentPreset(mode).params.fx] as Quad, 0.05)
  sendDeviceCc(DEVICE_CC.randomize)
}

/** the slot's version before its first edit (what revert returns to) */
export function beforeEdit(mode: SoundMode): void {
  const slot = M.useDeviceModel.getState()[mode].slot
  markSavedOnce(mode, slot, M.currentPreset(mode))
}

/** an engine / envelope knob turned on the device: the preset and the sound follow */
export function soundParam(mode: SoundMode, page: M.SoundPage, i: number, value: number, t: TrackIndex): void {
  beforeEdit(mode)
  M.setSoundParam(mode, page, i, value)
  if (page === 'engine' || page === 'envelope') pushAudio(mode, t, M.currentPreset(mode))
}

/** a patch of the current preset (play mode page, shifted layers, module toggles), heard at once */
export function editPreset(mode: SoundMode, f: (p: M.SoundPreset) => Partial<M.SoundPreset>): M.SoundPreset {
  beforeEdit(mode)
  const slot = M.useDeviceModel.getState()[mode].slot
  M.updatePreset(mode, slot, f)
  const p = M.currentPreset(mode)
  pushAudio(mode, liveTrack(mode), p)
  return p
}

/** T3 again: the effect on / off [M p.23] */
export function toggleFx(mode: SoundMode): boolean {
  const t = liveTrack(mode)
  // bypassed → on, running → off
  const on = getFx(t).bypass
  editPreset(mode, () => ({ fxOn: on }))
  setFxBypass(t, !on)
  return on
}

/** T4 again: the lfo on / off [M p.29] (its modulation is B9; the screen shows it) */
export function toggleLfo(mode: SoundMode): boolean {
  const on = !M.currentPreset(mode).lfoOn
  editPreset(mode, () => ({ lfoOn: on }))
  return on
}

/** engine browser confirm: only the engine changes (not envelope / fx / lfo) [M p.11] */
export function setEngine(mode: SoundMode, engine: string): void {
  editPreset(mode, () => ({ engine, name: undefined }))
  syncSound(mode)
}

/** effect browser confirm [M p.23] */
export function setEffect(mode: SoundMode, fx: FxId): void {
  editPreset(mode, (p) => ({ fx, fxOn: true, params: { ...p.params, fx: [...defaultFxParams(fx)] as Quad } }))
  syncSound(mode)
}

/** lfo browser confirm [M p.29] */
export function setLfo(mode: SoundMode, lfo: M.SoundPreset['lfo']): void {
  // B9: a new lfo starts from its own shifted layer (shape, fine speed, midi parameters)
  editPreset(mode, (p) => ({ lfo, lfoOn: true, alt: p.lfo === lfo ? p.alt : { ...p.alt, lfo: undefined } }))
}

/** the lfo the T4 page shows for the focused track, and whether it is on (null: the song's) */
export function screenLfo(focus: number): { name: string | null; on: boolean } {
  const t = focus as TrackIndex
  const mode = modeOfTrack(t)
  if (!mode) return { name: null, on: true }
  const p = M.currentPreset(mode)
  return { name: p.lfo ?? null, on: p.lfoOn }
}

/** pitch bend from the arrows (shift + ← / →) on the synth's track */
export function bend(amount: number): void {
  audio.bend(liveTrack('synth'), amount)
}
