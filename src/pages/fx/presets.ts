// user presets per effect, kept in this browser's localStorage. small, forgiving, never throws.
import { useSyncExternalStore } from 'react'
import type { FxParams } from '../../core/types'

export interface UserPreset {
  name: string
  params: FxParams
  at: number
}

const KEY = (id: string) => `field-lab:fx-presets:${id}`
const listeners = new Set<() => void>()
const cache = new Map<string, UserPreset[]>()
const EMPTY: UserPreset[] = []

const clean = (p: unknown): FxParams | null => {
  if (!Array.isArray(p) || p.length !== 4) return null
  const v = p.map((x) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : NaN))
  return v.some(Number.isNaN) ? null : (v as FxParams)
}

function read(id: string): UserPreset[] {
  const hit = cache.get(id)
  if (hit) return hit
  let list: UserPreset[] = EMPTY
  try {
    const raw = localStorage.getItem(KEY(id))
    const data: unknown = raw ? JSON.parse(raw) : []
    if (Array.isArray(data)) {
      list = data.flatMap((x) => {
        const o = x as Partial<UserPreset> | null
        const params = clean(o?.params)
        return params && typeof o?.name === 'string'
          ? [{ name: o.name.slice(0, 40), params, at: Number(o.at) || 0 }]
          : []
      })
    }
  } catch {
    list = EMPTY
  }
  cache.set(id, list)
  return list
}

function write(id: string, list: UserPreset[]): boolean {
  cache.set(id, list)
  listeners.forEach((l) => l())
  try {
    localStorage.setItem(KEY(id), JSON.stringify(list))
    return true
  } catch {
    return false
  }
}

/** next free "user 01" style name */
export function nextPresetName(id: string): string {
  const taken = new Set(read(id).map((p) => p.name))
  for (let i = 1; i < 100; i++) {
    const n = `user ${String(i).padStart(2, '0')}`
    if (!taken.has(n)) return n
  }
  return 'user'
}

/** save (or overwrite by name). returns false when storage is full or blocked */
export function savePreset(id: string, name: string, params: FxParams): boolean {
  const n = name.trim().toLowerCase().slice(0, 40) || nextPresetName(id)
  const rest = read(id).filter((p) => p.name !== n)
  return write(id, [...rest, { name: n, params: [...params] as FxParams, at: Date.now() }])
}

export function deletePreset(id: string, name: string): void {
  write(
    id,
    read(id).filter((p) => p.name !== name),
  )
}

export function useUserPresets(id: string): UserPreset[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => read(id),
    () => EMPTY,
  )
}
