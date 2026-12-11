// the perform page's own state + the actions behind its buttons. wraps perform/live so the page's choices
// (flair, tape tricks, which track the device plays, the loop) survive performSong's own routing defaults.
import { create } from 'zustand'
import { audio } from '../../audio/engine'
import { transport } from '../../audio/transport'
import { bus } from '../../core/bus'
import type { MidiRouting, PerformanceScript, Section, Song } from '../../core/types'
import { useDevice } from '../../device/state'
import { catchUp, focusAt } from '../../perform/director'
import { performSong, playSong, stopAll } from '../../perform/live'
import { fireNow } from '../../perform/runtime'
import { useTapeSession } from '../../perform/session'
import { useApp } from '../../state/store'

/** which track the monotimbral device plays: follow the show, a fixed track, or every track (multitimbral gear) */
export type DevicePref = 'auto' | 'all' | 0 | 1 | 2 | 3
export type PerformMode = 'live' | 'session'

export interface PerformPrefs {
  flair: number
  tapeTricks: boolean
  device: DevicePref
  mode: PerformMode
  /** a loop chosen while another song owned the transport: applied when this song starts */
  pendingLoop: { songId: string; bars: [number, number] | null } | null
}

const KEY = 'field-lab:perform'
const DEFAULT_FLAIR = 0.6

function loadPrefs(): Pick<PerformPrefs, 'flair' | 'tapeTricks'> {
  const out = { flair: DEFAULT_FLAIR, tapeTricks: true }
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return out
    const p = JSON.parse(raw) as Partial<PerformPrefs>
    if (typeof p.flair === 'number' && Number.isFinite(p.flair)) out.flair = Math.min(1, Math.max(0, p.flair))
    if (typeof p.tapeTricks === 'boolean') out.tapeTricks = p.tapeTricks
  } catch {
    /* blocked storage: defaults */
  }
  return out
}

/** the live choice a routing stands for. record / tape belong to the tape session: no choice there */
function prefOf(r: MidiRouting): DevicePref | null {
  if (r.mode === 'all') return 'all'
  if (r.mode === 'focus') return r.follow ? 'auto' : r.track
  return null
}

export const usePerformPrefs = create<PerformPrefs>(() => ({
  ...loadPrefs(),
  // routing isn't persisted: this is auto-follow at boot, the mirror below keeps it in step after that
  device: prefOf(useApp.getState().routing) ?? 'auto',
  mode: 'live',
  pendingLoop: null,
}))

export function setPrefs(patch: Partial<PerformPrefs>): void {
  usePerformPrefs.setState(patch)
  const { flair, tapeTricks } = usePerformPrefs.getState()
  try {
    localStorage.setItem(KEY, JSON.stringify({ flair, tapeTricks }))
  } catch {
    /* per-viewer convenience only */
  }
}

// ---------------------------------------------------------------- transport reads (guarded)

export function loadedHere(song: Song | null): boolean {
  if (!song) return false
  try {
    return transport.song?.id === song.id
  } catch {
    return false
  }
}

export function transportPlaying(): boolean {
  try {
    return !!transport.playing
  } catch {
    return false
  }
}

// space resumes plain playback only when the paused transport came from a plain play (playSong from any page).
// a song that seekSong / setSongLoop merely loaded (no script, never played) gets the show instead.
let plainId: string | null = null

bus.on('transport:state', ({ playing }) => {
  if (!playing) return
  try {
    plainId = transport.song && transport.script === null ? transport.song.id : null
  } catch {
    plainId = null
  }
})
// another song loaded (a seek, a loop choice, a session): the plain run is gone
useApp.subscribe((s, prev) => {
  const id = s.transport.songId
  if (id !== prev.transport.songId && id !== plainId) plainId = null
})

/** `songId` is loaded, without a show, and its last start was a plain play: space resumes it plain */
export function pausedPlain(songId: string): boolean {
  if (plainId !== songId) return false
  try {
    return transport.song?.id === songId && transport.script === null
  } catch {
    return false
  }
}

