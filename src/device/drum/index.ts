// parity B10, drum mode: the gestures the dispatcher hands over at its `B10` plug-in points. a key in drum mode
// selects that key as the edit target (the same key again confirms) [M p.36]; on the T1 page the encoders edit the
// selected key of the loaded kit — drum sampler: tuning · in point · out point · play mode, shifted direction · pan ·
// fade · gain, taps blue fine tuning / ochre in zoom / gray out zoom, shift taps ochre stereo ↔ stacked, gray attack
// ↔ release [M p.36]; dbox: pitch · waveform · envelope · cross modulation, shifted osc 2 pitch · waveform ·
// envelope · filter cutoff [M p.37]. shift + tap orange cycles the key's choke group (our gesture: the manual names
// no control for it [FW 1.6.2]). every edit is heard at once (drum/audio.ts → audio/drumkit.ts).
import type { EncoderColor } from '../../core/types'
import { ENCODERS } from '../../core/types'
import type { Gesture } from '../input'
import * as M from '../model'
import { editPreset, liveTrack } from '../presets/live'
import { steps } from '../presets/pure'
import { setDrumScreenSource } from '../screens/engines/drumsrc'
import { applyDeviceAction, useDevice } from '../state'
import { keyKnobs, kitOf, kitPages } from './audio'
import {
  type DboxKey,
  type DrumKitData,
  type SamplerKey,
  STEPPED,
  dboxParam,
  editDboxKey,
  editSamplerKey,
  nextChannel,
  nextChoke,
  samplerKnob,
  samplerParam,
  withKey,
} from './kits'
import { type Recording, recordingPeaks, renderRecording } from './render'
import { confirmKey, noteShiftTurn, resetView, selectKey, toggleFine, toggleZoom, useDrumUi } from './store'

export { kitOf } from './audio'
export { useDrumUi } from './store'

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

/** the drum sound is the live sound on the focused track (drum mode, the drum slot's track) */
function drumFocused(): boolean {
  return liveTrack('drum') === useDevice.getState().focus
}

function currentKit(): DrumKitData {
  return kitOf(M.currentPreset('drum'))
}

/** change the selected key of the current drum preset (the preset keeps its own copy of the kit) */
function editKey(f: (k: SamplerKey | DboxKey, kit: DrumKitData) => SamplerKey | DboxKey): DrumKitData {
  const key = useDrumUi.getState().key
  const p = editPreset('drum', (q) => {
    const kit = kitOf(q)
    return { kit: withKey(kit, key, (k) => f(k, kit) as never) }
  })
  return kitOf(p)
}

// ---------------------------------------------------------------- keys

/** a key went down on the device in drum mode (before it plays): the same key again confirms [M p.36] */
export function keyDown(index: number): void {
  if (!drumFocused()) return
  if (useDrumUi.getState().key === index) confirmKey()
  else select(index)
}

function select(index: number): void {
  const before = useDrumUi.getState().key
  selectKey(index)
  if (useDrumUi.getState().key !== before) {
    useDrumUi.setState({ zoom: null })
    kitPages(M.currentPreset('drum'))
  }
}

// ---------------------------------------------------------------- encoders

const acc: Record<EncoderColor, { v: number }> = { blue: { v: 0 }, green: { v: 0 }, white: { v: 0 }, orange: { v: 0 } }
/** knob travel per step: semitones / cents / dB, play mode and direction, the mode knob */
const STEP_ROW: Partial<Record<string, number>> = {
  tune: 0.025,
  fine: 0.012,
  gain: 0.025,
  play: 0.08,
  reverse: 0.08,
  mod: 0.06,
}

function knobAngle(color: EncoderColor, v: number): void {
  const s = useDevice.getState()
  if (s.encoders[color] !== v) useDevice.setState({ encoders: { ...s.encoders, [color]: clamp01(v) } })
}

