// /perform and /perform/:id — the show. a black stage with a live OP–1 field mimicking a performer, a narration
// ticker, the big perform button (live) or the guided tape session, macro pads and the automation view.
// fullscreen "show mode" keeps only the stage. pieces live in ./perform/.
import { Fragment, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import type { Song } from '../core/types'
import { getStyle, keyName } from '../music'
import { useTapeSession } from '../perform/session'
import { useApp, useSong } from '../state/store'
import { useHotkey, usePageTheme } from '../ui/hooks'
import { AutomationPanel } from './perform/AutomationPanel'
import { LivePanel } from './perform/LivePanel'
import { MacroPad } from './perform/MacroPad'
import { Picker } from './perform/Picker'
import { Stage } from './perform/Stage'
import { TapeWizard } from './perform/TapeWizard'
import { useAutostart, useSpaceKey } from './perform/keys'
import { setPrefs, songHasNotes, usePerformPrefs, type PerformMode } from './perform/show'
import { useFullscreen } from './perform/useFullscreen'
import './perform.css'

const MODES: { value: PerformMode; label: string }[] = [
  { value: 'live', label: 'live' },
  { value: 'session', label: 'tape session' },
]

const MODE_NOTE: Record<PerformMode, string> = {
  live: 'the field plays one track at a time, the browser the rest.',
  session: 'record all four tracks onto the field, then play its tape.',
}

function styleName(song: Song): string {
  try {
    return getStyle(song.styleId)?.name ?? song.styleId
  } catch {
    return song.styleId
  }
}

function songMeta(song: Song): string[] {
  let key = ''
  try {
    key = keyName(song.key, song.scale)
  } catch {
    key = ''
  }
  return [`${Math.round(song.bpm)} bpm`, key, `${song.bars} bars`].filter(Boolean)
}

/** te's caption under the home photo ("NOW OPEN! WED–SUN 11AM–7PM"): two centred uppercase lines at fs-20, then
 *  a quiet way out */
function Caption({ song, onPick }: { song: Song; onPick: () => void }): ReactElement {
  return (
    <header className="prf-cap">
      <h1>{song.title.trim() || 'untitled'}</h1>
      <p className="tnum">
        {[styleName(song), ...songMeta(song)].map((seg, i) => (
          // a wrap only ever falls on a separator
          <Fragment key={i}>
            {i > 0 && ' · '}
            <span className="prf-meta-seg">{seg}</span>
          </Fragment>
        ))}
      </p>
      <button type="button" className="prf-link" onClick={onPick}>
        other song
      </button>
    </header>
  )
}

/** te's tech-spec grammar on black: a fs-30 title in the first three columns, the content in the other nine */
function Band({
  id,
  title,
  sub,
  aside,
  children,
}: {
  id: string
  title: string
  sub?: ReactNode
  aside?: ReactNode
  children: ReactNode
}): ReactElement {
  return (
    <section className="prf-band" id={id} aria-label={title}>
      <div className="prf-band-title">
        <h2>{title}</h2>
        {sub != null && <p className="prf-band-sub">{sub}</p>}
        {aside}
      </div>
      <div className="prf-band-body">{children}</div>
    </section>
  )
}

function Show({ song, onPick }: { song: Song; onPick: () => void }): ReactElement {
  const stageRef = useRef<HTMLDivElement>(null)
  const fs = useFullscreen(stageRef)
  const mode = usePerformPrefs((s) => s.mode)
  const { needsTap, tap } = useAutostart(song)
  useSpaceKey(song, mode)

  // a tape session open for this song: land on its tab
  useEffect(() => {
    const st = useTapeSession.getState()
    if (st.songId === song.id && st.step !== 'idle') setPrefs({ mode: 'session' })
  }, [song.id])

  useHotkey('f', (e) => {
    if (e.repeat || e.altKey || e.shiftKey) return
    e.preventDefault()
    fs.toggle()
  })

  const idle = !songHasNotes(song)
    ? 'nothing to play yet.'
    : mode === 'session'
      ? 'four passes, then the tape.'
      : 'ready when you are.'

  return (
    <div className="page tes prf">
      <Stage
        ref={stageRef}
        song={song}
        full={fs.active}
        onFullscreen={fs.toggle}
        needsTap={needsTap}
        onTap={tap}
        idle={idle}
      />
      <Caption song={song} onPick={onPick} />

      <Band
        id="show"
        title="perform"
        sub={MODE_NOTE[mode]}
        aside={
          <div className="prf-modes" role="radiogroup" aria-label="mode">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                role="radio"
                aria-checked={m.value === mode}
                className={'prf-mode' + (m.value === mode ? ' is-active' : '')}
                onClick={() => setPrefs({ mode: m.value })}
              >
                {m.label}
              </button>
            ))}
          </div>
        }
      >
        {mode === 'live' ? <LivePanel song={song} /> : <TapeWizard song={song} />}
      </Band>

      <Band id="macros" title="macros" sub="keys 1–0 · マクロ">
        <MacroPad song={song} />
      </Band>

      <Band id="automation" title="automation" sub="オートメーション">
        <AutomationPanel song={song} />
      </Band>
    </div>
  )
}

export function Perform(): ReactElement {
  usePageTheme({ bg: '#000000', ink: '#f1f2f2', ink2: '#b2b2b2', ink3: '#7f7f7f', rule: '#272727' })
  const { id } = useParams()
  const routeSong = useSong(id)
  const current = useApp((s) => s.songs.find((x) => x.id === s.currentSongId) ?? null)
  const setCurrentSong = useApp((s) => s.setCurrentSong)
  const song = id ? routeSong : current
  const [picking, setPicking] = useState(false)

  // the route's song becomes the library's current one (the idle device depicts it)
  const routeId = routeSong?.id ?? null
  useEffect(() => {
    setPicking(false)
    if (routeId && useApp.getState().currentSongId !== routeId) setCurrentSong(routeId)
  }, [routeId, setCurrentSong])

  if (!song || picking) {
    return (
      <div className="page tes prf">
        <Picker missing={!!id && !routeSong} current={song} onClose={song ? () => setPicking(false) : undefined} />
      </div>
    )
  }
  return <Show key={song.id} song={song} onPick={() => setPicking(true)} />
}
