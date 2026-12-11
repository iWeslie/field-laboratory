// parity B8 (mixer, master and tempo pages): the gestures the dispatcher hands over at its `B8` plug-in points.
// each hook returns true when it took the gesture.
//   mixer T1   tap an encoder: mute that track (shift + tap centres the pan, shift + T1–T4 mutes: dispatch.ts)
//   mixer T2   B / O / G low · mid · high (cc 90–92), R eq amount; tap B / O / G a band on / off, tap R the eq
//   mixer T3   T3 again: master effect on / off · shift + T3: the master effect browser (T3 / blue tap confirm)
//   mixer T4   B / O master left / right (shift: both together, the shift lock), G drive, R release
//   shift + mixer   the sound path screen (any key closes it)
//   tempo      B bpm (shift: fine), tap B: tap tempo · O sync mode (shift: po sync ↔ 1/16) · G tape speed ·
//              R metronome level, tap R: metronome on / off, shift + R: metronome sound · ← / → held: nudge
//   midi in    cc 80 tempo, cc 81 metronome level (midi sync: io/sync.ts, B14)
import type { ButtonId, DeviceAction, DeviceMode, EncoderColor, ScreenView } from '../../core/types'
import { ENCODERS } from '../../core/types'
import { getFx, setFxBypass } from '../../audio/fxapi'
import { transport } from '../../audio/transport'
import { bus } from '../../core/bus'
import { midi } from '../../midi/midi'
import { DEVICE_CC, MASTER_PARAM_CC, ccToTempo, tempoToCC } from '../../midi/op1map'
import { useApp } from '../../state/store'
import type { Gesture } from '../input'
import * as M from '../model'
import { modeOfTrack } from '../presets/live'
import { steps } from '../presets/pure'
import { noteLocalSwap } from '../screens/moments'
import { setEqScreenSource } from '../screens/master'
import { setPageBaseSource } from '../screens/pages'
import { drawSoundPath, type SoundPathView } from '../screens/soundpath'
import { setTempoScreenSource } from '../screens/tempo'
import { setScreenOverlay } from '../screens/render'
import type { Frame } from '../screens/draw'
import { FX_PAL } from '../../fx/ui'
import { useDevice, useDeviceAnim } from '../state'
import { applySpeed } from '../tape/player'
import { setSpeed as setTapeSpeed } from '../tape/gestures'
import { auditionClick, wireMixerAudio } from './audio'
import {
  closeMasterBrowser,
  confirmMasterBrowser,
  drawMasterBrowser,
  masterBrowserOpen,
  masterBrowserTurn,
  openMasterBrowser,
} from './browser'
import * as X from './pure'

type Press = Extract<Gesture, { kind: 'press' }>
type Release = Extract<Gesture, { kind: 'release' }>
type Hold = Extract<Gesture, { kind: 'hold' }>
type Turn = Extract<Gesture, { kind: 'turn' }>
type Tap = Extract<Gesture, { kind: 'encoderTap' }>
type TrackIndex = M.TrackIndex

export interface MixerHost {
  act(a: DeviceAction): void
  toSinks(a: DeviceAction): void
  play(): void
  stop(): void
}

let host: MixerHost = { act: () => {}, toSinks: () => {}, play: () => {}, stop: () => {} }

const model = (): M.DeviceModel => M.useDeviceModel.getState()
const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0)

// ---------------------------------------------------------------- ui state (not stored)

interface MixerUi {
  soundPath: boolean
  taps: number[]
  tapAt: number
  soundAt: number
  nudge: -1 | 0 | 1
  nudgeKey: ButtonId | null
  syncAcc: { v: number }
  soundAcc: { v: number }
}

const ui: MixerUi = {
  soundPath: false,
  taps: [],
  tapAt: -1e9,
  soundAt: -1e9,
  nudge: 0,
  nudgeKey: null,
  syncAcc: { v: 0 },
  soundAcc: { v: 0 },
}

export function soundPathOpen(): boolean {
  return ui.soundPath
}

export function closeSoundPath(): void {
  ui.soundPath = false
}

// ---------------------------------------------------------------- midi out (a connected field)

