// drum step sequencer (voices x 16 steps) for track T1. click toggles, drag paints / erases.
import {
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type ReactElement,
} from 'react'
import type { DrumVoice, NoteEvent, Song } from '../../core/types'
import { audio } from '../../audio/engine'
import { DRUM_NOTES } from '../../midi/op1map'
import { NARROW_QUERY, useMediaQuery, usePlayheadSelector } from '../hooks'
import './stepgrid.css'

export interface StepGridProps {
  song: Song
  /** which bar to show/edit */
  bar: number
  onChange?: (notes: NoteEvent[]) => void
  /** show the bar as two stacked half-bars (steps 1–8, 9–16) so cells stay tappable.
   *  defaults to phone widths (max-width 767px). */
  split?: boolean
}

const STEPS = 16

/** display order, top to bottom */
const VOICE_ORDER: DrumVoice[] = [
  'kick',
  'kick2',
  'snare',
  'snare2',
  'clap',
  'rim',
  'hatClosed',
  'hatOpen',
  'shaker',
  'ride',
  'crash',
  'tomLow',
  'tomHigh',
  'perc',
  'fx',
]

/** always shown, even when the song doesn't use them */
const CORE = new Set<DrumVoice>(['kick', 'snare', 'clap', 'hatClosed', 'hatOpen', 'rim', 'tomLow', 'perc'])

export const DRUM_LABELS: Record<DrumVoice, string> = {
  kick: 'kick',
  kick2: 'kick 2',
  snare: 'snare',
  snare2: 'snare 2',
  rim: 'rim',
  clap: 'clap',
  hatClosed: 'hat',
  hatOpen: 'open hat',
  tomLow: 'tom lo',
  tomHigh: 'tom hi',
  shaker: 'shaker',
  ride: 'ride',
  crash: 'crash',
  perc: 'perc',
  fx: 'fx',
}

/** general midi fallback when the op–1 map has no entry */
const GM_NOTES: Record<DrumVoice, number> = {
  kick: 36,
  kick2: 35,
  snare: 38,
  snare2: 40,
  rim: 37,
  clap: 39,
  hatClosed: 42,
  hatOpen: 46,
  tomLow: 45,
  tomHigh: 50,
  shaker: 70,
  ride: 51,
  crash: 49,
  perc: 56,
  fx: 54,
}

function drumPitch(voice: DrumVoice): number {
  const n = (DRUM_NOTES as Partial<Record<DrumVoice, number>> | undefined)?.[voice]
  return typeof n === 'number' ? n : GM_NOTES[voice]
}

/** which row a note belongs to: its drum voice, else reverse lookup of its pitch */
function voiceOf(n: NoteEvent): DrumVoice {
  if (n.drum) return n.drum
  const map = (DRUM_NOTES ?? {}) as Partial<Record<DrumVoice, number>>
  for (const v of VOICE_ORDER) if (map[v] === n.pitch) return v
  for (const v of VOICE_ORDER) if (GM_NOTES[v] === n.pitch) return v
  return 'perc'
}

/** cell index of a step within the bar; tolerate tiny humanize offsets on either side */
function cellOf(step: number, start: number): number {
  return Math.floor(step - start + 0.06)
}

interface Cell {
  on: boolean
  /** strongest velocity in the cell, 0..127 */
  vel: number
  /** fractional offsets of extra hits (rolls, flams), 0..1 */
  subs: number[]
}

function buildRows(notes: NoteEvent[], start: number): { voices: DrumVoice[]; cells: Map<DrumVoice, Cell[]> } {
  const cells = new Map<DrumVoice, Cell[]>()
  const used = new Set<DrumVoice>()
  const row = (v: DrumVoice) => {
    let r = cells.get(v)
    if (!r) {
      r = Array.from({ length: STEPS }, () => ({ on: false, vel: 0, subs: [] }))
      cells.set(v, r)
    }
    return r
  }
  for (const n of notes) used.add(voiceOf(n))
  for (const n of notes) {
    const i = cellOf(n.step, start)
    if (i < 0 || i >= STEPS) continue
    const c = row(voiceOf(n))[i]
    c.on = true
    c.vel = Math.max(c.vel, n.velocity)
    const frac = n.step - start - i
    if (frac > 0.06) c.subs.push(Math.min(0.94, frac))
  }
  const voices = VOICE_ORDER.filter((v) => CORE.has(v) || used.has(v))
  for (const v of voices) row(v)
  return { voices, cells }
}

