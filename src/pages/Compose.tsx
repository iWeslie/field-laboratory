// /compose — the automatic songwriting console.
// pick a style, turn the four encoders, generate. every generation lands in the library (it doubles as history).
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import type {
  DrumEngineId,
  FxId,
  GenerateOptions,
  NoteEvent,
  PitchClass,
  ScaleId,
  Song,
  StyleId,
  StylePreset,
  SynthEngineId,
  Track,
} from '../core/types'
import { useApp, useCurrentSong } from '../state/store'
import {
  STYLES,
  SCALE_NAMES,
  NOTE_NAMES,
  generateSong,
  mutateSong,
  regenerateTrack,
  keyName,
  swingPercent,
} from '../music'
import { playSong, stopAll } from '../perform/live'
import { transport } from '../audio/transport'
import { audio, type TrackParams } from '../audio/engine'
import { downloadSongMidi, songSlug } from '../midi/smf'
import { Empty, Slider, Toggle } from '../ui/components/kit'
import { Encoder } from '../ui/components/Encoder'
import { FX_IDS, defaultFxParams } from '../fx/registry'
import { TrackFxParams } from './fx/TrackFxParams'
import {
  ChevronIcon,
  LabelSelect,
  OptionChips,
  StockLine,
  StoreHeading,
  StoreNav,
  StoreTile,
  type NavItem,
} from './fx/store'
import { Cover } from '../ui/components/Cover'
import { PianoRoll } from '../ui/components/PianoRoll'
import { StepGrid } from '../ui/components/StepGrid'
import { Arrangement } from '../ui/components/Arrangement'
import { Scope } from '../ui/components/Scope'
import { toast } from '../ui/components/Toast'
import { useHotkey, usePageTheme, usePlayhead, usePreviewSpace } from '../ui/hooks'
import './compose.css'

// ---------------------------------------------------------------- constants

/** module-level so the theme hook sees a stable object */
const THEME = { bg: '#ffffff', ink: '#0f0e12', ink2: '#4d4d4d', ink3: '#767676' }
const NARROW_MQ = '(max-width: 767px)'
const STEPS_PER_BAR = 16
/** bars shown at once in the piano roll */
const ROLL_WINDOW = 8
const LENGTHS = [16, 32, 48, 64] as const
const OCTAVES = [-2, -1, 0, 1, 2]
const FALLBACK_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const SYNTH_ENGINES: SynthEngineId[] = [
  'cluster',
  'digital',
  'dimension',
  'dna',
  'drwave',
  'fm',
  'phase',
  'pulse',
  'sampler',
  'string',
  'vocoder',
  'voltage',
]
const DRUM_ENGINES: DrumEngineId[] = ['drum sampler', 'dbox', 'dsynth']
const FX_LIST: FxId[] = ['none', ...FX_IDS]
/** t1..t4 accents, same order as the encoders */
const TRACK_COLORS = ['var(--op-blue)', 'var(--op-green)', 'var(--op-white)', 'var(--op-orange)']
/** oled colors for the svg screen (css vars are fine in svg fill) */
const OLED = {
  blue: 'var(--op-blue)',
  green: 'var(--op-green)',
  white: 'var(--op-white)',
  orange: 'var(--op-orange)',
  dim: '#3a3a3a',
  grey: '#8a8a8a',
}

/** where the green + white encoders start for each style */
const FEEL: Record<StyleId, { energy: number; complexity: number }> = {
  lofi: { energy: 0.42, complexity: 0.45 },
  boombap: { energy: 0.58, complexity: 0.5 },
  synthwave: { energy: 0.62, complexity: 0.4 },
  house: { energy: 0.7, complexity: 0.45 },
  techno: { energy: 0.8, complexity: 0.35 },
  ambient: { energy: 0.22, complexity: 0.55 },
  citypop: { energy: 0.55, complexity: 0.7 },
  dnb: { energy: 0.85, complexity: 0.6 },
  chiptune: { energy: 0.7, complexity: 0.55 },
  glitch: { energy: 0.65, complexity: 0.85 },
}

/** a 16-step hit pattern per style: the tile glyph + the screen preview */
const PATTERN: Record<StyleId, string> = {
  lofi: 'x...x.x...x..x..',
  boombap: 'x..x..x.x.x...x.',
  synthwave: 'x...x...x...x...',
  house: 'x...x.x.x...x.x.',
  techno: 'x.x.x.xxx.x.x.xx',
  ambient: 'x.......x.......',
  citypop: 'x..x..x...x.x...',
  dnb: 'x.x...x..xx...x.',
  chiptune: 'x.x.x.x.xx.x.x.x',
  glitch: 'xx..x.xxx..x.x.x',
}
const FALLBACK_PATTERN = 'x...x...x...x...'

// ---------------------------------------------------------------- types + helpers

type KeyOpt = PitchClass | 'auto'
type ScaleOpt = ScaleId | 'auto'
type BarsOpt = number | 'auto'
type TrackIndex = 0 | 1 | 2 | 3

interface Params {
  bpm: number
  /** tempo left to the generator (style range + seed) until the tempo encoder is turned */
  bpmAuto: boolean
  /** encoder values 0..1 */
  energy: number
  complexity: number
  swing: number
  key: KeyOpt
  scale: ScaleOpt
  bars: BarsOpt
}