function sendCc(controller: number, value: number, channel?: number): void {
  try {
    const st = useApp.getState()
    if (!midi.connected || !st.settings.sendCC) return
    midi.cc(channel ?? st.settings.deviceChannel, controller, Math.max(0, Math.min(127, Math.round(value))))
  } catch {
    /* no midi */
  }
}

// ---------------------------------------------------------------- model patches

function patchMixer(p: Partial<M.MixerModel>): void {
  M.useDeviceModel.setState({ mixer: { ...model().mixer, ...p } })
}

function patchEq(p: Partial<M.MixerModel['eq']>): void {
  patchMixer({ eq: { ...model().mixer.eq, ...p } })
}

function patchOut(p: Partial<M.MixerModel['out']>): void {
  patchMixer({ out: { ...model().mixer.out, ...p } })
}

function patchTempo(p: Partial<M.TempoModel>): void {
  M.useDeviceModel.setState({ tempo: { ...model().tempo, ...p } })
}

function patchMetronome(p: Partial<M.TempoModel['metronome']>): void {
  patchTempo({ metronome: { ...model().tempo.metronome, ...p } })
}

/** the drawn knob: the encoder's angle + the page's remembered value (lights the turned element) */
function knob(color: EncoderColor, value: number, dragging: boolean, shift: boolean): void {
  host.act({
    type: 'encoder',
    encoder: color,
    value: clamp01(value),
    duration: dragging ? 0.03 : 0.12,
    shift: shift || undefined,
  })
}

/** the knob's angle only (a shifted layer has its own values; the page's memory stays) */
function knobAngle(color: EncoderColor, v: number): void {
  const s = useDevice.getState()
  if (s.encoders[color] !== v) useDevice.setState({ encoders: { ...s.encoders, [color]: clamp01(v) } })
}

// ---------------------------------------------------------------- tempo

/** the song bpm (blue, tap tempo, cc 80): the tape's tempo follows at its speed [M p.52] */
export function setSongBpm(bpm: number, echo = true): void {
  const b = X.roundBpm(bpm)
  M.setBpm(b)
  try {
    applySpeed()
  } catch {
    /* no transport yet */
  }
  if (ui.nudge) nudgeTempo()
  // the visual store's bpm (the show reads it too)
  if (useDevice.getState().bpm !== b) useDevice.setState({ bpm: b })
  if (echo) sendCc(DEVICE_CC.tempo, tempoToCC(b))
}

function nudgeTempo(): void {
  try {
    if (transport.song) transport.setBpm(X.nudged(model().tempo.bpm * model().tape.speed, ui.nudge))
  } catch {
    /* not ready */
  }
}

/** ← / → held on the tempo page: lean the tempo, let go: back [M p.52] */
function startNudge(id: ButtonId): void {
  ui.nudge = id === 'left' ? -1 : 1
  ui.nudgeKey = id
  nudgeTempo()
}

function endNudge(): void {
  if (!ui.nudge) return
  ui.nudge = 0
  ui.nudgeKey = null
  try {
    applySpeed()
  } catch {
    /* not ready */
  }
}

function setSync(sync: M.SyncMode): void {
  if (model().tempo.sync !== sync) patchTempo({ sync })
}

function setMetronomeLevel(level: number, echo = true): void {
  patchMetronome({ level: clamp01(level) })
  if (echo) sendCc(DEVICE_CC.metronome, clamp01(level) * 127)
}

