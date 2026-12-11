// the director's shared stage: song context, normalised sections, the opening and closing moments, the
// step-0 mixer baseline and a few lane readings (filter moves, tape-speed dips).
import type {
  AutomationPoint,
  DeviceAction,
  EncoderPage,
  MasterParam,
  ScaleId,
  Section,
  SectionName,
  Song,
  StyleId,
} from '../core/types'
import { getStyle, keyName } from '../music'
import {
  CueSheet,
  Narrator,
  NoteIndex,
  TRACK_IDS,
  clamp,
  clamp01,
  cleanPoints,
  laneValue,
  stepSeconds,
  type Idx,
} from './sheet'

export const BAR = 16
/** never two narration lines within a bar (the budget keeps the average at one every two bars) */
export const LINE_GAP = 16

/** where the master section rests between sweeps */
export const MASTER_BASE: Record<MasterParam, number> = {
  fx1: 0.25,
  fx2: 0.5,
  fx3: 0.5,
  fx4: 0.5,
  eqLow: 0.5,
  eqMid: 0.5,
  eqHigh: 0.5,
}

/** assumed resting value of non-engine encoder pages (the song only stores engine-page values) */
export const PAGE_BASE: Record<EncoderPage, number> = {
  engine: 0.5,
  envelope: 0.5,
  fx: 0.4,
  lfo: 0.5,
  masterFx: 0.25,
  eq: 0.5,
}

export interface Sec {
  i: number
  name: SectionName
  from: number
  to: number
  bars: number
  energy: number
  /** tracks that sound in this section (note starts or notes ringing in) */
  active: Idx[]
}

/** a dip of a tape-speed lane: the song's own tape stop */
export interface Dip {
  start: number
  end: number
}

export interface Ctx {
  song: Song
  flair: number
  tricks: boolean
  /** length in steps */
  L: number
  stepSec: number
  seed: number
  sheet: CueSheet
  voice: Narrator
  notes: NoteIndex
  secs: Sec[]
  dips: Dip[]
  /** mixer state at step 0 (the tape mix may start with tracks down or muted) */
  initVol: number[]
  initMuted: boolean[]
}

export function makeCtx(song: Song, bars: number, seed: number, flair: number, tricks: boolean): Ctx {
  const notes = new NoteIndex(song)
  return {
    song,
    flair,
    tricks,
    L: bars * BAR,
    stepSec: stepSeconds(song),
    seed,
    sheet: new CueSheet(bars * BAR),
    voice: new Narrator(),
    notes,
    secs: sections(song, bars, notes),
    dips: tapeDips(song),
    initVol: TRACK_IDS.map((t) => songVolume(song, t)),
    initMuted: TRACK_IDS.map((t) => !!song.tracks[t].muted),
  }
}

export const songVolume = (song: Song, t: Idx): number => clamp01(song.tracks[t]?.volume ?? 0.8)
export const songPan = (song: Song, t: Idx): number => clamp(song.tracks[t]?.pan ?? 0, -1, 1)
export const easeIn = (x: number): number => clamp01(x) * clamp01(x)

// ---------------------------------------------------------------- sections

function isIdx(n: unknown): n is Idx {
  return n === 0 || n === 1 || n === 2 || n === 3
}

/** sorted, gap-free, overlap-free sections covering the whole song (a single verse if there are none) */
function sections(song: Song, bars: number, notes: NoteIndex): Sec[] {
  const raw = (Array.isArray(song.sections) ? song.sections : [])
    .filter((s): s is Section => !!s && Number.isFinite(s.startBar) && Number.isFinite(s.endBar))
    .map((s) => ({ s, a: clamp(Math.floor(s.startBar), 0, bars), b: clamp(Math.ceil(s.endBar), 0, bars) }))
    .filter((x) => x.b > x.a)
    .sort((x, y) => x.a - y.a)
  const out: { s: Section | null; a: number; b: number }[] = []
  for (const x of raw) {
    const prev = out[out.length - 1]
    if (prev) {
      if (x.a < prev.b) x.a = prev.b
      if (x.b <= x.a) continue
      if (x.a > prev.b) prev.b = x.a
    }
    out.push(x)
  }
  if (!out.length) out.push({ s: null, a: 0, b: bars })
  out[0].a = 0
  out[out.length - 1].b = bars
  return out.map((x, i) => {
    const from = x.a * BAR
    const to = x.b * BAR
    const hinted = (x.s?.activeTracks ?? [0, 1, 2, 3]).filter(isIdx)
    const active = notes.empty ? hinted : TRACK_IDS.filter((t) => notes.has(t, from, to))
    return { i, name: x.s?.name ?? 'verse', from, to, bars: x.b - x.a, energy: clamp01(x.s?.energy ?? 0.5), active }
  })
}

