// what the preset layer keeps apart from the device model (parity B5): snapshots (hold 1–8 for 2 s, stored in
// the 'snapshot' folder, named by date [M p.10]), the saved version of each slot (shift + synth / drum reverts to
// it [M p.41]), and the short-lived on-screen moments (saving, octave, sampler zoom). snapshots persist like the
// device's presets; the rest is runtime.
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import type { SoundMode, SoundPreset } from '../model'

export interface Snapshot {
  /** "MMDD HHMM" from the internal date (the field names snapshots by date) */
  name: string
  mode: SoundMode
  preset: SoundPreset
  /** B13: the snapshot's sound as audio (a user sample id, audio/samples.ts) [M p.62] */
  audio?: string
}

interface Persisted {
  snapshots: Snapshot[]
}

export interface PresetUi {
  snapshots: Snapshot[]
  /** the saved version of a slot (`synth:3`), what revert goes back to */
  saved: Record<string, SoundPreset>
  /** SAVING overlay: slot (1–8) and when (performance.now ms) */
  saving: { slot: number; mode: SoundMode; at: number } | null
  /** octave pill: the new octave and when */
  octave: { value: number; at: number } | null
  /** sampler zoom: the tapped marker (0 start · 1 loop in · 2 loop out · 3 end), null = the whole sample */
  zoom: number | null
  /** B15: the sampler's finer tune (shift + tap ochre): the shifted ochre moves in finer steps */
  finer: boolean
}

const MAX_SNAPSHOTS = 64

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

export const usePresetUi = create<PresetUi>()(
  persist(() => ({ snapshots: [], saved: {}, saving: null, octave: null, zoom: null, finer: false }) as PresetUi, {
    name: 'field-lab-snapshots',
    version: 1,
    storage: storage(),
    partialize: (s): Persisted => ({ snapshots: s.snapshots }),
    merge: (stored, current) => {
      const p = (stored ?? {}) as Partial<Persisted>
      return {
        ...current,
        snapshots: Array.isArray(p.snapshots) ? p.snapshots.slice(-MAX_SNAPSHOTS) : current.snapshots,
      }
    },
  }),
)

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now())
const two = (n: number): string => String(n).padStart(2, '0')

/** the snapshot name for a date: month day, hour minute (+ a letter when the minute is taken) */
export function snapshotName(d: Date, taken: readonly string[] = []): string {
  const base = `${two(d.getMonth() + 1)}${two(d.getDate())} ${two(d.getHours())}${two(d.getMinutes())}`
  if (!taken.includes(base)) return base
  for (let i = 0; i < 26; i++) {
    const n = `${base}${String.fromCharCode(97 + i)}`
    if (!taken.includes(n)) return n
  }
  return `${base}+`
}

export function addSnapshot(mode: SoundMode, preset: SoundPreset, slot: number, date = new Date()): Snapshot {
  const s = usePresetUi.getState()
  const name = snapshotName(
    date,
    s.snapshots.map((x) => x.name),
  )
  const snap: Snapshot = { name, mode, preset: { ...preset, name } }
  usePresetUi.setState({ snapshots: [...s.snapshots, snap].slice(-MAX_SNAPSHOTS), saving: { slot, mode, at: now() } })
  return snap
}

/** B15: rename a snapshot (T2 in the browser); the new name, null when it can't */
export function renameSnapshot(mode: SoundMode, index: number, name: string): string | null {
  const s = usePresetUi.getState()
  const mine = s.snapshots.filter((x) => x.mode === mode)
  const target = mine[index]
  const clean = name.trim()
  if (!target || !clean) return null
  if (mine.some((x, i) => i !== index && x.name.toUpperCase() === clean.toUpperCase())) return null
  usePresetUi.setState({
    snapshots: s.snapshots.map((x) => (x === target ? { ...x, name: clean, preset: { ...x.preset, name: clean } } : x)),
  })
  return clean
}

/** B15: delete a snapshot patch [FW 1.2.5] */
export function deleteSnapshot(mode: SoundMode, index: number): boolean {
  const s = usePresetUi.getState()
  const target = s.snapshots.filter((x) => x.mode === mode)[index]
  if (!target) return false
  usePresetUi.setState({ snapshots: s.snapshots.filter((x) => x !== target) })
  return true
}

export function snapshotsFor(mode: SoundMode): Snapshot[] {
  return usePresetUi.getState().snapshots.filter((s) => s.mode === mode)
}

const key = (mode: SoundMode, slot: number): string => `${mode}:${slot}`

/** remember a slot's saved version (a load, a save, a seed) */
export function markSaved(mode: SoundMode, slot: number, preset: SoundPreset): void {
  const saved = { ...usePresetUi.getState().saved, [key(mode, slot)]: preset }
  usePresetUi.setState({ saved })
}

/** remember the saved version only if there is none yet (before the first edit) */
export function markSavedOnce(mode: SoundMode, slot: number, preset: SoundPreset): void {
  if (!usePresetUi.getState().saved[key(mode, slot)]) markSaved(mode, slot, preset)
}

export function savedPreset(mode: SoundMode, slot: number): SoundPreset | null {
  return usePresetUi.getState().saved[key(mode, slot)] ?? null
}

export function noteOctave(value: number): void {
  usePresetUi.setState({ octave: { value, at: now() } })
}

export function setZoom(z: number | null): void {
  if (usePresetUi.getState().zoom !== z) usePresetUi.setState({ zoom: z })
}

export function setFiner(on: boolean): void {
  usePresetUi.setState({ finer: on })
}

export function resetPresetUi(): void {
  usePresetUi.setState({ snapshots: [], saved: {}, saving: null, octave: null, zoom: null, finer: false })
}
