// library: every composed song in a te.com/store-style grid. quick preview, filters, sort,
// .mid / .json export and .json import. small helpers here are shared with the song detail page.
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactElement } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ENCODERS,
  type AutomationLane,
  type AutomationPoint,
  type AutomationTarget,
  type Chord,
  type CoverSpec,
  type DrumEngineId,
  type DrumVoice,
  type EncoderValues,
  type FxId,
  type FxParams,
  type LfoId,
  type NoteEvent,
  type ScaleId,
  type Section,
  type SectionName,
  type Song,
  type StyleId,
  type SynthEngineId,
  type Track,
  type TrackKind,
} from '../core/types'
import { flushPersist, useApp, useStorageHealth } from '../state/store'
import { STYLES, SCALE_NAMES, keyName, pcName } from '../music'
import { playSong, stopAll } from '../perform/live'
import { downloadSongMidi } from '../midi/smf'
import { Button, Empty, FilterBar, SectionHead, Select } from '../ui/components/kit'
import { Cover } from '../ui/components/Cover'
import { toast } from '../ui/components/Toast'
import { usePageTheme, usePlayhead } from '../ui/hooks'
import './library.css'

// ---------------------------------------------------------------- shared helpers

/** te store pages are white */
export const LIBRARY_THEME = { bg: '#ffffff' }

const NOTE_FALLBACK = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const DAY_MS = 24 * 60 * 60 * 1000

export function plural(n: number, word: string, many = word + 's'): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? word : many}`
}

export function errText(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  return msg.toLowerCase()
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

export function styleLabel(id: string): string {
  return STYLES.find((s) => s.id === id)?.name ?? id
}

export function styleDescription(id: string): string {
  return STYLES.find((s) => s.id === id)?.description ?? ''
}

/** "A minor", tolerant of a music module that is not ready yet */
export function keyLabel(song: Song): string {
  try {
    const k = keyName(song.key, song.scale)
    if (k) return k
  } catch {
    /* fall through */
  }
  return `${NOTE_FALLBACK[song.key] ?? '?'} ${scaleLabel(song.scale)}`
}

/** "Eb" / "F#": spelled for the song's scale when given (flat keys use flats) */
export function pitchClassLabel(pc: number, scale?: ScaleId): string {
  try {
    const n = pcName(pc, scale ? { key: pc, scale } : undefined)
    if (n) return n
  } catch {
    /* fall through */
  }
  return NOTE_FALLBACK[((pc % 12) + 12) % 12]
}

export function scaleLabel(scale: ScaleId): string {
  return SCALE_NAMES[scale] ?? scale
}

/** total length in 16th steps */
export function songSteps(song: Song): number {
  return Math.max(0, song.bars) * 16
}

/** one 16th = 15 / bpm seconds */
export function songSeconds(song: Song): number {
  return song.bpm > 0 ? (songSteps(song) * 15) / song.bpm : 0
}

/** 192 -> "3:12", 3725 -> "1:02:05" */
export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** "14 oct 2026 · 09:41" */
export function formatDate(ms: number): string {
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return '—'
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} · ${hh}:${mm}`
}

/** "deep house · 122 bpm · A minor" */
export function songSummary(song: Song): string {
  return `${styleLabel(song.styleId)} · ${Math.round(song.bpm)} bpm · ${keyLabel(song)}`
}

export function songTitle(song: Song): string {
  return song.title.trim() || 'untitled'
}

export function noteCount(song: Song): number {
  return song.tracks.reduce((n, t) => n + t.notes.length, 0)
}

// ---------------------------------------------------------------- playback

export function useIsPlaying(id: string | undefined): boolean {
  return useApp((s) => !!id && s.transport.playing && s.transport.songId === id)
}

export function stopPreview(): void {
  try {
    stopAll()
  } catch (err) {
    console.warn('[library] stop failed', err)
  }
}

export function startPreview(song: Song, fromStep?: number): void {
  if (noteCount(song) === 0) {
    toast('this song has no notes. nothing to play.')
    return
  }
  const fail = (err: unknown) => toast(`preview failed. ${errText(err)}`, 'error')
  try {
    Promise.resolve(playSong(song, fromStep)).catch(fail)
  } catch (err) {
    fail(err)
  }
}

export function togglePreview(song: Song, playing: boolean): void {
  if (playing) stopPreview()
  else startPreview(song)
}

// ---------------------------------------------------------------- files

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