function tempoTurn(g: Turn): void {
  const t = model().tempo
  switch (g.color) {
    case 'blue': {
      setSongBpm(X.turnBpm(t.bpm, g.delta, g.shift))
      knob('blue', X.bpmKnob(model().tempo.bpm), g.dragging, g.shift)
      return
    }
    case 'green': {
      const n = steps(ui.syncAcc, g.delta, 0.08)
      if (n) {
        if (g.shift) {
          // shift + ochre in po sync: the 1/16 pulse [M p.53]
          if (t.sync === 'po' || t.sync === 'sixteenth') setSync(t.sync === 'po' ? 'sixteenth' : 'po')
        } else setSync(X.stepSync(t.sync, n))
      }
      knob('green', X.syncKnob(model().tempo.sync), g.dragging, g.shift)
      return
    }
    case 'white': {
      // tape speed: the tape page's gray, linked [M p.52]
      setTapeSpeed(model().tape.speed + g.delta * (X.SPEED_MAX - X.SPEED_MIN))
      knob('white', X.speedKnob(model().tape.speed), g.dragging, g.shift)
      return
    }
    default: {
      if (g.shift) {
        const n = steps(ui.soundAcc, g.delta, 0.08)
        if (n) {
          const k = X.METRONOME_SOUNDS.length
          patchMetronome({ sound: (((t.metronome.sound + n) % k) + k) % k })
          ui.soundAt = now()
          auditionClick()
        }
        knobAngle('orange', (model().tempo.metronome.sound + 0.5) / X.METRONOME_SOUNDS.length)
        return
      }
      setMetronomeLevel(t.metronome.level + g.delta)
      knob('orange', model().tempo.metronome.level, g.dragging, false)
    }
  }
}

function tempoTap(g: Tap): boolean {
  if (g.color === 'blue' && !g.shift) {
    ui.taps = X.pushTap(ui.taps, now())
    ui.tapAt = now()
    const bpm = X.tapTempo(ui.taps)
    if (bpm !== null) setSongBpm(bpm)
    return true
  }
  if (g.color === 'orange' && !g.shift) {
    const on = !model().tempo.metronome.on
    patchMetronome({ on })
    if (on && !playing()) auditionClick()
    return true
  }
  return false
}

function playing(): boolean {
  try {
    return transport.playing
  } catch {
    return false
  }
}

// ---------------------------------------------------------------- eq + master out

const EQ_KEYS = ['low', 'mid', 'high'] as const
const EQ_PARAMS = ['eqLow', 'eqMid', 'eqHigh'] as const

function eqTurn(g: Turn): void {
  const i = ENCODERS.indexOf(g.color)
  const eq = model().mixer.eq
  if (i === 3) {
    const amount = clamp01(eq.amount + g.delta)
    patchEq({ amount })
    knob('orange', amount, g.dragging, g.shift)
    return
  }
  const key = EQ_KEYS[i]
  const v = clamp01(eq[key] + g.delta)
  patchEq({ [key]: v } as Partial<M.MixerModel['eq']>)
  // the page's base reads the animated master (pages.ts) — keep it with the model, no screen peek
  const anim = useDeviceAnim.getState()
  useDeviceAnim.setState({ master: { ...anim.master, [EQ_PARAMS[i]]: v } })
  knob(g.color, v, g.dragging, g.shift)
  // the preview's eq band + cc 90–92 to a connected field, like the show's eq twist
  host.toSinks({ type: 'encoder', encoder: g.color, value: v, duration: g.dragging ? 0.03 : 0.12, page: 'eq' })
}

function eqTap(g: Tap): void {
  const i = ENCODERS.indexOf(g.color)
  const eq = model().mixer.eq
  if (i === 3) {
    patchEq({ on: !eq.on })
    return
  }
  const bands = [...(eq.bands ?? [true, true, true])] as [boolean, boolean, boolean]
  bands[i] = !bands[i]
  patchEq({ bands })
  // a connected field hears the band as flat (cc 90–92 at the middle) while it is off
  sendCc(MASTER_PARAM_CC[EQ_PARAMS[i]], (bands[i] ? eq[EQ_KEYS[i]] : 0.5) * 127)
}

function outTurn(g: Turn): void {
  const o = model().mixer.out
  switch (g.color) {
    case 'blue':
    case 'green': {
      const left = g.color === 'blue'
      const cur = left ? o.left : o.right
      const v = clamp01(cur + g.delta)
      // shift locks the sides: both move together [M p.45]
      if (g.shift) {
        const dv = v - cur
        patchOut({ left: clamp01(o.left + dv), right: clamp01(o.right + dv), link: true })
        knob('blue', model().mixer.out.left, g.dragging, true)
        knob('green', model().mixer.out.right, g.dragging, true)
      } else {
        patchOut(left ? { left: v } : { right: v })
        knob(g.color, v, g.dragging, false)
      }
      return
    }
    case 'white': {
      const drive = clamp01(o.drive + g.delta)
      patchOut({ drive })
      knob('white', drive, g.dragging, g.shift)
      return
    }
    default: {
      const release = clamp01(o.release + g.delta)
      patchOut({ release })
      knob('orange', release, g.dragging, g.shift)
    }
  }
}

