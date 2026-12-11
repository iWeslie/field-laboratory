// global app state (zustand). library + settings persist to localStorage (see "persistence" below).
// high-frequency device visuals live in state/device.ts, not here.
import { create } from 'zustand'
import { persist, type PersistStorage } from 'zustand/middleware'
import type { DeviceSettings, MidiPortInfo, MidiRouting, MidiStatus, Song } from '../core/types'

export const DEFAULT_SETTINGS: DeviceSettings = {
  outputId: null,
  inputId: null,
  deviceChannel: 1,
  trackChannels: [1, 2, 3, 4],
  slots: [8, 0, 1, 2],
  sendProgramChange: true,
  sendTempo: true,
  drumMap: {},
  sendClock: true,
  sendCC: true,
  previewAudio: true,
  transpose: 0,
  velocityScale: 1,
  midiLatencyMs: 0,
}

export interface MidiConnectionState {
  status: MidiStatus
  outputs: MidiPortInfo[]
  inputs: MidiPortInfo[]
  /** the output currently used for sending (resolved from settings.outputId or auto-detect) */
  activeOutputId: string | null
  activeInputId: string | null
  error: string | null
}

export interface TransportUiState {
  playing: boolean
  /** id of the song loaded in the transport */
  songId: string | null
  /** true while a full performance (cues + device choreography) is running */
  performing: boolean
  /** loop range in bars, null = whole song */
  loop: [number, number] | null
}

export interface AppState {
  songs: Song[]
  currentSongId: string | null
  settings: DeviceSettings
  midi: MidiConnectionState
  transport: TransportUiState
  /** runtime (not persisted): how notes reach the monotimbral device */
  routing: MidiRouting

  addSong: (song: Song) => void
  updateSong: (id: string, patch: Partial<Song> | ((s: Song) => Song)) => void
  removeSong: (id: string) => void
  toggleFavorite: (id: string) => void
  setCurrentSong: (id: string | null) => void
  updateSettings: (patch: Partial<DeviceSettings>) => void
  setMidi: (patch: Partial<MidiConnectionState>) => void
  setTransport: (patch: Partial<TransportUiState>) => void
  setRouting: (patch: Partial<MidiRouting>) => void
}

// ---------------------------------------------------------------- persistence
// zustand persist calls setItem after *every* set(), runtime-only writes included (transport, routing,
// midi). only songs / currentSongId / settings are stored, so: skip writes that left those untouched
// (no stringify), coalesce bursts (sliders, step painting) into one trailing write, and report a full or
// blocked localStorage instead of swallowing it.

type Persisted = Pick<AppState, 'songs' | 'currentSongId' | 'settings'>
type StorageStatus = 'ok' | 'full' | 'blocked'

/** health of the library's localStorage slot. a separate store on purpose: setting it from inside
 *  setItem must not trigger another persist write. */
export const useStorageHealth = create<{ status: StorageStatus }>(() => ({ status: 'ok' }))

const COALESCE_MS = 250

/** latest persisted fields handed to setItem (written or pending) */
let seen: Persisted | null = null
let pending: { name: string; value: { state: Persisted; version?: number } } | null = null
let timer = 0
let lastWriteAt = -Infinity

const samePersisted = (a: Persisted, b: Persisted) =>
  a.songs === b.songs && a.settings === b.settings && a.currentSongId === b.currentSongId

const isQuota = (e: unknown) =>
  e instanceof DOMException &&
  (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014)

function setHealth(status: StorageStatus): void {
  if (useStorageHealth.getState().status !== status) useStorageHealth.setState({ status })
}

/** write a pending change now. returns the storage status after the attempt. */
export function flushPersist(): StorageStatus {
  if (timer) {
    clearTimeout(timer)
    timer = 0
  }
  const p = pending
  pending = null
  if (!p) return useStorageHealth.getState().status
  lastWriteAt = performance.now()
  try {
    localStorage.setItem(p.name, JSON.stringify(p.value))
    setHealth('ok')
  } catch (e) {
    // the next real change retries (it differs from `seen`)
    setHealth(isQuota(e) ? 'full' : 'blocked')
  }
  return useStorageHealth.getState().status
}

const storage: PersistStorage<Persisted> = {
  getItem: (name) => {
    try {
      const raw = localStorage.getItem(name)
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  },
  setItem: (name, value) => {
    const s = value.state
    if (seen && samePersisted(seen, s)) return // runtime-only write: nothing to store
    // structural library change (add / delete / import) or the first change in a while: write now,
    // so callers can read useStorageHealth right after. edit bursts wait for the trailing write.
    const structural = !seen || seen.songs.length !== s.songs.length
    seen = s
    pending = { name, value }
    if (structural || performance.now() - lastWriteAt > COALESCE_MS) {
      flushPersist()
      return
    }
    if (!timer) timer = window.setTimeout(flushPersist, COALESCE_MS)
  },
  removeItem: (name) => {
    try {
      localStorage.removeItem(name)
    } catch {
      /* ignore */
    }
  },
}

// never lose a coalesced write when the tab goes away
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void flushPersist())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPersist()
  })
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      songs: [],
      currentSongId: null,
      settings: DEFAULT_SETTINGS,
      midi: { status: 'idle', outputs: [], inputs: [], activeOutputId: null, activeInputId: null, error: null },
      transport: { playing: false, songId: null, performing: false, loop: null },
      routing: { mode: 'focus', track: 0, follow: true },

      addSong: (song) =>
        set((s) => ({ songs: [song, ...s.songs.filter((x) => x.id !== song.id)], currentSongId: song.id })),
      updateSong: (id, patch) =>
        set((s) => ({
          songs: s.songs.map((x) =>
            x.id !== id
              ? x
              : typeof patch === 'function'
                ? { ...patch(x), updatedAt: Date.now() }
                : { ...x, ...patch, updatedAt: Date.now() },
          ),
        })),
      removeSong: (id) =>
        set((s) => ({
          songs: s.songs.filter((x) => x.id !== id),
          currentSongId: s.currentSongId === id ? null : s.currentSongId,
        })),
      toggleFavorite: (id) =>
        set((s) => ({ songs: s.songs.map((x) => (x.id === id ? { ...x, favorite: !x.favorite } : x)) })),
      setCurrentSong: (id) => set({ currentSongId: id }),
      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      setMidi: (patch) => set((s) => ({ midi: { ...s.midi, ...patch } })),
      setTransport: (patch) => set((s) => ({ transport: { ...s.transport, ...patch } })),
      setRouting: (patch) => set((s) => ({ routing: { ...s.routing, ...patch } })),
    }),
    {
      name: 'field-lab',
      version: 1,
      storage,
      partialize: (s): Persisted => ({ songs: s.songs, currentSongId: s.currentSongId, settings: s.settings }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AppState>
        return { ...current, ...p, settings: { ...DEFAULT_SETTINGS, ...(p.settings ?? {}) } }
      },
      // hydration uses the raw set (no write): remember what is on disk so the first runtime write skips
      onRehydrateStorage: () => (st) => {
        if (st) seen = { songs: st.songs, currentSongId: st.currentSongId, settings: st.settings }
      },
    },
  ),
)

/** convenience selector */
export const useCurrentSong = () => useApp((s) => s.songs.find((x) => x.id === s.currentSongId) ?? null)
export const useSong = (id: string | undefined) =>
  useApp((s) => (id ? (s.songs.find((x) => x.id === id) ?? null) : null))