/** returns false (and toasts) when the export failed */
export function exportSongMidi(song: Song): boolean {
  try {
    downloadSongMidi(song)
    return true
  } catch (err) {
    toast(`export failed. ${errText(err)}`, 'error')
    return false
  }
}

const LIBRARY_FORMAT = 'field-lab/library'
const MAX_IMPORT_BYTES = 20 * 1024 * 1024
const MAX_IMPORT_SONGS = 2000
const MIDI_EXPORT_GAP_MS = 450

function dateStamp(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function libraryJson(songs: Song[]): string {
  return JSON.stringify({
    format: LIBRARY_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    count: songs.length,
    songs,
  })
}

export function exportLibraryJson(songs: Song[]): void {
  downloadBlob(new Blob([libraryJson(songs)], { type: 'application/json' }), `field-lab-library-${dateStamp()}.json`)
}

// ---------------------------------------------------------------- import validation

type Obj = Record<string, unknown>
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x)
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const isStr = (x: unknown): x is string => typeof x === 'string'
const oneOf = <T extends string>(list: readonly T[], x: unknown): x is T =>
  typeof x === 'string' && (list as readonly string[]).includes(x)
const nonNull = <T,>(x: T | null): x is T => x !== null

const STYLE_IDS: readonly StyleId[] = [
  'lofi',
  'boombap',
  'synthwave',
  'house',
  'techno',
  'ambient',
  'citypop',
  'dnb',
  'chiptune',
  'glitch',
]
const SCALE_IDS: readonly ScaleId[] = [
  'major',
  'minor',
  'dorian',
  'phrygian',
  'lydian',
  'mixolydian',
  'harmonicMinor',
  'pentatonicMajor',
  'pentatonicMinor',
  'blues',
]
const SECTION_NAMES: readonly SectionName[] = ['intro', 'verse', 'build', 'drop', 'break', 'chorus', 'bridge', 'outro']
const TRACK_KINDS: readonly TrackKind[] = ['drums', 'bass', 'chords', 'lead', 'pad', 'arp']
const DEFAULT_KINDS: readonly TrackKind[] = ['drums', 'bass', 'chords', 'lead']
const FX_IDS: readonly FxId[] = [
  'cwo',
  'delay',
  'fazer',
  'grid',
  'mother',
  'nitro',
  'phone',
  'punch',
  'spring',
  'terminal',
  'none',
]
const LFO_IDS: readonly LfoId[] = ['bend', 'crank', 'element', 'midi', 'random', 'tremolo', 'value']
const SYNTH_ENGINES: readonly SynthEngineId[] = [
  'dimension',
  'dna',
  'digital',
  'drwave',
  'fm',
  'phase',
  'pulse',
  'string',
  'cluster',
  'vocoder',
  'voltage',
  'sampler',
]
const DRUM_ENGINES: readonly DrumEngineId[] = ['drum sampler', 'dbox', 'dsynth']
const DRUM_VOICES: readonly DrumVoice[] = [
  'kick',
  'kick2',
  'snare',
  'snare2',
  'rim',
  'clap',
  'hatClosed',
  'hatOpen',
  'tomLow',
  'tomHigh',
  'shaker',
  'ride',
  'crash',
  'perc',
  'fx',
]
const CURVES: readonly NonNullable<AutomationPoint['curve']>[] = ['linear', 'hold', 'exp']

function normalizeNote(x: unknown): NoteEvent | null {
  if (!isObj(x) || !isNum(x.step) || !isNum(x.pitch) || x.step < 0) return null
  const note: NoteEvent = {
    step: x.step,
    length: isNum(x.length) && x.length > 0 ? x.length : 1,
    pitch: clamp(Math.round(x.pitch), 0, 127),
    velocity: isNum(x.velocity) ? clamp(Math.round(x.velocity), 1, 127) : 100,
  }
  if (oneOf(DRUM_VOICES, x.drum)) note.drum = x.drum
  return note
}

function normalizeEncoders(x: unknown): EncoderValues {
  const src = isObj(x) ? x : {}
  const v = (k: string) => (isNum(src[k]) ? clamp(src[k] as number, 0, 1) : 0.5)
  const out = {} as EncoderValues
  for (const c of ENCODERS) out[c] = v(c)
  return out
}

/** four 0..1 effect params, or undefined (the effect's defaults) */
function normalizeFxParams(x: unknown): FxParams | undefined {
  return Array.isArray(x) && x.length === 4 && x.every(isNum) ? (x.map((v) => clamp(v, 0, 1)) as FxParams) : undefined
}

