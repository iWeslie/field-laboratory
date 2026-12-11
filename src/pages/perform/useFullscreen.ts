// fullscreen "show mode" for the stage: the fullscreen api where it works, a fixed overlay where it doesn't
// (iphone safari, embedded frames, a denied request). esc leaves either.
import { useCallback, useEffect, useState, type RefObject } from 'react'

export interface FullscreenControl {
  active: boolean
  /** true when the css fallback is in use */
  pseudo: boolean
  toggle: () => void
  exit: () => void
}

function nativeElement(): Element | null {
  try {
    return document.fullscreenElement ?? null
  } catch {
    return null
  }
}

function canNative(el: HTMLElement): boolean {
  try {
    return !!document.fullscreenEnabled && typeof el.requestFullscreen === 'function'
  } catch {
    return false
  }
}

export function useFullscreen(ref: RefObject<HTMLElement | null>): FullscreenControl {
  const [native, setNative] = useState(false)
  const [pseudo, setPseudo] = useState(false)

  useEffect(() => {
    const sync = () => setNative(!!ref.current && nativeElement() === ref.current)
    sync()
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [ref])

  const exit = useCallback(() => {
    setPseudo(false)
    if (nativeElement()) void document.exitFullscreen().catch(() => undefined)
  }, [])

  const toggle = useCallback(() => {
    const el = ref.current
    if (!el) return
    if (nativeElement() || pseudo) {
      exit()
      return
    }
    if (!canNative(el)) {
      setPseudo(true)
      return
    }
    try {
      const req = el.requestFullscreen({ navigationUI: 'hide' }) as Promise<void> | undefined
      req?.catch(() => setPseudo(true))
    } catch {
      setPseudo(true)
    }
  }, [ref, pseudo, exit])

  // the fallback: esc leaves it (and only that: the show keeps going), the page underneath stops scrolling
  useEffect(() => {
    if (!pseudo) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      setPseudo(false)
    }
    window.addEventListener('keydown', onKey, true)
    const root = document.documentElement
    const prev = root.style.overflow
    root.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey, true)
      root.style.overflow = prev
    }
  }, [pseudo])

  // native: the browser leaves fullscreen on esc by itself. if the key reaches the page too, keep it from
  // stopping the show (boot.ts maps esc to stop everywhere else)
  useEffect(() => {
    if (!native) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') e.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [native])

  // leaving the page leaves fullscreen (the ref is already detached here: anything fullscreen is ours)
  useEffect(
    () => () => {
      if (nativeElement()) void document.exitFullscreen().catch(() => undefined)
    },
    [],
  )

  return { active: native || pseudo, pseudo, toggle, exit }
}
