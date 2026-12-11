// animation-only side state of the virtual device (not part of the DeviceVisualState contract):
// encoder sweep timing, the track whose notes are on the keys, pans, master params, the last tape trick.
// a tiny zustand store for things react draws, plus a plain mutable object for per-frame reads.
import { create } from 'zustand'
import type {
  EncoderColor,
  EncoderPage,
  FxId,
  MasterParam,
  SynthEngineId,
  DrumEngineId,
  TapeTrick,
} from '../core/types'

export type TrackIndex = 0 | 1 | 2 | 3

/** which master-section screen the mixer shows: T2 eq · T3 master fx · T4 master out */
export type MasterPage = 'eq' | 'fx' | 'out'

/** every parameter page a screen can show: the midi encoder pages plus screens with their own knobs */
export type ScreenPage = EncoderPage | 'tape' | 'mixer' | 'out' | 'tempo' | 'seq'
export const SCREEN_PAGES: ScreenPage[] = [
  'engine',
  'envelope',
  'fx',
  'lfo',
  'masterFx',
  'eq',
  'tape',
  'mixer',
  'out',
  'tempo',
  'seq',
]

/** default knob easing when an action gives no duration (seconds) */
export const DEFAULT_SWEEP = 0.12

export interface DeviceAnimState {
  /** last sweep duration per encoder, seconds (drives the knob transition) */
  sweep: Record<EncoderColor, number>
  /** track whose notes are on the keys right now (key fill color) */
  keyTrack: TrackIndex
  /** mixer pans -1..1 */
  pan: [number, number, number, number]
  /** master section 0..1 */
  master: Record<MasterParam, number>
  /** per-track engine / fx overrides from performance cues */
  engines: [string | null, string | null, string | null, string | null]
  fxs: [string | null, string | null, string | null, string | null]
  /** master effect override from {type:'masterFx'} cues */
  masterFx: string | null
  /** what the 'master' view shows */
  masterPage: MasterPage
  /** last tape trick (performance.now() ms) */
  trick: { trick: TapeTrick; amount: number; at: number } | null
}

export function initialAnim(): DeviceAnimState {
  return {
    sweep: { blue: DEFAULT_SWEEP, green: DEFAULT_SWEEP, white: DEFAULT_SWEEP, orange: DEFAULT_SWEEP },
    keyTrack: 0,
    pan: [0, 0, 0, 0],
    master: { fx1: 0.5, fx2: 0.5, fx3: 0.5, fx4: 0.5, eqLow: 0.5, eqMid: 0.5, eqHigh: 0.5 },
    engines: [null, null, null, null],
    fxs: [null, null, null, null],
    masterFx: null,
    masterPage: 'fx',
    trick: null,
  }
}

export const useDeviceAnim = create<DeviceAnimState>(() => initialAnim())

export function setEngineOverride(track: TrackIndex, engine: SynthEngineId | DrumEngineId): void {
  const engines = [...useDeviceAnim.getState().engines] as DeviceAnimState['engines']
  engines[track] = engine
  useDeviceAnim.setState({ engines })
}

export function setFxOverride(track: TrackIndex, fx: FxId): void {
  const fxs = [...useDeviceAnim.getState().fxs] as DeviceAnimState['fxs']
  fxs[track] = fx
  useDeviceAnim.setState({ fxs })
}

// ---------------------------------------------------------------- per-frame live values

interface Sweep {
  from: number
  to: number
  t0: number
  dur: number
}

/** t0 of a page knob nobody has turned yet */
const NEVER = -1e12

interface Live {
  sweeps: Record<EncoderColor, Sweep>
  /** the same knobs remembered per parameter page (the field's encoders are endless: each page keeps its own) */
  pages: Record<ScreenPage, Record<EncoderColor, Sweep>>
  /** last transport step boundary + when it arrived */
  step: number
  stepAt: number
  stepMs: number
  playing: boolean
  /** synthetic level envelope from note events (for when there is no preview audio) */
  kick: number
  kickAt: number
  trackKick: [number, number, number, number]
  trackKickAt: [number, number, number, number]
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now())

function freshSweep(v: number, t0 = 0): Sweep {
  return { from: v, to: v, t0, dur: 0 }
}

function freshPage(): Record<EncoderColor, Sweep> {
  return {
    blue: freshSweep(0.5, NEVER),
    green: freshSweep(0.5, NEVER),
    white: freshSweep(0.5, NEVER),
    orange: freshSweep(0.5, NEVER),
  }
}

function freshPages(): Record<ScreenPage, Record<EncoderColor, Sweep>> {
  const out = {} as Record<ScreenPage, Record<EncoderColor, Sweep>>
  for (const p of SCREEN_PAGES) out[p] = freshPage()
  return out
}

export const live: Live = {
  sweeps: { blue: freshSweep(0.5), green: freshSweep(0.5), white: freshSweep(0.5), orange: freshSweep(0.5) },
  pages: freshPages(),
  step: 0,
  stepAt: 0,
  stepMs: 125,
  playing: false,
  kick: 0,
  kickAt: 0,
  trackKick: [0, 0, 0, 0],
  trackKickAt: [0, 0, 0, 0],
}

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
/** same feel as the css knob transition */
const easeOut = (p: number): number => 1 - Math.pow(1 - p, 3)

