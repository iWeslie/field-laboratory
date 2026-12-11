// parity B5 (presets, browsers, module toggles) + B6 (engine parameters, shifted pages, octave, bend): the
// gestures the dispatcher hands over at its `B5` / `B6` plug-in points. each hook returns true when it took the
// gesture (the dispatcher then stops), false to let the device's default behaviour run.
import type { ButtonId, DeviceAction, EncoderColor, ScreenView } from '../../core/types'
import { ENCODERS } from '../../core/types'
import { bendSemis, playModeValue, portamentoShown } from '../../audio/sound'
import type { Gesture } from '../input'
import * as M from '../model'
import { useDevice } from '../state'
import { browserOpen, browserPress, browserTap, browserTurn, openBrowser } from './browser'
import {
  bend,
  bindHost,
  editPreset,
  ensureSound,
  liveTrack,
  randomize,
  revert,
  saveSnapshot,
  slots,
  soundParam,
  syncSound,
  toggleFx,
  toggleLfo,
} from './live'
import { fromFactory, fromKit, steps, stepPlayMode } from './pure'
import { KIT_NAMES, kitEngine } from '../drum/kits'
import { firstPreset } from '../../music/presets'
import { markSavedOnce, noteOctave, setFiner, setZoom, usePresetUi } from './store'
import { SAMPLER_DIRECTIONS, samplerDirection } from '../../audio/engines'
import { movePage } from '../anim'
import { setPresetScreenSource } from '../screens/presets'
import { setSamplerState } from '../screens/engines/sampler'
import { drawLiveBrowser } from './browser'
import { modeOfTrack, screenLfo } from './live'
import { volumeShown } from '../../audio/sound'

export { soundParam, syncSound } from './live'
export { browserOpen, browserState, closeBrowser, drawLiveBrowser } from './browser'

type SoundMode = M.SoundMode
type SoundPage = M.SoundPage
const SOUND_KEY: Partial<Record<ButtonId, number>> = { k1: 0, k2: 1, k3: 2, k4: 3, k5: 4, k6: 5, k7: 6, k8: 7 }
const isSound = (m: string): m is SoundMode => m === 'synth' || m === 'drum'

export interface PresetHost {
  act(a: DeviceAction): void
  toSinks(a: DeviceAction): void
  /** the dispatcher's sound-key selection (focus + mode) */
  selectSlot(mode: SoundMode, slot: number): void
}

// the screens read the preset layer through these (they stay free of audio / midi imports)
setPresetScreenSource({
  playMode: (focus) => {
    const mode = modeOfTrack(focus as M.TrackIndex)
    if (mode !== 'synth') return null
    const p = M.currentPreset(mode)
    return {
      mode: p.playMode,
      portamento: portamentoShown(p.portamento),
      bend: bendSemis(p.bendRange),
      volume: volumeShown(p.volume),
    }
  },
  lfo: (focus) => screenLfo(focus),
  saving: () => usePresetUi.getState().saving,
  octave: () => usePresetUi.getState().octave,
  browser: (ctx, now) => drawLiveBrowser(ctx, now),
})
setSamplerState((focus) => {
  const mode = modeOfTrack(focus as M.TrackIndex)
  const p = mode === 'synth' ? M.currentPreset('synth') : null
  return {
    alt: p?.alt?.engine ?? [0, 0.5, 0.3, 0.5],
    zoom: p?.engine === 'sampler' ? usePresetUi.getState().zoom : null,
    finer: usePresetUi.getState().finer,
  }
})

let selectSlotHost: PresetHost['selectSlot'] = (mode, slot) => M.selectSlot(mode, slot)
let wired = false

const untouched = (p: M.SoundPreset): boolean =>
  !p.name && p.params.engine.every((v) => v === 0.5) && p.params.envelope.every((v) => v === 0.5)

