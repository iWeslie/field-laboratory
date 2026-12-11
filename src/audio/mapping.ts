// what performance gestures and automation lanes mean on the preview mixer. pure parameter mapping, no state.
// encoder pages (as on the device): engine = the track's own knobs (track.ts semantics: blue tone · green
// character · white fx amount · orange envelope), except that each engine's filter knob (engineFilterEncoder:
// gray on dimension / phase / voltage, ochre on drwave) moves the tone, like on the device; envelope = decay /
// release, read relative to the page's home value; fx = the track effect's own params (blue 0 · ochre 1 ·
// gray 2 · orange 3, ramped over the twist); masterFx = the master effect's params the same way while one runs
// (mixer → T3), else the preview's built-in master fx1..4; eq = master low / mid / high; lfo = no preview
// equivalent. {type:'master'} cues always move the built-in fx1..4 / eq (master.ts).
import type { AutomationTarget, DeviceAction, EncoderColor, EncoderPage, MasterParam, TrackKind } from '../core/types'
import type { FxTarget } from './fxhub'
import type { Master } from './master'
import type { TapeTricks } from './tape'
import type { TrackChannel } from './track'

export type EncoderCue = Extract<DeviceAction, { type: 'encoder' }>

/** encoder → master param on the 'masterFx' page */
export const MASTER_FX: Record<EncoderColor, MasterParam> = { blue: 'fx1', green: 'fx2', white: 'fx3', orange: 'fx4' }
/** encoder → effect param index on the 'fx' / 'masterFx' pages (blue · ochre · gray · orange) */
export const FX_PARAM_INDEX: Record<EncoderColor, 0 | 1 | 2 | 3> = { blue: 0, green: 1, white: 2, orange: 3 }
/** encoder → band on the 'eq' page (orange has none) */
export const MASTER_EQ: Partial<Record<EncoderColor, MasterParam>> = { blue: 'eqLow', green: 'eqMid', white: 'eqHigh' }

/** the engine-page encoder that behaves most like a filter, per engine (field guide param order) */
const FILTER_ENCODER: Partial<Record<string, EncoderColor>> = {
  dimension: 'white', // filter cutoff
  dna: 'blue', // filter
  drwave: 'green', // filter
  pulse: 'blue', // filter
  phase: 'white', // phase filter
  voltage: 'white', // phase filter
}

/** the engine-page knob a filter sweep turns on this engine (blue when the engine has no better one) */
export function engineFilterEncoder(engine: string | undefined): EncoderColor {
  return (engine && FILTER_ENCODER[engine]) || 'blue'
}

/** the envelope-page encoder that sets release: synth adsr → orange, drum envelope → gray */
export function releaseEncoderFor(kind: TrackKind): EncoderColor {
  return kind === 'drums' ? 'white' : 'orange'
}

/** where the envelope-page knobs rest before a twist. must equal PAGE_BASE.envelope in perform/stage.ts */
export const ENVELOPE_HOME = 0.5

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0)

/** a twist of `a.encoder` on `page`, landing on track `ch` (the focused track) or the master. returns the
 *  effect slot whose params it moved (for change notifications), else null */
export function applyEncoderCue(
  master: Master,
  ch: TrackChannel | undefined,
  a: EncoderCue,
  page: EncoderPage,
  t: number,
): FxTarget | null {
  const dur = cueDuration(a)
  switch (page) {
    case 'masterFx':
      if (master.fx.id !== 'none')
        return master.fx.setParam(FX_PARAM_INDEX[a.encoder], a.value, t, dur) ? 'master' : null
      master.setParam(MASTER_FX[a.encoder], a.value, t, dur)
      return null
    case 'eq': {
      const p = MASTER_EQ[a.encoder]
      if (p) master.setParam(p, a.value, t, dur)
      return null
    }
    case 'envelope': {
      // decay / release knobs stretch the preview envelope around the song's own length; attack / sustain
      // have no preview equivalent
      if (!ch) return null
      const rel = releaseEncoderFor(ch.state.kind)
      if (a.encoder === 'green' || a.encoder === rel)
        ch.setEncoder('orange', clamp01(ch.home.orange + (a.value - ENVELOPE_HOME)), t, dur)
      return null
    }
    case 'fx':
      return ch?.setFxParam(FX_PARAM_INDEX[a.encoder], a.value, t, dur) ? (ch.index as FxTarget) : null
    case 'lfo':
      return null
    default: {
      if (ch && ch.state.kind !== 'drums') {
        const fe = engineFilterEncoder(ch.state.engine)
        if (fe !== 'blue' && a.encoder === fe) {
          ch.setToneKnob(a.value, ch.home[fe], t, dur)
          return null
        }
      }
      ch?.setEncoder(a.encoder, a.value, t, dur)
      return null
    }
  }
}

