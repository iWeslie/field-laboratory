// user presets and folders (parity B15, manual p.10): the USER folder of each mode and the custom user folders
// made with shift + T1 in the preset browser, the presets copied into them with lift / drop, and renaming /
// deleting (T1–T4 + the encoders; a folder deletes only when it is empty). names may be longer than the tape's
// [FW 1.6.7]. kept in localStorage like the snapshots (`field-lab-user-presets`). no audio or screen imports, so the
// node tests run it.
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import type { SoundMode, SoundPreset } from '../model'
import { FOLDER_PREFIX, isFolderId } from './pure'

export interface UserPreset {
  name: string
  preset: SoundPreset
}

export interface UserFolder {
  id: string
  /** shown in capitals */
  name: string
  mode: SoundMode
  presets: UserPreset[]
}

interface Persisted {
  /** the USER folder per mode */
  user: Record<SoundMode, UserPreset[]>
  folders: UserFolder[]
}

/** what a name may hold (the field's letter wheel: space, letters, digits, a dash) and how long it may get */
export const NAME_CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-'
/** longer names [FW 1.6.7]: the tape names stay at 12 */
export const PRESET_NAME_MAX = 16
const MAX_PER_FOLDER = 99
const MAX_FOLDERS = 32

function storage() {
  return createJSONStorage<Persisted>(() => {
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage?.setItem === 'function') return localStorage
    } catch {
      /* blocked */
    }
    const none: StateStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
    return none
  })
}

const empty = (): Persisted => ({ user: { synth: [], drum: [] }, folders: [] })

export const useUserPresets = create<Persisted>()(
  persist(() => empty(), {
    name: 'field-lab-user-presets',
    version: 1,
    storage: storage(),
    merge: (stored, current) => {
      const p = (stored ?? {}) as Partial<Persisted>
      const list = (v: unknown): UserPreset[] =>
        Array.isArray(v) ? v.filter((x) => x && typeof x.name === 'string' && x.preset) : []
      return {
        ...current,
        user: { synth: list(p.user?.synth), drum: list(p.user?.drum) },
        folders: Array.isArray(p.folders)
          ? p.folders
              .filter((f) => f && typeof f.id === 'string' && (f.mode === 'synth' || f.mode === 'drum'))
              .map((f) => ({ ...f, presets: list(f.presets) }))
          : [],
      }
    },
  }),
)

const st = () => useUserPresets.getState()

/** a name as the device keeps it: capitals from the wheel, trimmed, at most PRESET_NAME_MAX */
export function cleanName(name: string): string {
  const up = name.toUpperCase()
  let out = ''
  for (const c of up) out += NAME_CHARS.includes(c) ? c : ' '
  return out.replace(/\s+/g, ' ').trim().slice(0, PRESET_NAME_MAX).trim()
}

/** `name`, or `name 2`, `name 3` … when it is taken */
export function uniqueName(name: string, taken: readonly string[]): string {
  const base = cleanName(name) || 'PRESET'
  const set = new Set(taken.map((t) => t.toUpperCase()))
  if (!set.has(base)) return base
  for (let i = 2; i < 1000; i++) {
    const tail = ` ${i}`
    const n = base.slice(0, PRESET_NAME_MAX - tail.length).trimEnd() + tail
    if (!set.has(n)) return n
  }
  return base
}

/** the letter wheel: the character at `pos` moved `n` steps (the name grows with spaces up to `pos`) */
export function stepChar(name: string, pos: number, n: number): string {
  const p = Math.max(0, Math.min(PRESET_NAME_MAX - 1, pos))
  const padded = name.padEnd(p + 1, ' ')
  const k = NAME_CHARS.indexOf(padded[p])
  const L = NAME_CHARS.length
  const c = NAME_CHARS[((((k < 0 ? 0 : k) + n) % L) + L) % L]
  return (padded.slice(0, p) + c + padded.slice(p + 1)).trimEnd()
}

// ---------------------------------------------------------------- folders

export function foldersFor(mode: SoundMode): UserFolder[] {
  return st().folders.filter((f) => f.mode === mode)
}

/** a folder's presets by its left-list id ('user' or 'folder:<id>'); null = not a user folder */
export function userPresets(mode: SoundMode, left: string): UserPreset[] | null {
  if (left === 'user') return st().user[mode]
  if (!isFolderId(left)) return null
  const f = st().folders.find((x) => FOLDER_PREFIX + x.id === left && x.mode === mode)
  return f ? f.presets : null
}

