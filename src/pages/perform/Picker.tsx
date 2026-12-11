// nothing on stage yet: compose something on the spot, or pick a song from the library (te index rows).
import { useMemo, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Song } from '../../core/types'
import { STYLES, generateSong, getStyle, randomSeed } from '../../music'
import { useApp } from '../../state/store'
import { Button } from '../../ui/components/kit'
import { toast } from '../../ui/components/Toast'
import './picker.css'

function styleName(song: Song): string {
  try {
    return getStyle(song.styleId)?.name ?? song.styleId
  } catch {
    return song.styleId
  }
}

export interface PickerProps {
  /** the route asked for a song that is not in the library */
  missing?: boolean
  /** shown as "back to …" when the picker was opened over a song */
  current?: Song | null
  onClose?: () => void
}

export function Picker({ missing, current, onClose }: PickerProps): ReactElement {
  const navigate = useNavigate()
  const songs = useApp((s) => s.songs)
  const addSong = useApp((s) => s.addSong)
  const [busy, setBusy] = useState(false)
  const rows = useMemo(
    () => [...songs].sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt)),
    [songs],
  )

  const pick = (id: string) => {
    onClose?.()
    navigate(`/perform/${encodeURIComponent(id)}`)
  }

  const generate = () => {
    if (busy) return
    if (!STYLES.length) {
      toast('no styles available yet.', 'error')
      return
    }
    setBusy(true)
    try {
      const last = useApp.getState().songs[0]?.styleId
      const pool = STYLES.length > 1 && last ? STYLES.filter((s) => s.id !== last) : STYLES
      const style = pool[Math.floor(Math.random() * pool.length)]
      const song = generateSong(
        { styleId: style.id, seed: randomSeed() },
        useApp.getState().songs.map((s) => s.title),
      )
      addSong(song)
      pick(song.id)
    } catch (err) {
      console.error('[perform] could not compose a song', err)
      toast('could not compose a song. try again.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pck">
      <div className="pck-hero">
        <h1 className="pck-title">
          {missing ? 'that song is not in the library.' : current ? 'pick something else.' : 'nothing to perform.'}
        </h1>
        <p className="pck-ja">
          {missing
            ? 'その曲はライブラリにありません'
            : current
              ? 'ほかの曲を選んでください'
              : '演奏するものがありません'}
        </p>
        <div className="pck-actions">
          <Button tone="black" size="lg" block={false} className="pck-go-btn" onClick={generate} disabled={busy}>
            generate one
          </Button>
          {current && onClose && (
            <button type="button" className="prf-link" onClick={onClose}>
              back to {current.title.trim() || 'untitled'}
            </button>
          )}
        </div>
      </div>

      {rows.length > 0 && (
        <section className="pck-list">
          <div className="pck-head">
            <h2>library</h2>
            <span className="tnum">{`${rows.length} ${rows.length === 1 ? 'song' : 'songs'}`}</span>
          </div>
          <ul className="pck-rows">
            {rows.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className={'pck-row' + (s.id === current?.id ? ' is-current' : '')}
                  onClick={() => pick(s.id)}
                >
                  <span className="pck-name">{s.title.trim() || 'untitled'}</span>
                  <span className="pck-style">{styleName(s)}</span>
                  <span className="pck-num tnum">{Math.round(s.bpm)} bpm</span>
                  <span className="pck-num tnum desktop-only">{s.bars} bars</span>
                  <span className="pck-go" aria-hidden>
                    →
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
