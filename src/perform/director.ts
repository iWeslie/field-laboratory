// turns a song into a choreographed OP–1 field performance: what a skilled player would press, twist and
// say, as DeviceAction cues on the song timeline. pure + deterministic for the same song + options.
// the choreography itself lives in choreo-live.ts (one focused instrument) and choreo-tape.ts (live mix of
// the device's own tape); stage.ts holds what both share.
import { ENCODERS } from '../core/types'
import type {
  DeviceAction,
  EncoderPage,
  FxParams,
  MasterParam,
  PerformanceCue,
  PerformanceScript,
  Song,
} from '../core/types'
import { live } from './choreo-live'
import { fxHome, masterFxDef, masterHome } from './fxmoves'
import { tapeMix } from './choreo-tape'
import { hash } from './prng'
import { CueSheet, TRACK_IDS, clamp, songBars, type Idx } from './sheet'
import { BAR, LINE_GAP, MASTER_BASE, baseline, finale, makeCtx, songPan, songVolume, touch } from './stage'

export { MASTER_BASE, introLine } from './stage'

export interface DirectorOptions {
  /** 0..1 how much showing-off: encoder twists, mode hopping, tape tricks */
  flair?: number
  tapeTricks?: boolean
  narrate?: boolean
  /** 'live' (default): the device plays one focused track at a time — choreograph focus switches + encoder
   *  twists on that instrument. 'tape': the device plays back its own 4-track tape — choreograph mixer rides,
   *  mutes, master fx / eq sweeps and tape tricks. */
  target?: 'live' | 'tape'
}

const DEFAULT_FLAIR = 0.6

export function buildPerformance(song: Song, opts: DirectorOptions = {}): PerformanceScript {
  const bars = songBars(song)
  const target = opts.target === 'tape' ? 'tape' : 'live'

  if (bars === 0 || !Array.isArray(song.tracks) || song.tracks.length < 4 || song.tracks.some((t) => !t)) {
    const sheet = new CueSheet(bars * BAR)
    sheet.add(0, { type: 'screen', view: 'boot' })
    sheet.add(0, { type: 'screen', view: 'idle' })
    return { songId: song.id, cues: sheet.cues(), lengthSteps: bars * BAR }
  }

  const seed = hash(`${Number.isFinite(song.seed) ? song.seed : song.id}:${target}`)
  const c = makeCtx(song, bars, seed, clamp(opts.flair ?? DEFAULT_FLAIR, 0, 1), opts.tapeTricks !== false)
  if (target === 'live') live(c)
  else tapeMix(c)
  finale(c)
  baseline(c)
  if (opts.narrate !== false) c.voice.flush(c.sheet, Math.max(2, Math.floor(bars / 2)), LINE_GAP)
  return { songId: song.id, cues: c.sheet.cues(), lengthSteps: c.L }
}

/** the track the device should be playing at `step` (last focus cue at or before it) */
export function focusAt(script: PerformanceScript, step: number): Idx {
  let focus: Idx = 0
  for (const cue of script.cues) {
    if (cue.step > step) break
    if (cue.action.type === 'focus') focus = cue.action.track
  }
  return focus
}

const SOUND_ENC = /^enc:(engine|envelope|fx|lfo):/

/** the latched device state at `step` as actions (mode, page, focus, mixer, encoders of the current sound…)
 *  so a performance started mid-song looks and sounds like it had been running. */
