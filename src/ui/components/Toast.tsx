// te-style toasts: callable from anywhere via toast(), rendered by one <Toaster/> mounted in App.
import { useSyncExternalStore, type ReactElement } from 'react'
import './toast.css'

type Tone = 'info' | 'error' | 'success'

interface ToastItem {
  id: number
  text: string
  tone: Tone
  leaving: boolean
}

const LIFETIME = 2800
const EXIT_MS = 200
const MAX = 4

let items: ToastItem[] = []
let nextId = 1
const timers = new Map<number, number>()
const listeners = new Set<() => void>()

function emit(): void {
  // defer so toast() is safe to call during another component's render
  queueMicrotask(() => {
    for (const l of listeners) l()
  })
}

function set(next: ToastItem[]): void {
  items = next
  emit()
}

function schedule(id: number, ms: number): void {
  const prev = timers.get(id)
  if (prev) window.clearTimeout(prev)
  timers.set(
    id,
    window.setTimeout(() => dismiss(id), ms),
  )
}

/** start the exit animation, then remove */
export function dismiss(id: number): void {
  const t = items.find((x) => x.id === id)
  if (!t || t.leaving) return
  set(items.map((x) => (x.id === id ? { ...x, leaving: true } : x)))
  const prev = timers.get(id)
  if (prev) window.clearTimeout(prev)
  timers.set(
    id,
    window.setTimeout(() => {
      timers.delete(id)
      set(items.filter((x) => x.id !== id))
    }, EXIT_MS),
  )
}

export function toast(text: string, tone: Tone = 'info'): void {
  const msg = String(text ?? '').trim()
  if (!msg) return
  // same message again: refresh it instead of stacking duplicates
  const same = items.find((x) => !x.leaving && x.text === msg && x.tone === tone)
  if (same) {
    schedule(same.id, LIFETIME)
    return
  }
  const id = nextId++
  let next = [...items, { id, text: msg, tone, leaving: false }]
  const live = next.filter((x) => !x.leaving)
  if (live.length > MAX) {
    const drop = new Set(live.slice(0, live.length - MAX).map((x) => x.id))
    for (const d of drop) {
      const t = timers.get(d)
      if (t) window.clearTimeout(t)
      timers.delete(d)
    }
    next = next.filter((x) => !drop.has(x.id))
  }
  set(next)
  schedule(id, LIFETIME)
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}

const snapshot = () => items

export function Toaster(): ReactElement {
  const list = useSyncExternalStore(subscribe, snapshot, snapshot)
  return (
    <div className="toast-stack" role="status" aria-live="polite" aria-atomic="false">
      {list.map((t) => (
        <button
          key={t.id}
          type="button"
          className={'toast toast-' + t.tone + (t.leaving ? ' is-leaving' : '')}
          onClick={() => dismiss(t.id)}
          aria-label={t.text + ' (dismiss)'}
        >
          {t.tone !== 'info' && <i className="toast-dot" aria-hidden />}
          <span className="toast-text">{t.text}</span>
        </button>
      ))}
    </div>
  )
}
