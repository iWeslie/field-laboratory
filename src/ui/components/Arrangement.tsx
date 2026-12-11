// 4-lane tape overview with sections + live playhead, like the op–1 tape screen laid flat.
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
} from 'react'
import { ENCODERS, type DrumVoice, type Song, type Track } from '../../core/types'
import { getPlayhead, syncPlayhead, usePlayhead, usePlayheadSelector } from '../hooks'
import { ENCODER_FILL, ENCODER_HEX } from './Encoder'
import './arrangement.css'

export interface ArrangementProps {
  song: Song
  onSeek?: (step: number) => void
  /** compact = no labels, thin lanes */
  compact?: boolean
  /** dark stage styling */
  dark?: boolean
}

const STEPS_PER_BAR = 16

/** vertical slot of each drum voice inside the T1 lane: 0 = bottom (kick) .. 1 = top (cymbals) */
const DRUM_ROW: Record<DrumVoice, number> = {
  kick: 0,
  kick2: 0.08,
  tomLow: 0.22,
  snare: 0.36,
  snare2: 0.42,
  clap: 0.5,
  rim: 0.56,
  tomHigh: 0.62,
  perc: 0.68,
  fx: 0.72,
  shaker: 0.78,
  hatClosed: 0.86,
  hatOpen: 0.92,
  ride: 0.96,
  crash: 1,
}

interface Dims {
  sections: number
  lane: number
  ruler: number
}

const DIMS: Record<'full' | 'compact', Dims> = {
  full: { sections: 30, lane: 20, ruler: 16 },
  compact: { sections: 4, lane: 6, ruler: 0 },
}

/** resolve any css color (vars, color-mix) to something canvas understands */
function cssColor(el: HTMLElement, value: string, fallback: string): string {
  const prev = el.style.color
  el.style.color = ''
  el.style.color = value
  const c = getComputedStyle(el).color
  el.style.color = prev
  return c && c !== 'rgba(0, 0, 0, 0)' ? c : fallback
}

interface Palette {
  lanes: string[]
  rule: string
  ruleSoft: string
}

function readPalette(el: HTMLElement, dark: boolean): Palette {
  // one gray for T3 on paper and stage alike (--op-white), like the device and the meters
  const lanes = ENCODERS.map((c) => cssColor(el, ENCODER_FILL[c], ENCODER_HEX[c]))
  return {
    lanes,
    rule: cssColor(el, 'var(--arng-rule)', dark ? '#4d4d4d' : '#b2b2b2'),
    ruleSoft: cssColor(el, 'var(--arng-rule-soft)', dark ? '#272727' : '#e5e5e5'),
  }
}

/** draw all four lanes into one hidpi canvas */
function drawLanes(canvas: HTMLCanvasElement, song: Song, width: number, laneH: number, dark: boolean): void {
  const ctx = canvas.getContext('2d')
  if (!ctx || width <= 0) return
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  const height = laneH * 4
  const pw = Math.max(1, Math.round(width * dpr))
  const ph = Math.max(1, Math.round(height * dpr))
  if (canvas.width !== pw) canvas.width = pw
  if (canvas.height !== ph) canvas.height = ph
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)

  const pal = readPalette(canvas, dark)
  const bars = Math.max(1, song.bars || 1)
  const total = bars * STEPS_PER_BAR
  const px = width / total
  const hair = 1 / dpr
  const crisp = (x: number) => Math.round(x * dpr) / dpr

  // bar grid: every bar when there is room, stronger every 4
  const barW = px * STEPS_PER_BAR
  for (let b = 1; b < bars; b++) {
    const strong = b % 4 === 0
    if (!strong && barW < 6) continue
    ctx.fillStyle = strong ? pal.rule : pal.ruleSoft
    ctx.globalAlpha = strong ? 0.55 : 0.8
    ctx.fillRect(crisp(b * barW), 0, hair, height)
  }
  ctx.globalAlpha = 1

  // lane separators
  ctx.fillStyle = pal.ruleSoft
  for (let i = 1; i < 4; i++) ctx.fillRect(0, crisp(i * laneH), width, hair)

  song.tracks.forEach((track, i) => {
    if (!track) return
    const y0 = i * laneH
    ctx.fillStyle = pal.lanes[i]
    ctx.globalAlpha = track.muted ? 0.3 : 1
    if (laneH >= 12) drawRoll(ctx, track, y0, laneH, px, total)
    else drawDensity(ctx, track, y0, laneH, px, total, width)
  })
  ctx.globalAlpha = 1
}