/** a section that lands like a drop: named so, right after a build, or a big energy jump into a chorus */
export function isDropLike(sec: Sec, prev: Sec | undefined): boolean {
  if (sec.name === 'drop') return true
  if (!prev) return false
  if (prev.name === 'build' && sec.name !== 'break' && sec.name !== 'outro') return true
  return sec.name === 'chorus' && sec.energy - prev.energy >= 0.2
}

// ---------------------------------------------------------------- lanes

/** where tape-speed lanes dip below 0.8 (the generator bakes tape stops into automation) */
function tapeDips(song: Song): Dip[] {
  const dips: Dip[] = []
  for (const lane of Array.isArray(song.automation) ? song.automation : []) {
    if (lane?.target?.kind !== 'tapeSpeed') continue
    const pts = cleanPoints(lane.points)
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]
      const b = pts[i + 1]
      if (a.value < 0.95 || b.value >= 0.8) continue
      const start = a.curve === 'hold' ? b.step : a.step
      const back = pts.slice(i + 1).find((p) => p.value >= 0.95)
      dips.push({ start, end: back ? back.step : b.step })
    }
  }
  return dips
}

/** the song's own tape stop that ends right at `E`, if any */
export function dipBefore(c: Ctx, E: number): Dip | null {
  return c.dips.find((d) => Math.abs(d.end - E) <= 1 && d.start >= E - BAR && d.start < E) ?? null
}

/** filter lanes the field hears as its master eq (the master's own lane, or the live track's) */
export function eqLane(c: Ctx, t: Idx | null): AutomationPoint[] | null {
  const lanes = Array.isArray(c.song.automation) ? c.song.automation : []
  for (const want of t === null ? [-1] : [-1, t]) {
    const lane = lanes.find((l) => l?.target?.kind === 'filter' && l.trackIndex === want)
    const pts = lane ? cleanPoints(lane.points) : []
    if (pts.length >= 2) return pts
  }
  return null
}

/** stretches of [from, to) where a lane really moves (≥ 0.15 overall, ≥ 8 steps) */
export function laneMoves(
  points: AutomationPoint[],
  from: number,
  to: number,
): { from: number; to: number; rising: boolean }[] {
  const out: { from: number; to: number; rising: boolean }[] = []
  let start: number | null = null
  const close = (end: number): void => {
    if (start === null) return
    const a = laneValue(points, start)
    const b = laneValue(points, end)
    let lo = Math.min(a, b)
    let hi = Math.max(a, b)
    for (let x = start; x <= end; x += 2) {
      const v = laneValue(points, x)
      lo = Math.min(lo, v)
      hi = Math.max(hi, v)
    }
    if (end - start >= 8 && hi - lo >= 0.15) out.push({ from: start, to: end, rising: b >= a })
    start = null
  }
  for (let x = from; x < to; x += 2) {
    const moving = Math.abs(laneValue(points, Math.min(to, x + 2)) - laneValue(points, x)) > 0.002
    if (moving && start === null) start = x
    else if (!moving) close(x)
  }
  close(to)
  return out
}

// ---------------------------------------------------------------- moments

const STYLE_FALLBACK: Record<StyleId, string> = {
  lofi: 'lo-fi tape',
  boombap: 'boom bap',
  synthwave: 'synthwave',
  house: 'house',
  techno: 'techno',
  ambient: 'ambient drift',
  citypop: 'city pop',
  dnb: 'drum & bass',
  chiptune: 'chiptune',
  glitch: 'glitch',
}
const NOTE_FALLBACK = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b']
const SCALE_FALLBACK: Partial<Record<ScaleId, string>> = {
  harmonicMinor: 'harmonic minor',
  pentatonicMajor: 'pentatonic major',
  pentatonicMinor: 'pentatonic minor',
}

