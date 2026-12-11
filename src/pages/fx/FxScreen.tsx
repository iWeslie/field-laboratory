// an OP–1 style screen (black glass, 2:1) running an effect's draw(). paused while offscreen or hidden.
import { useEffect, useLayoutEffect, useRef, type ReactElement } from 'react'
import type { FxDef } from '../../fx/types'
import { ScreenRunner, idleFeed, onTick, type ScreenFeed } from './screen'
import './fx-screen.css'

export interface FxScreenProps {
  def: FxDef | null
  /** live data per frame; omitted = idle animation */
  feed?: () => ScreenFeed
  /** frame cap (tiles 30, the editor 60) */
  fps?: number
  /** idle phase offset so neighbouring tiles do not move in lockstep */
  phase?: number
  className?: string
  label?: string
  /** host encoder bars under the scene (the field has none: off) */
  bars?: boolean
  /** screen clock at start (seconds): > 0 skips an effect's intro */
  t0?: number
}

export function FxScreen({
  def,
  feed,
  fps = 60,
  phase = 0,
  className,
  label,
  bars = false,
  t0 = 0,
}: FxScreenProps): ReactElement {
  const ref = useRef<HTMLCanvasElement>(null)
  const runner = useRef<ScreenRunner | null>(null)
  const live = useRef({ def, feed, phase })
  useLayoutEffect(() => {
    live.current = { def, feed, phase }
    runner.current?.setDef(def)
  })

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const r = new ScreenRunner(canvas, { bars, t0 })
    runner.current = r
    r.setDef(live.current.def)
    const idle = idleFeed(live.current.def ?? DUMMY, 0, live.current.phase)

    const draw = (dt: number) => {
      const { def: d, feed: f, phase: ph } = live.current
      const data = f ? f() : d ? idleFeed(d, r.time + dt, ph, idle) : idle
      r.frame(dt, data)
    }
    const fit = () => r.fit(canvas.clientWidth || canvas.parentElement?.clientWidth || 320)
    fit()
    // first frame right away: never a blank glass (thumbnails, offscreen tiles)
    draw(1 / 30)

    let visible = false
    let stop: (() => void) | null = null
    const sync = () => {
      const want = visible && document.visibilityState !== 'hidden'
      if (want && !stop) stop = onTick(fps, draw)
      else if (!want && stop) {
        stop()
        stop = null
      }
    }
    const io =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(
            (es) => {
              visible = es.some((e) => e.isIntersecting)
              sync()
            },
            { rootMargin: '80px' },
          )
        : null
    if (io) io.observe(canvas)
    else {
      visible = true
      sync()
    }
    const ro =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            fit()
            draw(0)
          })
        : null
    ro?.observe(canvas)
    document.addEventListener('visibilitychange', sync)
    return () => {
      stop?.()
      io?.disconnect()
      ro?.disconnect()
      document.removeEventListener('visibilitychange', sync)
      runner.current = null
    }
  }, [fps, bars, t0])

  return (
    <canvas
      ref={ref}
      className={'fxs ' + (className ?? '')}
      role="img"
      aria-label={label ?? (def ? `${def.name} screen` : 'effect screen')}
    />
  )
}

/** placeholder def for the idle buffer before a real one arrives */
const DUMMY = {
  params: [{ default: 0.5 }, { default: 0.5 }, { default: 0.5 }, { default: 0.5 }],
} as unknown as FxDef