/** mini piano roll (melodic) or voice-slotted ticks (drums) */
function drawRoll(ctx: CanvasRenderingContext2D, track: Track, y0: number, h: number, px: number, total: number): void {
  const pad = 3
  const inner = h - pad * 2
  const notes = track.notes
  if (!notes.length) return
  if (track.kind === 'drums') {
    const tick = Math.max(1, Math.min(2, px * 0.6))
    for (const n of notes) {
      if (n.step >= total) continue
      const slot = n.drum ? DRUM_ROW[n.drum] : 0.5
      const y = y0 + pad + (1 - (slot ?? 0.5)) * (inner - 2)
      ctx.globalAlpha = 0.35 + 0.65 * Math.min(1, n.velocity / 127)
      ctx.fillRect(n.step * px, y, tick, 2)
    }
    return
  }
  let lo = Infinity
  let hi = -Infinity
  for (const n of notes) {
    if (n.pitch < lo) lo = n.pitch
    if (n.pitch > hi) hi = n.pitch
  }
  const span = Math.max(6, hi - lo)
  const mid = (lo + hi) / 2
  lo = mid - span / 2
  const nh = Math.max(1, Math.min(2, inner / (span + 1)))
  for (const n of notes) {
    if (n.step >= total) continue
    const y = y0 + pad + (1 - (n.pitch - lo) / span) * (inner - nh)
    const w = Math.max(1, Math.min(n.length, total - n.step) * px - 0.5)
    ctx.globalAlpha = 0.45 + 0.55 * Math.min(1, n.velocity / 127)
    ctx.fillRect(n.step * px, y, w, nh)
  }
}

/** thin lanes: per-column note density as bars from the lane bottom */
function drawDensity(
  ctx: CanvasRenderingContext2D,
  track: Track,
  y0: number,
  h: number,
  px: number,
  total: number,
  width: number,
): void {
  const cols = Math.max(1, Math.floor(width / 2))
  const colW = width / cols
  const acc = new Float32Array(cols)
  for (const n of track.notes) {
    if (n.step >= total) continue
    const c0 = Math.floor((n.step * px) / colW)
    const c1 = Math.max(c0, Math.floor(((n.step + Math.max(n.length, 0.25)) * px) / colW))
    const v = n.velocity / 127
    for (let c = c0; c <= Math.min(cols - 1, c1); c++) acc[c] += v
  }
  let max = 0
  for (let c = 0; c < cols; c++) if (acc[c] > max) max = acc[c]
  if (max <= 0) return
  for (let c = 0; c < cols; c++) {
    if (!acc[c]) continue
    const k = Math.sqrt(acc[c] / max)
    const bh = Math.max(1, k * (h - 1))
    ctx.globalAlpha = 0.5 + 0.5 * k
    ctx.fillRect(c * colW, y0 + h - bh, Math.max(1, colW - 0.5), bh)
  }
}

/** ruler label interval in bars so numbers never collide */
function labelEvery(barPx: number): number {
  for (const n of [4, 8, 16, 32, 64]) if (barPx * n >= 26) return n
  return 128
}