function styleLabel(id: StyleId): string {
  try {
    const name = getStyle(id)?.name
    if (name) return name.toLowerCase()
  } catch {
    /* music module not ready: use our own names */
  }
  return STYLE_FALLBACK[id] ?? String(id)
}

function keyLabel(song: Song): string {
  try {
    const name = keyName(song.key, song.scale)
    if (name) return name.toLowerCase()
  } catch {
    /* fall through */
  }
  const note = NOTE_FALLBACK[((Math.round(song.key) % 12) + 12) % 12] ?? 'c'
  return `${note} ${SCALE_FALLBACK[song.scale] ?? song.scale}`
}

/** "84 bpm. a minor. lo-fi tape." */
export function introLine(song: Song): string {
  const bpm = Number.isFinite(song.bpm) && song.bpm > 0 ? Math.round(song.bpm) : 120
  return `${bpm} bpm. ${keyLabel(song)}. ${styleLabel(song.styleId)}.`
}

/** boot, tempo screen + the intro line, tape mode, track select (mode / track actions flash their keys) */
export function preroll(c: Ctx, track: Idx): void {
  const { sheet } = c
  sheet.add(0, { type: 'screen', view: 'boot' })
  sheet.press(0, 'play')
  sheet.add(1, { type: 'screen', view: 'tempo' })
  c.voice.force(1, introLine(c.song))
  sheet.add(2, { type: 'mode', mode: 'tape' })
  sheet.add(3, { type: 'track', track })
}

/** "fin." on the last 16th; stop + the idle screen when the song ends (cues at the very end fire after the
 *  last step, and never inside a loop) */
export function finale(c: Ctx): void {
  c.voice.force(Math.max(0, c.L - 1), 'fin.')
  c.sheet.add(c.L, { type: 'transport', state: 'stop' })
  c.sheet.add(c.L, { type: 'screen', view: 'idle' })
}

export function touch(a: DeviceAction, vol: Set<Idx>, mute: Set<Idx>, pan: Set<Idx>, master: Set<MasterParam>): void {
  if (a.type === 'volume') vol.add(a.track)
  else if (a.type === 'mute') mute.add(a.track)
  else if (a.type === 'pan') pan.add(a.track)
  else if (a.type === 'master') master.add(a.param)
}

/** step 0: put every mixer / master value the script bends at its starting point */
export function baseline(c: Ctx): void {
  const vol = new Set<Idx>()
  const mute = new Set<Idx>()
  const pan = new Set<Idx>()
  const master = new Set<MasterParam>()
  for (const a of c.sheet.actions()) touch(a, vol, mute, pan, master)
  const out: DeviceAction[] = []
  for (const t of TRACK_IDS) {
    if (vol.has(t) || c.initVol[t] !== songVolume(c.song, t))
      out.push({ type: 'volume', track: t, value: c.initVol[t] })
    if (mute.has(t) || c.initMuted[t] !== !!c.song.tracks[t].muted)
      out.push({ type: 'mute', track: t, muted: c.initMuted[t] })
    if (pan.has(t)) out.push({ type: 'pan', track: t, value: songPan(c.song, t) })
  }
  for (const p of master) out.push({ type: 'master', param: p, value: MASTER_BASE[p] })
  // `first` puts them ahead of everything else at step 0 (only the opening focus cue comes earlier)
  for (const a of out) c.sheet.add(0, a, true)
}

/** volume cues every `every` steps from v0 to v1 over [from, to] */
export function ramp(c: Ctx, t: Idx, from: number, to: number, v0: number, v1: number, every: number): void {
  if (to <= from) {
    c.sheet.volume(from, t, v1)
    return
  }
  for (let x = from; x < to; x += every) c.sheet.volume(x, t, v0 + (v1 - v0) * ((x - from) / (to - from)))
  c.sheet.volume(to, t, v1)
}
