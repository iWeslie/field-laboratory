// shared react hooks: playhead, animation frames, hotkeys, per-page theme.
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { bus } from '../core/bus'
import { transport } from '../audio/transport'
import type { Song } from '../core/types'

// ---------------------------------------------------------------- playhead
// one shared ticker for every component that follows the transport: a single rAF loop runs only while
// playing and only while someone listens, so all subscribers update in the same frame (one react pass).

interface PlayheadState {
  playing: boolean
  /** current audible step (float) */
  value: number
  /** last step boundary reported by the bus + when it arrived (perf ms) */
  lastStep: number
  lastStepAt: number
  /** estimated duration of one 16th (ms), used when transport.position() is unavailable */
  stepMs: number
  stoppedAt: number
}

const ph: PlayheadState = { playing: false, value: 0, lastStep: 0, lastStepAt: 0, stepMs: 125, stoppedAt: -Infinity }
const listeners = new Set<() => void>()
let inited = false
let raf = 0

function now(): number {
  return performance.now()
}

/** transport.position() guarded against a missing / failing transport */
function readPosition(): number | null {
  try {
    const p = transport?.position()
    return typeof p === 'number' && Number.isFinite(p) ? Math.max(0, p) : null
  } catch {
    return null
  }
}

function readPlaying(): boolean {
  try {
    return !!transport?.playing
  } catch {
    return false
  }
}

function emit(): void {
  for (const l of listeners) l()
}

function setValue(v: number): void {
  if (v === ph.value) return
  ph.value = v
  emit()
}

function frame(): void {
  raf = 0
  if (!ph.playing || listeners.size === 0) return
  let v = readPosition()
  if (v === null) {
    // no transport clock: interpolate from the last step event, never past the next boundary
    const t = (now() - ph.lastStepAt) / ph.stepMs
    v = ph.lastStep + Math.min(0.999, Math.max(0, t))
  }
  setValue(v)
  raf = requestAnimationFrame(frame)
}

function ensureLoop(): void {
  if (raf || !ph.playing || listeners.size === 0) return
  raf = requestAnimationFrame(frame)
}

function stopLoop(): void {
  if (raf) cancelAnimationFrame(raf)
  raf = 0
}

function init(): void {
  if (inited) return
  inited = true
  ph.playing = readPlaying()
  ph.value = readPosition() ?? 0
  ph.lastStep = Math.floor(ph.value)
  ph.lastStepAt = now()

  bus.on('transport:state', ({ playing, step }) => {
    const s = Number.isFinite(step) ? Math.max(0, step) : (readPosition() ?? ph.value)
    ph.playing = playing
    ph.lastStep = s
    ph.lastStepAt = now()
    if (playing) {
      setValue(s)
      ensureLoop()
    } else {
      ph.stoppedAt = now()
      stopLoop()
      setValue(s)
    }
  })

  bus.on('transport:step', ({ step }) => {
    const t = now()
    if (ph.playing) {
      // learn the step duration from consecutive boundaries (smoothed)
      const ds = step - ph.lastStep
      const dt = t - ph.lastStepAt
      if (ds > 0 && ds <= 4 && dt > 10 && dt < 4000) ph.stepMs = ph.stepMs * 0.6 + (dt / ds) * 0.4
      ph.lastStep = step
      ph.lastStepAt = t
      return
    }
    // steps while stopped: either we missed a start, a seek preview, or late events right after a stop
    if (readPlaying()) {
      ph.playing = true
      ph.lastStep = step
      ph.lastStepAt = t
      setValue(step)
      ensureLoop()
    } else if (t - ph.stoppedAt > 250) {
      ph.lastStep = step
      setValue(step)
    }
  })
}

/** subscribe to playhead changes (any frame while playing). returns unsubscribe. */
export function subscribePlayhead(listener: () => void): () => void {
  init()
  listeners.add(listener)
  if (!ph.playing) {
    // pick up seeks that happened while nobody was listening
    const p = readPosition()
    if (p !== null) setValue(p)
  }
  ensureLoop()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) stopLoop()
  }
}

/** current playhead step (float) without subscribing */
export function getPlayhead(): number {
  init()
  return ph.value
}

/** whether the transport is playing, as last reported on the bus */
export function isPlayheadPlaying(): boolean {
  init()
  return ph.playing
}

/** re-read transport.position() now, e.g. right after seeking while stopped */
export function syncPlayhead(): void {
  init()
  if (ph.playing) return
  const p = readPosition()
  if (p !== null) setValue(p)
}