function sweepValue(s: Sweep, t: number): number {
  if (s.dur <= 0 || t >= s.t0 + s.dur) return s.to
  if (t <= s.t0) return s.from
  return s.from + (s.to - s.from) * easeOut((t - s.t0) / s.dur)
}

/** start an encoder sweep from wherever it is now; `page` also moves that page's remembered knob */
export function startSweep(
  color: EncoderColor,
  to: number,
  durSec: number,
  at = now(),
  page?: ScreenPage | null,
): void {
  const from = encoderValueAt(color, at)
  const dur = Math.max(0, durSec) * 1000
  live.sweeps[color] = { from, to: clamp01(to), t0: at, dur }
  if (page) movePage(page, color, to, durSec, at)
}

/** move one page's knob without touching the physical encoder (master cues, eq cues) */
export function movePage(page: ScreenPage, color: EncoderColor, to: number, durSec: number, at = now()): void {
  const p = live.pages[page]
  if (!p) return
  const from = pageValueAt(page, color, at)
  p[color] = { from, to: clamp01(to), t0: at, dur: Math.max(0, durSec) * 1000 }
}

/** interpolated encoder value for drawing (follows the knob animation) */
export function encoderValueAt(color: EncoderColor, t = now()): number {
  return sweepValue(live.sweeps[color], t)
}

/** a page's remembered knob value (0.5 until someone turns it) */
export function pageValueAt(page: ScreenPage, color: EncoderColor, t = now()): number {
  return sweepValue(live.pages[page][color], t)
}

/** true once the knob was turned on this page (since the last forgetPages) */
export function pageMoved(page: ScreenPage, color: EncoderColor): boolean {
  return live.pages[page][color].t0 > NEVER / 2
}

/** 0..1 recency of a page knob's last move: 1 while it sweeps, then decays to 0 over ~1.5 s */
export function pageTouched(page: ScreenPage, color: EncoderColor, t = now()): number {
  const s = live.pages[page][color]
  if (s.t0 < NEVER / 2 || t < s.t0) return 0
  const end = s.t0 + s.dur
  if (t <= end) return 1
  const k = 1 - (t - end) / 1500
  return k > 0 ? k : 0
}

/** how much a page should trust its knob over its live source: 1 for ~2.5 s after a move, then fades out */
export function pageRecency(page: ScreenPage, color: EncoderColor, t = now()): number {
  const s = live.pages[page][color]
  if (s.t0 < NEVER / 2 || t < s.t0) return 0
  const age = t - (s.t0 + s.dur)
  if (age <= 2500) return 1
  const k = 1 - (age - 2500) / 800
  return k > 0 ? k : 0
}

/** tell a page what its knob shows when nobody turns it, so the first twist starts from there.
 *  sticky pages keep a turned value for good; live pages (backed by audio state) re-seed once the twist is old */
export function seedPage(page: ScreenPage, color: EncoderColor, v: number, sticky: boolean, t = now()): void {
  const s = live.pages[page][color]
  if (s.t0 > NEVER / 2 && (sticky || pageRecency(page, color, t) > 0)) return
  s.from = clamp01(v)
  s.to = s.from
  s.dur = 0
}

/** the instrument changed: its pages fall back to the new sound's own values */
export function forgetPages(pages: ScreenPage[]): void {
  for (const p of pages) {
    const pg = live.pages[p]
    for (const c of Object.keys(pg) as EncoderColor[]) pg[c] = freshSweep(pg[c].to, NEVER)
  }
}

/** a note hit: bumps the synthetic level envelope */
export function kickLevel(track: TrackIndex, velocity: number, t = now()): void {
  const v = clamp01(velocity / 127) * (track === 0 ? 1 : 0.75)
  const cur = syntheticLevel(t)
  live.kick = Math.max(cur, v)
  live.kickAt = t
  const tk = trackSynthetic(track, t)
  live.trackKick[track] = Math.max(tk, v)
  live.trackKickAt[track] = t
}

/** decaying envelope of recent note hits, 0..1 */
export function syntheticLevel(t = now()): number {
  return live.kick * Math.exp(-(t - live.kickAt) / 220)
}

export function trackSynthetic(track: TrackIndex, t = now()): number {
  return live.trackKick[track] * Math.exp(-(t - live.trackKickAt[track]) / 260)
}

/** record a transport step boundary (learns the step duration) */
export function noteStep(step: number, t = now()): void {
  const ds = step - live.step
  const dt = t - live.stepAt
  if (live.playing && ds > 0 && ds <= 4 && dt > 10 && dt < 4000) live.stepMs = live.stepMs * 0.6 + (dt / ds) * 0.4
  live.step = step
  live.stepAt = t
}

export function noteTransport(playing: boolean, step: number, t = now()): void {
  live.playing = playing
  if (Number.isFinite(step)) {
    live.step = Math.max(0, step)
    live.stepAt = t
  }
}

/** best guess of the audible step (float) from bus step events */
export function interpolatedStep(t = now()): number {
  if (!live.playing) return live.step
  return live.step + Math.min(0.999, Math.max(0, (t - live.stepAt) / live.stepMs))
}

export function resetLive(enc: Record<EncoderColor, number>): void {
  for (const c of Object.keys(live.sweeps) as EncoderColor[]) live.sweeps[c] = freshSweep(enc[c] ?? 0.5)
  live.pages = freshPages()
  live.step = 0
  live.stepAt = 0
  live.playing = false
  live.kick = 0
  live.trackKick = [0, 0, 0, 0]
}
