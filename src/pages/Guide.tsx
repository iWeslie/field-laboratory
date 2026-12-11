// guide: the field laboratory user guide, set like te's OP–1 field guide page.
// title row → line drawing → notice → index → what you need → chapters set as manual spreads (two pages each, "back to index" over every spread).
// tables that mirror app data (drum map, slots, macros, ctrl cc) read the live modules so the guide never drifts.
import { Children, Component, isValidElement, useCallback, useMemo, useState } from 'react'
import type { MouseEvent, ReactElement, ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ENCODER_LABEL, ENCODERS } from '../core/types'
import type { ButtonId, DrumVoice, EncoderColor } from '../core/types'
import { useApp, type MidiConnectionState } from '../state/store'
import { STYLES } from '../music'
import {
  BUTTON_CC,
  CTRL_ENCODER_CC,
  DRUM_NOTE_MAX,
  DRUM_NOTE_MIN,
  DRUM_NOTES,
  GM_DRUM_NOTES,
  MIN_FIRMWARE,
} from '../midi/op1map'
import { MACROS, type MacroDef } from '../perform/macros'
import { FX_DEFS } from '../fx/registry'
import type { FxDef } from '../fx/types'
import { OP1Field } from '../device/OP1Field'
import { Chip, Kbd, Status } from '../ui/components/kit'
import { usePageTheme } from '../ui/hooks'
import './guide.css'

// te's OP–1 field guide: paper #f0efea, ink #0f0e12, header grey #4d4d4d
const THEME = { bg: '#f0efea', ink: '#0f0e12', ink2: '#4d4d4d' }
const VERSION = 'v.0.1.0'
const UPDATER_URL = 'https://teenage.engineering/apps/update'

/** the 24 drum keys: notes 53–76 = F3–E5 */
const DRUM_LOW = DRUM_NOTE_MIN
const DRUM_HIGH = DRUM_NOTE_MAX

interface SectionMeta {
  n: string
  title: string
  /** anchor; defaults to sec-<n> */
  id?: string
}

interface ChapterMeta {
  id: string
  n: number
  title: string
  ja: string
  /** one line under the big chapter title, like the manual's chapter openers */
  lede: string
  sections: SectionMeta[]
}

/** the guide's table of contents: the index and every page title read from here */
const CHAPTERS: ChapterMeta[] = [
  {
    id: 'start',
    n: 1,
    title: 'getting started',
    ja: 'はじめに',
    lede: 'open the console, connect the field, make a song and perform it.',
    sections: [
      { n: '1.1', title: 'open' },
      { n: '1.2', title: 'connect' },
      { n: '1.3', title: 'device → connect' },
      { n: '1.4', title: 'compose a song' },
      { n: '1.5', title: 'perform' },
    ],
  },
  {
    id: 'compose',
    n: 2,
    title: 'compose',
    ja: '作曲',
    lede: 'a style, four encoders and a seed. one press and the whole song is there.',
    sections: [
      { n: '2.1', title: 'styles' },
      { n: '2.2', title: 'the four encoders' },
      { n: '2.3', title: 'key, scale, length, seed' },
      { n: '2.4', title: 'generate' },
      { n: '2.5', title: 'per-track editing' },
      { n: '2.6', title: 'mutate' },
    ],
  },
  {
    id: 'library',
    n: 3,
    title: 'library',
    ja: 'ライブラリ',
    lede: 'every song you keep, stored in this browser.',
    sections: [
      { n: '3.1', title: 'grid' },
      { n: '3.2', title: 'filters' },
      { n: '3.3', title: 'detail page' },
      { n: '3.4', title: 'export .mid' },
      { n: '3.5', title: 'import / export json', id: 'library-json' },
    ],
  },
  {
    id: 'perform',
    n: 4,
    title: 'perform & macros',
    ja: '演奏 · マクロ',
    lede: 'the console plays the field live, and you take over when you want.',
    sections: [
      { n: '4.1', title: 'live mode' },
      { n: '4.2', title: 'device plays' },
      { n: '4.3', title: 'flair' },
      { n: '4.4', title: 'tape tricks' },
      { n: '4.5', title: 'macros', id: 'perform-macros' },
      { n: '4.6', title: 'show mode' },
    ],
  },
  {
    id: 'effects',
    n: 5,
    title: 'effects',
    ja: 'エフェクト',
    lede: 'the field’s ten effects, recreated in the browser.',
    sections: [
      { n: '5.1', title: 'the bench' },
      { n: '5.2', title: 'the ten effects', id: 'effects-list' },
      { n: '5.3', title: 'feed it' },
      { n: '5.4', title: 'track fx and master fx', id: 'effects-master' },
      { n: '5.5', title: 'on the device' },
    ],
  },
  {
    id: 'tape',
    n: 6,
    title: 'tape session',
    ja: 'テープ',
    lede: 'all four tracks onto the field’s own tape, then a live mix on top.',
    sections: [
      { n: '6.1', title: 'why' },
      { n: '6.2', title: 'before you start' },
      { n: '6.3', title: 'one pass per track' },
      { n: '6.4', title: 'play the tape' },
      { n: '6.5', title: 'live mix' },
    ],
  },
  {
    id: 'setup',
    n: 7,
    title: 'OP–1 field setup',
    ja: '設定',
    lede: 'the settings on the device. do them once.',
    sections: [
      { n: '7.1', title: 'firmware' },
      { n: '7.2', title: 'midi settings', id: 'setup-midi' },
      { n: '7.3', title: 'tempo sync', id: 'setup-tempo' },
      { n: '7.4', title: 'sequencer off' },
      { n: '7.5', title: 'drum kit layout', id: 'setup-drums' },
      { n: '7.6', title: 'program slots', id: 'setup-slots' },
    ],
  },
  {
    id: 'midi',
    n: 8,
    title: 'midi reference',
    ja: 'MIDI 一覧',
    lede: 'every message the console sends, and what it reads back.',
    sections: [
      { n: '8.1', title: 'what the console sends' },
      { n: '8.2', title: 'what it reads (ctrl mode)' },
    ],
  },
  {
    id: 'shortcuts',
    n: 9,
    title: 'shortcuts',
    ja: 'ショートカット',
    lede: 'the console from the keyboard.',
    sections: [{ n: '9.1', title: 'keyboard' }],
  },
  {
    id: 'troubleshooting',
    n: 10,
    title: 'trouble­shooting',
    ja: '困ったとき',
    lede: 'when something does not sound right.',
    sections: [
      { n: '10.1', title: 'no sound from the device' },
      { n: '10.2', title: 'drums play the wrong sounds' },
      { n: '10.3', title: 'out of sync' },
      { n: '10.4', title: 'double triggering / feedback', id: 'trouble-feedback' },
      { n: '10.5', title: 'stuck notes' },
      { n: '10.6', title: 'safari' },
      { n: '10.7', title: 'midi access blocked' },
      { n: '10.8', title: 'no OP-1 port' },
    ],
  },
]

function sectionId(s: SectionMeta): string {
  return s.id ?? 'sec-' + s.n.replace(/\./g, '-')
}

const SECTION_BY_N = new Map<string, SectionMeta>(CHAPTERS.flatMap((c) => c.sections.map((s) => [s.n, s] as const)))

/** used until the styles module reports its own list */
const FALLBACK_STYLES = [
  'lo-fi tape',
  'boom bap',
  'synthwave',
  'house',
  'techno',
  'ambient drift',
  'city pop',
  'drum & bass',
  'chiptune',
  'glitch',
]

const DRUM_LABEL: Record<DrumVoice, string> = {
  kick: 'kick',
  kick2: 'kick 2',
  snare: 'snare',
  snare2: 'snare 2',
  rim: 'rim',
  clap: 'clap',
  hatClosed: 'closed hat',
  hatOpen: 'open hat',
  tomLow: 'low tom',
  tomHigh: 'high tom',
  shaker: 'shaker',
  ride: 'ride',
  crash: 'crash',
  perc: 'perc',
  fx: 'fx',
}
const DRUM_VOICES = Object.keys(DRUM_LABEL) as DrumVoice[]