function normalizeMasterFx(x: unknown): Song['masterFx'] {
  if (!isObj(x) || !oneOf(FX_IDS, x.id) || x.id === 'none') return undefined
  const params = normalizeFxParams(x.params)
  return params ? { id: x.id, params } : undefined
}

function normalizeTrack(x: unknown, i: 0 | 1 | 2 | 3): Track | null {
  if (!isObj(x) || !Array.isArray(x.notes)) return null
  const kind: TrackKind = i === 0 ? 'drums' : oneOf(TRACK_KINDS, x.kind) ? x.kind : DEFAULT_KINDS[i]
  const engineOk = i === 0 ? oneOf(DRUM_ENGINES, x.engine) : oneOf(SYNTH_ENGINES, x.engine)
  const track: Track = {
    id: isStr(x.id) && x.id ? x.id : `t${i + 1}`,
    index: i,
    name: isStr(x.name) ? x.name : kind,
    kind,
    engine: engineOk ? (x.engine as Track['engine']) : i === 0 ? 'dbox' : 'digital',
    fx: oneOf(FX_IDS, x.fx) ? x.fx : 'none',
    lfo: oneOf(LFO_IDS, x.lfo) ? x.lfo : 'value',
    midiChannel: isNum(x.midiChannel) ? clamp(Math.round(x.midiChannel), 1, 16) : i + 1,
    volume: isNum(x.volume) ? clamp(x.volume, 0, 1) : 0.8,
    pan: isNum(x.pan) ? clamp(x.pan, -1, 1) : 0,
    muted: x.muted === true,
    octave: isNum(x.octave) ? clamp(Math.round(x.octave), -2, 2) : 0,
    encoders: normalizeEncoders(x.encoders),
    notes: x.notes
      .map(normalizeNote)
      .filter(nonNull)
      .sort((a, b) => a.step - b.step),
  }
  const fxParams = track.fx !== 'none' ? normalizeFxParams(x.fxParams) : undefined
  if (fxParams) track.fxParams = fxParams
  return track
}

function normalizeSection(x: unknown): Section | null {
  if (!isObj(x) || !oneOf(SECTION_NAMES, x.name) || !isNum(x.startBar) || !isNum(x.endBar) || x.endBar <= x.startBar)
    return null
  return {
    name: x.name,
    startBar: Math.max(0, Math.round(x.startBar)),
    endBar: Math.round(x.endBar),
    energy: isNum(x.energy) ? clamp(x.energy, 0, 1) : 0.5,
    activeTracks: Array.isArray(x.activeTracks)
      ? x.activeTracks.filter((t): t is number => isNum(t) && t >= 0 && t <= 3)
      : [0, 1, 2, 3],
  }
}

function normalizeChord(x: unknown): Chord | null {
  if (!isObj(x) || !isNum(x.step) || !isNum(x.length)) return null
  return {
    step: x.step,
    length: x.length,
    symbol: isStr(x.symbol) ? x.symbol : '',
    name: isStr(x.name) ? x.name : '',
    pitches: Array.isArray(x.pitches) ? x.pitches.filter(isNum) : [],
  }
}

function normalizeTarget(x: unknown): AutomationTarget | null {
  if (!isObj(x)) return null
  if (x.kind === 'encoder') return oneOf(ENCODERS, x.encoder) ? { kind: 'encoder', encoder: x.encoder } : null
  if (x.kind === 'volume' || x.kind === 'filter' || x.kind === 'fx' || x.kind === 'tapeSpeed') return { kind: x.kind }
  return null
}

function normalizeLane(x: unknown): AutomationLane | null {
  if (!isObj(x) || !isStr(x.id) || !isNum(x.trackIndex) || !Array.isArray(x.points)) return null
  const target = normalizeTarget(x.target)
  if (!target) return null
  const points = x.points
    .map((p): AutomationPoint | null => {
      if (!isObj(p) || !isNum(p.step) || !isNum(p.value)) return null
      const pt: AutomationPoint = { step: p.step, value: clamp(p.value, 0, 1) }
      if (oneOf(CURVES, p.curve)) pt.curve = p.curve
      return pt
    })
    .filter(nonNull)
  return { id: x.id, trackIndex: clamp(Math.round(x.trackIndex), -1, 3), target, points }
}