export function Arrangement({ song, onSeek, compact = false, dark = false }: ArrangementProps): ReactElement {
  const dims = compact ? DIMS.compact : DIMS.full
  const bars = Math.max(1, Math.floor(song.bars) || 1)
  const total = bars * STEPS_PER_BAR
  const mainRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hoverRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const seeking = useRef<{ id: number; last: number } | null>(null)
  // current bar for assistive tech: re-renders once per bar, never per frame
  const nowBar = usePlayheadSelector((st) => Math.min(bars, Math.floor(st / STEPS_PER_BAR) + 1))

  useLayoutEffect(() => {
    const el = mainRef.current
    if (!el) return
    setWidth(el.clientWidth)
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // redraw lanes when data, size or theme change (never per frame)
  useLayoutEffect(() => {
    const c = canvasRef.current
    if (c && width > 0) drawLanes(c, song, width, dims.lane, dark)
  }, [song, width, dims.lane, dark])

  const sections = useMemo(
    () =>
      (song.sections ?? [])
        .map((s) => ({
          ...s,
          startBar: Math.max(0, Math.min(bars, s.startBar)),
          endBar: Math.max(0, Math.min(bars, s.endBar)),
        }))
        .filter((s) => s.endBar > s.startBar),
    [song.sections, bars],
  )

  const every = labelEvery(width > 0 ? width / bars : 8)
  const rulerBars = useMemo(() => {
    const out: number[] = []
    for (let b = 0; b < bars; b += every) out.push(b)
    return out
  }, [bars, every])

  // ------------------------------------------------------------ seeking
  const stepAt = useCallback(
    (clientX: number, fine: boolean) => {
      const el = mainRef.current
      if (!el) return 0
      const r = el.getBoundingClientRect()
      const t = Math.min(1, Math.max(0, (clientX - r.left) / Math.max(1, r.width)))
      const raw = t * total
      // snap to the beat; shift = exact 16th
      const s = fine ? Math.floor(raw) : Math.floor(raw / 4) * 4
      return Math.min(total - 1, Math.max(0, s))
    },
    [total],
  )

  const seek = (step: number) => {
    if (!onSeek) return
    onSeek(step)
    requestAnimationFrame(() => syncPlayhead())
  }

  const showHover = (clientX: number, fine: boolean) => {
    const el = hoverRef.current
    const main = mainRef.current
    if (!el || !main) return
    const s = stepAt(clientX, fine)
    el.style.opacity = '1'
    el.style.left = (s / total) * 100 + '%'
    const bar = Math.floor(s / STEPS_PER_BAR) + 1
    const beat = Math.floor((s % STEPS_PER_BAR) / 4) + 1
    el.dataset.label = compact ? '' : `${bar}.${beat}`
  }

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!onSeek || e.button !== 0) return
    const sec = (e.target as HTMLElement).closest<HTMLElement>('[data-start]')
    if (sec) {
      seek(Number(sec.dataset.start) * STEPS_PER_BAR)
      return
    }
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const s = stepAt(e.clientX, e.shiftKey)
    seeking.current = { id: e.pointerId, last: s }
    seek(s)
  }

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (onSeek) showHover(e.clientX, e.shiftKey)
    const d = seeking.current
    if (!d || d.id !== e.pointerId) return
    const s = stepAt(e.clientX, e.shiftKey)
    if (s === d.last) return
    d.last = s
    seek(s)
  }

  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = seeking.current
    if (!d || d.id !== e.pointerId) return
    seeking.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }

  const onLeave = () => {
    if (hoverRef.current) hoverRef.current.style.opacity = '0'
  }

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!onSeek) return
    const cur = Math.floor(getPlayhead())
    const bar = Math.floor(cur / STEPS_PER_BAR)
    const jump = e.shiftKey ? 4 : 1
    let next: number | null = null
    if (e.key === 'ArrowRight') next = (bar + jump) * STEPS_PER_BAR
    else if (e.key === 'ArrowLeft') next = (cur % STEPS_PER_BAR > 2 && jump === 1 ? bar : bar - jump) * STEPS_PER_BAR
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = (bars - 1) * STEPS_PER_BAR
    if (next === null) return
    e.preventDefault()
    seek(Math.min(total - 1, Math.max(0, next)))
  }

  const lanesH = dims.lane * 4
  const cls = 'arng' + (compact ? ' is-compact' : '') + (dark ? ' is-dark' : '') + (onSeek ? ' is-seekable' : '')

  return (
    <div className={cls}>
      {!compact && (
        <div className="arng-labels" aria-hidden>
          <div style={{ height: dims.sections }} />
          {ENCODERS.map((c, i) => (
            <div key={c} className="arng-lane-label" style={{ height: dims.lane }}>
              <i className={'arng-dot arng-dot-' + c} />
              <span className={song.tracks[i]?.muted ? 'is-muted' : undefined}>T{i + 1}</span>
            </div>
          ))}
        </div>
      )}
      <div
        ref={mainRef}
        className="arng-main"
        role={onSeek ? 'slider' : 'group'}
        tabIndex={onSeek ? 0 : undefined}
        aria-label="song position"
        aria-valuemin={onSeek ? 1 : undefined}
        aria-valuemax={onSeek ? bars : undefined}
        aria-valuenow={onSeek ? nowBar : undefined}
        aria-valuetext={onSeek ? `bar ${nowBar} of ${bars}` : undefined}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={onLeave}
        onKeyDown={onKey}
      >
        <div className="arng-sections" style={{ height: dims.sections }}>
          {sections.map((s, i) => (
            <div
              key={i + s.name}
              className="arng-section"
              data-start={onSeek ? s.startBar : undefined}
              title={`${s.name} · bars ${s.startBar + 1}–${s.endBar}`}
              style={{
                left: (s.startBar / bars) * 100 + '%',
                width: ((s.endBar - s.startBar) / bars) * 100 + '%',
                ['--energy' as string]: Math.min(1, Math.max(0, s.energy)),
              }}
            >
              {!compact && <span className="arng-section-name">{s.name}</span>}
              <span className="arng-energy" />
            </div>
          ))}
        </div>
        <canvas ref={canvasRef} className="arng-lanes" style={{ height: lanesH }} aria-hidden />
        {!compact && (
          <div className="arng-ruler" style={{ height: dims.ruler }} aria-hidden>
            {rulerBars.map((b) => (
              <span key={b} className="arng-ruler-n tnum" style={{ left: (b / bars) * 100 + '%' }}>
                {b + 1}
              </span>
            ))}
          </div>
        )}
        <div className="arng-overlay" style={{ bottom: dims.ruler }} aria-hidden>
          <div className="arng-hover" ref={hoverRef} />
          <ArrPlayhead total={total} />
        </div>
      </div>
    </div>
  )
}

/** live head; only this tiny element re-renders per frame */
function ArrPlayhead({ total }: { total: number }): ReactElement {
  const step = usePlayhead()
  const t = Math.min(1, Math.max(0, step / total))
  return <div className="arng-ph" style={{ left: t * 100 + '%' }} />
}
