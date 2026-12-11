// the stage: the photoreal OP–1 field (three.js, the dark 'stage' look) under a soft beat-synced spotlight, the narration ticker, counter + progress.
// in show mode (fullscreen) only this element is visible.
import { forwardRef, useEffect, useRef, useState, type ReactElement, type ReactNode, type RefObject } from 'react'
import type { Song } from '../../core/types'
import { OP1Field3DLazy } from '../../device3d/lazy'
import { useApp } from '../../state/store'
import { Kbd, Status } from '../../ui/components/kit'
import { usePlayheadEffect } from '../../ui/hooks'
import { loadedHere, pausedPlain, useDeviceName } from './show'
import { Counter, Narration, Progress } from './Ticker'

export interface StageProps {
  song: Song
  full: boolean
  onFullscreen: () => void
  /** audio is blocked: show the big "tap to start." */
  needsTap: boolean
  onTap: () => void
  /** what the idle ticker says */
  idle: string
  children?: ReactNode
}

const IDLE_MS = 2600

/** beat pulse on the spotlight: a css var written per frame, no re-render */
function useSpotlight(el: RefObject<HTMLDivElement | null>, song: Song): void {
  usePlayheadEffect((step, playing) => {
    const node = el.current
    if (!node) return
    const on = playing && loadedHere(song)
    const frac = on ? (step / 4) % 1 : 1
    const pulse = on ? Math.pow(1 - frac, 3) : 0
    node.style.setProperty('--prf-pulse', pulse.toFixed(3))
  })
}

/** hide the cursor + hint after a moment of stillness in show mode */
function useIdle(active: boolean): boolean {
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    if (!active) {
      setIdle(false)
      return
    }
    let t = window.setTimeout(() => setIdle(true), IDLE_MS)
    const wake = () => {
      setIdle(false)
      window.clearTimeout(t)
      t = window.setTimeout(() => setIdle(true), IDLE_MS)
    }
    window.addEventListener('pointermove', wake)
    window.addEventListener('keydown', wake)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('pointermove', wake)
      window.removeEventListener('keydown', wake)
    }
  }, [active])
  return idle
}

/** what the stage is doing · where the sound goes (the device by name, or the browser alone) */
function LiveStatus({ song }: { song: Song }): ReactElement {
  const playing = useApp((s) => s.transport.playing && s.transport.songId === song.id)
  const performing = useApp((s) => s.transport.performing && s.transport.songId === song.id)
  const where = useDeviceName() ?? 'browser only'
  if (performing && playing) {
    return (
      <Status on tone="orange">
        on stage · {where}
      </Status>
    )
  }
  return <Status on={playing}>{`${playing ? 'playing · no show' : 'standby'} · ${where}`}</Status>
}

export const Stage = forwardRef<HTMLDivElement, StageProps>(function Stage(
  { song, full, onFullscreen, needsTap, onTap, idle, children },
  ref,
): ReactElement {
  const light = useRef<HTMLDivElement>(null)
  useSpotlight(light, song)
  const live = useApp((s) => s.transport.playing && s.transport.songId === song.id)
  const still = useIdle(full)

  return (
    <div
      ref={ref}
      className={['prf-stage', full ? 'is-full' : '', live ? 'is-live' : '', still ? 'is-still' : ''].join(' ')}
      aria-label="stage"
    >
      <div ref={light} className="prf-light" aria-hidden />
      <div className="prf-stage-top fs-15">
        <LiveStatus song={song} />
        <button type="button" className="prf-fsbtn" onClick={onFullscreen} aria-pressed={full}>
          {full ? 'exit fullscreen' : 'fullscreen'} <Kbd>f</Kbd>
        </button>
      </div>

      <div className="prf-device">
        {/* playable: keys, buttons and knobs do what the svg device did (the default handlers). a transparent canvas:
            the beat spotlight behind it shows through instead of stopping at the canvas edge */}
        <OP1Field3DLazy className="prf-op3" preset="stage" background={null} showScreen interactive />
      </div>

      <div className="prf-ticker">
        <Narration idle={idle} />
        <Counter song={song} />
        <Progress song={song} />
      </div>

      {full && (
        <p className="prf-hint fs-15">
          <span>
            <Kbd>space</Kbd> {live ? 'pause' : pausedPlain(song.id) ? 'play' : 'perform'}
          </span>
          <span>
            <Kbd>1</Kbd>–<Kbd>0</Kbd> macros
          </span>
          <button type="button" onClick={onFullscreen}>
            <Kbd>esc</Kbd> leave
          </button>
        </p>
      )}

      {children}

      {needsTap && (
        <button type="button" className="prf-tap" onClick={onTap}>
          <span className="fs-60">tap to start.</span>
          <span className="fs-15 prf-tap-sub">the browser is holding the sound back until you do.</span>
        </button>
      )}
    </div>
  )
})
