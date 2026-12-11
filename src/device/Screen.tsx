// the oled display, drawn on a canvas from device + audio state.
// 320 × 160 logical pixels scaled by devicePixelRatio; the rAF loop only runs while the canvas is on screen.
import { useEffect, useRef } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { createScreenRenderer } from './screens/render'
import './screen.css'

export interface OP1ScreenProps {
  className?: string
  /** css pixel width; height follows the 2:1 aspect */
  width?: number
}

/** cap the backing store so a full-bleed stage screen stays cheap */
const MAX_BACKING_W = 2400

export function OP1Screen(props: OP1ScreenProps): ReactElement {
  const { className, width } = props
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return
    const renderer = createScreenRenderer()
    let raf = 0
    let visible = true
    let dpr = window.devicePixelRatio || 1
    let failed = false

    const resize = (): void => {
      const rect = canvas.getBoundingClientRect()
      const ratio = Math.min(3, Math.max(1, window.devicePixelRatio || 1))
      let w = Math.round(rect.width * ratio)
      let h = Math.round(rect.height * ratio)
      if (w > MAX_BACKING_W) {
        h = Math.round((h * MAX_BACKING_W) / w)
        w = MAX_BACKING_W
      }
      w = Math.max(2, w)
      h = Math.max(1, h)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
    }
    const paint = (): void => {
      try {
        renderer.draw(ctx, canvas.width, canvas.height, performance.now())
      } catch (err) {
        // one bad frame must not kill the loop (log the first one only)
        if (!failed) console.error('[op1 screen] draw failed', err)
        failed = true
      }
    }
    const frame = (): void => {
      raf = 0
      // moved to a screen with another pixel density: re-size the backing store
      if ((window.devicePixelRatio || 1) !== dpr) {
        dpr = window.devicePixelRatio || 1
        resize()
      }
      paint()
      schedule()
    }
    const schedule = (): void => {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame)
    }
    const stop = (): void => {
      if (raf) cancelAnimationFrame(raf)
      raf = 0
    }

    resize()
    const ro =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            resize()
            if (!raf) paint()
          })
        : null
    ro?.observe(canvas)
    const io =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(([entry]) => {
            visible = entry?.isIntersecting ?? true
            if (visible) schedule()
            else stop()
          })
        : null
    io?.observe(canvas)
    const onVisibility = (): void => (document.hidden ? stop() : schedule())
    document.addEventListener('visibilitychange', onVisibility)
    schedule()

    return () => {
      stop()
      ro?.disconnect()
      io?.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  const style: CSSProperties | undefined = width && width > 0 ? { width, height: width / 2 } : undefined
  return (
    <canvas
      ref={ref}
      className={'op1s' + (className ? ' ' + className : '')}
      style={style}
      role="img"
      aria-label="OP–1 field screen"
    />
  )
}
