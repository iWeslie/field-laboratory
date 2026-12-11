// oscilloscope / spectrum of the preview output. canvas, hidpi, 1px line, paused when offscreen.
import { useEffect, useRef, type ReactElement } from 'react'
import { audio } from '../../audio/engine'
import './scope.css'

const WAVE_SIZE = 2048
const SPECTRUM_SIZE = 1024

function audioRunning(): boolean {
  try {
    const ctx = audio?.ctx
    return !!ctx && ctx.state === 'running'
  } catch {
    return false
  }
}

/** resolve any css color (vars included) through the element's computed color */
function resolveColor(el: HTMLElement, value: string): string {
  const prev = el.style.color
  el.style.color = ''
  el.style.color = value
  const c = getComputedStyle(el).color
  el.style.color = prev
  return c || '#0f0e12'
}

/** first rising zero crossing in the first half: a stable trigger like a real scope */
function trigger(buf: Float32Array, span: number): number {
  const limit = Math.max(1, Math.min(buf.length - span, buf.length >> 1))
  for (let i = 1; i < limit; i++) if (buf[i - 1] < 0 && buf[i] >= 0) return i
  return 0
}

export function Scope({
  mode = 'wave',
  height = 64,
  color = 'var(--ink)',
  className,
}: {
  mode?: 'wave' | 'spectrum'
  height?: number
  color?: string
  className?: string
}): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const wave = new Float32Array(WAVE_SIZE)
    const spec = new Uint8Array(SPECTRUM_SIZE)
    let bars = new Float32Array(0)
    let w = 0
    let h = 0
    let dpr = 1
    let ink = resolveColor(canvas, color)
    let raf = 0
    let visible = true
    let frame = 0
    let idleDrawn = false

    const resize = () => {
      dpr = Math.min(3, window.devicePixelRatio || 1)
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = Math.max(1, Math.round(w * dpr))
      canvas.height = Math.max(1, Math.round(h * dpr))
      idleDrawn = false
    }

    const flat = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = ink
      ctx.globalAlpha = 0.6
      // centre line for the scope, baseline for the analyser
      const y = mode === 'wave' ? Math.floor((canvas.height - 1) / 2) : canvas.height - Math.max(1, Math.round(dpr))
      ctx.fillRect(0, y, canvas.width, Math.max(1, Math.round(dpr)))
      ctx.globalAlpha = 1
    }

    const drawWave = () => {
      audio.readWaveform(wave)
      const cw = canvas.width
      const ch = canvas.height
      const span = Math.min(WAVE_SIZE >> 1, Math.max(64, Math.round(w)))
      const start = trigger(wave, span)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, cw, ch)
      ctx.strokeStyle = ink
      ctx.lineWidth = Math.max(1, Math.round(dpr))
      ctx.lineJoin = 'round'
      ctx.beginPath()
      const mid = ch / 2
      const amp = ch / 2 - ctx.lineWidth
      for (let i = 0; i < span; i++) {
        const v = wave[start + i] ?? 0
        const x = (i / (span - 1)) * cw
        const y = mid - Math.max(-1, Math.min(1, v)) * amp
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.stroke()
    }

    const drawSpectrum = () => {
      audio.readSpectrum(spec)
      const cw = canvas.width
      const ch = canvas.height
      const gap = Math.max(1, Math.round(dpr))
      const n = Math.max(8, Math.min(96, Math.floor(w / 5)))
      if (bars.length !== n) bars = new Float32Array(n)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, cw, ch)
      ctx.fillStyle = ink
      const bw = cw / n
      // log-spaced bins from ~30hz upward, smoothed with a quick attack / slow release
      const bins = spec.length
      for (let i = 0; i < n; i++) {
        const a = Math.floor(Math.pow(bins, i / n))
        const b = Math.max(a + 1, Math.floor(Math.pow(bins, (i + 1) / n)))
        let peak = 0
        for (let k = a; k < Math.min(b, bins); k++) if (spec[k] > peak) peak = spec[k]
        const v = peak / 255
        bars[i] = v > bars[i] ? v : bars[i] * 0.86 + v * 0.14
        const bh = Math.max(gap, Math.round(bars[i] * ch))
        ctx.fillRect(Math.round(i * bw), ch - bh, Math.max(1, Math.round(bw) - gap), bh)
      }
    }

    const tick = () => {
      raf = 0
      if (!visible || document.hidden) return
      frame++
      // follow theme changes (page ink) without paying for style reads every frame
      if (frame % 45 === 0) ink = resolveColor(canvas, color)
      if (!audioRunning()) {
        if (!idleDrawn) {
          flat()
          idleDrawn = true
        }
      } else {
        idleDrawn = false
        try {
          if (mode === 'spectrum') drawSpectrum()
          else drawWave()
        } catch {
          flat()
        }
      }
      raf = requestAnimationFrame(tick)
    }

    const start = () => {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(tick)
    }
    const stop = () => {
      if (raf) cancelAnimationFrame(raf)
      raf = 0
    }

    resize()
    flat()
    const ro = new ResizeObserver(() => {
      resize()
      flat()
    })
    ro.observe(canvas)
    const io = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true
      if (visible) start()
      else stop()
    })
    io.observe(canvas)
    const onVis = () => (document.hidden ? stop() : start())
    document.addEventListener('visibilitychange', onVis)
    start()

    return () => {
      stop()
      ro.disconnect()
      io.disconnect()
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [mode, color])

  return (
    <canvas
      ref={canvasRef}
      className={'scope' + (className ? ' ' + className : '')}
      style={{ height }}
      role="img"
      aria-label={mode === 'spectrum' ? 'output spectrum' : 'output waveform'}
    />
  )
}