/** current audible step (float), updated per animation frame while playing */
export function usePlayhead(): number {
  return useSyncExternalStore(subscribePlayhead, getPlayhead, getPlayhead)
}

/**
 * derived playhead value; the component only re-renders when the selected value changes.
 * the selector must return a primitive (or a stable reference). e.g. `(s, on) => (on ? Math.floor(s) : -1)`.
 */
export function usePlayheadSelector<T>(select: (step: number, playing: boolean) => T): T {
  const get = () => select(getPlayhead(), ph.playing)
  return useSyncExternalStore(subscribePlayhead, get, get)
}

/** call `cb(step, playing)` on every playhead change without re-rendering (canvas, imperative dom) */
export function usePlayheadEffect(cb: (step: number, playing: boolean) => void): void {
  const ref = useRef(cb)
  useLayoutEffect(() => {
    ref.current = cb
  })
  useEffect(() => {
    const run = () => ref.current(ph.value, ph.playing)
    const off = subscribePlayhead(run)
    run()
    return off
  }, [])
}

// ---------------------------------------------------------------- animation frame
/** subscribe to requestAnimationFrame with a callback; cleans up on unmount */
export function useAnimationFrame(cb: (t: number) => void, active = true): void {
  const ref = useRef(cb)
  useLayoutEffect(() => {
    ref.current = cb
  })
  useEffect(() => {
    if (!active) return
    let id = 0
    const loop = (t: number) => {
      ref.current(t)
      id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(id)
  }, [active])
}

// ---------------------------------------------------------------- media query
/** live `window.matchMedia(query).matches` (false on the server / without matchMedia) */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => undefined
      const m = window.matchMedia(query)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(query).matches,
    () => false,
  )
}

/** phones: the breakpoint the pages use for their one-column layouts */
export const NARROW_QUERY = '(max-width: 767px)'

// ---------------------------------------------------------------- hotkeys
function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || typeof el.tagName !== 'string') return false
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return el.isContentEditable || !!el.closest?.('[contenteditable=""],[contenteditable="true"]')
}

/** does `spec` ("k", "K", "space", "ArrowLeft", "shift+r", "KeyR", "?") match this event */
function matchesKey(spec: string, e: KeyboardEvent): boolean {
  let s = spec
  let wantShift: boolean | null = null
  if (/^shift\+./i.test(s)) {
    wantShift = true
    s = s.slice(6)
  }
  if (wantShift !== null && e.shiftKey !== wantShift) return false
  if (s.toLowerCase() === 'space') return e.code === 'Space' || e.key === ' '
  if (s.toLowerCase() === 'esc') s = 'Escape'
  if (e.key === s || e.code === s) return true
  // single letters match regardless of case (caps lock, shift)
  return s.length === 1 && /[a-z]/i.test(s) && e.key.length === 1 && e.key.toLowerCase() === s.toLowerCase()
}

/** global keyboard shortcut; ignored while typing in inputs and when a focused control already handled
 *  the key (`defaultPrevented`, e.g. arrows on a slider) */