/** css grid column (1-based) for step i: label column, then groups of 4 with a spacer column between.
 *  `per` steps per grid row: 16 (one bar) or 8 (split into two halves). */
const colOf = (i: number, per: number) => {
  const j = i % per
  return 2 + j + Math.floor(j / 4)
}
/** css grid row (1-based) for voice row r at step i; each half is a block of header + voice rows */
const rowOf = (i: number, r: number, per: number, block: number) => Math.floor(i / per) * block + r + 2

function audition(song: Song, voice: DrumVoice, velocity = 100): void {
  try {
    const pitch = drumPitch(voice)
    void audio
      .ensure()
      .then(() => {
        // this song's kit / fx / mix, not the last-played song's
        audio.prepareAudition(song)
        audio.audition(0, 'drums', pitch, velocity, voice)
      })
      .catch(() => undefined)
  } catch {
    /* preview synth unavailable */
  }
}

export function StepGrid({ song, bar, onChange, split: splitProp }: StepGridProps): ReactElement {
  const narrow = useMediaQuery(NARROW_QUERY)
  const split = splitProp ?? narrow
  const notes = song.tracks[0]?.notes ?? []
  const b = Math.max(0, Math.floor(bar) || 0)
  const start = b * STEPS
  const editable = !!onChange
  const { voices, cells } = useMemo(() => buildRows(notes, start), [notes, start])
  const per = split ? STEPS / 2 : STEPS
  const halves = split ? 2 : 1
  const block = voices.length + 1

  // the notes we last emitted, so a fast paint stroke never builds on stale props
  const latest = useRef(notes)
  useLayoutEffect(() => {
    latest.current = notes
  }, [notes])
  const paint = useRef<'add' | 'erase' | null>(null)

  const isOn = (voice: DrumVoice, i: number) =>
    latest.current.some((n) => voiceOf(n) === voice && cellOf(n.step, start) === i)

  const apply = (voice: DrumVoice, i: number, mode: 'add' | 'erase') => {
    if (!onChange) return
    const on = isOn(voice, i)
    if (mode === 'add' && on) return
    if (mode === 'erase' && !on) return
    let next: NoteEvent[]
    if (mode === 'erase') {
      next = latest.current.filter((n) => !(voiceOf(n) === voice && cellOf(n.step, start) === i))
    } else {
      const note: NoteEvent = { step: start + i, length: 1, pitch: drumPitch(voice), velocity: 100, drum: voice }
      next = [...latest.current, note].sort((a, z) => a.step - z.step)
      audition(song, voice)
    }
    latest.current = next
    onChange(next)
  }

  const onDown = (e: PointerEvent<HTMLButtonElement>, voice: DrumVoice, i: number) => {
    if (e.button !== 0) return
    e.preventDefault()
    // pointer events don't capture on mouse; release any implicit (touch) capture so drags can paint
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    const mode = isOn(voice, i) ? 'erase' : 'add'
    paint.current = mode
    apply(voice, i, mode)
    const end = () => {
      paint.current = null
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  const onEnter = (e: PointerEvent<HTMLButtonElement>, voice: DrumVoice, i: number) => {
    if (!paint.current || !(e.buttons & 1)) return
    apply(voice, i, paint.current)
  }

  // keyboard activation (enter / space) arrives as a click with detail 0
  const onKeyClick = (e: MouseEvent<HTMLButtonElement>, voice: DrumVoice, i: number) => {
    if (e.detail !== 0) return
    apply(voice, i, isOn(voice, i) ? 'erase' : 'add')
  }

  return (
    <div className={'stepg' + (editable ? ' is-editable' : '') + (split ? ' is-split' : '')}>
      <div className="stepg-grid" role="group" aria-label={`drums, bar ${b + 1}`}>
        {Array.from({ length: halves }, (_, h) => (
          <div key={'h' + h} className="stepg-row">
            <div
              className={'stepg-bar' + (h ? ' is-half2' : '')}
              style={{ gridRow: h * block + 1, gridColumn: 1 }}
              aria-hidden={h ? true : undefined}
            >
              {h ? '' : `bar ${b + 1}`}
            </div>
            {[0, 4, 8, 12]
              .filter((i) => Math.floor(i / per) === h)
              .map((i) => (
                <div
                  key={i}
                  className={'stepg-beat tnum' + (h ? ' is-half2' : '')}
                  style={{ gridRow: h * block + 1, gridColumn: colOf(i, per) }}
                >
                  {i / 4 + 1}
                </div>
              ))}
          </div>
        ))}
        {voices.map((voice, r) => {
          const row = cells.get(voice)!
          return (
            <div key={voice} className="stepg-row">
              {Array.from({ length: halves }, (_, h) => (
                <button
                  key={`${voice}-${h}`}
                  type="button"
                  className={'stepg-label' + (h ? ' is-half2' : '')}
                  style={{ gridRow: h * block + r + 2, gridColumn: 1 }}
                  onClick={() => audition(song, voice)}
                  title={`audition ${DRUM_LABELS[voice]}`}
                  tabIndex={-1}
                  aria-hidden={h ? true : undefined}
                >
                  {DRUM_LABELS[voice]}
                </button>
              ))}
              {row.map((c, i) => {
                const style = { gridRow: rowOf(i, r, per, block), gridColumn: colOf(i, per) } as CSSProperties
                const cls = 'stepg-cell' + (c.on ? ' is-on' : '') + (i % 4 === 0 ? ' is-beat' : '')
                const inner = (
                  <>
                    {c.on && <i className="stepg-fill" style={{ opacity: 0.3 + 0.7 * Math.min(1, c.vel / 127) }} />}
                    {c.subs.map((o, k) => (
                      <b key={k} className="stepg-sub" style={{ left: (o * 100).toFixed(1) + '%' }} />
                    ))}
                  </>
                )
                if (!editable) {
                  return (
                    <span
                      key={i}
                      className={cls}
                      style={style}
                      title={`${DRUM_LABELS[voice]} ${i + 1}${c.on ? ' · on' : ''}`}
                    >
                      {inner}
                    </span>
                  )
                }
                return (
                  <button
                    key={i}
                    type="button"
                    className={cls}
                    style={style}
                    aria-pressed={c.on}
                    aria-label={`${DRUM_LABELS[voice]} step ${i + 1}`}
                    onPointerDown={(e) => onDown(e, voice, i)}
                    onPointerEnter={(e) => onEnter(e, voice, i)}
                    onClick={(e) => onKeyClick(e, voice, i)}
                  >
                    {inner}
                  </button>
                )
              })}
            </div>
          )
        })}
        <StepCursor start={start} rows={voices.length} per={per} block={block} />
      </div>
    </div>
  )
}

/** the playhead column; re-renders only when the step changes, never per frame */
function StepCursor({
  start,
  rows,
  per,
  block,
}: {
  start: number
  rows: number
  per: number
  block: number
}): ReactElement | null {
  const i = usePlayheadSelector((s, playing) =>
    playing && s >= start && s < start + STEPS ? Math.floor(s - start) : -1,
  )
  if (i < 0) return null
  const h = Math.floor(i / per)
  return (
    <div
      className="stepg-cursor"
      style={{ gridRow: `${h * block + 2} / span ${rows}`, gridColumn: colOf(i, per) }}
      aria-hidden
    />
  )
}