/** wireDevice: lend the dispatcher's act / sinks, give the unmapped default slots a factory preset */
export function wirePresets(h: PresetHost): void {
  bindHost(h)
  selectSlotHost = h.selectSlot
  if (wired) return
  wired = true
  const map = slots()
  for (const mode of ['synth', 'drum'] as const) {
    M.useDeviceModel.getState()[mode].presets.forEach((p, slot) => {
      if (M.trackForSlot(mode, slot, map) !== null || !untouched(p) || !p.engine) return
      const f = mode === 'synth' ? firstPreset(p.engine) : null
      if (f) M.setPreset(mode, slot, fromFactory(f))
      // B10: an unmapped drum slot holds its engine's first kit (the original's dsynth drum engine is dbox here)
      if (mode === 'drum') M.setPreset(mode, slot, fromKit(kitEngine(p.engine), KIT_NAMES[kitEngine(p.engine)][0]))
    })
  }
}

/** after a mode key / sound key picked the instrument: its preset is the live sound [M p.9] */
export function afterSelect(mode: SoundMode): void {
  const slot = M.useDeviceModel.getState()[mode].slot
  markSavedOnce(mode, slot, M.currentPreset(mode))
  syncSound(mode)
  setZoom(null)
}

/** a key is about to play on track t: the preview plays the preset loaded there */
export function beforeKey(track: M.TrackIndex): void {
  ensureSound(track)
}

/** ← / → moved the octave: the octave pill [M p.40] */
export function octave(value: number): void {
  noteOctave(value)
}

// ---------------------------------------------------------------- buttons

/** a plain press: the open browser first (confirm / close), then T3 / T4 again toggles fx / lfo [M pp.23,29] */
export function press(id: ButtonId, shift: boolean, mode: string, view: ScreenView): boolean {
  if (browserPress(id, shift)) return true
  if (shift || !isSound(mode)) return false
  if (id === 't3' && view === 'fx') {
    toggleFx(mode)
    return true
  }
  if (id === 't4' && view === 'lfo') {
    toggleLfo(mode)
    return true
  }
  return false
}

let bending = false

/** shift + a button */
export function shifted(id: ButtonId, mode: string): boolean {
  // shift + synth / drum: revert the preset [M p.41]
  if (id === 'synth' || id === 'drum') {
    revert(id)
    return true
  }
  if (!isSound(mode)) return false
  const slot = SOUND_KEY[id]
  if (slot !== undefined) {
    // shift + 1–8: that slot's preset browser [M p.9]
    selectSlotHost(mode, slot)
    openBrowser('preset', mode, slot)
    return true
  }
  switch (id) {
    case 't1':
      openBrowser('engine', mode)
      return true
    case 't3':
      openBrowser('fx', mode)
      return true
    case 't4':
      openBrowser('lfo', mode)
      return true
    case 'drop':
      // shift + drop: randomize [M p.9]
      randomize(mode)
      return true
    case 'left':
    case 'right':
      // shift + ← / →: pitch bend while held *(og, verify)*
      if (mode !== 'synth') return false
      bending = true
      bend(id === 'left' ? -1 : 1)
      return true
    default:
      return false
  }
}

/** hold / release: hold 1–8 for 2 s saves a snapshot [M p.10]; letting go of a bend arrow springs back */
export function gesture(g: Gesture, mode: string): void {
  if (g.kind === 'hold') {
    const slot = SOUND_KEY[g.id]
    if (slot !== undefined && g.ms >= 2000 && !g.shift && isSound(mode)) saveSnapshot(mode, slot)
    return
  }
  if (g.kind === 'release' && (g.id === 'left' || g.id === 'right') && bending) {
    bending = false
    bend(0)
  }
}

// ---------------------------------------------------------------- encoders

const playAcc = { v: 0 }
const altAcc: Record<EncoderColor, { v: number }> = {
  blue: { v: 0 },
  green: { v: 0 },
  white: { v: 0 },
  orange: { v: 0 },
}
const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

/** the knob's drawn angle only (a shifted layer has its own values; the page's memory stays) */
function knobAngle(color: EncoderColor, v: number): void {
  const s = useDevice.getState()
  if (s.encoders[color] !== v) useDevice.setState({ encoders: { ...s.encoders, [color]: clamp01(v) } })
}