const DEFAULT_PARAMS: Params = {
  bpm: 100,
  bpmAuto: true,
  energy: 0.6,
  complexity: 0.5,
  swing: 0,
  key: 'auto',
  scale: 'auto',
  bars: 'auto',
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const clamp01 = (v: number) => clamp(v, 0, 1)
const pad2 = (n: number) => String(n).padStart(2, '0')
const pct = (v: number) => String(Math.round(v * 100))
const randomSeed = () => 1 + Math.floor(Math.random() * 99999)

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`
}

/** seconds per 16th step */
const stepSec = (bpm: number) => 15 / Math.max(1, bpm)
const songSeconds = (song: Song) => Math.max(1, song.bars) * STEPS_PER_BAR * stepSec(song.bpm)

function noteNames(): string[] {
  return NOTE_NAMES.length === 12 ? NOTE_NAMES : FALLBACK_NOTES
}

function scaleLabel(id: ScaleId): string {
  return SCALE_NAMES[id] ?? id.replace(/([A-Z])/g, ' $1').toLowerCase()
}

function safeKeyName(key: PitchClass, scale: ScaleId): string {
  try {
    return keyName(key, scale)
  } catch {
    return `${noteNames()[key] ?? '?'} ${scaleLabel(scale)}`
  }
}

function findStyle(id: string | null | undefined): StylePreset | null {
  if (!id) return null
  return STYLES.find((s) => s.id === id) ?? null
}

/** song swing (0..0.5) <-> orange encoder (0..1) */
const swingToEnc = (swing: number) => clamp01(swing / 0.5)
const encToSwing = (v: number) => clamp01(v) * 0.5

function bpmRange(style: StylePreset | null): [number, number] {
  if (!style) return [60, 180]
  const [a, b] = style.bpmRange
  return a <= b ? [a, b] : [b, a]
}

function paramsFor(style: StylePreset, prev?: Params): Params {
  const feel = FEEL[style.id] ?? { energy: 0.6, complexity: 0.5 }
  const [lo, hi] = bpmRange(style)
  return {
    bpm: Math.round((lo + hi) / 2),
    bpmAuto: true,
    energy: feel.energy,
    complexity: feel.complexity,
    swing: swingToEnc(style.swing),
    key: prev?.key ?? 'auto',
    scale: prev && prev.scale !== 'auto' && style.scales.includes(prev.scale) ? prev.scale : 'auto',
    bars: prev?.bars ?? 'auto',
  }
}

function buildOptions(style: StylePreset, p: Params, seed: number): GenerateOptions {
  return {
    styleId: style.id,
    seed,
    bpm: p.bpmAuto ? undefined : p.bpm,
    energy: p.energy,
    complexity: p.complexity,
    swing: encToSwing(p.swing),
    key: p.key === 'auto' ? undefined : p.key,
    scale: p.scale === 'auto' ? undefined : p.scale,
    bars: p.bars === 'auto' ? undefined : p.bars,
  }
}

function sectionAt(song: Song, bar: number): string | null {
  return song.sections.find((s) => bar >= s.startBar && bar < s.endBar)?.name ?? null
}

/** immutable update of one track (tracks[i].index === i by contract) */
function withTrack(song: Song, i: number, fn: (t: Track) => Track): Song {
  const tracks = song.tracks.map((t, idx) => (idx === i ? fn(t) : t)) as Song['tracks']
  return { ...song, tracks }
}

/** instant feedback on the preview synth; the store write follows. only for this song: another song
 *  playing (library, a show) keeps its own mix */
function mix(songId: string, i: number, p: TrackParams): void {
  try {
    if (transportPlaying() && transport.song?.id !== songId) return
    audio?.setTrack(i as TrackIndex, p)
  } catch {
    /* preview not ready yet */
  }
}

async function start(song: Song, fromStep?: number): Promise<void> {
  try {
    await playSong(song, fromStep)
  } catch (err) {
    console.error(err)
    toast('playback failed. check your audio output.', 'error')
  }
}

function stop(): void {
  try {
    stopAll()
  } catch (err) {
    console.error(err)
  }
}

/** library titles, so a new song does not repeat one */
function takenTitles(): string[] {
  return useApp.getState().songs.map((s) => s.title)
}

function transportPlaying(): boolean {
  try {
    return !!transport?.playing
  } catch {
    return false
  }
}

/** first bar of the piano-roll window that contains `bar` */
const windowStart = (bar: number) => Math.floor(Math.max(0, bar) / ROLL_WINDOW) * ROLL_WINDOW

function useNarrow(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(NARROW_MQ)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => window.matchMedia(NARROW_MQ).matches,
    () => false,
  )
}

// ---------------------------------------------------------------- glyphs

/** te's dice: a 1-unit outline on a 20 grid, five pips */
function DiceGlyph(): ReactElement {
  const pips: [number, number][] = [
    [6.5, 6.5],
    [13.5, 6.5],
    [10, 10],
    [6.5, 13.5],
    [13.5, 13.5],
  ]
  return (
    <svg viewBox="0 0 20 20" aria-hidden>
      <rect x="2.5" y="2.5" width="15" height="15" fill="none" stroke="currentColor" />
      {pips.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="1.1" fill="currentColor" />
      ))}
    </svg>
  )
}

// ---------------------------------------------------------------- small building blocks

/** te's small field caption (fs-10, grey-700, lowercase) over a control that holds several buttons */
function Group({
  label,
  hint,
  children,
  className,
}: {
  label: ReactNode
  hint?: ReactNode
  children: ReactNode
  className?: string
}): ReactElement {
  return (
    <div className={'cmp-group ' + (className ?? '')}>
      <span className="cmp-cap">{label}</span>
      {children}
      {hint && <span className="cmp-hint">{hint}</span>}
    </div>
  )
}

/** "‹ bar 01 / 48 · intro ›": te's thin chevrons around a 13/15 line */
function Stepper({
  label,
  sub,
  onPrev,
  onNext,
  canPrev,
  canNext,
}: {
  label: ReactNode
  sub?: ReactNode
  onPrev: () => void
  onNext: () => void
  canPrev: boolean
  canNext: boolean
}): ReactElement {
  return (
    <div className="cmp-stepper">
      <button type="button" className="cmp-stepper-btn" onClick={onPrev} disabled={!canPrev} aria-label="previous">
        <ChevronIcon dir="left" />
      </button>
      <span className="cmp-stepper-label tnum">
        {label}
        {sub && <span className="cmp-stepper-sub"> · {sub}</span>}
      </span>
      <button type="button" className="cmp-stepper-btn" onClick={onNext} disabled={!canNext} aria-label="next">
        <ChevronIcon dir="right" />
      </button>
    </div>
  )
}

// ---------------------------------------------------------------- styles

type Tempo = 'all' | 'slow' | 'mid' | 'fast'
const TEMPOS: NavItem<Tempo>[] = [
  { id: 'all', label: 'all styles' },
  { id: 'slow', label: 'slow' },
  { id: 'mid', label: 'mid-tempo' },
  { id: 'fast', label: 'fast' },
]
const isTempo = (v: string | null): v is Tempo => !!v && TEMPOS.some((t) => t.id === v)

function tempoOf(style: StylePreset): Exclude<Tempo, 'all'> {
  const [lo, hi] = bpmRange(style)
  const mid = (lo + hi) / 2
  return mid < 96 ? 'slow' : mid < 125 ? 'mid' : 'fast'
}

const bpmText = (style: StylePreset | null) => {
  const [lo, hi] = bpmRange(style)
  return lo === hi ? `${lo} bpm` : `${lo}–${hi} bpm`
}

/** the "product shot" of a style: its colour as an encoder cap seen from above, and its 16-step groove
 *  underneath. drawn in the well's own units so it sits like te's photos at any tile size. */
function StyleWell({ style, selected }: { style: StylePreset; selected: boolean }): ReactElement {
  const pattern = PATTERN[style.id] ?? FALLBACK_PATTERN
  const [lo, hi] = bpmRange(style)
  const loop = 240 / Math.max(1, (lo + hi) / 2)
  return (
    <span className="cmp-sw" style={{ ['--cmp-dot' as string]: style.color }}>
      <span className="cmp-sw-cap" />
      <svg className="cmp-sw-glyph" viewBox="0 0 160 8" aria-hidden>
        {[...pattern].map((c, i) => (
          <rect key={i} x={i * 10 + 2} y={1} width={6} height={6} className={c === 'x' ? 'is-hit' : undefined} />
        ))}
        {selected && (
          <rect className="cmp-sw-head" x={0} y={0} width={10} height={8} style={{ animationDuration: `${loop}s` }} />
        )}
      </svg>
    </span>
  )
}

/** te's store grid: two wide tiles, then four to a row. the tile opens the style on the band below, the "+"
 *  generates straight away (te's add to cart). */
function StyleGrid({
  styles,
  value,
  onSelect,
  onQuick,
}: {
  styles: StylePreset[]
  value: StyleId | null
  onSelect: (s: StylePreset) => void
  onQuick: (s: StylePreset) => void
}): ReactElement {
  if (STYLES.length === 0) return <Empty>no styles loaded.</Empty>
  if (styles.length === 0)
    return (
      <p className="cmp-none" id="styles">
        no styles at this tempo. yet.
      </p>
    )
  return (
    <div className="tes-grid cmp-styles" id="styles">
      {styles.map((s, i) => {
        const selected = s.id === value
        return (
          <StoreTile
            key={s.id}
            span={i < 2 && styles.length > 4 ? 6 : 3}
            className="cmp-style"
            onOpen={() => onSelect(s)}
            current={selected}
            media={<StyleWell style={s} selected={selected} />}
            name={s.name}
            meta={<span className="tnum">{bpmText(s)}</span>}
            badges={selected ? [{ label: 'selected', tone: 'black' }] : undefined}
            addLabel={`generate ${s.name}`}
            onAdd={() => onQuick(s)}
          />
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------- parameters

/** the op–1 style oled: a live 16-step preview of what the encoders do */
function ParamScreen({
  style,
  params,
  seed,
}: {
  style: StylePreset | null
  params: Params
  seed: number
}): ReactElement {
  const pattern = (style && PATTERN[style.id]) || FALLBACK_PATTERN
  const salt = style ? STYLES.indexOf(style) + 3 : 3
  const x0 = 24
  const width = 272
  const sw = width / 16
  const base = 116
  const maxH = 72
  const shift = params.swing * sw * 0.5
  const loop = 240 / Math.max(1, params.bpm)
  const keyText = params.key === 'auto' ? 'auto key' : noteNames()[params.key]
  const scaleText = params.scale === 'auto' ? 'auto scale' : scaleLabel(params.scale)
  const barsText = params.bars === 'auto' ? `${style?.defaultBars ?? '–'} bars` : `${params.bars} bars`
  const [bLo, bHi] = bpmRange(style)
  const bpmText = params.bpmAuto ? (bLo === bHi ? `${bLo} bpm` : `${bLo}–${bHi} bpm`) : `${params.bpm} bpm`

  const bars = Array.from({ length: 16 }, (_, i) => {
    const hit = pattern[i] === 'x'
    const ghost = ((i * 73 + salt * 31) % 97) / 97 < params.complexity * 0.85
    const dx = i % 2 === 1 ? shift : 0
    let h = 2
    let fill = OLED.dim
    if (hit) {
      h = 18 + params.energy * 46 + (i % 4 === 0 ? 8 : 0)
      fill = OLED.green
    } else if (ghost) {
      h = 6 + params.energy * 18
      fill = OLED.white
    }
    return { i, dx, h, fill }
  })

  const readouts: { color: string; text: string }[] = [
    { color: OLED.blue, text: params.bpmAuto ? 'auto' : String(params.bpm) },
    { color: OLED.green, text: pct(params.energy) },
    { color: OLED.white, text: pct(params.complexity) },
    { color: OLED.orange, text: pct(params.swing) + '%' },
  ]

  return (
    <div className="cmp-screen" aria-hidden>
      <svg viewBox="0 0 320 160" className="cmp-screen-svg">
        <text x={x0} y={24} className="cmp-scr-t" fill={OLED.white}>
          {style?.name ?? 'no style'}
        </text>
        <text x={x0} y={38} className="cmp-scr-s" fill={OLED.grey}>
          {keyText} · {scaleText} · {barsText}
        </text>
        <text x={x0 + width} y={24} className="cmp-scr-t" fill={OLED.blue} textAnchor="end">
          {bpmText}
        </text>
        <text x={x0 + width} y={38} className="cmp-scr-s" fill={OLED.grey} textAnchor="end">
          seed {seed}
        </text>

        {/* beat ticks */}
        {[0, 4, 8, 12].map((s) => (
          <rect key={s} x={x0 + s * sw} y={base + 4} width={1} height={3} fill={OLED.grey} />
        ))}
        {bars.map((b) => (
          <rect
            key={b.i}
            className="cmp-scr-bar"
            x={x0 + b.i * sw + (sw - 7) / 2}
            y={base - maxH}
            width={7}
            height={maxH}
            fill={b.fill}
            style={{ transform: `translate(${b.dx}px, 0) scaleY(${b.h / maxH})` }}
          />
        ))}
        {/* swing: orange offsets under the delayed 16ths */}
        {shift > 0.4 &&
          bars
            .filter((b) => b.i % 2 === 1)
            .map((b) => {
              const x = x0 + b.i * sw + sw / 2
              return <rect key={'s' + b.i} x={x} y={base + 10} width={b.dx} height={1.5} fill={OLED.orange} />
            })}
        <rect
          className="cmp-scr-head"
          x={x0}
          y={base - maxH - 4}
          width={1.5}
          height={maxH + 12}
          fill={OLED.blue}
          style={{ animationDuration: `${loop}s` }}
        />

        {readouts.map((r, i) => (
          <g key={i} transform={`translate(${x0 + i * 70}, 146)`}>
            <rect x={0} y={-7} width={6} height={6} fill={r.color} />
            <text x={11} y={0} className="cmp-scr-s" fill={r.color}>
              {r.text}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

/** te's text field: white box, #e5e5e5 hairline, the label shrunk to 9px inside the top. a dice on the right
 *  rolls a new seed; "hold" keeps it between generations. */
function SeedField({
  seed,
  hold,
  onSeed,
  onHold,
  onEnter,
}: {
  seed: number
  hold: boolean
  onSeed: (s: number) => void
  onHold: (h: boolean) => void
  onEnter: () => void
}): ReactElement {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <div className="cmp-seed">
      <div className="cmp-seed-field">
        <label className="tes-field">
          <input
            className="tes-select cmp-seed-input tnum"
            inputMode="numeric"
            value={draft ?? String(seed)}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 6)
              setDraft(v)
              if (v) onSeed(Number(v))
            }}
            onBlur={() => setDraft(null)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                setDraft(null)
                onEnter()
              }
            }}
          />
          <span className="tes-field-label">seed</span>
        </label>
        <button
          type="button"
          className="cmp-dice"
          aria-label="roll a new seed"
          title="roll a new seed"
          onClick={() => {
            setDraft(null)
            onSeed(randomSeed())
          }}
        >
          <DiceGlyph />
        </button>
      </div>
      <Toggle checked={hold} onChange={onHold} label="hold" />
      <span className="cmp-hint">{hold ? 'held. the same seed every time.' : 'rolls after each generate.'}</span>
    </div>
  )
}

/** the generator, set as te's store product page: a full-bleed #f5f5f5 band, the "photo" (the screen and the
 *  four encoders) on the left half with te's gallery chevrons and dot pager walking the styles, the info column
 *  on the right: name and tempo at fs-30, a stock line, the selectors, the black button, the description. */
function Generator({
  style,
  params,
  seed,
  hold,
  narrow,
  set,
  onStyle,
  onSeed,
  onHold,
  onGenerate,
  onReset,
}: {
  style: StylePreset | null
  params: Params
  seed: number
  hold: boolean
  narrow: boolean
  set: (p: Partial<Params>) => void
  onStyle: (s: StylePreset) => void
  onSeed: (s: number) => void
  onHold: (h: boolean) => void
  onGenerate: () => void
  onReset: () => void
}): ReactElement {
  const [lo, hi] = bpmRange(style)
  const span = hi - lo
  const encSize = narrow ? 56 : 76
  const i = style ? STYLES.indexOf(style) : -1
  const L = STYLES.length
  const prev = L > 0 ? STYLES[(i - 1 + L) % L] : null
  const next = L > 0 ? STYLES[(i + 1) % L] : null

  const keyOptions = useMemo<{ value: KeyOpt; label: string }[]>(
    () => [{ value: 'auto', label: 'auto' }, ...noteNames().map((n, k) => ({ value: k as PitchClass, label: n }))],
    [],
  )
  const scaleOptions = useMemo<{ value: ScaleOpt; label: string }[]>(
    () => [
      { value: 'auto', label: 'auto' },
      ...(style?.scales ?? []).map((id) => ({ value: id, label: scaleLabel(id) })),
    ],
    [style],
  )
  const lengthOptions: { value: BarsOpt; label: string }[] = [
    ...LENGTHS.map((b) => ({ value: b as BarsOpt, label: String(b) })),
    { value: 'auto', label: 'auto' },
  ]
  const bars = params.bars === 'auto' ? (style?.defaultBars ?? 48) : params.bars

  return (
    <section className="cmp-band" id="generate" aria-label="generator">
      <div className="cmp-gallery">
        <div className="cmp-device">
          <ParamScreen style={style} params={params} seed={seed} />
          <div className="cmp-encs">
            <Encoder
              color="blue"
              value={span > 0 ? clamp01((params.bpm - lo) / span) : 0.5}
              onChange={(v) => span > 0 && set({ bpm: Math.round(lo + clamp01(v) * span), bpmAuto: false })}
              label="tempo"
              display={params.bpmAuto ? 'auto' : `${params.bpm} bpm`}
              size={encSize}
            />
            <Encoder
              color="green"
              value={params.energy}
              onChange={(v) => set({ energy: clamp01(v) })}
              label="energy"
              display={pct(params.energy)}
              size={encSize}
            />
            <Encoder
              color="white"
              value={params.complexity}
              onChange={(v) => set({ complexity: clamp01(v) })}
              label="complexity"
              display={pct(params.complexity)}
              size={encSize}
            />
            <Encoder
              color="orange"
              value={params.swing}
              onChange={(v) => set({ swing: clamp01(v) })}
              label="swing"
              display={pct(params.swing) + '%'}
              size={encSize}
            />
          </div>
        </div>
        {prev && next && L > 1 && (
          <>
            <button
              type="button"
              className="cmp-arrow cmp-arrow-prev"
              onClick={() => onStyle(prev)}
              aria-label={`previous style: ${prev.name}`}
              title={prev.name}
            >
              <ChevronIcon dir="left" />
            </button>
            <button
              type="button"
              className="cmp-arrow cmp-arrow-next"
              onClick={() => onStyle(next)}
              aria-label={`next style: ${next.name}`}
              title={next.name}
            >
              <ChevronIcon dir="right" />
            </button>
          </>
        )}
        <div className="cmp-dots" role="group" aria-label="styles">
          {STYLES.map((s) => (
            <button
              key={s.id}
              type="button"
              className={'cmp-dot' + (s.id === style?.id ? ' is-on' : '')}
              aria-label={s.name}
              aria-pressed={s.id === style?.id}
              onClick={() => onStyle(s)}
            />
          ))}
        </div>
      </div>

      <div className="cmp-info">
        <div className="cmp-actions">
          <div className="cmp-name">
            <h2>{style?.name ?? 'no style'}</h2>
            <p className="tnum">{params.bpmAuto ? bpmText(style) : `${params.bpm} bpm`}</p>
          </div>
          <div className="cmp-stock">
            <StockLine on={!!style}>{style ? 'ready to generate' : 'pick a style first'}</StockLine>
            <span className="cmp-stock-key">press g</span>
          </div>
          <div className="cmp-selectors">
            <div className="cmp-pair">
              <LabelSelect<KeyOpt>
                label="key"
                value={params.key}
                options={keyOptions}
                onChange={(k) => set({ key: k })}
              />
              <LabelSelect<ScaleOpt>
                label="scale"
                value={params.scale}
                options={scaleOptions}
                onChange={(s) => set({ scale: s })}
              />
            </div>
            <Group label="length · bars">
              <OptionChips<BarsOpt>
                label="length in bars"
                value={params.bars}
                options={lengthOptions}
                onChange={(b) => set({ bars: b })}
              />
            </Group>
            <SeedField seed={seed} hold={hold} onSeed={onSeed} onHold={onHold} onEnter={onGenerate} />
          </div>
          <button
            type="button"
            className="btn btn-md btn-block btn-black cmp-genbtn"
            onClick={onGenerate}
            disabled={!style}
          >
            generate
          </button>
        </div>

        {style && (
          <div className="cmp-description">
            <p>{style.description}</p>
            <ul className="cmp-details">
              <li>tempo: {params.bpmAuto ? `auto, ${bpmText(style)}` : `${params.bpm} bpm`}</li>
              <li>key: {params.key === 'auto' ? 'auto' : noteNames()[params.key]}</li>
              <li>scale: {params.scale === 'auto' ? 'auto' : scaleLabel(params.scale)}</li>
              <li>
                length: {bars} bars{params.bars === 'auto' ? ' (auto)' : ''}
              </li>
              <li>
                energy {pct(params.energy)} | complexity {pct(params.complexity)} | swing {pct(params.swing)}%
              </li>
              <li>seed: {seed}</li>
            </ul>
            <p className="cmp-tagline">{style.tagline}</p>
            <div className="cmp-links">
              <button type="button" className="tes-link" onClick={onReset}>
                reset to {style.name}
              </button>
              <Link to="/library">library</Link>
              <Link to="/guide">OP–1 field guide</Link>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- result

function LiveClock({ song }: { song: Song }): ReactElement {
  return <ClockText song={song} step={usePlayhead()} />
}

function ClockText({ song, step }: { song: Song; step: number }): ReactElement {
  const total = songSeconds(song)
  const now = clamp(step * stepSec(song.bpm), 0, total)
  const bar = clamp(Math.floor(step / STEPS_PER_BAR) + 1, 1, Math.max(1, song.bars))
  return (
    <span className="cmp-clock tnum">
      bar {pad2(bar)} · {fmtTime(now)} / {fmtTime(total)}
    </span>
  )
}

/** follows the audible bar while playing; renders nothing */
function Follower({ onBar }: { onBar: (bar: number) => void }): null {
  const bar = Math.floor(usePlayhead() / STEPS_PER_BAR)
  useEffect(() => {
    onBar(bar)
  }, [bar, onBar])
  return null
}

/** te's stock line, used for the device: a green dot when the OP–1 field listens, a blue "connect" otherwise */
function DeviceStatus(): ReactElement {
  const midi = useApp((s) => s.midi)
  const out = midi.outputs.find((o) => o.id === midi.activeOutputId)
  const on = midi.status === 'ready' && !!out
  let text = 'preview in the browser'
  if (on && out) text = `${out.isOp1 ? 'OP–1 field' : out.name} · midi out`
  else if (midi.status === 'unsupported') text = 'no web midi. preview only'
  else if (midi.status === 'denied') text = 'midi blocked. preview only'
  return (
    <span className="cmp-dev">
      <StockLine on={on}>{text}</StockLine>
      {!on && midi.status !== 'unsupported' && (
        <Link to="/device" className="cmp-blue">
          connect
        </Link>
      )}
    </span>
  )
}

/** one row of the track list: te's category link with the track's encoder colour as a dot */
function TrackLink({ track, active, onPick }: { track: Track; active: boolean; onPick: () => void }): ReactElement {
  return (
    <button type="button" className={'cmp-tl' + (active ? ' is-active' : '')} aria-pressed={active} onClick={onPick}>
      <i className="cmp-tdot" style={{ background: TRACK_COLORS[track.index] }} />T{track.index + 1}{' '}
      <span className="cmp-tl-kind">{track.kind}</span>
      {track.muted && <span className="cmp-tl-mute"> · muted</span>}
    </button>
  )
}

function TrackControls({ song, track }: { song: Song; track: Track }): ReactElement {
  const updateSong = useApp((s) => s.updateSong)
  const i = track.index
  const songId = song.id
  const [vol, setVol] = useState(track.volume)
  const pending = useRef<number | null>(null)
  const timer = useRef<number | null>(null)

  // volume drags are previewed live and written to the (persisted) store once they settle
  const commitVol = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    const v = pending.current
    if (v === null) return
    pending.current = null
    updateSong(songId, (s) => withTrack(s, i, (t) => ({ ...t, volume: v })))
  }, [updateSong, songId, i])

  useEffect(() => {
    if (pending.current === null) setVol(track.volume)
  }, [track.volume])
  useEffect(() => commitVol, [commitVol])

  const onVol = (v: number) => {
    setVol(v)
    mix(songId, i, { volume: v })
    pending.current = v
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(commitVol, 220)
  }

  const patch = (p: Partial<Pick<Track, 'muted' | 'engine' | 'fx' | 'octave'>>) => {
    updateSong(songId, (s) => withTrack(s, i, (t) => ({ ...t, ...p })))
    const { octave: _octave, ...live } = p
    mix(songId, i, live)
  }

  // a new effect starts from its defaults (params belong to one effect)
  const pickFx = (fx: FxId) => {
    updateSong(songId, (s) => withTrack(s, i, (t) => ({ ...t, fx, fxParams: undefined })))
    mix(songId, i, { fx, fxParams: defaultFxParams(fx) })
  }

  const reroll = () => {
    try {
      updateSong(songId, (s) => regenerateTrack(s, i, randomSeed()))
      toast(`T${i + 1} re-rolled.`, 'info')
    } catch (err) {
      console.error(err)
      toast('could not re-roll this track.', 'error')
    }
  }

  const pool: string[] = track.kind === 'drums' ? DRUM_ENGINES : SYNTH_ENGINES
  const engines = pool.includes(track.engine) ? pool : [track.engine, ...pool]
  const fxs: string[] = FX_LIST.includes(track.fx) ? FX_LIST : [track.fx, ...FX_LIST]

  return (
    <div className="cmp-tc">
      <div className="cmp-tc-col">
        <div className="cmp-pair">
          <LabelSelect<string>
            label="engine"
            value={track.engine as string}
            options={engines.map((e) => ({ value: e, label: e }))}
            onChange={(e) => patch({ engine: e as Track['engine'] })}
          />
          <LabelSelect<string>
            label="fx"
            value={track.fx as string}
            options={fxs.map((f) => ({ value: f, label: f }))}
            onChange={(f) => pickFx(f as FxId)}
          />
        </div>
        <Group label="octave">
          <OptionChips<number>
            label="octave"
            value={track.octave}
            options={OCTAVES.map((o) => ({ value: o, label: o > 0 ? `+${o}` : String(o) }))}
            onChange={(o) => patch({ octave: o })}
          />
        </Group>
        <Group label="volume">
          <Slider value={vol} onChange={onVol} color={TRACK_COLORS[i]} format={(v) => pct(v)} />
        </Group>
        <div className="cmp-tc-row">
          <Toggle checked={track.muted} onChange={(m) => patch({ muted: m })} label="mute" />
          <button type="button" className="tes-link" onClick={reroll}>
            re-roll T{i + 1}
          </button>
        </div>
      </div>
      <div className="cmp-tc-col">
        <Group label={track.fx === 'none' ? 'fx params' : `${track.fx} · fx params`}>
          <TrackFxParams song={song} track={track} />
        </Group>
      </div>
    </div>
  )
}

/** the result, set as te's product page on white: the cover is the product photo in a #f5f5f5 well, the info
 *  column carries the title and tempo at fs-30, the device as a stock line, the black play button, then the
 *  description and the details. below it two spec bands (te's tech-spec grammar): the tape, then the tracks. */
function Result({
  song,
  tab,
  onTab,
  onReuseSeed,
}: {
  song: Song
  tab: TrackIndex
  onTab: (t: TrackIndex) => void
  onReuseSeed: (seed: number) => void
}): ReactElement {
  const navigate = useNavigate()
  const narrow = useNarrow()
  const updateSong = useApp((s) => s.updateSong)
  const tui = useApp((s) => s.transport)
  const playing = tui.playing && tui.songId === song.id
  const style = findStyle(song.styleId)
  const bars = Math.max(1, song.bars)
  const [drumBar, setDrumBar] = useState(0)
  const [rollStart, setRollStart] = useState(0)
  const [follow, setFollow] = useState(true)
  const rollEnd = Math.min(bars, rollStart + ROLL_WINDOW)
  const track = song.tracks[tab] ?? song.tracks[0]

  // the transport holds its own copy: hand it every edit so changes are heard right away
  useEffect(() => {
    try {
      const loaded = transport?.song
      if (loaded && loaded.id === song.id && loaded !== song) transport.load(song, transport.script)
    } catch (err) {
      console.error(err)
    }
  }, [song])

  const goBar = useCallback(
    (bar: number) => {
      const b = clamp(bar, 0, bars - 1)
      setDrumBar(b)
      setRollStart(windowStart(b))
    },
    [bars],
  )

  const seek = (step: number) => {
    try {
      if (transport?.song?.id === song.id) transport.seek(step)
      else void start(song, step)
    } catch (err) {
      console.error(err)
    }
    goBar(Math.floor(step / STEPS_PER_BAR))
  }

  const togglePlay = () => {
    if (playing) stop()
    else void start(song)
  }

  const perform = () => {
    // unlock audio inside this click so the stage can start the show straight away
    void audio.ensure().catch(() => undefined)
    navigate(`/perform/${encodeURIComponent(song.id)}?autostart=1`)
  }

  const exportMidi = () => {
    try {
      downloadSongMidi(song)
      toast(`${songSlug(song.title)}.mid exported.`, 'success')
    } catch (err) {
      console.error(err)
      toast('export failed.', 'error')
    }
  }

  const setNotes = (i: number, notes: NoteEvent[]) =>
    updateSong(song.id, (s) => withTrack(s, i, (t) => ({ ...t, notes })))

  const noteCount = song.tracks.reduce((n, t) => n + t.notes.length, 0)
  const sectionNames = song.sections.map((s) => s.name)
  const details = [
    `style: ${style?.name ?? song.styleId}`,
    `tempo: ${song.bpm} bpm${song.swing > 0.005 ? ` | swing ${swingPercent(song.swing)}%` : ''}`,
    `key: ${safeKeyName(song.key, song.scale)}`,
    `length: ${song.bars} bars | ${fmtTime(songSeconds(song))}`,
    `engines: ${song.tracks.map((t) => t.engine).join(', ')}`,
    `notes: ${noteCount.toLocaleString('en-US')}`,
    ...((song.tags ?? []).length > 0 ? [`tags: ${song.tags.join(', ')}`] : []),
  ]

  return (
    <div className="cmp-result">
      <section className="cmp-product" aria-label="song">
        <div className="cmp-cover">
          <Cover spec={song.cover} title={song.title} className="cmp-cover-art" />
        </div>
        <div className="cmp-info">
          <div className="cmp-actions">
            <div className="cmp-name">
              <h2>{song.title}</h2>
              <p className="tnum">{song.bpm} bpm</p>
            </div>
            <div className="cmp-stock">
              <DeviceStatus />
              <span className="cmp-stock-key">
                {playing ? <LiveClock song={song} /> : <ClockText song={song} step={0} />}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-md btn-block btn-black cmp-genbtn"
              onClick={togglePlay}
              aria-pressed={playing}
            >
              {playing ? 'stop' : 'play'}
            </button>
            <div className="cmp-buy2">
              <button type="button" className="btn btn-md btn-block btn-blue" onClick={perform}>
                perform
              </button>
              <button type="button" className="btn btn-md btn-block btn-grey" onClick={exportMidi}>
                export .mid
              </button>
            </div>
          </div>
          <div className="cmp-description">
            {song.description && <p>{song.description}</p>}
            <ul className="cmp-details">
              {details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
            <Toggle checked={song.favorite} onChange={(v) => updateSong(song.id, { favorite: v })} label="favorite" />
            <div className="cmp-links">
              <button type="button" className="tes-link" onClick={() => onReuseSeed(song.seed)}>
                reuse seed {song.seed}
              </button>
              <Link to={`/library/${song.id}`}>open in library</Link>
            </div>
          </div>
        </div>
      </section>

      <section className="cmp-spec" aria-label="tape">
        <div className="cmp-spec-title">
          <h2>tape</h2>
          {sectionNames.length > 0 && <p className="cmp-spec-sub">{sectionNames.join(' · ')}</p>}
        </div>
        <div className="cmp-spec-body">
          <div className="cmp-arr">
            <Arrangement song={song} onSeek={seek} />
          </div>
          {/* always mounted so starting playback doesn't push the editor down; flat line while stopped */}
          <div className="cmp-scope">
            <Scope mode="wave" height={40} color="#0f0e12" />
          </div>
        </div>
      </section>

      <section className="cmp-spec" aria-label="tracks">
        <div className="cmp-spec-title">
          <h2>tracks</h2>
          <div className="cmp-tracklist" role="group" aria-label="track">
            {song.tracks.map((t) => (
              <TrackLink key={t.index} track={t} active={t.index === tab} onPick={() => onTab(t.index as TrackIndex)} />
            ))}
          </div>
        </div>
        <div className="cmp-spec-body">
          <div className="cmp-ed-head">
            {tab === 0 ? (
              <Stepper
                label={`bar ${pad2(drumBar + 1)} / ${pad2(bars)}`}
                sub={sectionAt(song, drumBar)}
                onPrev={() => goBar(drumBar - 1)}
                onNext={() => goBar(drumBar + 1)}
                canPrev={drumBar > 0}
                canNext={drumBar < bars - 1}
              />
            ) : (
              <Stepper
                label={`bars ${rollStart + 1}–${rollEnd} / ${bars}`}
                sub={sectionAt(song, rollStart)}
                onPrev={() => goBar(rollStart - ROLL_WINDOW)}
                onNext={() => goBar(rollStart + ROLL_WINDOW)}
                canPrev={rollStart > 0}
                canNext={rollEnd < bars}
              />
            )}
            <Toggle checked={follow} onChange={setFollow} label="follow" />
          </div>
          {playing && follow && <Follower onBar={goBar} />}

          <div className="cmp-ed">
            {tab === 0 ? (
              <StepGrid song={song} bar={drumBar} onChange={(n) => setNotes(0, n)} />
            ) : (
              <div className="cmp-roll">
                <PianoRoll
                  song={song}
                  trackIndex={tab}
                  bars={[rollStart, rollEnd]}
                  height={narrow ? 220 : 300}
                  onChange={(n) => setNotes(tab, n)}
                />
              </div>
            )}
            {track.notes.length === 0 && (
              <p className="cmp-ed-empty">this track is silent. re-roll it or draw some notes.</p>
            )}
          </div>

          <TrackControls key={`${song.id}-${track.index}`} song={song} track={track} />
        </div>
      </section>
    </div>
  )
}

/** "‹ 03 / 12 ›" under the result heading: walk the library from newest to oldest */
function History({
  songs,
  currentId,
  onPick,
}: {
  songs: Song[]
  currentId: string | null
  onPick: (id: string) => void
}): ReactElement {
  const idx = currentId ? songs.findIndex((s) => s.id === currentId) : -1
  if (idx < 0)
    return <span className="tnum">{songs.length === 1 ? '1 song' : `${songs.length} songs`} in the library</span>
  const older = songs[idx + 1]
  const newer = idx > 0 ? songs[idx - 1] : undefined
  return (
    <span className="cmp-hist">
      <button
        type="button"
        className="cmp-stepper-btn"
        disabled={!older}
        onClick={() => older && onPick(older.id)}
        aria-label="older song"
      >
        <ChevronIcon dir="left" />
      </button>
      <span className="tnum">
        {pad2(songs.length - idx)} / {pad2(songs.length)} in the library
      </span>
      <button
        type="button"
        className="cmp-stepper-btn"
        disabled={!newer}
        onClick={() => newer && onPick(newer.id)}
        aria-label="newer song"
      >
        <ChevronIcon dir="right" />
      </button>
    </span>
  )
}

function mutateWord(amount: number): string {
  if (amount < 0.34) return 'nudge'
  if (amount < 0.67) return 'rework'
  return 'rewrite'
}

// ---------------------------------------------------------------- page

export function Compose(): ReactElement {
  usePageTheme(THEME)
  const narrow = useNarrow()
  const [search, setSearch] = useSearchParams()
  const current = useCurrentSong()
  const songs = useApp((s) => s.songs)
  const addSong = useApp((s) => s.addSong)
  const setCurrentSong = useApp((s) => s.setCurrentSong)

  const queryStyle = search.get('style')
  const queryTempo = search.get('tempo')
  const tempo: Tempo = isTempo(queryTempo) ? queryTempo : 'all'
  const [styleId, setStyleId] = useState<StyleId | null>(
    () => (findStyle(queryStyle) ?? findStyle(current?.styleId) ?? STYLES[0] ?? null)?.id ?? null,
  )
  const style = findStyle(styleId) ?? STYLES[0] ?? null
  const [params, setParams] = useState<Params>(() => (style ? paramsFor(style) : DEFAULT_PARAMS))
  const [seed, setSeed] = useState(randomSeed)
  const [hold, setHold] = useState(false)
  const [tab, setTab] = useState<TrackIndex>(0)
  const [amount, setAmount] = useState(0.35)
  const resultRef = useRef<HTMLElement>(null)
  const shown = useMemo(() => (tempo === 'all' ? STYLES : STYLES.filter((s) => tempoOf(s) === tempo)), [tempo])

  // space plays the song on screen (not whatever the transport last held)
  usePreviewSpace(current, (s, from) => void start(s, from))

  const set = (patch: Partial<Params>) => setParams((p) => ({ ...p, ...patch }))

  const writeQuery = useCallback(
    (key: string, value: string | null) => {
      setSearch(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (value === null) next.delete(key)
          else next.set(key, value)
          return next
        },
        { replace: true },
      )
    },
    [setSearch],
  )

  const applyStyle = useCallback(
    (s: StylePreset, writeUrl: boolean) => {
      setStyleId(s.id)
      setParams((p) => paramsFor(s, p))
      if (writeUrl) writeQuery('style', s.id)
    },
    [writeQuery],
  )

  // ?style=<id> deep links (also when already on the page)
  useEffect(() => {
    const s = findStyle(queryStyle)
    if (s && s.id !== styleId) applyStyle(s, false)
  }, [queryStyle]) // only react to url changes

  const selectStyle = (s: StylePreset) => {
    if (s.id !== style?.id) applyStyle(s, true)
  }

  /** scroll the result into view when it's out of sight in the given direction */
  const reveal = useCallback((dir: 'down' | 'up') => {
    requestAnimationFrame(() => {
      const el = resultRef.current
      if (!el) return
      const top = el.getBoundingClientRect().top
      const off = dir === 'down' ? top > window.innerHeight * 0.6 : top < 0
      if (off) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }, [])

  const generate = useCallback(
    (override?: StylePreset) => {
      const s = override ?? style
      if (!s) return
      const p = override && override.id !== style?.id ? paramsFor(override, params) : params
      let song: Song
      try {
        song = generateSong(buildOptions(s, p, seed), takenTitles())
      } catch (err) {
        console.error(err)
        toast('could not generate. try another seed.', 'error')
        return
      }
      addSong(song)
      if (!hold) setSeed(randomSeed())
      // keep the music going: if something is playing, switch to the new song
      if (transportPlaying()) void start(song)
      toast(`${song.title} added to library.`, 'success')
      reveal('down')
    },
    [style, params, seed, hold, addSong, reveal],
  )

  const reuseSeed = (s: number) => {
    setSeed(s)
    setHold(true)
    toast(`seed ${s} held.`, 'info')
  }

  const quick = (s: StylePreset) => {
    selectStyle(s)
    generate(s)
  }

  const mutate = () => {
    if (!current) return
    let variant: Song
    try {
      variant = mutateSong(current, amount, randomSeed(), takenTitles())
    } catch (err) {
      console.error(err)
      toast('could not mutate this song.', 'error')
      return
    }
    addSong(variant)
    if (transportPlaying()) void start(variant)
    toast(`${variant.title} added to library.`, 'success')
    reveal('up')
  }

  useHotkey(
    'g',
    (e) => {
      if (e.repeat) return
      generate()
    },
    [generate],
  )

  const latest = songs[0]

  return (
    <div className="page tes cmp">
      <StoreNav<Tempo>
        items={TEMPOS}
        value={tempo}
        onChange={(t) => writeQuery('tempo', t === 'all' ? null : t)}
        count={`${shown.length} ${shown.length === 1 ? 'style' : 'styles'}`}
        kicker="styles"
      />
      <StyleGrid styles={shown} value={style?.id ?? null} onSelect={selectStyle} onQuick={quick} />

      <Generator
        style={style}
        params={params}
        seed={seed}
        hold={hold}
        narrow={narrow}
        set={set}
        onStyle={selectStyle}
        onSeed={setSeed}
        onHold={setHold}
        onGenerate={() => generate()}
        onReset={() => style && setParams(paramsFor(style, params))}
      />

      <section className="cmp-result-sec" ref={resultRef} aria-label="result">
        <StoreHeading
          id="result"
          sub={<History songs={songs} currentId={current?.id ?? null} onPick={setCurrentSong} />}
        >
          {current ? 'your song' : 'nothing here yet'}
        </StoreHeading>
        {current ? (
          <Result key={current.id} song={current} tab={tab} onTab={setTab} onReuseSeed={reuseSeed} />
        ) : (
          <div className="cmp-empty">
            <p>pick a style. turn the encoders. generate.</p>
            {latest && (
              <button type="button" className="tes-link" onClick={() => setCurrentSong(latest.id)}>
                open the last song
              </button>
            )}
          </div>
        )}
      </section>

      <section className="cmp-spec cmp-mutate" id="mutate" aria-label="mutate">
        <div className="cmp-spec-title">
          <h2>mutate</h2>
          <p className="cmp-spec-sub">variations</p>
        </div>
        <div className="cmp-spec-col">
          <Group label="amount">
            <Slider value={amount} onChange={setAmount} color="var(--te-black)" format={(v) => pct(v) + '%'} />
          </Group>
          <div className="cmp-mut-scale" aria-hidden>
            {(['nudge', 'rework', 'rewrite'] as const).map((w) => (
              <span key={w} className={w === mutateWord(amount) ? 'is-active' : undefined}>
                {w}
              </span>
            ))}
          </div>
        </div>
        <div className="cmp-spec-col cmp-mut-text">
          <p>
            a variation of the current song. low amounts keep the groove and nudge notes. high amounts rewrite parts and
            swap sounds.
          </p>
          <p>the original stays in your library.</p>
        </div>
        <div className="cmp-spec-col">
          <button type="button" className="btn btn-md btn-block btn-black" onClick={mutate} disabled={!current}>
            mutate
          </button>
          <p className="cmp-hint">{current ? `${mutateWord(amount)} ${current.title}` : 'generate something first.'}</p>
        </div>
      </section>
    </div>
  )
}