export function audioSuspended(): boolean {
  try {
    const ctx = audio.ctx
    return !ctx || ctx.state !== 'running'
  } catch {
    return true
  }
}

// ---------------------------------------------------------------- loop

/** the loop for `song`: the transport's when it holds the song, else a pending choice */
export function loopOf(
  song: Song,
  appLoop: [number, number] | null,
  appSongId: string | null,
  pending: PerformPrefs['pendingLoop'],
): [number, number] | null {
  if (appSongId === song.id) return appLoop
  return pending?.songId === song.id ? pending.bars : null
}

export function setSongLoop(song: Song, bars: [number, number] | null): void {
  if (!loadedHere(song)) {
    if (transportPlaying()) {
      // another song is on: remember the choice for when this one starts
      setPrefs({ pendingLoop: { songId: song.id, bars } })
      return
    }
    try {
      transport.load(song, null)
    } catch (err) {
      console.warn('[perform] could not load the song for looping', err)
      return
    }
  }
  setPrefs({ pendingLoop: null })
  transport.setLoop(bars)
}

function currentLoop(song: Song): [number, number] | null {
  const app = useApp.getState()
  return loopOf(song, app.transport.loop, app.transport.songId, usePerformPrefs.getState().pendingLoop)
}

/** where the next start begins: the paused playhead of this song (pause / seek), inside the loop if one is set */
function startStep(song: Song, loop: [number, number] | null): number {
  let from = 0
  if (loadedHere(song) && !transportPlaying()) {
    try {
      from = Math.max(0, transport.position())
    } catch {
      from = 0
    }
  }
  if (loop && (from < loop[0] * 16 || from >= loop[1] * 16)) from = loop[0] * 16
  return from
}

/** after a start: the page's device choice (performSong resets routing to auto-follow) + the song's loop */
function settleStart(song: Song, loop: [number, number] | null): void {
  // auto-follow is what performSong already set up, with the right first track.
  // a fixed track / every track goes back even when the start failed half way
  const pref = usePerformPrefs.getState().device
  if (pref !== 'auto') applyDevice(pref)
  if (!loadedHere(song)) return
  const app = useApp.getState()
  const same = (a: [number, number] | null, b: [number, number] | null) =>
    a && b ? a[0] === b[0] && a[1] === b[1] : a === b
  if (!same(app.transport.loop, loop)) transport.setLoop(loop)
  setPrefs({ pendingLoop: null })
}

// ---------------------------------------------------------------- device routing

/** the track the loaded show has the device on right now (the visual focus lags behind by the output latency) */
function showFocus(): 0 | 1 | 2 | 3 {
  try {
    const script = transport.script
    if (script) return focusAt(script, transport.position())
  } catch {
    /* no transport */
  }
  return useDevice.getState().focus
}

/** >0 while this page moves the routing itself (or a start it runs resets it on the way) */
let owning = 0

/** run `fn` with the routing mirror paused: our own writes are not a new choice */
function own(fn: () => void): void {
  owning++
  try {
    fn()
  } finally {
    owning--
  }
}

// one choice for both pages: the device page's "device plays" (or anything else) moves the routing and the
// page's choice follows it, so the next start keeps it. a tape session owns record / tape and hands the device
// back on auto-follow; that becomes the choice too. performSong's own reset happens inside a start: ignored.
useApp.subscribe((s, prev) => {
  if (owning || s.routing === prev.routing) return
  const next = prefOf(s.routing)
  if (next !== null && next !== usePerformPrefs.getState().device) usePerformPrefs.setState({ device: next })
})

export function applyDevice(pref: DevicePref): void {
  const app = useApp.getState()
  // a tape session pass / playback owns the routing
  if (app.routing.mode === 'record' || app.routing.mode === 'tape') return
  own(() => {
    if (pref === 'all') app.setRouting({ mode: 'all' })
    else if (pref === 'auto') app.setRouting({ mode: 'focus', follow: true, track: showFocus() })
    else app.setRouting({ mode: 'focus', follow: false, track: pref })
  })
}