/** engines with a shifted knob layer (sampler [M p.20], dsynth [M p.15]) */
const ALT_ENGINES = new Set(['sampler', 'dsynth'])

/** a turn: the open browser, else the shifted layers of the sound pages. true when taken */
export function turn(g: Extract<Gesture, { kind: 'turn' }>, page: string, mode: string): boolean {
  if (browserOpen()) return browserTurn(g.color, g.delta)
  if (!g.shift || !isSound(mode)) return false
  const i = ENCODERS.indexOf(g.color)
  const p = M.currentPreset(mode)
  if (page === 'envelope' && mode === 'synth') {
    // the play mode page [M p.22]: play mode · portamento · bend range · volume
    if (i === 0) {
      const n = steps(playAcc, g.delta, 0.08)
      if (n) editPreset(mode, (q) => ({ playMode: stepPlayMode(q.playMode, n) }))
      knobAngle(g.color, playModeValue(M.currentPreset(mode).playMode))
    } else {
      const key = i === 1 ? 'portamento' : i === 2 ? 'bendRange' : 'volume'
      const v = clamp01(p[key] + g.delta)
      editPreset(mode, () => ({ [key]: v }))
      knobAngle(g.color, v)
    }
    return true
  }
  if (page === 'engine' && mode === 'synth') {
    if (p.engine && ALT_ENGINES.has(p.engine)) {
      const alt = [...(p.alt?.engine ?? [0, 0.5, 0.3, 0.5])] as M.Quad
      alt[i] = clamp01(alt[i] + g.delta)
      // B15: direction steps through its four detents: ▶ loop · ▶ once · ◀ once · ◀ loop (the loop on / off)
      if (p.engine === 'sampler' && i === 0) {
        const n = steps(altAcc[g.color], g.delta, 0.08)
        const at = samplerDirection(p.alt?.engine?.[0] ?? 0).step
        alt[0] = SAMPLER_DIRECTIONS[Math.max(0, Math.min(3, at + n))]
      }
      // B15: finer tune (shift + tap ochre toggles it): a twentieth of the travel per turn
      if (p.engine === 'sampler' && i === 1 && usePresetUi.getState().finer)
        alt[1] = clamp01((p.alt?.engine?.[1] ?? 0.5) + g.delta * 0.05)
      editPreset(mode, (q) => ({ alt: { ...q.alt, engine: alt } }))
      knobAngle(g.color, alt[i])
      return true
    }
    // shift = fine on the engines without a second layer [M p.8]
    const v = clamp01(p.params.engine[i] + g.delta * 0.2)
    soundParam(mode, 'engine', i, v, liveTrack(mode))
    knobAngle(g.color, v)
    movePage('engine', g.color, v, 0.03) // B15: the page (its drawing and value pop-up) follows a fine turn too
    return true
  }
  return false
}

/** an encoder tap: confirms a browser (blue); on the sampler page zooms around that marker [M p.20] */
export function encoderTap(g: Extract<Gesture, { kind: 'encoderTap' }>, page: string, mode: string): boolean {
  if (browserOpen()) return browserTap(g.color)
  if (page !== 'engine' || mode !== 'synth') return false
  if (M.currentPreset('synth').engine !== 'sampler') return false
  if (g.shift) {
    // B15: shift + tap ochre = finer tune on / off [M p.20]
    if (g.color !== 'green') return false
    setFiner(!usePresetUi.getState().finer)
    return true
  }
  const i = ENCODERS.indexOf(g.color)
  setZoom(usePresetUi.getState().zoom === i ? null : i)
  return true
}

/** a plain knob turn on a sound page (B6): the preset + the live sound follow */
export function pageTurn(mode: SoundMode, page: SoundPage, i: number, value: number, track: M.TrackIndex): void {
  soundParam(mode, page, i, value, track)
}

/** for the play mode page's numbers */
export { bendSemis, portamentoShown }
