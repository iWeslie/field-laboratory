// perform page keyboard: space = perform / pause (shared with boot.ts's global toggle), and ?autostart=1.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { audio } from '../../audio/engine'
import { transport } from '../../audio/transport'
import type { Song } from '../../core/types'
import { useApp } from '../../state/store'
import { isTyping, swallowKeyup } from '../../ui/hooks'
import {
  audioSuspended,
  loadedHere,
  pausedPlain,
  songHasNotes,
  startShow,
  transportPlaying,
  type PerformMode,
} from './show'

function loadedScript(): unknown {
  try {
    return transport.script
  } catch {
    return null
  }
}

/**
 * space on the perform page. boot.ts toggles the transport when a song is loaded; this runs first (capture):
 * - something plays → let boot pause it
 * - this song paused after a plain play (its last start was playSong, from any page) → let boot resume it
 * - otherwise → start the show here, from the paused spot and inside the loop. that covers nothing loaded,
 *   another song, a show or a tape pass loaded, and this song only loaded by a seek or a loop choice.
 * in the tape session tab a stopped transport ignores space, so a pass is never replayed by accident.
 */
export function useSpaceKey(song: Song, mode: PerformMode): void {
  const ref = useRef({ song, mode })
  useLayoutEffect(() => {
    ref.current = { song, mode }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== ' ') return
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      const { song: s, mode: m } = ref.current
      swallowKeyup(e.target)
      if (transportPlaying()) return
      if (m === 'live' && loadedHere(s) && loadedScript() === null && pausedPlain(s.id)) return
      e.preventDefault()
      e.stopPropagation()
      if (e.repeat || m !== 'live' || !songHasNotes(s)) return
      void startShow(s)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
}

/**
 * ?autostart=1 (home's "generate & perform."): start the show once. if the browser still holds the audio
 * context back (no recent gesture), ask for a tap instead of playing a silent show.
 */
export function useAutostart(song: Song): { needsTap: boolean; tap: () => void } {
  const [params, setParams] = useSearchParams()
  const want = params.get('autostart') === '1'
  const [needsTap, setNeedsTap] = useState(false)
  const done = useRef<string | null>(null)
  const playing = useApp((s) => s.transport.playing && s.transport.songId === song.id)

  useEffect(() => {
    if (!want || done.current === song.id) return
    done.current = song.id
    // drop the flag so a reload or back-navigation doesn't start the show again
    setParams(
      (p) => {
        const next = new URLSearchParams(p)
        next.delete('autostart')
        return next
      },
      { replace: true },
    )
    if (!songHasNotes(song)) return
    void (async () => {
      try {
        await audio.ensure()
      } catch {
        /* no audio: midi + visuals still run */
      }
      if (audioSuspended() && useApp.getState().settings.previewAudio) {
        setNeedsTap(true)
        return
      }
      await startShow(song)
    })()
  }, [want, song, setParams])

  // started some other way (button, space): the overlay has done its job
  useEffect(() => {
    if (playing && !audioSuspended()) setNeedsTap(false)
  }, [playing])

  const tap = () => {
    setNeedsTap(false)
    void startShow(song)
  }
  return { needsTap, tap }
}
