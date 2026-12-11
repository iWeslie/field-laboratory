// parity B9 (lfo): the T4 page's gestures at the dispatcher's `B9` plug-in points, and what the lfo screens read.
//   turn B O G R      the lfo's four knobs (the preset's params.lfo; cc 58–61 to a connected field)
//   shift + turn      tremolo: B fine speed, R shape · value: B fine speed · midi: the parameters of cc 1–4
//   tap B             value: the shape (square / ramp / saw / sine)
// the modulation itself runs in runtime.ts.
import type { DeviceAction, EncoderColor } from '../../core/types'
import { ENCODERS } from '../../core/types'
import { getFx } from '../../audio/fxapi'
import { getFxDef } from '../../fx/registry'
import type { Gesture } from '../input'
import * as M from '../model'
import { editPreset, liveTrack, modeOfTrack, soundParam, trackKind } from '../presets/live'
import { steps } from '../presets/pure'
import { setLfoScreenSource } from '../screens/lfo'
import { useDevice } from '../state'
import { setLfoPageBase } from '../mixer'
import {
  DEFAULT_ALT,
  TREMOLO_SHAPES,
  VALUE_SHAPES,
  destOf,
  elementSource,
  isLfoKind,
  paramName,
  paramOf,
  shapeAlt,
  tremoloShape,
  valueShape,
  type LfoKind,
} from './pure'
import { lfoLive, wireLfo } from './runtime'
import { gforceShown, listenGforce } from './sources'

type Turn = Extract<Gesture, { kind: 'turn' }>
type Tap = Extract<Gesture, { kind: 'encoderTap' }>
type Quad = M.Quad

export interface LfoHost {
  act(a: DeviceAction): void
  toSinks(a: DeviceAction): void
}

let host: LfoHost = { act: () => {}, toSinks: () => {} }

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0)

/** the sound mode the T4 page edits (the focused track's) */
function modeFor(focus: M.TrackIndex): M.SoundMode {
  return modeOfTrack(focus) ?? (trackKind(focus) === 'drums' ? 'drum' : 'synth')
}

function lfoOf(p: M.SoundPreset): LfoKind | null {
  return isLfoKind(p.lfo) ? p.lfo : null
}

const altOf = (p: M.SoundPreset): Quad => [...(p.alt?.lfo ?? DEFAULT_ALT)] as Quad

/** the shape changed (the SHAPE tag names it for a moment) */
let shapeAt = -1e9
const shapeAcc = { v: 0 }

function knobAngle(color: EncoderColor, v: number): void {
  const s = useDevice.getState()
  if (s.encoders[color] !== v) useDevice.setState({ encoders: { ...s.encoders, [color]: clamp01(v) } })
}

function setAlt(mode: M.SoundMode, alt: Quad): void {
  editPreset(mode, (q) => ({ alt: { ...q.alt, lfo: alt } }))
}

/** a turn on the lfo page: true when taken */
export function turn(g: Turn, page: string, devMode: string): boolean {
  if (page !== 'lfo' || (devMode !== 'synth' && devMode !== 'drum')) return false
  const focus = useDevice.getState().focus as M.TrackIndex
  const mode = modeFor(focus)
  const p = M.currentPreset(mode)
  const kind = lfoOf(p)
  if (!kind) return false
  const i = ENCODERS.indexOf(g.color)
  if (g.shift) {
    const alt = altOf(p)
    if (kind === 'midi') {
      // shift: the parameter each cc lands on [M p.31]
      alt[i] = clamp01(alt[i] + g.delta)
      setAlt(mode, alt)
      knobAngle(g.color, alt[i])
      return true
    }
    if ((kind === 'tremolo' || kind === 'value') && i === 0) {
      // fine speed [M pp.32–33]
      alt[1] = clamp01(alt[1] + g.delta * 0.5)
      setAlt(mode, alt)
      knobAngle('blue', alt[1])
      return true
    }
    if (kind === 'tremolo' && i === 3) {
      // shape: sine / saw / exp / square / blip [M p.32]
      const n = steps(shapeAcc, g.delta, 0.08)
      if (n) {
        const cur = TREMOLO_SHAPES.indexOf(tremoloShape(alt))
        alt[0] = shapeAlt(Math.max(0, Math.min(TREMOLO_SHAPES.length - 1, cur + n)), TREMOLO_SHAPES.length)
        setAlt(mode, alt)
        shapeAt = now()
      }
      knobAngle('orange', alt[0])
      return true
    }
    return true
  }
  const v = clamp01(p.params.lfo[i] + g.delta)
  soundParam(mode, 'lfo', i, v, liveTrack(mode))
  host.act({ type: 'encoder', encoder: g.color, value: v, duration: g.dragging ? 0.03 : 0.12, page: 'lfo' })
  // the element lfo on g-force: start following the tilt (inside the gesture: ios asks for permission)
  if (kind === 'element' && i === 0 && (elementSource(v) === 'G' || elementSource(v) === 'SUM')) listenGforce()
  return true
}

/** a tap on the lfo page: true when taken */
export function encoderTap(g: Tap, page: string, devMode: string): boolean {
  if (page !== 'lfo' || g.shift || (devMode !== 'synth' && devMode !== 'drum')) return false
  const mode = modeFor(useDevice.getState().focus as M.TrackIndex)
  const p = M.currentPreset(mode)
  if (lfoOf(p) === 'value' && g.color === 'blue') {
    // tap blue: the value lfo's shape [M p.33]
    const alt = altOf(p)
    const cur = VALUE_SHAPES.indexOf(valueShape(alt))
    alt[0] = shapeAlt(cur + 1, VALUE_SHAPES.length)
    setAlt(mode, alt)
    shapeAt = now()
    return true
  }
  return false
}

// ---------------------------------------------------------------- screens

function labels(focus: number, destKnob: number, paramKnob: number): string {
  const t = focus as M.TrackIndex
  const mode = modeFor(t)
  const p = M.currentPreset(mode)
  const dest = destOf(destKnob)
  const fx = dest === 'fx' ? getFxDef(getFx(t).id)?.params.map((d) => d.label) : undefined
  return paramName(dest, paramOf(paramKnob), p.engine, fx)
}

/** wireDevice: the loop, the screen's live view, the page's knobs from the preset */
export function wireLfoLayer(h: LfoHost): void {
  host = h
  wireLfo()
  setLfoScreenSource({
    live: (focus) => {
      const l = lfoLive(focus)
      return { out: l.out, active: l.active, tilt: gforceShown(), cc: l.cc }
    },
    param: (focus, destKnob, paramKnob) => labels(focus, destKnob, paramKnob),
    shape: (focus) => {
      const p = M.currentPreset(modeFor(focus as M.TrackIndex))
      const kind = lfoOf(p)
      const alt = altOf(p)
      const name = kind === 'tremolo' ? tremoloShape(alt) : kind === 'value' ? valueShape(alt) : null
      return name ? { name, at: shapeAt } : null
    },
    midiParam: (focus, i) => {
      const p = M.currentPreset(modeFor(focus as M.TrackIndex))
      return labels(focus, p.params.lfo[i], altOf(p)[i])
    },
  })
  setLfoPageBase((page, i, focus) => {
    if (page !== 'lfo') return null
    const p = M.currentPreset(modeFor(focus as M.TrackIndex))
    return lfoOf(p) ? p.params.lfo[i] : null
  })
}