// ---------------------------------------------------------------- master effect

function toggleMasterFx(): void {
  const fx = getFx('master')
  if (fx.id === 'none') return
  const on = fx.bypass
  setFxBypass('master', !on)
  patchMixer({ masterFxOn: on })
}

function confirmBrowser(): void {
  const id = confirmMasterBrowser()
  if (!id) return
  noteLocalSwap()
  host.act({ type: 'masterFx', fx: id })
  if (getFx('master').bypass) setFxBypass('master', false)
  patchMixer({ masterFxOn: true })
}

// ---------------------------------------------------------------- the hooks

const isMasterFxPage = (view: ScreenView, mode: DeviceMode): boolean =>
  mode === 'mixer' && view === 'master' && useDeviceAnim.getState().masterPage === 'fx'

/** a press (before the device's defaults) */
export function press(g: Press, mode: DeviceMode, view: ScreenView): boolean {
  const id = g.id
  if (id === 'shift') return false
  // shift + mixer: the sound path [M p.46]; mixer (or any key) closes it
  if (id === 'mixer' && g.shift) {
    ui.soundPath = !ui.soundPath
    closeMasterBrowser()
    return true
  }
  if (ui.soundPath) {
    ui.soundPath = false
    if (id === 'mixer') return true
  }
  if (masterBrowserOpen()) {
    if (id === 't3' && !g.shift) {
      confirmBrowser()
      return true
    }
    closeMasterBrowser()
  }
  if (id === 't3' && isMasterFxPage(view, mode)) {
    if (g.shift) openMasterBrowser()
    else toggleMasterFx()
    return true
  }
  // ← / → on the tempo page nudge while held
  if (
    view === 'tempo' &&
    (id === 'left' || id === 'right') &&
    !g.shift &&
    !g.held.includes('stop') &&
    !g.held.includes('tape')
  ) {
    startNudge(id)
    return true
  }
  return false
}

export function release(g: Release): void {
  if (ui.nudgeKey === g.id) endNudge()
}

/** held ← / → on the tempo page are a nudge, not a wind */
export function hold(g: Hold, view: ScreenView): boolean {
  return (g.id === 'left' || g.id === 'right') && (view === 'tempo' || ui.nudgeKey === g.id)
}

/** a turn on the tempo / eq / master out pages (and the master browser) */
export function turn(g: Turn, page: string): boolean {
  if (masterBrowserOpen()) {
    masterBrowserTurn(g.color === 'blue', g.delta)
    return true
  }
  switch (page) {
    case 'tempo':
      tempoTurn(g)
      return true
    case 'eq':
      eqTurn(g)
      return true
    case 'out':
      outTurn(g)
      return true
    default:
      return false
  }
}

export function encoderTap(g: Tap, page: string): boolean {
  if (masterBrowserOpen()) {
    if (g.color === 'blue') confirmBrowser()
    return true
  }
  switch (page) {
    case 'mixer': {
      if (g.shift) return false
      // tap: mute [M p.43]
      const t = ENCODERS.indexOf(g.color) as TrackIndex
      const muted = !useDevice.getState().muted[t]
      M.setMuted(t, muted)
      host.act({ type: 'mute', track: t, muted })
      return true
    }
    case 'eq':
      eqTap(g)
      return true
    case 'tempo':
      return tempoTap(g)
    default:
      return false
  }
}

// ---------------------------------------------------------------- screens