const TRACK_NAMES = ['drums', 'bass', 'chords', 'lead'] as const

const ENCODER_ROLE: Record<EncoderColor, { name: string; text: string }> = {
  blue: { name: 'tempo', text: 'bpm, inside the style’s range.' },
  green: { name: 'energy', text: 'density and intensity: how many parts play and how busy they get.' },
  white: { name: 'complexity', text: 'how adventurous harmony and rhythm get.' },
  orange: { name: 'swing', text: '0 = straight, up = shuffle. applied at playback to the odd 16ths.' },
}

/** ctrl-mode button groups, in panel order */
const BUTTON_GROUPS: { ids: ButtonId[]; label: string }[] = [
  { ids: ['help', 'metronome'], label: 'help · metronome' },
  { ids: ['synth', 'drum', 'tape', 'mixer'], label: 'synth · drum · tape · mixer' },
  { ids: ['t1', 't2', 't3', 't4'], label: 'T1 · T2 · T3 · T4' },
  { ids: ['lift', 'drop', 'split'], label: 'lift · drop · split' },
  { ids: ['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7', 'k8'], label: 'sound keys 1–8' },
  { ids: ['sequencer'], label: 'sequencer' },
  { ids: ['record', 'play', 'stop'], label: 'record · play · stop' },
  { ids: ['left', 'right'], label: '← · →' },
  { ids: ['shift'], label: 'shift' },
  { ids: ['mic', 'com'], label: 'input · com' },
]

/** carried over from the original op–1 ctrl table, not yet confirmed on the field (research/midi.md §4b) */
const UNVERIFIED_BUTTONS = new Set<ButtonId>([
  't1',
  't2',
  't3',
  't4',
  'k4',
  'k5',
  'k6',
  'k7',
  'k8',
  'left',
  'right',
  'shift',
])

// ---------------------------------------------------------------- helpers

const PITCH_CLASSES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']

/** midi note → "F3" (middle c = C4 = 60) */
function noteLabel(note: number): string {
  return PITCH_CLASSES[((note % 12) + 12) % 12] + (Math.floor(note / 12) - 1)
}

/** program change → field sound slot */
function programLabel(p: number): string {
  if (p >= 0 && p <= 7) return `synth ${p + 1}`
  if (p >= 8 && p <= 15) return `drum ${p - 7}`
  return `program ${p}`
}

/** [21,22,23,24,25,50] → "21–25 · 50": runs of three or more collapse */
function formatNumbers(list: number[]): string {
  const parts: string[] = []
  let i = 0
  while (i < list.length) {
    let j = i
    while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++
    if (j - i >= 2) parts.push(`${list[i]}–${list[j]}`)
    else for (let k = i; k <= j; k++) parts.push(String(list[k]))
    i = j + 1
  }
  return parts.join(' · ')
}

function isNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/** macro keys in keyboard order: 1…9, then 0 */
function macroOrder(key: string): number {
  if (key === '0') return 10
  const n = Number(key)
  return Number.isFinite(n) && key.length === 1 ? n : 100
}

function webMidiSupported(): boolean {
  return typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator
}

interface LiveStatus {
  on: boolean
  text: string
}

/** one line about the browser + device right now */
function liveStatus(m: MidiConnectionState): LiveStatus {
  if (m.status === 'unsupported' || !webMidiSupported())
    return { on: false, text: 'this browser has no web midi. use chrome or edge.' }
  if (m.status === 'denied') return { on: false, text: 'midi access is blocked for this site (see 10.7).' }
  const out = m.outputs.find((o) => o.id === m.activeOutputId)
  if (m.status === 'ready' && out && out.state === 'disconnected')
    return { on: false, text: `unplugged · ${out.name.toLowerCase()}` }
  if (m.status === 'ready' && out) return { on: true, text: `connected · ${out.name.toLowerCase()}` }
  if (m.status === 'ready') return { on: false, text: 'web midi ready · no device found.' }
  if (m.status === 'requesting') return { on: false, text: 'asking for midi access…' }
  return { on: false, text: 'web midi available · not connected yet.' }
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

// ---------------------------------------------------------------- small parts

/** in-page link: scrolls even when the hash is already set, keeps the url shareable */
function Jump({ to, children, className }: { to: string; children: ReactNode; className?: string }): ReactElement {
  const navigate = useNavigate()
  const onClick = useCallback(
    (e: MouseEvent<HTMLAnchorElement>) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const el = document.getElementById(to)
      if (!el) return
      e.preventDefault()
      el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
      // move focus with the scroll so keyboard users land in the chapter
      if (el.hasAttribute('tabindex')) el.focus({ preventScroll: true })
      navigate({ hash: '#' + to }, { replace: true })
    },
    [navigate, to],
  )
  return (
    <a href={'#' + to} onClick={onClick} className={className ?? 'gd-a'}>
      {children}
    </a>
  )
}

/** link to another page of the console */
function To({ to, children }: { to: string; children: ReactNode }): ReactElement {
  return (
    <Link to={to} className="gd-a">
      {children}
    </Link>
  )
}

interface ItemProps {
  /** section number; title and anchor come from CHAPTERS */
  n: string
  /** tables: the section takes the whole page instead of half */
  wide?: boolean
  children: ReactNode
}

/** one section on a manual page: title on the page's top line, text from the body line down */
function Item({ n, wide, children }: ItemProps): ReactElement {
  const meta = SECTION_BY_N.get(n)
  const id = meta ? sectionId(meta) : undefined
  return (
    <section
      className={'gd-slot' + (wide ? ' is-wide' : '')}
      id={id}
      tabIndex={-1}
      aria-labelledby={id ? id + '-t' : undefined}
    >
      <h3 className="gd-slot-t" id={id ? id + '-t' : undefined}>
        <span className="gd-slot-n tnum">{n}</span> {meta?.title ?? ''}
      </h3>
      <div className="gd-slot-body">{children}</div>
    </section>
  )
}

/** the first page of a chapter: big title like the manual's "hardware" or "start", one line under it.
 *  it carries the chapter's anchor, so the index lands on it. */
function Opener({ meta }: { meta: ChapterMeta }): ReactElement {
  return (
    <div className="gd-slot gd-open" id={meta.id} tabIndex={-1}>
      <h2 className="gd-open-t" id={meta.id + '-title'}>
        <span className="sr-only">{meta.n}. </span>
        {meta.title}
      </h2>
      <div className="gd-slot-body">
        <p className="gd-open-n">
          <span className="tnum">{meta.n}</span>
          <span lang="ja">{meta.ja}</span>
        </p>
        <p>{meta.lede}</p>
      </div>
    </div>
  )
}

type ChapterEl = ReactElement<{ id: string; children: ReactNode }>

/**
 * a chapter of the manual. it renders nothing itself: <Manual> reads its sections and sets them as pages,
 * so chapters run on from one another like a printed guide instead of each ending on a half-empty spread.
 */
function Chapter(_props: { id: string; children: ReactNode }): ReactElement | null {
  return null
}

/** one chapter as pages: the opener shares its page with a half-width first section; a wide section (a table) takes a page of its own */
function chapterPages(el: ChapterEl): ReactElement[][] {
  const meta = CHAPTERS.find((c) => c.id === el.props.id)
  const items = Children.toArray(el.props.children).filter((c): c is ReactElement<ItemProps> => isValidElement(c))
  if (!meta) return items.length ? [items] : []

  const pages: ReactElement[][] = []
  let page: ReactElement[] = [<Opener key="opener" meta={meta} />]
  let free = 1
  for (const it of items) {
    if (it.props.wide) {
      if (page.length) pages.push(page)
      pages.push([it])
      page = []
      free = 2
      continue
    }
    if (free === 0) {
      pages.push(page)
      page = []
      free = 2
    }
    page.push(it)
    free--
  }
  if (page.length) pages.push(page)
  return pages
}