export function setDevicePref(pref: DevicePref): void {
  setPrefs({ device: pref })
  applyDevice(pref)
}

// ---------------------------------------------------------------- actions

/** a start: performSong / playSong reset the routing on the way, settleStart puts the page's choice back */
async function owned(fn: () => Promise<void>): Promise<void> {
  owning++
  try {
    await fn()
  } finally {
    owning--
  }
}

export async function startShow(song: Song): Promise<void> {
  const { flair, tapeTricks } = usePerformPrefs.getState()
  const loop = currentLoop(song)
  await owned(async () => {
    await performSong(song, { flair, tapeTricks, fromStep: startStep(song, loop) })
    settleStart(song, loop)
  })
}

export async function startPlain(song: Song): Promise<void> {
  const loop = currentLoop(song)
  await owned(async () => {
    await playSong(song, startStep(song, loop))
    settleStart(song, loop)
  })
}

let catchTimer = 0

/** jump within `song` (the arrangement). a running show gets the device's latched state at the new spot. */
export function seekSong(song: Song, step: number): void {
  // never move the tape under a recording pass
  if (useTapeSession.getState().step === 'recording') return
  try {
    if (!loadedHere(song)) {
      // another song is playing: leave it alone
      if (transportPlaying()) return
      transport.load(song, null)
    }
    transport.seek(step)
  } catch (err) {
    console.warn('[perform] seek failed', err)
    return
  }
  const app = useApp.getState()
  if (!transportPlaying() || !app.transport.performing || app.routing.mode === 'tape') return
  // settle once the scrubbing stops: mixer, encoders, page and (auto-follow) the focused sound
  window.clearTimeout(catchTimer)
  catchTimer = window.setTimeout(() => {
    let script: PerformanceScript | null = null
    try {
      script = loadedHere(song) && transportPlaying() ? transport.script : null
    } catch {
      script = null
    }
    if (!script) return
    fireNow(catchUp(script, transport.position()))
    const pref = usePerformPrefs.getState().device
    if (pref !== 'auto') applyDevice(pref)
  }, 140)
}

/** stop and rewind (space pauses instead) */
export function stopShow(song: Song | null): void {
  stopAll()
  if (!song || !loadedHere(song)) return
  const loop = useApp.getState().transport.loop
  try {
    transport.seek(loop ? loop[0] * 16 : 0)
  } catch {
    /* nothing loaded */
  }
}

// ---------------------------------------------------------------- device link

/** the selected, connected output by name ('OP–1 field' for the real one), or null: the browser plays alone */
export function useDeviceName(): string | null {
  return useApp((s) => {
    const m = s.midi
    if (m.status !== 'ready') return null
    const out = m.outputs.find((o) => o.id === m.activeOutputId && o.state === 'connected')
    if (!out) return null
    return out.isOp1 ? 'OP–1 field' : out.name.trim().toLowerCase() || 'midi out'
  })
}

/** an OP–1 field (or any chosen output) is connected and selected */
export function useDeviceOnline(): boolean {
  return useApp((s) => {
    const m = s.midi
    if (m.status !== 'ready' || !m.activeOutputId) return false
    const port = m.outputs.find((o) => o.id === m.activeOutputId)
    return !port || port.state === 'connected'
  })
}

// ---------------------------------------------------------------- song helpers

export function sectionLabel(s: Section): string {
  return `${s.name} · bars ${s.startBar + 1}–${s.endBar}`
}

export function sectionAt(song: Song, bar: number): Section | null {
  return song.sections.find((s) => bar >= s.startBar && bar < s.endBar) ?? null
}

export function hasNotes(song: Song, t: number): boolean {
  const tr = song.tracks[t]
  return !!tr && !tr.muted && (tr.notes?.length ?? 0) > 0
}

export function songHasNotes(song: Song): boolean {
  return song.tracks.some((t) => (t?.notes?.length ?? 0) > 0)
}
