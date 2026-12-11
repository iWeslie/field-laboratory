// song detail: te.com/store/<product>, measured off the live page. a full-bleed #f5f5f5 band with the
// gallery (cover · chord sheet · tape) on the left half and the info column (name, "price", stock line,
// black button, description, bullet list, blue links) at columns 8–11; then te's centred "accessories"
// row (here: the four tracks as cards) and "related" (more songs) in te's 4-up #f5f5f5 cards.
import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode, type TouchEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { Chord, DrumVoice, NoteEvent, Song, Track } from '../core/types'
import { DEFAULT_SETTINGS, useApp, useSong } from '../state/store'
import { mutateSong, noteName, swingPercent } from '../music'
import { audio } from '../audio/engine'
import { sessionRunning, useTapeSession } from '../perform/session'
import { Button, Empty, Status } from '../ui/components/kit'
import { Cover } from '../ui/components/Cover'
import { Arrangement } from '../ui/components/Arrangement'
import { toast } from '../ui/components/Toast'
import { useHotkey, usePageTheme, usePlayhead, usePreviewSpace } from '../ui/hooks'
import {
  LIBRARY_THEME,
  errText,
  exportSongMidi,
  formatDate,
  formatTime,
  keyLabel,
  noteCount,
  pitchClassLabel,
  plural,
  scaleLabel,
  songPrice,
  songSeconds,
  songSteps,
  songTitle,
  sortSongs,
  startPreview,
  stopPreview,
  styleDescription,
  styleLabel,
  togglePreview,
  useIsPlaying,
} from './Library'
import './library.css'

const TITLE_MAX = 48
const NOTE_FALLBACK = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

function pitchLabel(p: number): string {
  try {
    const n = noteName(p)
    if (n) return n
  } catch {
    /* fall through */
  }
  return `${NOTE_FALLBACK[((p % 12) + 12) % 12]}${Math.floor(p / 12) - 1}`
}

/** program change → op–1 field sound slot, in the device page's wording */
function slotLabel(program: number | undefined): string {
  if (typeof program !== 'number' || !Number.isInteger(program)) return '—'
  if (program >= 0 && program <= 7) return `synth slot ${program + 1}`
  if (program >= 8 && program <= 15) return `drum slot ${program - 7}`
  return `pc ${program}`
}

function cleanTitle(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX)
}

// ---------------------------------------------------------------- chord sheet

interface SheetRow {
  label: string
  bars: number
  cells: string[]
}

/** chord names starting in a bar, or the chord held over from before ('' = none) */
function barChords(chords: Chord[], bar: number): string {
  const start = bar * 16
  const end = start + 16
  const starting = chords.filter((c) => c.step >= start && c.step < end && c.name)
  if (starting.length) return starting.map((c) => c.name).join(' ')
  const held = chords.find((c) => c.step < start && c.step + c.length > start)
  return held?.name ?? ''
}

/** one lead-sheet row per distinct section: first 4 bars, "%" = same as previous bar, "N.C." = no chord */
export function chordRows(song: Song, maxRows = 6, barsPerRow = 4): SheetRow[] {
  const chords = [...song.chords].sort((a, b) => a.step - b.step)
  if (!chords.length) return []
  const sections = song.sections.length
    ? song.sections.map((s) => ({ name: s.name as string, startBar: s.startBar, endBar: s.endBar }))
    : [{ name: 'song', startBar: 0, endBar: song.bars }]
  const seen = new Set<string>()
  const rows: SheetRow[] = []
  for (const sec of sections) {
    if (seen.has(sec.name)) continue
    seen.add(sec.name)
    const cells: string[] = []
    let prev = ''
    const last = Math.min(sec.endBar, sec.startBar + barsPerRow)
    for (let b = sec.startBar; b < last; b++) {
      const c = barChords(chords, b)
      cells.push(!c ? 'N.C.' : c === prev ? '%' : c)
      prev = c
    }
    while (cells.length < barsPerRow) cells.push('')
    rows.push({ label: sec.name, bars: sec.endBar - sec.startBar, cells })
    if (rows.length >= maxRows) break
  }
  return rows
}

