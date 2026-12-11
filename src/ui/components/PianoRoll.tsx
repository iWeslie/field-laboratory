// melodic track view: notes across bars, chord names on top, live playhead. editable when onChange is passed.
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
  type RefObject,
} from 'react'
import type { NoteEvent, Song, TrackKind } from '../../core/types'
import { audio } from '../../audio/engine'
import { isPlayheadPlaying, usePlayhead } from '../hooks'
import './pianoroll.css'

export interface PianoRollProps {
  song: Song
  trackIndex: 1 | 2 | 3
  /** show this bar range [start, end) — default whole song */
  bars?: [number, number]
  height?: number
  /** editable: click empty cell adds a 1-step note, click note removes it */
  onChange?: (notes: NoteEvent[]) => void
}

const STEPS_PER_BAR = 16
const HEAD_BARS = 12
const HEAD_CHORDS = 15
const HEAD = HEAD_BARS + HEAD_CHORDS
const KEYS_W = 30
const MIN_ROWS = 13
const NAMES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b']
const BLACK = new Set([1, 3, 6, 8, 10])

const pitchName = (p: number) => NAMES[((p % 12) + 12) % 12] + (Math.floor(p / 12) - 1)

/** default register when a track is empty, by role */
const DEFAULT_CENTER: Record<number, number> = { 1: 43, 2: 60, 3: 72 }

/** pitch rows: the track's used range ± 2 (stable while paging bars), at least MIN_ROWS rows, clamped to midi */
function pitchRange(src: NoteEvent[], trackIndex: number): [number, number] {
  let lo: number
  let hi: number
  if (src.length) {
    lo = Infinity
    hi = -Infinity
    for (const n of src) {
      if (n.pitch < lo) lo = n.pitch
      if (n.pitch > hi) hi = n.pitch
    }
    lo -= 2
    hi += 2
  } else {
    const c = DEFAULT_CENTER[trackIndex] ?? 60
    lo = c - 6
    hi = c + 6
  }
  while (hi - lo + 1 < MIN_ROWS) {
    hi++
    if (hi - lo + 1 < MIN_ROWS) lo--
  }
  lo = Math.max(0, lo)
  hi = Math.min(127, Math.max(hi, lo + MIN_ROWS - 1))
  return [lo, hi]
}

interface Geometry {
  s0: number
  s1: number
  lo: number
  hi: number
  stepW: number
  rowH: number
  width: number
  height: number
}

/** x of a step, snapped to the pixel grid for crisp hairlines */
const lineX = (g: Geometry, step: number) => Math.round((step - g.s0) * g.stepW) + 0.5
const rowY = (g: Geometry, pitch: number) => HEAD + (g.hi - pitch) * g.rowH