function normalizeCover(x: unknown): CoverSpec | null {
  if (!isObj(x) || !isNum(x.variant) || !isNum(x.seed) || !Array.isArray(x.colors)) return null
  return { variant: x.variant, seed: x.seed, colors: x.colors.filter(isStr) }
}

/** validate + normalize one song from untrusted json. null when it can't be rendered safely. */
export function normalizeSong(x: unknown, now = Date.now()): Song | null {
  if (!isObj(x)) return null
  if (!isStr(x.id) || !x.id.trim() || !oneOf(STYLE_IDS, x.styleId) || !oneOf(SCALE_IDS, x.scale)) return null
  if (!isNum(x.bpm) || x.bpm < 20 || x.bpm > 400) return null
  if (!isNum(x.key) || !Number.isInteger(x.key) || x.key < 0 || x.key > 11) return null
  if (!isNum(x.bars) || x.bars < 1 || x.bars > 2048) return null
  if (!Array.isArray(x.tracks) || x.tracks.length !== 4) return null
  const tracks = ([0, 1, 2, 3] as const).map((i) => normalizeTrack((x.tracks as unknown[])[i], i))
  if (tracks.some((t) => t === null)) return null
  const cover = normalizeCover(x.cover)
  if (!cover) return null
  const createdAt = isNum(x.createdAt) ? x.createdAt : now
  const masterFx = normalizeMasterFx(x.masterFx)
  const song: Song = {
    id: x.id,
    title: isStr(x.title) ? x.title.slice(0, 80) : 'untitled',
    styleId: x.styleId,
    seed: isNum(x.seed) ? x.seed : 0,
    bpm: x.bpm,
    swing: isNum(x.swing) ? clamp(x.swing, 0, 1) : 0,
    key: x.key as Song['key'],
    scale: x.scale,
    bars: Math.round(x.bars),
    beatsPerBar: 4,
    sections: Array.isArray(x.sections) ? x.sections.map(normalizeSection).filter(nonNull) : [],
    chords: Array.isArray(x.chords) ? x.chords.map(normalizeChord).filter(nonNull) : [],
    tracks: tracks as Song['tracks'],
    automation: Array.isArray(x.automation) ? x.automation.map(normalizeLane).filter(nonNull) : [],
    cover,
    tags: Array.isArray(x.tags) ? x.tags.filter(isStr) : [],
    description: isStr(x.description) ? x.description : '',
    favorite: x.favorite === true,
    createdAt,
    updatedAt: isNum(x.updatedAt) ? x.updatedAt : createdAt,
  }
  if (masterFx) song.masterFx = masterFx
  return song
}

export type ImportResult = { ok: true; songs: Song[]; skipped: number } | { ok: false; error: string }

/** accepts a library export ({songs: [...]}), a bare array of songs, or a single song */
export function parseLibrary(text: string): ImportResult {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { ok: false, error: 'not a valid .json file.' }
  }
  const list: unknown[] | null = Array.isArray(data)
    ? data
    : isObj(data) && Array.isArray(data.songs)
      ? data.songs
      : isObj(data) && Array.isArray(data.tracks)
        ? [data]
        : null
  if (!list) return { ok: false, error: 'no songs found in this file.' }
  if (list.length > MAX_IMPORT_SONGS) return { ok: false, error: `too many songs (max ${MAX_IMPORT_SONGS}).` }
  const now = Date.now()
  const songs = list.map((x) => normalizeSong(x, now)).filter(nonNull)
  return { ok: true, songs, skipped: list.length - songs.length }
}

export interface MergeResult {
  songs: Song[]
  added: number
  updated: number
  unchanged: number
}

/** merge by id: same id replaces the existing song in place, new ids go on top (newest first) */
export function mergeSongs(existing: Song[], incoming: Song[]): MergeResult {
  const pending = new Map<string, Song>()
  for (const s of incoming) pending.set(s.id, s)
  let updated = 0
  let unchanged = 0
  const kept = existing.map((s) => {
    const next = pending.get(s.id)
    if (!next) return s
    pending.delete(s.id)
    if (JSON.stringify(next) === JSON.stringify(s)) {
      unchanged++
      return s
    }
    updated++
    return next
  })
  const fresh = [...pending.values()].sort((a, b) => b.createdAt - a.createdAt)
  return { songs: [...fresh, ...kept], added: fresh.length, updated, unchanged }
}