export function useHotkey(key: string, handler: (e: KeyboardEvent) => void, deps?: unknown[]): void {
  const ref = useRef(handler)
  useLayoutEffect(() => {
    ref.current = handler
  })
  useEffect(() => {
    if (!key) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      if (e.metaKey || e.ctrlKey) return
      if (isTypingTarget(e.target)) return
      if (!matchesKey(key, e)) return
      ref.current(e)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [key, ...(deps ?? [])])
}

/** typing into a field (input, textarea, select, contenteditable): global keys stay out of the way */
export function isTyping(target: EventTarget | null): boolean {
  return isTypingTarget(target)
}

/** a focused button would also "click" on the space keyup: swallow that one keyup */
export function swallowKeyup(target: EventTarget | null): void {
  const el = target as HTMLElement | null
  if (!el?.closest?.('button, [role="button"], [role="switch"], [role="radio"], a[href]')) return
  const up = (e: KeyboardEvent) => {
    if (e.code !== 'Space' && e.key !== ' ') return
    e.preventDefault()
    window.removeEventListener('keyup', up, true)
  }
  window.addEventListener('keyup', up, true)
  window.setTimeout(() => window.removeEventListener('keyup', up, true), 1500)
}

function loaded(): { song: Song | null; script: unknown; playing: boolean; at: number } {
  try {
    return { song: transport.song, script: transport.script, playing: transport.playing, at: transport.position() }
  } catch {
    return { song: null, script: null, playing: false, at: 0 }
  }
}

/**
 * space on a page that shows one song (compose result, song detail): play *that* song.
 * runs before boot.ts's global toggle (capture). boot.ts still handles: stop while anything plays,
 * and resume when this song is paused as plain playback. never resumes a show or a tape pass here:
 * those restart as plain playback from the paused spot.
 */
export function usePreviewSpace(song: Song | null, play: (song: Song, fromStep?: number) => void): void {
  const ref = useRef({ song, play })
  useLayoutEffect(() => {
    ref.current = { song, play }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== ' ') return
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return
      const { song: s, play: p } = ref.current
      if (!s) return // empty page: leave it to boot.ts
      swallowKeyup(e.target) // a focused button (e.g. "generate.") must not fire too
      const t = loaded()
      if (t.playing) return // space = stop: boot.ts
      const same = t.song?.id === s.id
      if (same && t.script === null) return // paused plain preview of this song: boot.ts resumes it
      e.preventDefault()
      e.stopPropagation()
      if (e.repeat) return
      // another song / nothing / a show or tape pass loaded
      p(s, same && Number.isFinite(t.at) ? Math.max(0, Math.floor(t.at)) : undefined)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
}

// ---------------------------------------------------------------- page theme
export interface PageTheme {
  bg: string
  ink?: string
  ink2?: string
  ink3?: string
  rule?: string
}

const THEME_VARS = ['--bg', '--ink', '--ink-2', '--ink-3', '--rule', '--rule-soft'] as const
type ThemeVar = (typeof THEME_VARS)[number]

/** rough luminance of a #rgb / #rrggbb / rgb() color; null when unknown */
function luminance(color: string): number | null {
  const c = color.trim().toLowerCase()
  let r: number, g: number, b: number
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(c)
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, (x) => x + x) : hex[1]
    r = parseInt(h.slice(0, 2), 16)
    g = parseInt(h.slice(2, 4), 16)
    b = parseInt(h.slice(4, 6), 16)
  } else {
    const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(c)
    if (!rgb) return c === 'black' ? 0 : c === 'white' ? 1 : null
    r = Number(rgb[1])
    g = Number(rgb[2])
    b = Number(rgb[3])
  }
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
}

/** resolve the six theme variables; dark grounds get light inks unless told otherwise */
function themeValues({ bg, ink, ink2, ink3, rule }: PageTheme): Record<ThemeVar, string | null> {
  const dark = (luminance(bg) ?? 1) < 0.4
  return {
    '--bg': bg,
    '--ink': ink ?? (dark ? '#f1f2f2' : null),
    '--ink-2': ink2 ?? (dark ? '#b2b2b2' : null),
    '--ink-3': ink3 ?? (dark ? '#7f7f7f' : null),
    '--rule': rule ?? (dark ? '#4d4d4d' : null),
    '--rule-soft': rule ? `color-mix(in srgb, ${rule} 55%, ${bg})` : dark ? '#272727' : null,
  }
}

/** per-page theme like te.com: each route sets its own background + ink colors on :root; restores on unmount */
export function usePageTheme(theme: PageTheme): void {
  const { bg, ink, ink2, ink3, rule } = theme
  useLayoutEffect(() => {
    const root = document.documentElement
    const body = document.body
    const values = themeValues({ bg, ink, ink2, ink3, rule })
    const dark = (luminance(bg) ?? 1) < 0.4
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')

    // remember what was there before so nested / overlapping pages restore cleanly
    const prev = {
      vars: THEME_VARS.map((k) => [k, root.style.getPropertyValue(k)] as const),
      bodyBg: body.style.background,
      scheme: root.style.colorScheme,
      tone: root.dataset.pageTheme,
      meta: meta?.content ?? null,
    }

    for (const k of THEME_VARS) {
      const v = values[k]
      if (v) root.style.setProperty(k, v)
      else root.style.removeProperty(k)
    }
    body.style.background = bg
    root.style.colorScheme = dark ? 'dark' : 'light'
    // lets kit css follow the page (e.g. encoders on the black stage): :root[data-page-theme='dark']
    root.dataset.pageTheme = dark ? 'dark' : 'light'
    if (meta) meta.content = bg

    return () => {
      for (const [k, v] of prev.vars) {
        if (v) root.style.setProperty(k, v)
        else root.style.removeProperty(k)
      }
      body.style.background = prev.bodyBg
      root.style.colorScheme = prev.scheme
      if (prev.tone) root.dataset.pageTheme = prev.tone
      else delete root.dataset.pageTheme
      if (meta && prev.meta !== null) meta.content = prev.meta
    }
  }, [bg, ink, ink2, ink3, rule])
}