/** the manual's front cover, a right-hand page on its own like te's first spread */
function Cover(): ReactElement {
  return (
    <div className="gd-cover" aria-hidden>
      <p className="gd-cover-name">
        <span className="gd-cover-t">field lab</span>
        <Chip>guide</Chip>
      </p>
      <p className="gd-cover-sub">
        console for the OP–1 field
        <br />
        user guide
      </p>
    </div>
  )
}

/** the back cover, a left-hand page: who made it */
function BackCover(): ReactElement {
  return (
    <div className="gd-cover is-back">
      <p className="gd-cover-sub">
        designed and built
        <br />
        in the browser by
        <br />
        field laboratory.
        <br />
        unofficial.
      </p>
    </div>
  )
}

/**
 * the chapters set as one printed guide: a cover on the right, then two pages to a spread with
 * "back to index" over every spread, and the back cover last.
 */
function Manual({ chapters }: { chapters: ChapterEl[] }): ReactElement {
  type Page = { key: string; cover?: 'front' | 'back'; items: ReactElement[] }
  const pages: (Page | null)[] = [null, { key: 'cover', cover: 'front', items: [] }]
  for (const ch of chapters) {
    chapterPages(ch).forEach((items, i) => pages.push({ key: ch.props.id + '-' + i, items }))
  }
  pages.push({ key: 'back', cover: 'back', items: [] })

  const spreads: (Page | null)[][] = []
  for (let i = 0; i < pages.length; i += 2) spreads.push(pages.slice(i, i + 2))

  return (
    <div className="gd-manual">
      {spreads.map((spread, i) => (
        <div className="gd-row" key={i}>
          <p className="gd-back">
            <Jump to="index" className="gd-back-a">
              back to index
            </Jump>
          </p>
          <div className="gd-spread">
            {spread.map((p, j) =>
              p === null ? (
                <div className="gd-page is-blank" key={j} aria-hidden />
              ) : (
                <div className={'gd-page ' + (j === 0 ? 'is-l' : 'is-r') + (p.cover ? ' is-cover' : '')} key={p.key}>
                  {p.cover === 'front' ? <Cover /> : p.cover === 'back' ? <BackCover /> : p.items}
                </div>
              ),
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

/** te spec-style table: hairlines, grey labels in the first column */
function Table({
  head,
  rows,
  cols,
  label,
}: {
  head: ReactNode[]
  rows: ReactNode[][]
  /** extra class per column (e.g. 'gd-mono', 'gd-nowrap') */
  cols?: string[]
  label?: string
}): ReactElement {
  return (
    <div className="gd-table-wrap">
      <table className="gd-table" aria-label={label}>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className={cols?.[i]}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) =>
                j === 0 ? (
                  <th key={j} scope="row" className={cols?.[j]}>
                    {c}
                  </th>
                ) : (
                  <td key={j} className={cols?.[j]}>
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function List({ children }: { children: ReactNode }): ReactElement {
  return <ul className="gd-list">{children}</ul>
}

function Steps({ children }: { children: ReactNode }): ReactElement {
  return <ol className="gd-steps">{children}</ol>
}

function Dot({ color }: { color: string }): ReactElement {
  return <i className="gd-dot" style={{ background: color }} aria-hidden />
}

const ENCODER_DOT: Record<EncoderColor, string> = {
  blue: 'var(--op-blue)',
  green: 'var(--op-green)',
  white: 'var(--op-white)',
  orange: 'var(--op-orange)',
}

/** keeps the guide readable if the device drawing fails to render */
class FigureBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }
  componentDidCatch(err: unknown): void {
    console.error('[guide] device drawing failed', err)
  }
  render(): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}

// ---------------------------------------------------------------- drum map

interface DrumRow {
  voice: DrumVoice
  note: number | null
  custom: boolean
}

/** the field's 24 keys as on the panel: round black keys over pill-shaped white keys */
function DrumKeys({
  mapped,
  hot,
  onHot,
}: {
  mapped: Map<number, string[]>
  hot: number | null
  onHot: (n: number | null) => void
}): ReactElement {
  const WHITE: Record<number, number> = { 0: 0, 2: 1, 4: 2, 6: 3, 7: 4, 9: 5, 11: 6 }
  const BLACK: Record<number, number> = { 1: 0, 3: 1, 5: 2, 8: 4, 10: 5 }
  const keys: ReactElement[] = []
  const blacks: ReactElement[] = []
  for (let s = 0; s < 24; s++) {
    const note = DRUM_LOW + s
    const oct = Math.floor(s / 12)
    const r = s % 12
    const voices = mapped.get(note)
    const cls = 'gd-key' + (voices ? ' is-mapped' : '') + (hot === note ? ' is-hot' : '')
    const title = `${noteLabel(note)} · key ${s + 1}${voices ? ' · ' + voices.join(', ') : ''}`
    const handlers = { onMouseEnter: () => onHot(note), onMouseLeave: () => onHot(null) }
    if (r in WHITE) {
      const x = (oct * 7 + WHITE[r]) * 20
      keys.push(
        <rect key={note} className={cls} x={x + 3.5} y={25} width={13} height={33} rx={6.5} {...handlers}>
          <title>{title}</title>
        </rect>,
      )
    } else {
      const cx = (oct * 7 + BLACK[r] + 1) * 20
      blacks.push(
        <circle key={note} className={cls + ' is-black'} cx={cx} cy={11} r={6} {...handlers}>
          <title>{title}</title>
        </circle>,
      )
    }
  }
  return (
    <figure className="gd-keys">
      <svg viewBox="-1 -1 282 62" role="img" aria-label="drum keys F3 to E5, mapped keys filled">
        {blacks}
        {keys}
      </svg>
      <figcaption className="gd-keys-cap">
        <span>F3 · key 1</span>
        <span>filled keys play a voice</span>
        <span>E5 · key 24</span>
      </figcaption>
    </figure>
  )
}

function DrumMap(): ReactElement {
  const drumMap = useApp((s) => s.settings.drumMap)
  const [hot, setHot] = useState<number | null>(null)

  const rows = useMemo<DrumRow[]>(() => {
    const base = (DRUM_NOTES ?? {}) as Partial<Record<DrumVoice, number>>
    const list = DRUM_VOICES.map((voice) => {
      const custom = isNumber(drumMap?.[voice])
      const note = custom ? (drumMap[voice] as number) : isNumber(base[voice]) ? (base[voice] as number) : null
      return { voice, note, custom }
    })
    return list.sort((a, b) => (a.note ?? 999) - (b.note ?? 999))
  }, [drumMap])

  const mapped = useMemo(() => {
    const m = new Map<number, string[]>()
    for (const r of rows) {
      if (r.note === null) continue
      m.set(r.note, [...(m.get(r.note) ?? []), DRUM_LABEL[r.voice]])
    }
    return m
  }, [rows])

  const known = rows.some((r) => r.note !== null)

  return (
    <>
      <DrumKeys mapped={mapped} hot={hot} onHot={setHot} />
      <div className="gd-table-wrap">
        <table className="gd-table gd-drums" aria-label="drum map">
          <thead>
            <tr>
              <th scope="col">voice</th>
              <th scope="col" className="gd-nowrap">
                note
              </th>
              <th scope="col" className="gd-nowrap">
                key on the field
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const inside = r.note !== null && r.note >= DRUM_LOW && r.note <= DRUM_HIGH
              return (
                <tr
                  key={r.voice}
                  className={hot !== null && hot === r.note ? 'is-hot' : undefined}
                  onMouseEnter={() => r.note !== null && setHot(r.note)}
                  onMouseLeave={() => setHot(null)}
                >
                  <th scope="row">
                    {DRUM_LABEL[r.voice]}
                    {r.custom && <span className="gd-tag">custom</span>}
                  </th>
                  <td className="tnum gd-nowrap">{r.note === null ? '—' : `${r.note} · ${noteLabel(r.note)}`}</td>
                  <td className="tnum gd-nowrap">
                    {r.note === null ? (
                      '—'
                    ) : inside ? (
                      `key ${r.note - DRUM_LOW + 1}`
                    ) : (
                      <span className="gd-warn">outside 53–76</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!known && <p className="gd-note">the drum map is not loaded yet. open the device page to see it.</p>}
    </>
  )
}

// ---------------------------------------------------------------- chapters

function GettingStarted({ status }: { status: LiveStatus }): ChapterEl {
  return (
    <Chapter id="start">
      <Item n="1.1">
        <p>
          open field laboratory in chrome or edge on a computer. it runs entirely in this browser: songs are composed,
          stored and played here. nothing is uploaded.
        </p>
      </Item>
      <Item n="1.2">
        <p>
          connect the OP–1 field to the computer with a usb-c cable and switch it on. no driver needed: the field is
          class compliant and shows up as “OP-1”. use a data cable, some usb-c cables only charge.
        </p>
      </Item>
      <Item n="1.3">
        <p>
          open <To to="/device">device</To> and press connect. the browser asks once for midi access: allow it. the
          console picks the first OP–1 port by itself, and the mark in the top right corner shows its name while
          connected.
        </p>
        <p>
          first time with this console? do the <Jump to="setup">OP–1 field setup</Jump> once.
        </p>
        <p className="gd-live">
          <Status on={status.on}>now: {status.text}</Status>
        </p>
      </Item>
      <Item n="1.4">
        <p>
          open <To to="/compose">compose</To>, pick a style and press generate (<Kbd>g</Kbd>). press <Kbd>space</Kbd> to
          listen in the browser. every song has four tracks, like the field’s tape: T1 drums · T2 bass · T3 chords · T4
          lead.
        </p>
      </Item>
      <Item n="1.5">
        <p>
          open a song and press perform. the line-art OP–1 field on screen plays along: mode switches, track selects,
          encoder twists, tape tricks. with the device connected, the real one plays a part.
        </p>
        <p>
          in a hurry? press <Kbd>p</Kbd> on <To to="/">home</To> to generate a song and perform it right away.
        </p>
      </Item>
    </Chapter>
  )
}

function ComposeChapter(): ChapterEl {
  const styles = Array.isArray(STYLES) && STYLES.length > 0 ? STYLES.map((s) => s.name) : FALLBACK_STYLES
  return (
    <Chapter id="compose">
      <Item n="2.1">
        <p>
          {styles.length} styles: {styles.join(' · ')}.
        </p>
        <p>
          a style sets the tempo range, swing, scales, the engine on each track and the shape of the arrangement: intro,
          verse, build, drop, break, outro.
        </p>
      </Item>
      <Item n="2.2" wide>
        <p>
          four encoders in the field’s colours. drag up or down, scroll, or focus one and use the arrow keys. hold shift
          for fine steps.
        </p>
        <Table
          label="compose encoders"
          head={['encoder', 'sets', 'what it does']}
          cols={['gd-nowrap', 'gd-nowrap', '']}
          rows={ENCODERS.map((e) => [
            <>
              <Dot color={ENCODER_DOT[e]} />
              {ENCODER_LABEL[e]}
            </>,
            ENCODER_ROLE[e].name,
            ENCODER_ROLE[e].text,
          ])}
        />
      </Item>
      <Item n="2.3">
        <p>
          key and scale set the harmony: major, minor, dorian, phrygian, lydian, mixolydian, harmonic minor, the
          pentatonics, blues.
        </p>
        <p>length is the number of bars. the style suggests one.</p>
        <p>
          the seed makes a song repeatable: same style, same settings, same seed, same song. a new seed, a new song.
        </p>
      </Item>
      <Item n="2.4">
        <p>
          press generate or <Kbd>g</Kbd>. you get a whole song in one go: sections, chords, four parts and a generated
          cover. press <Kbd>space</Kbd> to hear it.
        </p>
      </Item>
      <Item n="2.5">
        <p>
          pick a track tab (T1–T4). re-roll track rewrites that part and keeps the rest. mute it, set its volume,
          engine, fx and octave.
        </p>
        <p>
          T1 is always drums. its notes carry a drum voice that lands on a drum key of the field (see{' '}
          <Jump to="setup-drums">7.5</Jump>).
        </p>
      </Item>
      <Item n="2.6">
        <p>
          mutate keeps the key, tempo and form and rewrites the details: a new take on the same idea. mutate again until
          it clicks.
        </p>
      </Item>
    </Chapter>
  )
}

function LibraryChapter(): ChapterEl {
  return (
    <Chapter id="library">
      <Item n="3.1">
        <p>
          every song you keep lives in the <To to="/library">library</To> as a tile with its generated cover.
        </p>
        <p>
          songs are stored in this browser. clearing site data clears the library, so export a backup now and then (
          <Jump to="library-json">3.5</Jump>).
        </p>
      </Item>
      <Item n="3.2">
        <p>filter by style or by favorites. the count on the right says how many songs match.</p>
      </Item>
      <Item n="3.3">
        <p>
          open a tile for the song page: arrangement, chords, piano roll and a spec table with style, bpm, key, scale,
          bars, swing and seed.
        </p>
        <p>play it, perform it, favorite it or remove it from there.</p>
      </Item>
      <Item n="3.4" wide>
        <p>
          downloads a standard midi file (format 1): a tempo track plus T1–T4, mapped as general midi for any drum rack
          or daw.
        </p>
        <Table
          label="midi export channels"
          head={['track', 'ch', 'notes']}
          cols={['gd-nowrap', 'gd-nowrap tnum', '']}
          rows={[
            [
              'T1 drums',
              '10',
              `general midi drums: kick ${GM_DRUM_NOTES.kick}, snare ${GM_DRUM_NOTES.snare}, closed hat ${GM_DRUM_NOTES.hatClosed}`,
            ],
            ['T2–T4', '1–3', 'the melodic parts, each with a general midi program'],
          ]}
        />
        <p className="gd-note">
          the drums are not on the field’s drum keys (53–76). to play the song on the device, use perform (live mode or
          a tape session).
        </p>
      </Item>
      <Item n="3.5">
        <p>
          export writes the library to a .json file. import reads one back and adds its songs. use it as a backup, or to
          move songs to another computer or browser.
        </p>
      </Item>
    </Chapter>
  )
}

function MacroTable(): ReactElement {
  const list: MacroDef[] = Array.isArray(MACROS)
    ? [...MACROS].sort((a, b) => macroOrder(a.key) - macroOrder(b.key))
    : []
  if (list.length === 0) return <p className="gd-note">no macros found in this build.</p>
  return (
    <Table
      label="macros"
      head={['key', 'macro', 'what it does']}
      cols={['gd-nowrap', 'gd-nowrap', '']}
      rows={list.map((m) => [
        <Kbd>{m.key}</Kbd>,
        <>
          <Dot color={m.color} />
          {m.name}
        </>,
        m.description,
      ])}
    />
  )
}

function PerformChapter(): ChapterEl {
  return (
    <Chapter id="perform">
      <Item n="4.1">
        <p>
          the OP–1 field is monotimbral over midi: it plays one instrument at a time, and its four tape tracks are
          audio, not midi channels.
        </p>
        <p>
          so in live mode the field plays one track with its own sound, the “device plays” track, and your browser plays
          the other three.
        </p>
      </Item>
      <Item n="4.2">
        <p>
          with device plays set to auto-follow the show, focus moves between tracks at section changes. the console
          sends a program change to that track’s slot (<Jump to="setup-slots">7.6</Jump>) and the field switches sound.
          the device on screen shows the switch.
        </p>
        <p>set device plays to a single track (T1–T4) to keep the field on it.</p>
      </Item>
      <Item n="4.3">
        <p>
          how much showing off. low plays it straight. high adds encoder twists on the playing instrument (cc 46–61),
          mode hopping on screen, mixer rides and master fx sweeps.
        </p>
      </Item>
      <Item n="4.4">
        <p>
          with tape tricks on, the performance adds tape stops, loops, reverses and lifts. the screen shows every trick
          and the browser plays them. when the field plays its own tape (a tape session), its tape stops for real too,
          and with send clock on so do the beat loops.
        </p>
      </Item>
      <Item n="4.5" wide>
        <p>
          one-click moves for when something should happen now. press <Kbd>1</Kbd>–<Kbd>0</Kbd> while a song plays, or
          click one on <To to="/perform">perform</To>.
        </p>
        <MacroTable />
      </Item>
      <Item n="4.6">
        <p>
          press <Kbd>f</Kbd> on perform for fullscreen: a black stage, the live OP–1 field and a narration ticker that
          names every move. press <Kbd>f</Kbd> again to leave.
        </p>
      </Item>
    </Chapter>
  )
}

/** the ten effects: name, family and the four encoders on one line, the effect in one line of grey under it */
function EffectsTable(): ReactElement {
  const defs: FxDef[] = Array.isArray(FX_DEFS) ? FX_DEFS : []
  const enc: EncoderColor[] = ['blue', 'green', 'white', 'orange']
  return (
    <div className="gd-table-wrap">
      <table className="gd-table gd-fx" aria-label="the ten effects">
        <thead>
          <tr>
            <th scope="col">effect</th>
            <th scope="col">family</th>
            {enc.map((e) => (
              <th scope="col" key={e}>
                <Dot color={ENCODER_DOT[e]} />
                {ENCODER_LABEL[e]}
              </th>
            ))}
          </tr>
        </thead>
        {defs.map((d) => (
          <tbody key={d.id}>
            <tr>
              <th scope="row" rowSpan={2}>
                <To to={`/fx/${d.id}`}>{d.name}</To>
              </th>
              <td>{d.family}</td>
              {d.params.slice(0, 4).map((p, i) => (
                <td key={i}>{p.label}</td>
              ))}
            </tr>
            <tr className="is-sub">
              <td colSpan={5} className="gd-note">
                {d.tagline || '—'}
              </td>
            </tr>
          </tbody>
        ))}
      </table>
    </div>
  )
}

function EffectsChapter(): ChapterEl {
  return (
    <Chapter id="effects">
      <Item n="5.1">
        <p>
          the field keeps ten effects under T3. the console recreates all ten in the browser: real-time dsp and a screen
          for each, drawn in the spirit of the field’s own. open <To to="/fx">effects</To>, pick one, feed it and turn
          the four encoders.
        </p>
      </Item>
      <Item n="5.2" wide>
        <EffectsTable />
        <p>
          most screens keep the field’s corner grammar: blue top left, ochre bottom left, gray top right, orange bottom
          right. grid swaps blue and ochre; fazer, nitro and spring lay out their own.
        </p>
      </Item>
      <Item n="5.3">
        <List>
          <li>song: loops the current song.</li>
          <li>
            demo loops: an 8-bar loop in any style, one part (drums, bass, chords, lead) or the full mix, with no other
            effects on it.
          </li>
          <li>mic: your microphone. use headphones, or it feeds back.</li>
          <li>file: drop an audio file. it loops.</li>
        </List>
        <p>
          press <Kbd>space</Kbd> to play or stop, <Kbd>b</Kbd> to hear the dry signal (a/b), and showcase to watch the
          encoders play a characteristic move.
        </p>
      </Item>
      <Item n="5.4">
        <p>
          a track effect sits on one sound: T3 in synth or drum mode on the field, one effect at a time. on the bench,
          choose T1–T4. in <To to="/compose">compose</To>, each track has an fx select with its four params under it.
        </p>
        <p>
          the master effect sits on the main mix: mixer → T3 on the field, after the eq. it is not recorded to tape, but
          it is in the output mixdown. on the bench, choose master. apply to song writes the effect and its four values
          into the song (a track’s fx, or the song’s master fx), so playback and the show use them.
        </p>
      </Item>
      <Item n="5.5">
        <p>
          with an OP–1 field connected and send cc on, the encoders also go out on the device channel: cc 54–57 for the
          patch fx, cc 70–73 for the master fx. midi cannot pick the effect itself: choose the same one on the field
          with shift + T3 (blue scrolls, T3 selects).
        </p>
      </Item>
    </Chapter>
  )
}

function TapeChapter(): ChapterEl {
  return (
    <Chapter id="tape">
      <Item n="6.1">
        <p>
          live mode gets one track onto the device. a tape session records all four tracks onto the field’s own tape,
          one pass per track, so the whole song plays from the field: its sounds, its tape, its mixer. then the console
          performs a live mix on top.
        </p>
      </Item>
      <Item n="6.2">
        <p>load a fresh tape: the field’s tape always overdubs. shift + tape opens the tape browser.</p>
        <p>
          set tempo sync to midi sync (<Jump to="setup-tempo">7.3</Jump>). an armed recording starts on midi start only
          when the field follows the clock.
        </p>
      </Item>
      <Item n="6.3">
        <p>open a song on perform and start a tape session. then, for T1, T2, T3 and T4:</p>
        <Steps>
          <li>on the field, press tape, then the track key (T1 on the first pass).</li>
          <li>press shift + record to arm the recording.</li>
          <li>
            in the console, press record pass. it selects the track’s sound (program change), jumps the tape to the
            start (cc 84) and sends midi start. the armed recording begins and only that track’s notes are sent.
          </li>
          <li>at the end it sends stop. listen back, redo the pass if needed, or move on to the next track.</li>
        </Steps>
        <p>if a pass clips, lower the record level with orange on the field (tape mode).</p>
      </Item>
      <Item n="6.4">
        <p>
          after four passes press play tape. the console starts the field’s tape from the top over midi and sends no
          notes: the field plays its own tape.
        </p>
      </Item>
      <Item n="6.5" wide>
        <p>while the tape runs, the console plays the field’s mixer like an instrument:</p>
        <Table
          label="tape mix moves"
          head={['move', 'midi']}
          cols={['', 'gd-nowrap tnum']}
          rows={[
            ['volume rides', 'cc 7 · ch 1–4 = tracks 1–4'],
            ['mutes and drops', 'cc 9 · ≥64 = muted'],
            ['pans', 'cc 10'],
            ['master fx sweeps', 'cc 70–73'],
            ['master eq sweeps', 'cc 90–92'],
            ['loops', 'cc 86–88'],
            ['tape stop', 'cc 104'],
          ]}
        />
        <p>the screen shows the choreography as it happens.</p>
      </Item>
    </Chapter>
  )
}

function SetupChapter({ channel, slots }: { channel: number; slots: readonly number[] }): ChapterEl {
  return (
    <Chapter id="setup">
      <Item n="7.1">
        <p>
          firmware {MIN_FIRMWARE} or newer. that release taught the field program change and its cc table. older
          firmware plays notes and ignores the rest.
        </p>
        <p>
          update with te’s{' '}
          <a className="gd-a" href={UPDATER_URL} target="_blank" rel="noopener noreferrer">
            web updater
          </a>{' '}
          in chrome.
        </p>
      </Item>
      <Item n="7.2" wide>
        <p>shift + output (com) → T1 sys → midi:</p>
        <Table
          label="field midi settings"
          head={['setting', 'value', 'why']}
          cols={['gd-nowrap', 'gd-nowrap', '']}
          rows={[
            ['channel', <span className="tnum">{channel}</span>, 'must match the console (device page).'],
            ['clock', 'in', 'tempo, start, stop and song position.'],
            ['notes', 'in', 'the notes of the playing track.'],
            ['other', 'in', 'cc and program change.'],
            ['spp origin', 'tape', 'start rewinds to the top of the tape.'],
          ]}
        />
        <p>
          avoid “both” unless the field has to send midi too: echoes cause double notes (
          <Jump to="trouble-feedback">10.4</Jump>).
        </p>
      </Item>
      <Item n="7.3">
        <p>
          press the tempo key and turn ochre to midi sync. when clock arrives the link indicator turns orange and the
          tape follows the console’s tempo, start and stop.
        </p>
        <p>in beat match the field ignores start and stop.</p>
      </Item>
      <Item n="7.4">
        <p>
          press sequencer so it is off for the sounds you use. incoming notes trigger the field’s own sequencer,
          arpeggio or endless, just like a key press.
        </p>
      </Item>
      <Item n="7.5" wide>
        <p>
          a drum kit has 24 keys, notes 53–76 (F3–E5). the field plays whatever sample sits on a key, so load a kit
          whose keys match the console’s drum map. change the map on <To to="/device#mapping">device → mapping</To>.
        </p>
        <DrumMap />
      </Item>
      <Item n="7.6" wide>
        <p>
          program change picks the sound: 0–7 = synth slots 1–8, 8–15 = drum slots 1–8. the console sends one when focus
          moves to a track.
        </p>
        <p>put each track’s sound in its slot. hold a sound key 1–8 for two seconds to save a snapshot there.</p>
        <Table
          label="program slots"
          head={['track', 'part', 'slot', 'program']}
          cols={['gd-nowrap', '', 'gd-nowrap', 'gd-nowrap tnum']}
          rows={TRACK_NAMES.map((name, i) => {
            const p = slots[i]
            return [`T${i + 1}`, name, isNumber(p) ? programLabel(p) : '—', isNumber(p) ? String(p) : '—']
          })}
        />
      </Item>
    </Chapter>
  )
}

function MidiChapter({ channel, trackChannels }: { channel: number; trackChannels: readonly number[] }): ChapterEl {
  const dc = String(channel)
  const tc = formatNumbers(trackChannels.filter(isNumber))
  const encoderCcs = ENCODERS.map((e) => CTRL_ENCODER_CC?.[e])
  const encoderText = encoderCcs.every(isNumber) ? formatNumbers(encoderCcs as number[]) : '1–4'
  const buttonRows = BUTTON_GROUPS.flatMap((g) => {
    const ccs = g.ids.map((id) => BUTTON_CC?.[id]).filter(isNumber)
    const unverified = g.ids.some((id) => UNVERIFIED_BUTTONS.has(id))
    return ccs.length ? [[`cc ${formatNumbers(ccs)}`, g.label + (unverified ? ' *' : '')]] : []
  })

  return (
    <Chapter id="midi">
      <Item n="8.1" wide>
        <Table
          label="midi sent"
          head={['message', 'status', 'ch', 'what it does']}
          cols={['', 'gd-mono gd-nowrap', 'tnum gd-nowrap', '']}
          rows={[
            [
              'note on · off',
              '9n · 8n',
              dc,
              'the playing track’s notes. drums on 53–76 (F3–E5). velocity is honoured.',
            ],
            ['program change', 'Cn', dc, '0–7 synth slots 1–8 · 8–15 drum slots 1–8, when focus moves.'],
            ['clock', 'F8', '—', '24 per quarter note while playing.'],
            [
              'start · stop · continue',
              'FA · FC · FB',
              '—',
              'tape transport in midi sync. start begins an armed recording.',
            ],
            ['song position', 'F2', '—', 'where to continue from, in 16ths.'],
            ['cc 7 · 9 · 10', 'Bn', tc, 'mixer volume · mute (≥64) · pan. channel = tape track.'],
            ['cc 46–49', 'Bn', dc, 'engine params: blue · ochre · gray · orange.'],
            ['cc 50–53', 'Bn', dc, 'envelope a · d · s · r.'],
            ['cc 54–57', 'Bn', dc, 'patch fx 1–4.'],
            ['cc 58–61', 'Bn', dc, 'lfo 1–4.'],
            ['cc 62 · 63', 'Bn', dc, 'randomize · reset the patch.'],
            ['cc 70–73', 'Bn', dc, 'master fx 1–4.'],
            ['cc 80', 'Bn', dc, 'tempo, 40–180 bpm, when send tempo is on.'],
            ['cc 84 · 85', 'Bn', dc, 'tape jump to start · end.'],
            ['cc 86 · 87 · 88', 'Bn', dc, 'loop in · loop out · loop on/off.'],
            ['cc 90 · 91 · 92', 'Bn', dc, 'master eq low · mid · high.'],
            ['cc 93', 'Bn', dc, 'mode: <64 synth · ≥64 drum.'],
            ['cc 104 · 105', 'Bn', dc, 'tape stop · tape play.'],
            ['cc 123', 'Bn', dc, 'all notes off (panic).'],
          ]}
        />
        <p className="gd-note">status bytes in hex. n = channel − 1.</p>
      </Item>
      <Item n="8.2" wide>
        <p>
          put the field in ctrl mode (com → T2) and pick it as input on <To to="/device">device</To>: the field becomes
          a controller and the device on screen follows your hands.
        </p>
        <Table
          label="midi read in ctrl mode"
          head={['message', 'control']}
          cols={['gd-nowrap tnum', '']}
          rows={[
            [
              `cc ${encoderText}`,
              'encoders blue · ochre · gray · orange. relative: 1 = clockwise, 127 = counter-clockwise.',
            ],
            ...buttonRows,
            ['note on · off', 'the keyboard. keys light up on screen.'],
          ]}
        />
        {buttonRows.some((r) => r[1].endsWith('*')) && (
          <p className="gd-note">* from the original OP–1 table, not yet confirmed on the field.</p>
        )}
        <p>
          buttons send 127 on press and 0 on release. outside ctrl mode the field sends notes, clock and transport:
          watch them in the <To to="/device#monitor">midi monitor</To>.
        </p>
      </Item>
    </Chapter>
  )
}

function ShortcutsChapter(): ChapterEl {
  return (
    <Chapter id="shortcuts">
      <Item n="9.1" wide>
        <Table
          label="keyboard shortcuts"
          head={['key', 'does', 'where']}
          cols={['gd-nowrap', '', 'gd-nowrap']}
          rows={[
            [<Kbd>space</Kbd>, 'play / stop', 'anywhere a song is loaded'],
            [<Kbd>esc</Kbd>, 'stop everything', 'anywhere'],
            [<Kbd>g</Kbd>, 'generate', 'compose'],
            [<Kbd>p</Kbd>, 'generate & perform', 'home'],
            [<Kbd>p</Kbd>, 'preview / stop', 'song page'],
            [
              <span className="gd-kbds">
                <Kbd>←</Kbd> <Kbd>→</Kbd>
              </span>,
              'previous / next song',
              'song page',
            ],
            [
              <span className="gd-kbds">
                <Kbd>1</Kbd>–<Kbd>0</Kbd>
              </span>,
              'macros',
              'while a song plays',
            ],
            [<Kbd>f</Kbd>, 'fullscreen show mode', 'perform'],
            [
              <span className="gd-kbds">
                <Kbd>q</Kbd> <Kbd>w</Kbd> <Kbd>e</Kbd> <Kbd>r</Kbd>
              </span>,
              'turn blue · ochre · gray · orange up (shift = fine)',
              'effects',
            ],
            [
              <span className="gd-kbds">
                <Kbd>a</Kbd> <Kbd>s</Kbd> <Kbd>d</Kbd> <Kbd>f</Kbd>
              </span>,
              'turn them down',
              'effects',
            ],
            [<Kbd>b</Kbd>, 'a/b: bypass the effect', 'effects'],
            [
              <span className="gd-kbds">
                <Kbd>←</Kbd> <Kbd>→</Kbd>
              </span>,
              'previous / next effect',
              'effects',
            ],
          ]}
        />
        <p>shortcuts are ignored while you type in a field.</p>
      </Item>
      <Item n="9.2" wide>
        <Table
          label="playing the device"
          head={['key / mouse', 'does', 'on the device']}
          cols={['gd-nowrap', '', 'gd-nowrap']}
          rows={[
            [<Kbd>shift</Kbd>, 'hold shift (works whenever a playable device is on the page)', 'shift'],
            [
              'click shift',
              'latch shift for the next control, e.g. shift then T2 = mute in the mixer. click again to drop it',
              'shift',
            ],
            [
              'right-click a key',
              'hold it down until right-clicked again, for two-key moves: tape + ←, ■ + ←, ● + ▶',
              'any key',
            ],
            ['click a knob', 'press the encoder (no turn); with shift: shift + press', 'encoder'],
            [
              <span className="gd-kbds">
                <Kbd>alt</Kbd> + drag
              </span>,
              'turn a knob finely',
              'encoder',
            ],
          ]}
        />
        <p>
          click the device once and the computer keyboard plays it. click anywhere else or press esc to give the
          keyboard back.
        </p>
        <Table
          label="computer keyboard on the device"
          head={['key', 'does', 'on the device']}
          cols={['gd-nowrap', '', 'gd-nowrap']}
          rows={[
            [
              <span className="gd-kbds">
                <Kbd>a</Kbd> <Kbd>w</Kbd> <Kbd>s</Kbd> … <Kbd>'</Kbd>
              </span>,
              "the musical keys, f to b an octave up (a s d f g h j k l ; ' white, w e r y u o p [ black)",
              'keys',
            ],
            [
              <span className="gd-kbds">
                <Kbd>z</Kbd> <Kbd>x</Kbd> <Kbd>c</Kbd> <Kbd>v</Kbd>
              </span>,
              'synth · drum · tape · mixer',
              'mode keys',
            ],
            [
              <span className="gd-kbds">
                <Kbd>b</Kbd> <Kbd>n</Kbd> <Kbd>m</Kbd> <Kbd>,</Kbd>
              </span>,
              'T1 · T2 · T3 · T4',
              'track keys',
            ],
            [
              <span className="gd-kbds">
                <Kbd>1</Kbd>–<Kbd>8</Kbd>
              </span>,
              'sound keys 1–8 (slots, or tape tricks in tape and mixer mode)',
              '1–8',
            ],
            [
              <span className="gd-kbds">
                <Kbd>9</Kbd> <Kbd>0</Kbd> <Kbd>-</Kbd>
              </span>,
              'lift · drop · split',
              'edit keys',
            ],
            [<Kbd>space</Kbd>, 'play, or stop while playing', '▶ / ■'],
            [<Kbd>enter</Kbd>, 'record', '●'],
            [<Kbd>backspace</Kbd>, 'stop', '■'],
            [
              <span className="gd-kbds">
                <Kbd>←</Kbd> <Kbd>→</Kbd>
              </span>,
              'arrows: octave in synth mode, one bar back / on in tape mode. hold c for tape + ← undo',
              '← →',
            ],
            [
              <span className="gd-kbds">
                <Kbd>.</Kbd> <Kbd>/</Kbd>
              </span>,
              'metronome (tempo) · sequencer',
              'top row',
            ],
          ]}
        />
      </Item>
    </Chapter>
  )
}

function TroubleChapter({ channel }: { channel: number }): ChapterEl {
  return (
    <Chapter id="troubleshooting">
      <Item n="10.1">
        <List>
          <li>connected? the mark in the top right corner shows the port name.</li>
          <li>
            notes in? com → T1 sys → midi → notes: in (<Jump to="setup-midi">7.2</Jump>).
          </li>
          <li>
            channel? the field must listen on the console’s channel, now <span className="tnum">{channel}</span>.
          </li>
          <li>volume? the field’s volume knob, and the mixer level.</li>
          <li>which track? in live mode the field plays one track only, the “device plays” track.</li>
          <li>
            still quiet? <To to="/device">device</To> → test plays a phrase on the field.
          </li>
        </List>
      </Item>
      <Item n="10.2">
        <p>
          the field plays whatever sits on each drum key. load a kit that matches the drum map (
          <Jump to="setup-drums">7.5</Jump>) or change the map on device → mapping.
        </p>
        <p>
          make sure T1’s slot is a drum slot, program 8–15 (<Jump to="setup-slots">7.6</Jump>), and that program change
          is on.
        </p>
      </Item>
      <Item n="10.3">
        <p>
          set tempo sync to midi sync and clock to in (<Jump to="setup-tempo">7.3</Jump>). use usb, not bluetooth. if
          the field plays ahead of the browser audio, raise latency on the device page.
        </p>
      </Item>
      <Item n="10.4">
        <p>
          a midi loop: something sends the field’s messages back to it. avoid “both” in com → T1 sys → midi, turn off
          midi thru for the OP-1 port in other apps, and never route the field’s output back into itself.
        </p>
      </Item>
      <Item n="10.5">
        <p>
          press panic on the <To to="/device">device</To> page: it stops playback, then sends all notes off on every
          channel. <Kbd>esc</Kbd> stops everything. unplugged mid-song? reconnect, then panic.
        </p>
      </Item>
      <Item n="10.6">
        <p>
          safari has no web midi. compose, library and the preview synth still work. to reach the device, open the
          console in chrome or edge.
        </p>
      </Item>
      <Item n="10.7">
        <p>
          you said no to midi access. open the site settings next to the address bar, allow midi devices, then reload.
        </p>
      </Item>
      <Item n="10.8">
        <p>
          switch the field on and leave disk mode (com → T4). try another cable, some only charge. then press rescan
          ports on the device page.
        </p>
      </Item>
    </Chapter>
  )
}

// ---------------------------------------------------------------- what you need (line drawings, our own)

/** the OP–1 field, reduced to a thumbnail: 17 columns of cells, speaker, screen, four encoders, two rows of keys */
function UnitDrawing(): ReactElement {
  const x0 = 12
  const y0 = 37
  const cw = 76 / 17
  const ch = 26 / 5
  const cells: ReactElement[] = []
  const cell = (c: number, r: number, w = 1, h = 1, key = `${c}-${r}`): void => {
    cells.push(
      <rect
        key={'c' + key}
        x={x0 + c * cw + 0.35}
        y={y0 + r * ch + 0.35}
        width={w * cw - 0.7}
        height={h * ch - 0.7}
        rx={0.5}
      />,
    )
  }
  // speaker: a field of dots
  cell(0, 0, 2, 2, 'spk')
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 5; j++)
      cells.push(
        <circle key={`d${i}-${j}`} className="is-ink" cx={x0 + 1.4 + i * 1.15} cy={y0 + 1.6 + j * 1.6} r={0.32} />,
      )
  // volume + a square key, help + metronome
  cell(2, 0)
  cells.push(<circle key="vol" className="is-ink" cx={x0 + 2.5 * cw} cy={y0 + 0.5 * ch} r={1.3} />)
  cell(3, 0)
  cell(2, 1)
  cell(3, 1)
  // screen
  cells.push(
    <rect
      key="scr"
      className="is-ink"
      x={x0 + 4 * cw + 0.35}
      y={y0 + 0.35}
      width={4 * cw - 0.7}
      height={2 * ch - 0.7}
    />,
  )
  // four encoders
  for (let e = 0; e < 4; e++) {
    cell(8 + e * 2, 0, 2, 2, 'enc' + e)
    const cx = x0 + (9 + e * 2) * cw
    const cy = y0 + ch
    cells.push(<circle key={'er' + e} cx={cx} cy={cy} r={2.9} />)
    cells.push(<circle key={'ek' + e} className="is-ink" cx={cx} cy={cy} r={1.7} />)
  }
  cell(16, 0)
  cell(16, 1)
  // row 3: round keys
  for (let c = 0; c < 17; c++) {
    cell(c, 2)
    cells.push(<circle key={'b' + c} cx={x0 + (c + 0.5) * cw} cy={y0 + 2.5 * ch} r={1.55} />)
  }
  // rows 4–5: three columns of transport keys, then the two-octave keyboard
  for (let r = 3; r < 5; r++)
    for (let c = 0; c < 3; c++) {
      cell(c, r)
      cells.push(<circle key={`t${c}-${r}`} cx={x0 + (c + 0.5) * cw} cy={y0 + (r + 0.5) * ch} r={1.55} />)
    }
  const blacks = [0, 1, 2, 4, 5, 7, 8, 9, 11, 12]
  for (let k = 0; k < 14; k++) {
    cell(3 + k, 3, 1, 2, 'k' + k)
    cells.push(
      <rect
        key={'w' + k}
        x={x0 + (3 + k) * cw + 1.1}
        y={y0 + 3 * ch + 3.4}
        width={cw - 2.2}
        height={2 * ch - 4.4}
        rx={(cw - 2.2) / 2}
      />,
    )
  }
  for (const b of blacks)
    cells.push(<circle key={'bk' + b} className="is-ink" cx={x0 + (4 + b) * cw} cy={y0 + 3 * ch + 1.7} r={1.15} />)
  return (
    <svg viewBox="0 0 100 100" className="gd-need-svg" aria-hidden>
      <rect x={x0 - 3} y={y0 - 3} width={82} height={32} rx={2.2} />
      {cells}
    </svg>
  )
}

/** a usb-c cable, wound into a coil with both plugs out on top */
function CableDrawing(): ReactElement {
  const plug = (x: number): ReactElement => (
    <g>
      <rect x={x - 3} y={20} width={6} height={13} rx={1} />
      <rect x={x - 2} y={14} width={4} height={6} rx={1.4} />
      <line x1={x} y1={33} x2={x} y2={37} />
    </g>
  )
  return (
    <svg viewBox="0 0 100 100" className="gd-need-svg" aria-hidden>
      {plug(42)}
      {plug(58)}
      <path d="M42 37 C42 46 30 48 30 60" />
      <path d="M58 37 C58 46 70 48 70 60" />
      <ellipse cx={50} cy={64} rx={20} ry={14} />
      <ellipse cx={50} cy={66} rx={22.5} ry={16} />
      <ellipse cx={50} cy={68} rx={25} ry={18} />
    </svg>
  )
}

/** a laptop, lid open, a browser window on the screen */
function ComputerDrawing(): ReactElement {
  return (
    <svg viewBox="0 0 100 100" className="gd-need-svg" aria-hidden>
      <rect x={21} y={30} width={58} height={38} rx={2} />
      <rect x={24.5} y={33.5} width={51} height={31} />
      <line x1={24.5} y1={38} x2={75.5} y2={38} />
      <circle className="is-ink" cx={27.3} cy={35.8} r={0.7} />
      <circle className="is-ink" cx={29.6} cy={35.8} r={0.7} />
      <circle className="is-ink" cx={31.9} cy={35.8} r={0.7} />
      <path d="M13 70 H87 L84 74 H16 Z" />
      <line x1={44} y1={70} x2={56} y2={70} className="is-thick" />
    </svg>
  )
}

/** over-ear headphones */
function HeadphonesDrawing(): ReactElement {
  return (
    <svg viewBox="0 0 100 100" className="gd-need-svg" aria-hidden>
      <path d="M27 58 V48 C27 34 37 25 50 25 C63 25 73 34 73 48 V58" />
      <path d="M31 56 V48 C31 37 39 29 50 29 C61 29 69 37 69 48 V56" />
      <rect x={21} y={54} width={11} height={22} rx={4} />
      <rect x={68} y={54} width={11} height={22} rx={4} />
      <rect x={24} y={58} width={5} height={14} rx={2} />
      <rect x={71} y={58} width={5} height={14} rx={2} />
    </svg>
  )
}

const NEEDS: { name: string; Drawing: () => ReactElement }[] = [
  { name: 'OP–1 field', Drawing: UnitDrawing },
  { name: 'usb-c data cable', Drawing: CableDrawing },
  { name: 'computer with chrome or edge', Drawing: ComputerDrawing },
  { name: 'headphones or speakers', Drawing: HeadphonesDrawing },
]

function WhatYouNeed(): ReactElement {
  return (
    <section className="gd-need" aria-labelledby="gd-need-title">
      <div className="gd-sechead">
        <h2 className="gd-sechead-t" id="gd-need-title">
          what you need
        </h2>
        <p className="gd-hint">check that you have these before you connect</p>
      </div>
      <ul className="gd-need-grid">
        {NEEDS.map(({ name, Drawing }) => (
          <li key={name}>
            <div className="gd-need-well">
              <Drawing />
            </div>
            <p className="gd-need-name">{name}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ---------------------------------------------------------------- page

const NOTICE: { head: string; body: string }[] = [
  {
    head: 'web midi.',
    body: 'field laboratory reaches the OP–1 field through web midi, which needs chrome or edge on a computer. safari has no web midi: the console still composes and previews in the browser, it just cannot reach the device.',
  },
  {
    head: 'use a cable.',
    body: 'connect with a usb-c cable. bluetooth midi is reported to drop out after about a minute and leave notes hanging. tempo sync and tape sessions need usb.',
  },
  {
    head: 'volume low.',
    body: 'keep your OP–1 field volume low before the first test. the console changes sounds, master fx and eq on the device, and a wrong drum map or a midi loop can get loud. turn up slowly.',
  },
  {
    head: 'unofficial.',
    body: 'this is an independent, unofficial tool. it is not made, endorsed or supported by teenage engineering. OP–1 field is a product of teenage engineering. songs are generated and stored locally in this browser.',
  },
]

/** every chapter and section in reading order, split into two columns like te's index */
function IndexList(): ReactElement {
  const entries = CHAPTERS.flatMap((c) => [
    { key: c.id, to: c.id, label: c.title },
    ...c.sections.map((s) => ({ key: sectionId(s), to: sectionId(s), label: s.title })),
  ])
  return (
    <ul className="gd-index">
      {entries.map((e) => (
        <li key={e.key}>
          <Jump to={e.to} className="gd-index-a">
            {e.label}
          </Jump>
        </li>
      ))}
    </ul>
  )
}

export function Guide(): ReactElement {
  usePageTheme(THEME)
  const midiState = useApp((s) => s.midi)
  const channel = useApp((s) => s.settings.deviceChannel)
  const slots = useApp((s) => s.settings.slots)
  const trackChannels = useApp((s) => s.settings.trackChannels)
  const status = liveStatus(midiState)
  const canPrint = typeof window !== 'undefined' && typeof window.print === 'function'

  return (
    <div className="page gd">
      {/* title row on te's grid: name + chip · subtitle · user guide · ガイド · version */}
      <header className="gd-head">
        <div className="gd-head-name">
          <h1 className="gd-title">field lab</h1>
          <Chip>guide</Chip>
        </div>
        <p className="gd-head-sub">console for the OP–1 field</p>
        <p className="gd-head-doc">user guide</p>
        <p className="gd-head-ja" lang="ja">
          ガイド · <span lang="zh">指南</span>
        </p>
        <p className="gd-head-ver">{VERSION}</p>
      </header>

      <figure className="gd-figure">
        <FigureBoundary>
          <OP1Field className="gd-op1" variant="line" />
        </FigureBoundary>
      </figure>
      <p className="gd-pdf">
        {canPrint && (
          <button type="button" className="gd-pdf-a" onClick={() => window.print()}>
            print this guide
          </button>
        )}
      </p>

      <section className="gd-notice" aria-labelledby="gd-notice-title">
        <h2 className="gd-notice-title" id="gd-notice-title">
          notice. read this first.
        </h2>
        <div className="gd-notice-cols">
          {NOTICE.map((n, i) => (
            <div className="gd-notice-col" key={n.head}>
              <p>{n.head}</p>
              <p>{n.body}</p>
              {i === 0 && (
                <p className="gd-live">
                  <Status on={status.on}>{status.text}</Status>
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      <nav className="gd-index-wrap" id="index" tabIndex={-1} aria-labelledby="gd-index-title">
        <div className="gd-sechead">
          <h2 className="gd-sechead-t" id="gd-index-title">
            index
          </h2>
          <p className="gd-hint">click a section to jump to it</p>
        </div>
        <IndexList />
      </nav>

      <WhatYouNeed />
      <hr className="gd-rule" />

      {/* the chapter functions only describe their sections (no hooks), so they are read, not mounted */}
      <Manual
        chapters={[
          GettingStarted({ status }),
          ComposeChapter(),
          LibraryChapter(),
          PerformChapter(),
          EffectsChapter(),
          TapeChapter(),
          SetupChapter({ channel, slots }),
          MidiChapter({ channel, trackChannels }),
          ShortcutsChapter(),
          TroubleChapter({ channel }),
        ]}
      />
    </div>
  )
}