/** shift + T1 in the preset browser: a new user folder ("USER 2", "USER 3" …); its left-list id */
export function createFolder(mode: SoundMode): string | null {
  const s = st()
  if (s.folders.length >= MAX_FOLDERS) return null
  const name = uniqueName('USER', ['USER', ...foldersFor(mode).map((f) => f.name)])
  const id = `f${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
  useUserPresets.setState({ folders: [...s.folders, { id, name, mode, presets: [] }] })
  return FOLDER_PREFIX + id
}

/** rename a custom folder (USER keeps its name); false when nothing changed */
export function renameFolder(mode: SoundMode, left: string, name: string): boolean {
  const clean = cleanName(name)
  if (!clean || !isFolderId(left)) return false
  const others = [
    'USER',
    'SNAPSHOT',
    ...foldersFor(mode)
      .filter((f) => FOLDER_PREFIX + f.id !== left)
      .map((f) => f.name),
  ]
  const next = uniqueName(clean, others)
  useUserPresets.setState({
    folders: st().folders.map((f) => (FOLDER_PREFIX + f.id === left && f.mode === mode ? { ...f, name: next } : f)),
  })
  return true
}

export type DeleteFolderResult = 'deleted' | 'not empty' | 'not a folder'

/** delete a custom folder, only when it is empty [M p.10] */
export function deleteFolder(mode: SoundMode, left: string): DeleteFolderResult {
  const f = st().folders.find((x) => FOLDER_PREFIX + x.id === left && x.mode === mode)
  if (!f) return 'not a folder'
  if (f.presets.length) return 'not empty'
  useUserPresets.setState({ folders: st().folders.filter((x) => x !== f) })
  return 'deleted'
}

// ---------------------------------------------------------------- presets in a folder

function writeFolder(mode: SoundMode, left: string, presets: UserPreset[]): void {
  if (left === 'user') {
    useUserPresets.setState({ user: { ...st().user, [mode]: presets } })
    return
  }
  useUserPresets.setState({
    folders: st().folders.map((f) => (FOLDER_PREFIX + f.id === left && f.mode === mode ? { ...f, presets } : f)),
  })
}

/** drop: paste a preset into a user folder (a copy; a taken name gets a number); its index, -1 = not a user folder */
export function pastePreset(mode: SoundMode, left: string, item: UserPreset): number {
  const list = userPresets(mode, left)
  if (!list || list.length >= MAX_PER_FOLDER) return -1
  const name = uniqueName(
    item.name,
    list.map((p) => p.name),
  )
  const copy: UserPreset = { name, preset: { ...structuredCopy(item.preset), name } }
  writeFolder(mode, left, [...list, copy])
  return list.length
}

export function renameUserPreset(mode: SoundMode, left: string, index: number, name: string): string | null {
  const list = userPresets(mode, left)
  const clean = cleanName(name)
  if (!list || !list[index] || !clean) return null
  const next = uniqueName(
    clean,
    list.filter((_, i) => i !== index).map((p) => p.name),
  )
  writeFolder(
    mode,
    left,
    list.map((p, i) => (i === index ? { name: next, preset: { ...p.preset, name: next } } : p)),
  )
  return next
}

export function deleteUserPreset(mode: SoundMode, left: string, index: number): boolean {
  const list = userPresets(mode, left)
  if (!list || !list[index]) return false
  writeFolder(
    mode,
    left,
    list.filter((_, i) => i !== index),
  )
  return true
}

/** a deep enough copy of a preset (plain data) */
function structuredCopy(p: SoundPreset): SoundPreset {
  return JSON.parse(JSON.stringify(p)) as SoundPreset
}

// ---------------------------------------------------------------- the browser's clipboard (lift)

let clip: UserPreset | null = null

/** lift in the preset browser: the preset under the cursor (any folder, factory ones too) */
export function liftPreset(item: UserPreset): void {
  clip = { name: item.name, preset: structuredCopy(item.preset) }
}

export function presetClip(): UserPreset | null {
  return clip
}

/** tests */
export function resetUserPresets(): void {
  clip = null
  useUserPresets.setState(empty())
}
