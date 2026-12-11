// compose → per-track controls: the track effect's four params as small encoders, live on the preview,
// written to the song once a twist settles. plus a way out to the bench.
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { ENCODERS, type FxParams, type Song, type Track } from '../../core/types'
import { setFxParams } from '../../audio/fxapi'
import { transport } from '../../audio/transport'
import { getFxDef, resolveFxParams } from '../../fx/registry'
import { useApp } from '../../state/store'
import { Encoder } from '../../ui/components/Encoder'
import './track-fx.css'

const COMMIT_MS = 220

/** live only when this song is the one playing (or nothing is): another song keeps its own mix */
function live(songId: string): boolean {
  try {
    return !transport.playing || transport.song?.id === songId
  } catch {
    return false
  }
}

export function TrackFxParams({ song, track }: { song: Song; track: Track }): ReactElement {
  const def = getFxDef(track.fx)
  const updateSong = useApp((s) => s.updateSong)
  const stored = resolveFxParams(track.fx, track.fxParams)
  const [vals, setVals] = useState<FxParams>(stored)
  const pending = useRef<FxParams | null>(null)
  const timer = useRef<number | null>(null)
  const i = track.index
  const songId = song.id

  const commit = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    const v = pending.current
    if (!v) return
    pending.current = null
    updateSong(songId, (s) => ({
      ...s,
      tracks: s.tracks.map((t, k) => (k === i ? { ...t, fxParams: v } : t)) as Song['tracks'],
    }))
  }, [updateSong, songId, i])

  // follow the song (effect swap, undo, another tab) unless a twist is in flight
  const key = `${track.fx}:${stored.join(',')}`
  useEffect(() => {
    if (!pending.current) setVals(stored)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  // a pending twist is never lost: flush on unmount / track switch
  useEffect(() => commit, [commit])

  if (!def) {
    return <p className="tfx-none">no effect on this track. pick one above.</p>
  }

  const turn = (k: number, v: number) => {
    const next = [...vals] as FxParams
    next[k] = Math.min(1, Math.max(0, v))
    setVals(next)
    pending.current = next
    if (live(songId)) {
      try {
        setFxParams(i, next)
      } catch {
        /* preview not ready */
      }
    }
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(commit, COMMIT_MS)
  }

  return (
    <div className="tfx">
      <div className="tfx-encs">
        {ENCODERS.map((color, k) => (
          <Encoder
            key={color}
            color={color}
            value={vals[k]}
            onChange={(v) => turn(k, v)}
            label={def.params[k].label}
            display={def.params[k].format(vals[k], song.bpm)}
            size={40}
          />
        ))}
      </div>
      <Link to={`/fx/${def.id}`} className="tfx-open">
        open in effects →
      </Link>
    </div>
  )
}