function ChordSheet({ song }: { song: Song }): ReactElement {
  const rows = useMemo(() => chordRows(song), [song])
  return (
    <div className="lib-sheet">
      <div className="lib-sheet-head">
        <span>chord sheet</span>
        <span className="tnum">
          {keyLabel(song)} · {Math.round(song.bpm)} bpm
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="lib-sheet-empty">no chords. rhythm only.</p>
      ) : (
        rows.map((r) => (
          <div className="lib-sheet-row" key={r.label}>
            <div className="lib-sheet-sec">
              <span>{r.label}</span>
              <span className="tnum">{plural(r.bars, 'bar')}</span>
            </div>
            <div className="lib-sheet-bars">
              {r.cells.map((c, i) => (
                <span className="lib-sheet-bar" key={i}>
                  {c}
                </span>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  )
}

/** the tape as a gallery image: four lanes + sections; click a bar to preview from there */
function TapeSheet({ song, active }: { song: Song; active: boolean }): ReactElement {
  return (
    <div className="lib-sheet lib-tape">
      <div className="lib-sheet-head">
        <span>tape</span>
        <span className="tnum">
          {plural(song.bars, 'bar')} · {formatTime(songSeconds(song))}
        </span>
      </div>
      <div className="lib-tape-arr">
        <Arrangement song={song} onSeek={active ? (step) => startPreview(song, step) : undefined} />
      </div>
      <p className="lib-sheet-foot">click a bar to preview from there</p>
    </div>
  )
}

// ---------------------------------------------------------------- gallery

const SLIDES = ['cover', 'chord sheet', 'tape'] as const

/** te's gallery chevron: a 4vw box, a 6×12 hairline angle in grey-700 */
function Chevron({ dir }: { dir: 'left' | 'right' }): ReactElement {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path
        d={dir === 'left' ? 'M14.75 18 L8.75 12 L14.75 6' : 'M9.25 18 L15.25 12 L9.25 6'}
        fill="none"
        stroke="currentColor"
        strokeWidth="0.6"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

function Gallery({ song }: { song: Song }): ReactElement {
  const [slide, setSlide] = useState(0)
  const touchX = useRef<number | null>(null)
  const go = (d: number) => setSlide((s) => (s + d + SLIDES.length) % SLIDES.length)

  const onTouchStart = (e: TouchEvent) => {
    touchX.current = e.touches[0]?.clientX ?? null
  }
  const onTouchEnd = (e: TouchEvent) => {
    const start = touchX.current
    touchX.current = null
    const end = e.changedTouches[0]?.clientX
    if (start === null || end === undefined) return
    if (Math.abs(end - start) > 40) go(end < start ? 1 : -1)
  }

  return (
    <div className="lib-gal" aria-roledescription="carousel" aria-label="song images">
      <div className="lib-gal-well" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="lib-gal-track" style={{ transform: `translateX(${-slide * 100}%)` }}>
          <div className="lib-gal-slide" aria-hidden={slide !== 0}>
            <div className="lib-gal-cover">
              <Cover spec={song.cover} title={songTitle(song)} />
            </div>
          </div>
          <div className="lib-gal-slide" aria-hidden={slide !== 1}>
            <ChordSheet song={song} />
          </div>
          <div className="lib-gal-slide" aria-hidden={slide !== 2}>
            <TapeSheet song={song} active={slide === 2} />
          </div>
        </div>
        <button type="button" className="lib-gal-arrow lib-gal-prev" aria-label="previous image" onClick={() => go(-1)}>
          <Chevron dir="left" />
        </button>
        <button type="button" className="lib-gal-arrow lib-gal-next" aria-label="next image" onClick={() => go(1)}>
          <Chevron dir="right" />
        </button>
        <div className="lib-gal-dots">
          {SLIDES.map((label, i) => (
            <button
              key={label}
              type="button"
              className={'lib-gal-dot' + (i === slide ? ' is-active' : '')}
              aria-label={label}
              aria-current={i === slide}
              onClick={() => setSlide(i)}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- info column

function TitleEditor({ song }: { song: Song }): ReactElement {
  const updateSong = useApp((s) => s.updateSong)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(song.title)
  const inputRef = useRef<HTMLInputElement>(null)
  const done = useRef(false)

  useEffect(() => {
    if (!editing) return
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [editing])

  const open = () => {
    done.current = false
    setDraft(song.title)
    setEditing(true)
  }
  const commit = () => {
    if (done.current) return
    done.current = true
    const t = cleanTitle(draft)
    if (t && t !== song.title) {
      updateSong(song.id, { title: t })
      toast('renamed.', 'success')
    }
    setEditing(false)
  }
  const cancel = () => {
    done.current = true
    setEditing(false)
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        className="lib-title-input"
        value={draft}
        maxLength={TITLE_MAX}
        aria-label="song title"
        spellCheck={false}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            cancel()
          }
        }}
      />
    )
  }
  return (
    <h1 className="lib-title">
      <button type="button" className="lib-title-btn" onClick={open} title="click to rename">
        {songTitle(song)}
        <span className="lib-title-hint">rename</span>
      </button>
    </h1>
  )
}

/** "0:42 / 3:12", re-renders per frame on its own */
function PlayClock({ song }: { song: Song }): ReactElement {
  const step = usePlayhead()
  const sec = song.bpm > 0 ? (Math.min(step, songSteps(song)) * 15) / song.bpm : 0
  return (
    <span className="lib-clock tnum">
      {formatTime(sec)} / {formatTime(songSeconds(song))}
    </span>
  )
}

/** te's stock line ("ready to ship"): here, whether an OP–1 field is listening */
function DeviceStatus(): ReactElement {
  const midi = useApp((s) => s.midi)
  const output = midi.outputs.find((o) => o.id === midi.activeOutputId)
  const ready = midi.status === 'ready' && !!output
  const text = ready
    ? 'ready to perform'
    : midi.status === 'unsupported'
      ? 'no web midi — preview only'
      : midi.status === 'requesting'
        ? 'connecting…'
        : midi.status === 'denied'
          ? 'midi blocked — preview only'
          : 'no device — preview only'
  return (
    <div className="lib-stock">
      <Status on={ready}>{text}</Status>
      {ready && <span className="lib-stock-port">{output.name.toLowerCase()}</span>}
      {!ready && midi.status !== 'unsupported' && (
        <Link to="/device" className="lib-link">
          connect
        </Link>
      )}
    </div>
  )
}

function sectionsLine(song: Song): string {
  if (!song.sections.length) return `one part · ${song.bars}`
  const parts = song.sections.map((s) => `${s.name} ${s.endBar - s.startBar}`)
  const head = parts.slice(0, 10).join(' · ')
  return parts.length > 10 ? `${head} · +${parts.length - 10} more` : head
}

/** "1–4" or "1, 3, 5, 7" */
function channelList(chs: number[]): string {
  const run = chs.every((c, i) => i === 0 || c === chs[i - 1] + 1)
  return run && chs.length > 1 ? `${chs[0]}–${chs[chs.length - 1]}` : chs.join(', ')
}

/** te's bullet list ("dimensions: 288 x 102 x 29 mm | 11.4 x 4 x 1.2 in") */
function Details({ song, className }: { song: Song; className?: string }): ReactElement {
  const deviceCh = useApp((s) => s.settings.deviceChannel)
  const channels = useApp((s) => s.settings.trackChannels)
  const mix = [0, 1, 2, 3].map((i) => channels?.[i] ?? i + 1)
  const rows: [string, string][] = [
    ['key', `${pitchClassLabel(song.key, song.scale)} ${scaleLabel(song.scale)}`],
    ['length', `${plural(song.bars, 'bar')} | ${formatTime(songSeconds(song))}`],
    ['swing', `${swingPercent(song.swing)}%`],
    ['sections', sectionsLine(song)],
    ['master fx', song.masterFx && song.masterFx.id !== 'none' ? song.masterFx.id : '—'],
    ['events', plural(noteCount(song), 'note')],
    ['midi', `notes on ch ${deviceCh ?? 1} | mixer on ch ${channelList(mix)}`],
  ]
  if (song.tags.length) rows.push(['tags', song.tags.join(', ')])
  rows.push(['seed', String(song.seed)])
  rows.push(['created', formatDate(song.createdAt)])
  return (
    <ul className={'lib-bullets' + (className ? ' ' + className : '')}>
      {rows.map(([label, value]) => (
        <li key={label}>
          {label}: <span className="tnum">{value}</span>
        </li>
      ))}
      <li className="desktop-only">keys: p preview | esc stop | ← → browse</li>
    </ul>
  )
}

// ---------------------------------------------------------------- cards (te's 4-up "accessories" / "related" tiles)

interface CardProps {
  to?: string
  image: ReactNode
  name: ReactNode
  price: ReactNode
  /** desktop: a centred text action under the image (te: "add to cart" / "sold out") */
  action: ReactNode
  /** phones: te swaps the text for its "+" next to the caption; null keeps the text action */
  mobileAction?: ReactNode
  className?: string
}

function Card({ to, image, name, price, action, mobileAction, className }: CardProps): ReactElement {
  const details = (
    <>
      <h3 className="lib-card-name">{name}</h3>
      <div className="lib-card-price tnum">{price}</div>
    </>
  )
  return (
    <div className={'lib-card' + (className ? ' ' + className : '') + (mobileAction ? ' has-mobile-add' : '')}>
      {to ? (
        <Link to={to} className="lib-card-image" tabIndex={-1} aria-hidden>
          {image}
        </Link>
      ) : (
        <div className="lib-card-image">{image}</div>
      )}
      {to ? (
        <Link to={to} className="lib-card-details">
          {details}
        </Link>
      ) : (
        <div className="lib-card-details">{details}</div>
      )}
      <div className="lib-card-buy">{action}</div>
      {mobileAction && <div className="lib-card-add">{mobileAction}</div>}
    </div>
  )
}

const DRUM_GROUPS: { label: string; voices: readonly DrumVoice[] }[] = [
  { label: 'kick', voices: ['kick', 'kick2'] },
  { label: 'snare', voices: ['snare', 'snare2', 'clap', 'rim'] },
  { label: 'hats', voices: ['hatClosed', 'hatOpen', 'shaker', 'ride'] },
  { label: 'perc', voices: ['tomLow', 'tomHigh', 'perc', 'crash', 'fx'] },
]

function drumGroup(v: DrumVoice | undefined): number {
  const g = v ? DRUM_GROUPS.findIndex((d) => d.voices.includes(v)) : -1
  return g < 0 ? DRUM_GROUPS.length - 1 : g
}

/** hit density per drum group across the song, binned (≈ one bin per beat, max 96) */
export function drumBins(
  notes: NoteEvent[],
  totalSteps: number,
): { bins: number; counts: number[][]; totals: number[] } {
  const bins = Math.min(96, Math.max(8, Math.ceil(totalSteps / 4)))
  const counts = DRUM_GROUPS.map(() => new Array<number>(bins).fill(0))
  const totals = DRUM_GROUPS.map(() => 0)
  const span = Math.max(1, totalSteps)
  for (const n of notes) {
    const g = drumGroup(n.drum)
    const b = Math.min(bins - 1, Math.max(0, Math.floor((n.step / span) * bins)))
    counts[g][b]++
    totals[g]++
  }
  return { bins, counts, totals }
}

function pitchRange(notes: NoteEvent[]): string {
  if (!notes.length) return ''
  let lo = 127
  let hi = 0
  for (const n of notes) {
    if (n.pitch < lo) lo = n.pitch
    if (n.pitch > hi) hi = n.pitch
  }
  return lo === hi ? pitchLabel(lo) : `${pitchLabel(lo)}–${pitchLabel(hi)}`
}

const MAP_BARS = 4

/** the track's "product shot": its first four bars that have notes, drawn in its encoder colour */
function NoteMap({ song, track, i }: { song: Song; track: Track; i: number }): ReactElement {
  const shapes = useMemo(() => {
    const total = Math.max(16, songSteps(song))
    const first = track.notes.length ? Math.min(...track.notes.map((n) => n.step)) : 0
    const bars = Math.min(MAP_BARS, Math.max(1, song.bars))
    const s0 = Math.min(Math.floor(first / 16), Math.max(0, song.bars - bars)) * 16
    const steps = Math.min(bars * 16, total - s0)
    const inWin = track.notes.filter((n) => n.step >= s0 && n.step < s0 + steps)
    const x0 = 12
    const w = 76
    const sx = w / steps
    if (i === 0) {
      const dots = inWin.map((n) => ({ x: x0 + (n.step - s0 + 0.5) * sx, y: 62 - drumGroup(n.drum) * 8 }))
      return { kind: 'drums' as const, dots, bars, sx, x0 }
    }
    let lo = 127
    let hi = 0
    for (const n of inWin) {
      lo = Math.min(lo, n.pitch)
      hi = Math.max(hi, n.pitch)
    }
    if (!inWin.length) [lo, hi] = [60, 72]
    const span = Math.max(12, hi - lo + 1)
    const mid = (lo + hi) / 2
    const top = mid + span / 2
    const rowH = 40 / span
    const rects = inWin.map((n) => ({
      x: x0 + (n.step - s0) * sx,
      y: 30 + (top - n.pitch - 0.5) * rowH,
      w: Math.max(0.6, Math.min(n.length, s0 + steps - n.step) * sx - 0.35),
      h: Math.max(0.7, rowH * 0.8),
    }))
    return { kind: 'notes' as const, rects, bars, sx, x0 }
  }, [song, track.notes, i])

  return (
    <svg className={`lib-map lib-map-${i}`} viewBox="0 0 100 100" aria-hidden>
      {Array.from({ length: shapes.bars + 1 }, (_, b) => (
        <line
          key={b}
          className="lib-map-bar"
          x1={shapes.x0 + (b * 76) / shapes.bars}
          x2={shapes.x0 + (b * 76) / shapes.bars}
          y1={78}
          y2={b % shapes.bars === 0 ? 81.5 : 80}
        />
      ))}
      <line className="lib-map-bar" x1={shapes.x0} x2={shapes.x0 + 76} y1={78} y2={78} />
      {shapes.kind === 'drums'
        ? shapes.dots.map((d, k) => (
            <circle key={k} cx={d.x} cy={d.y} r={Math.min(1.5, shapes.sx * 0.42)} fill="currentColor" />
          ))
        : shapes.rects.map((r, k) => <rect key={k} x={r.x} y={r.y} width={r.w} height={r.h} fill="currentColor" />)}
    </svg>
  )
}

function TrackCard({
  song,
  track,
  i,
  slot,
}: {
  song: Song
  track: Track
  i: 0 | 1 | 2 | 3
  slot: string
}): ReactElement {
  const updateSong = useApp((s) => s.updateSong)
  const count = track.notes.length
  const toggleMute = () =>
    updateSong(song.id, (s) => ({
      ...s,
      tracks: s.tracks.map((t, j) => (j === i ? { ...t, muted: !t.muted } : t)) as Song['tracks'],
    }))
  const range = i > 0 && count > 0 ? ` · ${pitchRange(track.notes)}` : ''
  return (
    <Card
      className={'lib-card-track' + (track.muted ? ' is-muted' : '')}
      image={count ? <NoteMap song={song} track={track} i={i} /> : <span className="lib-map-none">no notes</span>}
      name={
        <>
          T{i + 1} · {track.kind} · {slot}
        </>
      }
      price={
        <>
          <span>
            {track.engine} · {track.fx === 'none' ? 'no fx' : track.fx}
          </span>
          <span className="lib-card-sub">
            {plural(count, i === 0 ? 'hit' : 'note')}
            {range}
          </span>
        </>
      }
      action={
        <button type="button" className="lib-card-action" aria-pressed={track.muted} onClick={toggleMute}>
          {track.muted ? 'unmute' : 'mute'}
        </button>
      }
    />
  )
}

function Tracks({ song }: { song: Song }): ReactElement {
  const slots = useApp((s) => s.settings.slots)
  // the field is monotimbral: every track's notes go out on one channel, through that track's sound slot
  return (
    <section className="lib-sec" id="tracks" aria-label="tracks">
      <h2 className="lib-sec-title">tracks</h2>
      <div className="lib-cards">
        {song.tracks.map((t, i) => (
          <TrackCard
            key={t.id || i}
            song={song}
            track={t}
            i={i as 0 | 1 | 2 | 3}
            slot={slotLabel(slots?.[i] ?? DEFAULT_SETTINGS.slots[i])}
          />
        ))}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- related

function pickRelated(songs: Song[], song: Song, n = 4): Song[] {
  const others = sortSongs(
    songs.filter((s) => s.id !== song.id),
    'newest',
  )
  const same = others.filter((s) => s.styleId === song.styleId).slice(0, n)
  const fill = others.filter((s) => s.styleId !== song.styleId).slice(0, n - same.length)
  return [...same, ...fill]
}

function RelatedCard({ song }: { song: Song }): ReactElement {
  const playing = useIsPlaying(song.id)
  const title = songTitle(song)
  const label = playing ? `stop ${title}` : `preview ${title}`
  return (
    <Card
      to={`/library/${encodeURIComponent(song.id)}`}
      className={playing ? 'is-playing' : undefined}
      image={
        <span className="lib-card-cover">
          <Cover spec={song.cover} title={title} />
        </span>
      }
      name={title}
      price={songPrice(song)}
      action={
        <button
          type="button"
          className="lib-card-action"
          aria-label={label}
          onClick={() => togglePreview(song, playing)}
        >
          {playing ? 'stop' : 'preview'}
        </button>
      }
      mobileAction={
        <button
          type="button"
          className="lib-add"
          aria-label={label}
          aria-pressed={playing}
          onClick={() => togglePreview(song, playing)}
        >
          <svg viewBox="0 0 20 20" aria-hidden>
            <path
              d="M10 0 V20 M0 10 H20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </button>
      }
    />
  )
}

function Related({ song }: { song: Song }): ReactElement | null {
  const songs = useApp((s) => s.songs)
  const list = useMemo(() => pickRelated(songs, song), [songs, song])
  if (!list.length) return null
  return (
    <section className="lib-sec" aria-label="related songs">
      <h2 className="lib-sec-title">related</h2>
      <div className="lib-cards">
        {list.map((s) => (
          <RelatedCard key={s.id} song={s} />
        ))}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- page

function Detail({ song }: { song: Song }): ReactElement {
  const navigate = useNavigate()
  const songs = useApp((s) => s.songs)
  const performing = useApp((s) => s.transport.performing && s.transport.songId === song.id)
  const playing = useIsPlaying(song.id)
  const { addSong, removeSong, toggleFavorite, setCurrentSong } = useApp.getState()

  const ordered = useMemo(() => sortSongs(songs, 'newest'), [songs])
  const idx = ordered.findIndex((s) => s.id === song.id)
  const prev = idx > 0 ? ordered[idx - 1] : null
  const next = idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : null
  const href = (s: Song) => `/library/${encodeURIComponent(s.id)}`

  useHotkey(
    'p',
    (e) => {
      if (e.repeat || e.altKey) return
      togglePreview(song, playing)
    },
    [song, playing],
  )
  // space plays this song, not whatever the transport last held
  usePreviewSpace(song, startPreview)
  // a focused control (the tape slider) already used the arrow to seek: don't also browse
  useHotkey('ArrowLeft', (e) => !e.defaultPrevented && prev && navigate(href(prev)), [prev])
  useHotkey('ArrowRight', (e) => !e.defaultPrevented && next && navigate(href(next)), [next])

  const editInCompose = () => {
    setCurrentSong(song.id)
    navigate('/compose')
  }
  const performHere = () => {
    const path = `/perform/${encodeURIComponent(song.id)}`
    const tape = useTapeSession.getState()
    // a running show / tape pass (any song) or an open session for this song owns the stage: just go there
    if (performing || sessionRunning() || (tape.songId === song.id && tape.step !== 'idle')) {
      navigate(path)
      return
    }
    // unlock audio inside this click, like home's ▷ tiles
    try {
      void audio.ensure().catch(() => undefined)
    } catch {
      /* the perform page retries / asks for a tap */
    }
    navigate(`${path}?autostart=1`)
  }
  const exportMid = () => {
    if (exportSongMidi(song)) toast('exported .mid.', 'success')
  }
  const mutate = () => {
    try {
      const child = mutateSong(
        song,
        0.35,
        undefined,
        songs.map((s) => s.title),
      )
      addSong(child)
      toast(`mutated. “${songTitle(child)}”`, 'success')
      navigate(href(child))
    } catch (err) {
      toast(`mutate failed. ${errText(err)}`, 'error')
    }
  }
  const remove = () => {
    if (!window.confirm(`delete “${songTitle(song)}”? this can't be undone.`)) return
    const { transport } = useApp.getState()
    if (transport.songId === song.id && (transport.playing || transport.performing)) stopPreview()
    navigate('/library', { replace: true })
    removeSong(song.id)
    toast('deleted.')
  }

  const description = song.description.trim() || styleDescription(song.styleId)
  // te: "explore", "OP–1 field guide" in blue. the black button is the store's "add to cart" = preview
  const links: [string, () => void, boolean?][] = [
    [performing ? 'performing — open show mode' : 'perform on OP–1 field', performHere],
    ['edit in compose', editInCompose],
    ['export .mid', exportMid],
    ['mutate', mutate],
    [song.favorite ? 'unfavorite' : 'favorite', () => toggleFavorite(song.id), song.favorite],
    ['delete', remove],
  ]

  return (
    <div className="page lib lib-detail">
      <section className="lib-pd" aria-label="song">
        <div className="lib-pd-gallery">
          <Gallery song={song} />
        </div>
        <div className="lib-pd-info">
          <div className="lib-pd-actions">
            <div className="lib-pd-head">
              <TitleEditor song={song} />
              <div className="lib-pd-stock">
                <h2 className="lib-price tnum">{Math.round(song.bpm)} bpm</h2>
                <DeviceStatus />
              </div>
            </div>
            <button
              type="button"
              className="lib-buy mobile-only"
              aria-pressed={playing}
              aria-label={playing ? 'stop preview' : 'preview'}
              onClick={() => togglePreview(song, playing)}
            >
              {playing ? 'stop' : 'play'}
            </button>
            <Button
              size="md"
              className="lib-pd-button desktop-only"
              onClick={() => togglePreview(song, playing)}
              aria-pressed={playing}
            >
              {playing ? (
                <>
                  stop <PlayClock song={song} />
                </>
              ) : (
                'preview'
              )}
            </Button>
          </div>

          <div className="lib-pd-desc">
            {description && <p className={'lib-desc' + (description.length > 160 ? ' is-long' : '')}>{description}</p>}
            <Details song={song} className="desktop-only" />
            <div className="lib-links">
              {links.map(([label, onClick, pressed]) => (
                <button key={label} type="button" className="lib-link" onClick={onClick} aria-pressed={pressed}>
                  <span>{label}</span>
                  <RowChevron dir="right" />
                </button>
              ))}
              <details className="lib-links-more mobile-only">
                <summary className="lib-link">
                  <span>details</span>
                  <RowChevron dir="down" />
                </summary>
                <Details song={song} />
              </details>
            </div>
          </div>
          <Link to="/library" className="lib-link lib-back mobile-only">
            back to library
          </Link>
        </div>
      </section>

      <Tracks song={song} />
      <Related song={song} />
    </div>
  )
}

/** te's phone link rows end in a 24-unit chevron (right = go, down = expands) */
function RowChevron({ dir }: { dir: 'right' | 'down' }): ReactElement {
  return (
    <svg className="lib-row-chev mobile-only" viewBox="0 0 24 24" aria-hidden>
      <path
        d={dir === 'right' ? 'M9 6 L15 12 L9 18' : 'M6 9 L12 15 L18 9'}
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
      />
    </svg>
  )
}

export function SongDetail(): ReactElement {
  usePageTheme(LIBRARY_THEME)
  const { id } = useParams()
  const song = useSong(id)
  if (!song) {
    return (
      <div className="page lib">
        <Empty
          action={
            <Link to="/library" className="lib-link">
              back to library
            </Link>
          }
        >
          song not found.
        </Empty>
      </div>
    )
  }
  return <Detail key={song.id} song={song} />
}