export function PianoRoll({ song, trackIndex, bars, height = 260, onChange }: PianoRollProps): ReactElement {
  const track = song.tracks[trackIndex]
  const all = track?.notes ?? []
  const totalBars = Math.max(1, Math.floor(song.bars) || 1)
  const b0 = Math.max(0, Math.min(totalBars - 1, Math.floor(bars?.[0] ?? 0)))
  const b1 = Math.max(b0 + 1, Math.min(totalBars, Math.floor(bars?.[1] ?? totalBars)))
  const s0 = b0 * STEPS_PER_BAR
  const s1 = b1 * STEPS_PER_BAR
  const steps = s1 - s0
  const editable = !!onChange

  const scrollRef = useRef<HTMLDivElement>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const [viewW, setViewW] = useState(0)

  // follow the container width; long ranges scroll horizontally
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    setViewW(el.clientWidth)
    const ro = new ResizeObserver(() => setViewW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const visible = useMemo(() => all.filter((n) => n.step < s1 && n.step + Math.max(n.length, 0.01) > s0), [all, s0, s1])
  const [lo, hi] = useMemo(() => pitchRange(all, trackIndex), [all, trackIndex])

  const rows = hi - lo + 1
  const rowH = Math.max(3, (Math.max(height, HEAD + 40) - HEAD) / rows)
  const minStepW = editable ? 12 : 5
  const stepW = Math.max(minStepW, (viewW || steps * minStepW) / steps)
  const g = useMemo<Geometry>(
    () => ({ s0, s1, lo, hi, stepW, rowH, width: Math.ceil(steps * stepW), height: Math.round(HEAD + rows * rowH) }),
    [s0, s1, lo, hi, stepW, rowH, steps, rows],
  )

  // static layers only rebuild when geometry or data change, never per playhead frame
  const grid = useMemo(() => renderGrid(g, editable), [g, editable])
  const chords = useMemo(() => renderChords(g, song.chords ?? []), [g, song.chords])
  const noteEls = useMemo(() => renderNotes(g, visible), [g, visible])

  // ------------------------------------------------------------ editing
  const locate = (e: MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top - HEAD
    if (x < 0 || y < 0 || x >= g.width) return null
    const row = Math.floor(y / rowH)
    if (row < 0 || row >= rows) return null
    const fstep = s0 + x / stepW
    const pitch = hi - row
    const hit = all.findIndex((n) => n.pitch === pitch && fstep >= n.step && fstep < n.step + Math.max(n.length, 0.25))
    return { step: Math.floor(fstep), pitch, hit }
  }

  const onMove = (e: MouseEvent<SVGSVGElement>) => {
    const el = ghostRef.current
    if (!el || !editable) return
    const at = locate(e)
    if (!at) {
      el.style.opacity = '0'
      return
    }
    const n = at.hit >= 0 ? all[at.hit] : null
    const start = n ? n.step : at.step
    const len = n ? Math.max(n.length, 0.25) : 1
    el.style.opacity = '1'
    el.style.transform = `translate(${Math.round((start - s0) * stepW)}px, ${Math.round(rowY(g, at.pitch))}px)`
    el.style.width = Math.max(3, Math.round(len * stepW)) + 'px'
    el.style.height = Math.max(3, Math.round(rowH)) + 'px'
    el.dataset.mode = n ? 'remove' : 'add'
    el.dataset.label = pitchName(at.pitch)
  }

  const onLeave = () => {
    if (ghostRef.current) ghostRef.current.style.opacity = '0'
  }

  const onClick = (e: MouseEvent<SVGSVGElement>) => {
    if (!onChange || e.button !== 0) return
    const at = locate(e)
    if (!at) return
    const removed = at.hit >= 0
    if (removed) {
      onChange(all.filter((_, i) => i !== at.hit))
    } else {
      const note: NoteEvent = { step: at.step, length: 1, pitch: at.pitch, velocity: 96 }
      onChange([...all, note].sort((a, b) => a.step - b.step || a.pitch - b.pitch))
      audition(song, trackIndex, track?.kind ?? 'lead', at.pitch)
    }
    // the cell under the pointer flips meaning; props may not have caught up yet
    const el = ghostRef.current
    if (el) {
      el.dataset.mode = removed ? 'add' : 'remove'
      el.style.transform = `translate(${Math.round((at.step - s0) * stepW)}px, ${Math.round(rowY(g, at.pitch))}px)`
      el.style.width = Math.max(3, Math.round(stepW)) + 'px'
    }
  }

  return (
    <div className={`proll proll-t${trackIndex + 1}` + (editable ? ' is-editable' : '')}>
      <div className="proll-keys" style={{ width: KEYS_W, height: g.height }} aria-hidden>
        <span className="proll-track">T{trackIndex + 1}</span>
        {Array.from({ length: rows }, (_, i) => {
          const p = hi - i
          const show = p % 12 === 0 || rowH >= 11
          if (!show) return null
          return (
            <span
              key={p}
              className={'proll-key' + (BLACK.has(p % 12) ? ' is-black' : '') + (p % 12 === 0 ? ' is-c' : '')}
              style={{ top: rowY(g, p), height: rowH, lineHeight: rowH + 'px' }}
            >
              {pitchName(p)}
            </span>
          )
        })}
      </div>
      <div className="proll-scroll" ref={scrollRef}>
        <div className="proll-content" style={{ width: g.width, height: g.height }}>
          <svg
            className="proll-svg"
            width={g.width}
            height={g.height}
            viewBox={`0 0 ${g.width} ${g.height}`}
            role="img"
            aria-label={`${track?.name ?? 'track'} notes, bars ${b0 + 1}–${b1}`}
            onPointerMove={editable ? onMove : undefined}
            onPointerLeave={editable ? onLeave : undefined}
            onClick={editable ? onClick : undefined}
          >
            {grid}
            {chords}
            {noteEls}
          </svg>
          {editable && <div className="proll-ghost" ref={ghostRef} />}
          <RollPlayhead s0={s0} s1={s1} stepW={stepW} scrollRef={scrollRef} />
        </div>
      </div>
      {!visible.length && (
        <div className="proll-empty" style={{ top: HEAD, left: KEYS_W }}>
          {editable ? 'empty. click the grid to add notes.' : 'no notes in this range.'}
        </div>
      )}
    </div>
  )
}

/** play the added note through the preview synth (click = user gesture, so the context may start here) */
function audition(song: Song, trackIndex: 1 | 2 | 3, kind: TrackKind, pitch: number): void {
  try {
    void audio
      .ensure()
      .then(() => {
        // this song's engine / fx / mix, not the last-played song's
        audio.prepareAudition(song)
        audio.audition(trackIndex, kind, pitch, 96)
      })
      .catch(() => undefined)
  } catch {
    /* preview synth unavailable */
  }
}

// ---------------------------------------------------------------- static layers
function renderGrid(g: Geometry, editable: boolean): ReactElement {
  const rows = g.hi - g.lo + 1
  const bodyTop = HEAD
  const bottom = g.height
  let black = ''
  let octaves = ''
  for (let i = 0; i < rows; i++) {
    const p = g.hi - i
    const y = rowY(g, p)
    if (BLACK.has(p % 12)) black += `M0 ${y.toFixed(2)}h${g.width}v${g.rowH.toFixed(2)}h${-g.width}z`
    // hairline under every c: octave boundary
    if (p % 12 === 0 && i < rows - 1) octaves += `M0 ${Math.round(y + g.rowH) + 0.5}H${g.width}`
  }
  let beats = ''
  let stepsD = ''
  let barsD = ''
  const labels: ReactElement[] = []
  const barW = STEPS_PER_BAR * g.stepW
  const labelEvery = barW >= 22 ? 1 : barW >= 8 ? 4 : 8
  for (let s = g.s0; s <= g.s1; s++) {
    const x = lineX(g, s)
    if (s % STEPS_PER_BAR === 0) {
      barsD += `M${x} 0V${bottom}`
      const bar = s / STEPS_PER_BAR
      if (s < g.s1 && bar % labelEvery === 0) {
        labels.push(
          <text key={bar} x={x + 3} y={HEAD_BARS - 3} className="proll-bar">
            {bar + 1}
          </text>,
        )
      }
    } else if (s % 4 === 0) beats += `M${x} ${bodyTop}V${bottom}`
    else if (editable && g.stepW >= 10) stepsD += `M${x} ${bodyTop}V${bottom}`
  }
  return (
    <g>
      <path className="proll-blackrows" d={black} />
      <g shapeRendering="crispEdges">
        <path className="proll-steps" d={stepsD} />
        <path className="proll-octaves" d={octaves} />
        <path className="proll-beats" d={beats} />
        <path className="proll-headrule" d={`M0 ${HEAD - 0.5}H${g.width}`} />
        <path className="proll-bars" d={barsD} />
      </g>
      {labels}
    </g>
  )
}

function renderChords(g: Geometry, chords: Song['chords']): ReactElement {
  const out: ReactElement[] = []
  for (const c of chords) {
    if (c.step >= g.s1 || c.step + c.length <= g.s0) continue
    const start = Math.max(c.step, g.s0)
    const end = Math.min(c.step + c.length, g.s1)
    const x = lineX(g, start)
    const avail = (end - start) * g.stepW - 5
    if (c.step >= g.s0)
      out.push(<path key={'t' + c.step} className="proll-chordtick" d={`M${x} ${HEAD_BARS + 2}V${HEAD - 1}`} />)
    if (avail < 12) continue
    const maxChars = Math.max(1, Math.floor(avail / 5.6))
    const name = c.name.length > maxChars ? c.name.slice(0, Math.max(1, maxChars - 1)) + '…' : c.name
    out.push(
      <text key={'n' + c.step} x={x + 3.5} y={HEAD - 4} className="proll-chord">
        {name}
      </text>,
    )
  }
  return <g>{out}</g>
}

function renderNotes(g: Geometry, notes: NoteEvent[]): ReactElement {
  const h = Math.max(2, g.rowH - (g.rowH > 5 ? 1 : 0))
  return (
    <g className="proll-notes" shapeRendering="crispEdges">
      {notes.map((n, i) => {
        if (n.pitch < g.lo || n.pitch > g.hi) return null
        const start = Math.max(n.step, g.s0)
        const end = Math.min(n.step + Math.max(n.length, 0.1), g.s1)
        const x = Math.round((start - g.s0) * g.stepW) + 1
        const w = Math.max(2, Math.round((end - start) * g.stepW) - 1)
        return (
          <rect
            key={i}
            className="proll-note"
            x={x}
            y={(rowY(g, n.pitch) + (g.rowH - h) / 2).toFixed(2)}
            width={w}
            height={h.toFixed(2)}
            opacity={(0.45 + 0.55 * Math.min(1, Math.max(0, n.velocity / 127))).toFixed(2)}
          />
        )
      })}
    </g>
  )
}

// ---------------------------------------------------------------- playhead
function RollPlayhead({
  s0,
  s1,
  stepW,
  scrollRef,
}: {
  s0: number
  s1: number
  stepW: number
  scrollRef: RefObject<HTMLDivElement | null>
}): ReactElement | null {
  const step = usePlayhead()
  const inRange = step >= s0 && step < s1
  const x = (step - s0) * stepW
  const wasVisible = useRef(false)

  // page-follow while playing: only if the head was on screen last frame (don't fight a user scroll)
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !inRange) {
      wasVisible.current = false
      return
    }
    const left = el.scrollLeft
    const right = left + el.clientWidth
    const visibleNow = x >= left && x <= right - 16
    if (!visibleNow && wasVisible.current && isPlayheadPlaying() && el.scrollWidth > el.clientWidth) {
      el.scrollLeft = Math.max(0, x - 24)
      wasVisible.current = true
      return
    }
    wasVisible.current = visibleNow
  }, [x, inRange, scrollRef])

  if (!inRange) return null
  return <div className="proll-ph" style={{ transform: `translateX(${Math.round(x)}px)` }} />
}