export function catchUp(script: PerformanceScript, step: number): DeviceAction[] {
  const latch = new Map<string, DeviceAction>()
  for (const cue of script.cues) {
    if (cue.step >= step) break
    const a = cue.action
    switch (a.type) {
      case 'focus':
        latch.set('focus', a)
        // sound-page encoder values belong to the sound that was focused before (the master fx / eq pages are
        // global and stay); the focus resets the page too
        for (const k of [...latch.keys()])
          if (SOUND_ENC.test(k) || k === 'mode' || k === 'track' || k === 'screen') latch.delete(k)
        break
      case 'mode':
        latch.set('mode', a)
        latch.delete('track')
        latch.delete('screen')
        break
      case 'track':
        latch.set('track', a)
        latch.delete('screen')
        break
      case 'screen':
        latch.set('screen', a)
        break
      case 'engine':
      case 'fx':
      case 'volume':
      case 'mute':
      case 'pan':
        latch.set(`${a.type}:${a.track}`, a)
        break
      case 'master':
        latch.set(`master:${a.param}`, a)
        break
      case 'masterFx':
        // the effect first: master fx page twists after it land on its params
        latch.set('master', a)
        break
      case 'encoder':
        latch.set(`enc:${a.page ?? 'engine'}:${a.encoder}`, { ...a, duration: 0.1 })
        break
      default:
        break
    }
  }
  // master moves pull the screen to the master page: they go before the page is restored
  const rank = (k: string): number =>
    k === 'focus'
      ? 0
      : k.startsWith('master')
        ? 1
        : k === 'mode'
          ? 2
          : k === 'track'
            ? 3
            : k === 'screen'
              ? 4
              : k.startsWith('engine') || k.startsWith('fx')
                ? 5
                : 6
  return [...latch.entries()].sort((a, b) => rank(a[0]) - rank(b[0])).map(([, a]) => a)
}

/** a copy of `script` with the catch-up state inserted at `step` (ahead of the cues already there) */
export function withCatchUp(script: PerformanceScript, step: number): PerformanceScript {
  if (!(step > 0)) return script
  const at = Math.min(step, script.lengthSteps)
  const head = catchUp(script, at).map((action): PerformanceCue => ({ step: at, action }))
  if (!head.length) return script
  const i = script.cues.findIndex((c) => c.step >= at)
  const cues = i < 0 ? [...script.cues, ...head] : [...script.cues.slice(0, i), ...head, ...script.cues.slice(i)]
  return { ...script, cues }
}

export interface RestoreOptions {
  /** macros fired: mutes, master fx1 / eq high and tape speed may be bent */
  macros?: boolean
  /** effect pages something twisted outside the script (macros): their knobs go home too */
  pages?: readonly EncoderPage[]
  /** the sound the device plays now: fx page knobs land on it (without it the fx page is left alone) */
  focus?: Idx
}

/** actions that put the mixer (and anything else the script or macros bend) back to the song's own values */
export function restoreActions(
  song: Song,
  script: PerformanceScript | null,
  opts: RestoreOptions = {},
): DeviceAction[] {
  if (!Array.isArray(song.tracks) || song.tracks.length < 4) return []
  const vol = new Set<Idx>()
  const mute = new Set<Idx>()
  const pan = new Set<Idx>()
  const master = new Set<MasterParam>()
  const pages = new Set<EncoderPage>(opts.pages ?? [])
  let swapped = false
  for (const cue of script?.cues ?? []) {
    const a = cue.action
    touch(a, vol, mute, pan, master)
    if (a.type === 'encoder' && (a.page === 'fx' || a.page === 'masterFx')) pages.add(a.page)
    else if (a.type === 'masterFx') swapped = true
  }
  if (opts.macros) {
    for (const t of TRACK_IDS) mute.add(t)
    master.add('fx1')
    master.add('eqHigh')
  }
  const out: DeviceAction[] = []
  for (const t of TRACK_IDS) {
    if (!song.tracks[t]) continue
    if (vol.has(t)) out.push({ type: 'volume', track: t, value: songVolume(song, t) })
    if (mute.has(t)) out.push({ type: 'mute', track: t, muted: !!song.tracks[t].muted })
    if (pan.has(t)) out.push({ type: 'pan', track: t, value: songPan(song, t) })
  }
  for (const p of master) out.push({ type: 'master', param: p, value: MASTER_BASE[p] })
  // the song's own master effect, then its knobs (after the master params: on the field both are cc 70–73)
  const mdef = masterFxDef(song)
  if (swapped && mdef) out.push({ type: 'masterFx', fx: mdef.id })
  const mh = masterHome(song)
  if (pages.has('masterFx') && mh) out.push(...homeTwists(mh, 'masterFx'))
  const fh = opts.focus !== undefined ? fxHome(song, opts.focus) : null
  if (pages.has('fx') && fh) out.push(...homeTwists(fh, 'fx'))
  if (opts.macros) out.push({ type: 'tape', trick: 'speed', amount: 1 })
  return out
}

function homeTwists(home: FxParams, page: 'fx' | 'masterFx'): DeviceAction[] {
  return ENCODERS.map((encoder, i): DeviceAction => ({ type: 'encoder', encoder, value: home[i], duration: 0.1, page }))
}