/** a turn on the drum engine page: edits the selected key. true when taken */
export function turn(g: Extract<Gesture, { kind: 'turn' }>, page: string, mode: string): boolean {
  if (mode !== 'drum' || page !== 'engine' || !drumFocused()) return false
  const i = ENCODERS.indexOf(g.color)
  const ui = useDrumUi.getState()
  const kit = currentKit()
  let shown: number
  if (kit.engine === 'drum sampler') {
    const param = samplerParam(i, g.shift, ui.fine)
    const n = STEPPED.has(param) ? steps(acc[g.color], g.delta, STEP_ROW[param]) : 0
    if (STEPPED.has(param) && !n) return true
    const zoomed = (param === 'in' && ui.zoom === 'in') || (param === 'out' && ui.zoom === 'out')
    const next = editKey((k) => editSamplerKey(k as SamplerKey, param, g.delta, n, zoomed))
    shown = samplerKnob(next.keys[ui.key] as SamplerKey, param)
  } else {
    const param = dboxParam(i, g.shift)
    const n = param === 'mod' ? steps(acc[g.color], g.delta, STEP_ROW.mod) : 0
    if (param === 'mod' && !n) return true
    const next = editKey((k) => editDboxKey(k as DboxKey, param, g.delta, n))
    shown = (next.keys[ui.key] as DboxKey)[param]
  }
  if (g.shift) {
    // the shifted layer has its own values: the knob turns, the page's memory stays
    knobAngle(g.color, shown)
    noteShiftTurn(i)
  } else {
    applyDeviceAction({ type: 'encoder', encoder: g.color, value: shown, duration: g.dragging ? 0.03 : 0.12 })
  }
  return true
}

/** an encoder tap on the drum engine page. true when taken */
export function encoderTap(g: Extract<Gesture, { kind: 'encoderTap' }>, page: string, mode: string): boolean {
  if (mode !== 'drum' || page !== 'engine' || !drumFocused()) return false
  const kit = currentKit()
  if (g.shift && g.color === 'orange') {
    editKey((k) => ({ ...k, choke: nextChoke(k.choke) }))
    return true
  }
  if (kit.engine !== 'drum sampler') return false
  if (g.shift) {
    if (g.color === 'green') editKey((k) => ({ ...(k as SamplerKey), channel: nextChannel((k as SamplerKey).channel) }))
    else if (g.color === 'white')
      editKey((k) => ({
        ...(k as SamplerKey),
        fadeMode: (k as SamplerKey).fadeMode === 'attack' ? 'release' : 'attack',
      }))
    else return false
    return true
  }
  if (g.color === 'blue') toggleFine()
  else if (g.color === 'green') toggleZoom('in')
  else if (g.color === 'white') toggleZoom('out')
  else return false
  kitPages(M.currentPreset('drum'))
  return true
}

// ---------------------------------------------------------------- screens

const peaks = new Map<string, { left: Float32Array; right: Float32Array }>()
const BINS = 24 * 1920

function peaksOf(source: string): { left: Float32Array; right: Float32Array } {
  let p = peaks.get(source)
  if (!p) {
    const rec: Recording = renderRecording(source)
    p = {
      left: recordingPeaks({ ...rec, right: rec.left }, BINS),
      right: recordingPeaks({ ...rec, left: rec.right }, BINS),
    }
    peaks.set(source, p)
  }
  return p
}

const recency = (at: number, now: number): number => {
  const age = now - at
  if (age < 0) return 0
  if (age < 300) return 1
  return Math.max(0, 1 - (age - 300) / 1500)
}

let wired = false

/** wireDevice: the screens' source, and keys played on the drum track select themselves */
export function wireDrum(): void {
  if (wired) return
  wired = true
  setDrumScreenSource((focus, now) => {
    if (liveTrack('drum') !== focus) return null
    const kit = currentKit()
    const ui = useDrumUi.getState()
    return {
      engine: kit.engine,
      key: ui.key,
      confirmAt: ui.confirmAt,
      sampler: kit.engine === 'drum sampler' ? kit.keys[ui.key] : null,
      dbox: kit.engine === 'dbox' ? kit.keys[ui.key] : null,
      peaks: kit.engine === 'drum sampler' ? peaksOf(kit.source) : null,
      zoom: ui.zoom,
      fine: ui.fine,
      shiftTouched: ui.shiftAt.map((t) => recency(t, now)),
    }
  })
  // whatever plays a key on the drum track (the device, the show, a song) shows that key [M p.36]
  useDevice.subscribe((s, prev) => {
    if (s.keys === prev.keys || liveTrack('drum') !== s.focus) return
    let hit = -1
    for (let i = 0; i < 24; i++) if (s.keys[i] !== undefined && prev.keys[i] === undefined) hit = i
    if (hit >= 0) select(hit)
  })
  // another kit / engine: the main view
  M.useDeviceModel.subscribe((s, prev) => {
    const a = s.drum.presets[s.drum.slot]
    const b = prev.drum.presets[prev.drum.slot]
    if (a !== b && (a?.engine !== b?.engine || a?.name !== b?.name)) resetView()
  })
}

/** the engine page's plain knobs for the selected key (tests, the show's knob strip) */
export function selectedKnobs(): [number, number, number, number] {
  return keyKnobs(currentKit(), useDrumUi.getState().key, useDrumUi.getState().fine)
}