function soundPathView(): SoundPathView {
  const s = useDevice.getState()
  const m = model()
  const t = s.focus as TrackIndex
  const mode = modeOfTrack(t) ?? (t === 0 ? 'drum' : 'synth')
  const p = M.currentPreset(mode)
  const fx = getFx(t)
  const mfx = getFx('master')
  const eq = m.mixer.eq
  const bands = eq.bands ?? [true, true, true]
  const eqSilent = !eq.on ? false : bands.every((b, i) => b && m.mixer.eq[EQ_KEYS[i]] <= 0.001)
  const warnings = X.pathWarnings({
    sound: p.volume,
    track: s.levels[t],
    trackMuted: s.muted[t],
    eqSilent,
    left: m.mixer.out.left,
    right: m.mixer.out.right,
  })
  return {
    mode,
    track: t,
    trackLevel: s.levels[t],
    muted: s.muted[t],
    fxOn: fx.id !== 'none' && !fx.bypass,
    lfoOn: !!p.lfo && p.lfoOn,
    eqOn: eq.on,
    bands,
    masterFx: mfx.id !== 'none' && !mfx.bypass,
    left: m.mixer.out.left,
    right: m.mixer.out.right,
    drive: m.mixer.out.drive,
    seq: !!m[mode].seqOn,
    warnings,
  }
}

/** over the view (render.ts): the sound path or the master browser; false when neither is up */
export function drawMixerOverlays(ctx: CanvasRenderingContext2D, f: Frame): boolean {
  if (!ui.soundPath && !masterBrowserOpen()) return false
  ctx.fillStyle = FX_PAL.bg
  ctx.fillRect(0, 0, 320, 160)
  if (ui.soundPath) drawSoundPath(ctx, f, soundPathView())
  else drawMasterBrowser(ctx)
  return true
}

function pageBase(page: string, i: number): number | null {
  const m = model()
  switch (page) {
    case 'tempo':
      return i === 0
        ? X.bpmKnob(m.tempo.bpm)
        : i === 1
          ? X.syncKnob(m.tempo.sync)
          : i === 2
            ? X.speedKnob(m.tape.speed)
            : m.tempo.metronome.level
    case 'out':
      return i === 0
        ? m.mixer.out.left
        : i === 1
          ? m.mixer.out.right
          : i === 2
            ? m.mixer.out.drive
            : m.mixer.out.release
    case 'eq':
      return i === 3 ? m.mixer.eq.amount : null
    default:
      return null
  }
}

let lfoBase: (page: string, i: number, focus: number) => number | null = () => null

/** the lfo layer adds its page's base (B9) */
export function setLfoPageBase(f: (page: string, i: number, focus: number) => number | null): void {
  lfoBase = f
}

// ---------------------------------------------------------------- wiring

let wired = false

function onMidiIn(e: { data: number[]; text: string }): void {
  const d = e?.data
  if (!Array.isArray(d) || !d.length || (e.text ?? '').endsWith('· echo')) return
  const st = d[0]
  if ((st & 0xf0) === 0xb0 && d.length >= 3) {
    if (d[1] === DEVICE_CC.tempo) setSongBpm(ccToTempo(d[2]), false)
    else if (d[1] === DEVICE_CC.metronome) setMetronomeLevel(d[2] / 127, false)
    return
  }
  // B14: midi sync (start / continue / stop / song position, the clock's tempo) is io/sync.ts
}

export function wireMixer(h: MixerHost): void {
  host = h
  if (wired) return
  wired = true
  wireMixerAudio()
  setTempoScreenSource(() => {
    const m = model()
    return {
      bpm: m.tempo.bpm,
      speed: m.tape.speed,
      sync: m.tempo.sync,
      metronome: {
        on: m.tempo.metronome.on,
        level: m.tempo.metronome.level,
        sound: X.METRONOME_SOUNDS[m.tempo.metronome.sound] ?? 'click',
      },
      nudge: ui.nudge,
      tapAt: ui.tapAt,
      soundAt: ui.soundAt,
    }
  })
  setEqScreenSource(() => {
    const eq = model().mixer.eq
    return { on: eq.on, bands: eq.bands ?? [true, true, true] }
  })
  setPageBaseSource((page, i, focus) => pageBase(page, i) ?? lfoBase(page, i, focus))
  setScreenOverlay(drawMixerOverlays)
  bus.on('midi:in', onMidiIn)
}