function importSummary(m: MergeResult, skipped: number): string {
  const parts = [`${m.added} added`]
  if (m.updated) parts.push(`${m.updated} updated`)
  if (m.unchanged) parts.push(`${m.unchanged} unchanged`)
  if (skipped) parts.push(`${skipped} skipped`)
  return `imported. ${parts.join(' · ')}`
}

// ---------------------------------------------------------------- tile

/** te's store "+": a hairline cross in a 10-unit box. turns 45° into "×" (stop) while the song plays. */
export function PlusGlyph(): ReactElement {
  return (
    <svg viewBox="0 0 20 20" aria-hidden>
      <path
        d="M10 0 V20 M0 10 H20"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

/** thin progress line along the bottom of the image well while this song plays */
function TileProgress({ song }: { song: Song }): ReactElement {
  const step = usePlayhead()
  const pct = clamp(step / Math.max(1, songSteps(song)), 0, 1) * 100
  return <span className="lib-progress" style={{ width: pct + '%' }} />
}

type BadgeTone = 'black' | 'yellow' | 'outline'

/** pill badges pinned top-right of an image well (te: "reduced price", "new") */
export function SongBadges({ song, playing }: { song: Song; playing: boolean }): ReactElement | null {
  const badges: { label: string; tone: BadgeTone }[] = []
  if (playing) badges.push({ label: 'playing', tone: 'black' })
  if (Date.now() - song.createdAt < DAY_MS) badges.push({ label: 'new', tone: 'yellow' })
  if (song.favorite) badges.push({ label: 'favorite', tone: 'outline' })
  if (!badges.length) return null
  return (
    <div className="lib-badges">
      {badges.slice(0, 2).map((b) => (
        <span key={b.label} className={`lib-badge lib-badge-${b.tone}`}>
          {b.tone === 'black' && <i className="lib-badge-dot" />}
          {b.label}
        </span>
      ))}
    </div>
  )
}

/** the "price" line of a song: style + tempo */
export function songPrice(song: Song): string {
  return `${styleLabel(song.styleId)} · ${Math.round(song.bpm)} bpm`
}

export type TileSpan = 3 | 6

/** te.com/store tile: image well (260 units, contain) | name + price under it, hairline "+" on the right */
export function SongTile({ song, span }: { song: Song; span: TileSpan | 'wide' | 'narrow' }): ReactElement {
  const playing = useIsPlaying(song.id)
  const cols = span === 'wide' ? 6 : span === 'narrow' ? 3 : span
  const title = songTitle(song)
  const href = `/library/${encodeURIComponent(song.id)}`
  return (
    <div className={`lib-tile lib-span-${cols}` + (playing ? ' is-playing' : '')}>
      <Link to={href} className="lib-tile-image" tabIndex={-1} aria-hidden>
        <span className="lib-cover">
          <Cover spec={song.cover} title={title} />
        </span>
        <SongBadges song={song} playing={playing} />
        {playing && <TileProgress song={song} />}
      </Link>
      <Link to={href} className="lib-tile-details">
        <h2 className="lib-tile-name">{title}</h2>
        <span className="lib-tile-price tnum">{songPrice(song)}</span>
      </Link>
      <button
        type="button"
        className="lib-add"
        aria-label={playing ? `stop ${title}` : `preview ${title}`}
        aria-pressed={playing}
        title={playing ? 'stop' : 'preview'}
        onClick={() => togglePreview(song, playing)}
      >
        <PlusGlyph />
      </button>
    </div>
  )
}

/** te's store rhythm: rows of 6+6, 6+3+3 and 3+3+3+3. every row fills the 12 columns. */
const SPAN_ROWS: TileSpan[][] = [
  [6, 6],
  [6, 6],
  [6, 3, 3],
  [6, 6],
  [6, 3, 3],
  [3, 3, 3, 3],
  [6, 3, 3],
  [6, 6],
  [3, 3, 3, 3],
]

/** a short last row keeps te's shapes (6 | 6+6 | 6+3+3) instead of leaving stray 3s */
const SPAN_TAIL: TileSpan[][] = [[], [6], [6, 6], [6, 3, 3]]

/** spans for n tiles in te's rhythm */
export function tileSpans(n: number): TileSpan[] {
  const out: TileSpan[] = []
  for (let r = 0; out.length < n; r++) {
    const row = SPAN_ROWS[r % SPAN_ROWS.length]
    const left = n - out.length
    out.push(...(left >= row.length ? row : SPAN_TAIL[left]))
  }
  return out
}

// ---------------------------------------------------------------- filters + sort

type FilterId = 'all' | 'favorites' | StyleId
type SortId = 'newest' | 'oldest' | 'tempo' | 'title'

const SORTS: { value: SortId; label: string }[] = [
  { value: 'newest', label: 'newest' },
  { value: 'oldest', label: 'oldest' },
  { value: 'tempo', label: 'tempo' },
  { value: 'title', label: 'title' },
]

/** tiles rendered before "show more" kicks in */
const PAGE_SIZE = 48

function parseFilter(raw: string | null): FilterId {
  if (raw === 'favorites') return 'favorites'
  if (oneOf(STYLE_IDS, raw)) return raw
  return 'all'
}

function parseSort(raw: string | null): SortId {
  return SORTS.some((s) => s.value === raw) ? (raw as SortId) : 'newest'
}

function filterSongs(songs: Song[], filter: FilterId): Song[] {
  if (filter === 'all') return songs
  if (filter === 'favorites') return songs.filter((s) => s.favorite)
  return songs.filter((s) => s.styleId === filter)
}

export function sortSongs(list: Song[], sort: SortId): Song[] {
  const out = [...list]
  const newest = (a: Song, b: Song) => b.createdAt - a.createdAt
  switch (sort) {
    case 'oldest':
      return out.sort((a, b) => a.createdAt - b.createdAt)
    case 'tempo':
      return out.sort((a, b) => a.bpm - b.bpm || newest(a, b))
    case 'title':
      return out.sort((a, b) => songTitle(a).localeCompare(songTitle(b), 'en', { sensitivity: 'base' }) || newest(a, b))
    default:
      return out.sort(newest)
  }
}

function filterLabel(filter: FilterId): string {
  return filter === 'all' ? 'all songs' : filter === 'favorites' ? 'favorites' : styleLabel(filter)
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

// ---------------------------------------------------------------- export / import panel

function IoPanel({
  songs,
  visible,
  filter,
  onImport,
  onClose,
}: {
  songs: Song[]
  visible: Song[]
  filter: FilterId
  onImport: () => void
  onClose: () => void
}): ReactElement {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const sizeKb = useMemo(() => Math.max(1, Math.round(JSON.stringify(songs).length / 1024)), [songs])

  const exportMidi = async (list: Song[]) => {
    if (!list.length || progress) return
    setProgress({ done: 0, total: list.length })
    if (list.length > 1)
      toast(`exporting ${plural(list.length, 'file')}. allow multiple downloads if the browser asks.`)
    let done = 0
    for (const song of list) {
      if (!alive.current) return
      if (!exportSongMidi(song)) break
      done++
      setProgress({ done, total: list.length })
      if (done < list.length) await wait(MIDI_EXPORT_GAP_MS)
    }
    if (!alive.current) return
    setProgress(null)
    if (done === list.length) toast(`exported ${plural(done, '.mid file')}.`, 'success')
    else if (done > 0) toast(`exported ${done} of ${list.length}.`, 'error')
  }

  const exportJson = () => {
    if (!songs.length) return
    try {
      exportLibraryJson(songs)
      toast(`library saved. ${plural(songs.length, 'song')}.`, 'success')
    } catch (err) {
      toast(`export failed. ${errText(err)}`, 'error')
    }
  }

  const midiLabel = progress
    ? `exporting ${progress.done} / ${progress.total}…`
    : filter === 'all'
      ? 'export all .mid'
      : `export ${visible.length} .mid`

  return (
    <section className="lib-io" aria-label="export and import">
      <SectionHead
        label="export / import"
        right={
          <button type="button" className="lib-quiet discreet" onClick={onClose}>
            close
          </button>
        }
      />
      <div className="lib-io-grid">
        <div className="lib-io-cell">
          <span className="lib-io-title">midi files</span>
          <p className="lib-io-desc">
            {filter === 'all'
              ? 'one standard midi file per song: tempo track + T1–T4.'
              : `the current filter (${filterLabel(filter)}), one standard midi file per song.`}
          </p>
          <Button
            tone="link"
            size="sm"
            block={false}
            disabled={!visible.length || !!progress}
            onClick={() => void exportMidi(visible)}
          >
            {midiLabel}
          </Button>
        </div>
        <div className="lib-io-cell">
          <span className="lib-io-title">backup</span>
          <p className="lib-io-desc tnum">
            {plural(songs.length, 'song')} · {sizeKb} kB. device settings are not included.
          </p>
          <Button tone="link" size="sm" block={false} disabled={!songs.length} onClick={exportJson}>
            export library .json
          </Button>
        </div>
        <div className="lib-io-cell">
          <span className="lib-io-title">restore</span>
          <p className="lib-io-desc">merges a .json backup into this library. songs with the same id are replaced.</p>
          <Button tone="link" size="sm" block={false} onClick={onImport}>
            import .json
          </Button>
        </div>
        <div className="lib-io-cell">
          <span className="lib-io-title">storage</span>
          <p className="lib-io-desc">
            songs live in this browser only. clearing site data erases them, so back up now and then.
          </p>
          <span className="lib-io-desc lib-io-jp" lang="ja">
            ローカル保存
          </span>
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- page

export function Library(): ReactElement {
  usePageTheme(LIBRARY_THEME)
  const navigate = useNavigate()
  const songs = useApp((s) => s.songs)
  const [params, setParams] = useSearchParams()
  const filter = parseFilter(params.get('filter'))
  const sort = parseSort(params.get('sort'))
  const ioOpen = params.get('export') === '1'
  const [limit, setLimit] = useState(PAGE_SIZE)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => setLimit(PAGE_SIZE), [filter, sort])

  const setParam = (key: string, value: string | null, replace = true) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value === null) next.delete(key)
        else next.set(key, value)
        return next
      },
      { replace },
    )

  // only styles that actually have songs, in catalogue order (unknown ids last)
  const items = useMemo(() => {
    const present = new Set(songs.map((s) => s.styleId))
    const order = [
      ...STYLE_IDS.filter((id) => present.has(id)),
      ...[...present].filter((id) => !STYLE_IDS.includes(id)),
    ]
    return [
      { id: 'all' as FilterId, label: 'all songs' },
      { id: 'favorites' as FilterId, label: 'favorites' },
      ...order.map((id) => ({ id: id as FilterId, label: styleLabel(id) })),
    ]
  }, [songs])

  const visible = useMemo(() => sortSongs(filterSongs(songs, filter), sort), [songs, filter, sort])
  const shown = visible.slice(0, limit)
  const spans = useMemo(() => tileSpans(shown.length), [shown.length])
  const nonFavorites = songs.filter((s) => !s.favorite).length
  const storage = useStorageHealth((h) => h.status)

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_IMPORT_BYTES) {
      toast('file is too large (max 20 mb).', 'error')
      return
    }
    let text: string
    try {
      text = await file.text()
    } catch {
      toast('could not read that file.', 'error')
      return
    }
    const res = parseLibrary(text)
    if (!res.ok) {
      toast(res.error, 'error')
      return
    }
    if (!res.songs.length) {
      toast(
        res.skipped
          ? `nothing imported. ${plural(res.skipped, 'entry', 'entries')} not valid.`
          : 'no songs in this file.',
        'error',
      )
      return
    }
    // one atomic write instead of n addSong calls (keeps currentSongId and persists once)
    const merged = mergeSongs(useApp.getState().songs, res.songs)
    useApp.setState({ songs: merged.songs })
    // the write is usually done already (structural); make sure, then tell the truth about it
    if (flushPersist() === 'full') {
      toast('imported, but library storage is full. these songs are lost on reload. export a backup.', 'error')
      return
    }
    toast(importSummary(merged, res.skipped), 'success')
  }

  const clearNonFavorites = () => {
    const victims = useApp.getState().songs.filter((s) => !s.favorite)
    if (!victims.length) return
    const all = victims.length === useApp.getState().songs.length
    const msg = all
      ? `remove all ${plural(victims.length, 'song')}? none of them are favorites. this can't be undone.`
      : `remove ${plural(victims.length, 'song')} that ${victims.length === 1 ? 'is' : 'are'} not favorites? this can't be undone.`
    if (!window.confirm(msg)) return
    const ids = new Set(victims.map((s) => s.id))
    const { transport } = useApp.getState()
    if (transport.songId && ids.has(transport.songId) && (transport.playing || transport.performing)) stopPreview()
    useApp.setState((s) => ({
      songs: s.songs.filter((x) => !ids.has(x.id)),
      currentSongId: s.currentSongId && ids.has(s.currentSongId) ? null : s.currentSongId,
    }))
    toast(`removed ${plural(victims.length, 'song')}.`, 'success')
  }

  const openImport = () => fileRef.current?.click()

  // the panel sits under the grid: arriving through the header's "export midi" link scrolls it into view once
  const ioRef = useRef<HTMLDivElement>(null)
  const ioScrolled = useRef(false)
  useEffect(() => {
    if (!ioOpen) {
      ioScrolled.current = false
      return
    }
    if (ioScrolled.current) return
    ioScrolled.current = true
    const el = ioRef.current
    if (el && el.getBoundingClientRect().top > window.innerHeight) el.scrollIntoView({ block: 'start' })
  }, [ioOpen])

  return (
    <div className="page lib">
      <h1 className="sr-only">library</h1>
      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => void onFile(e)} />

      <FilterBar
        items={items}
        value={filter}
        onChange={(id) => setParam('filter', id === 'all' ? null : id, false)}
        count={<span className="tnum">{plural(visible.length, 'song')}</span>}
      />
      {/* te on phones: a centred "shop ⌄" picker over the category name instead of the row */}
      <div className="lib-mcat mobile-only">
        <label className="lib-mcat-pick">
          library
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M18 9 L12 15 L6 9" fill="none" stroke="currentColor" strokeWidth="1" />
          </svg>
          <select
            value={filter}
            aria-label="category"
            onChange={(e) => {
              const id = e.target.value as FilterId
              setParam('filter', id === 'all' ? null : id, false)
            }}
          >
            {items.map((it) => (
              <option key={it.id} value={it.id}>
                {it.label}
              </option>
            ))}
          </select>
        </label>
        <p className="lib-mcat-title">{items.find((it) => it.id === filter)?.label ?? 'all songs'}</p>
      </div>

      {songs.length === 0 ? (
        <Empty
          action={
            <div className="lib-empty-actions">
              <Button onClick={() => navigate('/compose')}>compose</Button>
              <button type="button" className="lib-quiet discreet" onClick={openImport}>
                or import a .json backup
              </button>
            </div>
          }
        >
          no songs yet. compose one.
        </Empty>
      ) : visible.length === 0 ? (
        <Empty
          action={
            <button type="button" className="lib-link" onClick={() => setParam('filter', null, false)}>
              show all songs
            </button>
          }
        >
          {filter === 'favorites' ? 'no favorites yet.' : `no ${filterLabel(filter)} songs.`}
        </Empty>
      ) : (
        <div className="lib-grid">
          {shown.map((song, i) => (
            <SongTile key={song.id} song={song} span={spans[i] ?? 3} />
          ))}
        </div>
      )}

      {visible.length > shown.length && (
        <div className="lib-more">
          <Button tone="outline" size="sm" block={false} onClick={() => setLimit((n) => n + PAGE_SIZE)}>
            show more · {visible.length - shown.length} left
          </Button>
        </div>
      )}

      {songs.length > 0 && (
        <div className="lib-foot">
          {storage === 'ok' ? (
            <span className="tnum">{plural(songs.length, 'song')} · stored in this browser</span>
          ) : (
            <span className="lib-foot-warn tnum">
              {storage === 'full' ? 'storage full' : 'storage blocked'} · new changes are not saved.{' '}
              <button type="button" className="lib-quiet discreet" onClick={() => exportLibraryJson(songs)}>
                export a backup
              </button>
            </span>
          )}
          <span className="lib-foot-tools">
            {songs.length > 1 && (
              <label className="lib-sort">
                <span>sort</span>
                <Select value={sort} options={SORTS} onChange={(v) => setParam('sort', v === 'newest' ? null : v)} />
              </label>
            )}
            <button
              type="button"
              className={'lib-quiet discreet' + (ioOpen ? ' is-active' : '')}
              aria-expanded={ioOpen}
              onClick={() => setParam('export', ioOpen ? null : '1')}
            >
              export / import {ioOpen ? '−' : '+'}
            </button>
            {nonFavorites > 0 && (
              <button type="button" className="lib-quiet discreet" onClick={clearNonFavorites}>
                clear non-favorites ({nonFavorites})
              </button>
            )}
          </span>
        </div>
      )}

      {ioOpen && (
        <div ref={ioRef} className="lib-io-wrap">
          <IoPanel
            songs={songs}
            visible={visible}
            filter={filter}
            onImport={openImport}
            onClose={() => setParam('export', null)}
          />
        </div>
      )}
    </div>
  )
}