/** ramp length of an encoder cue, seconds (0 = a quick glide) */
export function cueDuration(a: EncoderCue): number {
  return Number.isFinite(a.duration) ? Math.max(0, Math.min(30, a.duration as number)) : 0
}

// param keys name the AudioParam a call moves, so a performance twist can hold off automation on the same
// param while it runs. track keys: 'tone' (blue + filter) · 'green' · 'white' (fx amount) · 'orange' ·
// 'fx:<index>' (effect params); master keys are 'm:<param>' and 'm:fx:<index>' (master effect params).

/** the param an encoder twist on `page` moves (null when nothing ramps). `track` = the kind / engine of the
 *  track it lands on, so the release knob (gray on drums) and an engine's own filter knob map like
 *  applyEncoderCue maps them. `masterFx` = a master effect is running (the masterFx page twists its params) */
export function cueParamKey(
  page: EncoderPage,
  enc: EncoderColor,
  track?: { kind: TrackKind; engine: string | undefined },
  masterFx = false,
): string | null {
  switch (page) {
    case 'masterFx':
      return masterFx ? `m:fx:${FX_PARAM_INDEX[enc]}` : `m:${MASTER_FX[enc]}`
    case 'eq': {
      const p = MASTER_EQ[enc]
      return p ? `m:${p}` : null
    }
    case 'envelope':
      return enc === 'green' || enc === (track ? releaseEncoderFor(track.kind) : 'orange') ? 'orange' : null
    case 'fx':
      return `fx:${FX_PARAM_INDEX[enc]}`
    case 'lfo':
      return null
    default:
      if (enc === 'blue' || (track && track.kind !== 'drums' && engineFilterEncoder(track.engine) === enc))
        return 'tone'
      return enc
  }
}

/** the param an automation lane on `trackIndex` (-1 = master) moves (null: not driven by cues) */
export function automationParamKey(trackIndex: number, target: AutomationTarget): string | null {
  if (trackIndex >= 0) {
    switch (target.kind) {
      case 'encoder':
        return target.encoder === 'blue' ? 'tone' : target.encoder
      case 'filter':
        return 'tone'
      case 'fx':
        return 'white'
      default:
        return null
    }
  }
  switch (target.kind) {
    case 'encoder':
      return `m:${MASTER_FX[target.encoder]}`
    case 'fx':
      return 'm:fx3'
    default:
      return null
  }
}

/** one automation value (0..1) for track `ch`, or the master when `ch` is undefined */
export function applyAutomation(
  master: Master,
  tape: TapeTricks | null,
  ch: TrackChannel | undefined,
  target: AutomationTarget,
  v: number,
  t: number,
  stepSec: number,
): void {
  switch (target.kind) {
    case 'encoder':
      if (ch) ch.setEncoder(target.encoder, v, t)
      else master.setParam(MASTER_FX[target.encoder], v, t)
      break
    case 'volume':
      if (ch) ch.setVolume(v, t)
      else master.setAutoVolume(v, t)
      break
    case 'filter':
      if (ch) ch.setFilter(v, t)
      else master.setFilter(v, t)
      break
    case 'fx':
      if (ch) ch.setEncoder('white', v, t)
      else master.setParam('fx3', v, t)
      break
    case 'tapeSpeed':
      // value = tape rate (1 = normal; the generator dips to ~0.55 before drops). a running tape trick keeps
      // the tape until it hands back, then the lane's latest rate takes over
      tape?.automate(v, t, stepSec / 2)
      break
  }
}
