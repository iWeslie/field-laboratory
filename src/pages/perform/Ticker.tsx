// the stage ticker: narration lines from the show, a bar / beat counter and a thin progress line.
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { bus } from '../../core/bus'
import type { Song } from '../../core/types'
import { useApp } from '../../state/store'
import { isPlayheadPlaying, usePlayheadEffect, usePlayheadSelector } from '../../ui/hooks'
import { loadedHere, sectionAt } from './show'

type Tone = 'info' | 'accent' | 'warn'
interface Line {
  id: number
  text: string
  tone: Tone
}

let seq = 0
const KEEP = 3
/** after a stop the last line stays this long (so 'fin.' / 'done.' read), then the idle prompt returns */
const LINGER_MS = 2400

/** narration from 'device:action' narrate cues: the latest big, the two before it fading out above */
export function Narration({ idle }: { idle: string }): ReactElement {
  const [lines, setLines] = useState<Line[]>([])

  useEffect(
    () =>
      bus.on('device:action', (a) => {
        if (a.type !== 'narrate') return
        const text = String(a.text ?? '').trim()
        if (!text) return
        setLines((prev) => {
          const last = prev[prev.length - 1]
          if (last && last.text === text) return prev
          return [...prev.slice(-(KEEP - 1)), { id: ++seq, text, tone: a.tone ?? 'info' }]
        })
      }),
    [],
  )

  // stopped (pause, esc, song end): clear the old lines after a moment. a play in between keeps them, and lines
  // said after the stop (an unplug warning, a count-in) stay.
  useEffect(() => {
    let timer = 0
    const off = bus.on('transport:state', ({ playing }) => {
      window.clearTimeout(timer)
      timer = 0
      if (playing) return
      const cut = seq
      timer = window.setTimeout(() => {
        timer = 0
        setLines((prev) => (prev.some((l) => l.id <= cut) ? prev.filter((l) => l.id > cut) : prev))
      }, LINGER_MS)
    })
    return () => {
      off()
      window.clearTimeout(timer)
    }
  }, [])

  // another tab's idle prompt (live ↔ tape session) while nothing plays: show it, not the last show's line
  useEffect(() => {
    if (!isPlayheadPlaying()) setLines([])
  }, [idle])

  const shown: (Line | null)[] = [...Array(KEEP - Math.min(KEEP, lines.length)).fill(null), ...lines]
  const latest = lines[lines.length - 1]

  return (
    <div className="prf-nar" aria-live="polite" aria-atomic="false">
      {shown.map((l, i) => {
        const age = KEEP - 1 - i
        if (!l) return <p key={'empty' + i} className={'prf-nar-line is-age' + age} aria-hidden />
        return (
          <p key={l.id} className={'prf-nar-line is-age' + age + ' is-' + l.tone}>
            <i aria-hidden />
            <span>{l.text}</span>
          </p>
        )
      })}
      {!latest && <p className="prf-nar-idle">{idle}</p>}
    </div>
  )
}

function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** "verse · bar 12 · beat 3" with four beat squares and elapsed / total time. re-renders once per beat. */
export function Counter({ song }: { song: Song }): ReactElement {
  const ours = useApp((s) => s.transport.songId === song.id)
  const beatIdx = usePlayheadSelector((step) => Math.max(0, Math.floor(step / 4)))
  const bars = Math.max(1, song.bars)
  const b = ours ? Math.min(beatIdx, bars * 4 - 1) : 0
  const bar = Math.floor(b / 4)
  const beat = b % 4
  const section = sectionAt(song, bar)
  const beatSec = 60 / Math.max(1, song.bpm)

  return (
    <div className="prf-count fs-15 tnum">
      <span className="prf-count-sec">{section?.name ?? '—'}</span>
      <span className="prf-count-pos">
        bar <b>{bar + 1}</b> · beat <b>{beat + 1}</b>
      </span>
      <span className="prf-beats" aria-hidden>
        {[0, 1, 2, 3].map((k) => (
          <i key={k} className={k === beat ? (k === 0 ? 'is-on is-down' : 'is-on') : ''} />
        ))}
      </span>
      <span className="prf-count-time">
        {clock(b * beatSec)} / {clock(bars * 4 * beatSec)}
      </span>
    </div>
  )
}

/** hairline progress across the song; the loop shows as a faint band. per-frame, no re-render. */
export function Progress({ song }: { song: Song }): ReactElement {
  const fill = useRef<HTMLSpanElement>(null)
  const loop = useApp((s) => (s.transport.songId === song.id ? s.transport.loop : null))
  const total = Math.max(1, song.bars) * 16

  usePlayheadEffect((step) => {
    const el = fill.current
    if (!el) return
    const p = loadedHere(song) ? Math.min(1, Math.max(0, step / total)) : 0
    el.style.transform = `scaleX(${p.toFixed(5)})`
  })

  const pct = (bar: number): string => `${((bar * 16) / total) * 100}%`
  return (
    <div className="prf-prog" aria-hidden>
      {loop && (
        <span
          className="prf-prog-loop"
          style={{ left: pct(loop[0]), width: `calc(${pct(loop[1])} - ${pct(loop[0])})` }}
        />
      )}
      {song.sections.slice(1).map((s, i) => (
        <span key={i} className="prf-prog-tick" style={{ left: pct(s.startBar) }} />
      ))}
      <span ref={fill} className="prf-prog-fill" />
    </div>
  )
}
