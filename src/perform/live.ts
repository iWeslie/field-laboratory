// high level "press the big button" helpers used by pages: perform a song, play it plain, stop, fire a macro.
import { audio } from '../audio/engine'
import { transport } from '../audio/transport'
import { bus } from '../core/bus'
import { ENCODERS } from '../core/types'
import type { EncoderPage, EncoderValues, PerformanceCue, PerformanceScript, Song } from '../core/types'
import { pageMoved, pageValueAt, useDeviceAnim } from '../device/anim'
import { screenPageFor, useDevice } from '../device/state'
import { useApp } from '../state/store'
import { toast } from '../ui/components/Toast'
import { buildPerformance, focusAt, restoreActions, withCatchUp, type DirectorOptions } from './director'
import { buildMacro, macroOnTape } from './macros'
import { restoreNow, isPlaying, midiConnected, narrateNow, position } from './runtime'
import { abortPass, stopSessionRun, useTapeSession } from './session'
import { songBars, type Idx } from './sheet'

/** what the transport is running on our behalf, so its bends can be undone when it stops */
interface Current {
  song: Song
  /** the script loaded in the transport (with its catch-up block) */
  script: PerformanceScript | null
  /** the director's own script, before any catch-up: resumes re-latch from this one */
  base?: PerformanceScript | null
  /** a macro fired: mutes / tape speed / master may be mid-move */
  macros: boolean
  /** effect pages fired macros twisted (their knobs go home with the rest) */
  pages?: Set<EncoderPage>
}

let current: Current | null = null
/** a macro still running: a seek restarts the scheduler and drops its remaining cues, its undo included */
let macroUndo: { songId: string; until: number } | null = null
/** the last performance, so space (pause → play) picks the show back up */
let lastShow: Current | null = null
/** ignore transport stop events while we swap songs and start */
let starting = false
let wired = false

function wire(): void {
  if (wired) return
  wired = true
  // the transport stops on its own at the song end (or someone hits stop): close the performance
  bus.on('transport:state', ({ playing, step }) => {
    if (starting) return
    if (playing) {
      undoMacrosAfterSeek()
      resumed(step)
      return
    }
    if (!isPlaying()) settle()
  })
  // device unplugged mid-performance: the preview carries on, say so once
  let connected = midiConnected()
  useApp.subscribe((s, prev) => {
    if (s.midi === prev.midi) return
    const now = midiConnected()
    if (connected && !now && isPlaying() && current?.script && s.routing.mode === 'focus') {
      toast('OP–1 field disconnected. preview only.', 'error')
      narrateNow('device unplugged.', 'warn')
    }
    connected = now
  })
}

function settle(): void {
  const perf = current
  current = null
  macroUndo = null
  const app = useApp.getState()
  if (app.transport.performing) app.setTransport({ performing: false })
  if (perf && (perf.script || perf.macros)) restoreNow(restoreActions(perf.song, perf.script, restoreOpts(perf)))
}

/** what a restore needs besides the script: macros, the effect pages they twisted, the sound the device plays */
function restoreOpts(perf: Current): { macros: boolean; pages: EncoderPage[]; focus?: 0 | 1 | 2 | 3 } {
  let focus: 0 | 1 | 2 | 3 | undefined
  try {
    focus = useDevice.getState().focus
  } catch {
    focus = undefined
  }
  return { macros: perf.macros, pages: [...(perf.pages ?? [])], focus }
}

/** the parameter page on the device screen (null: not a page encoders can land on) */
function screenPage(): EncoderPage | undefined {
  try {
    const d = useDevice.getState()
    const p = screenPageFor(d.view, d.mode, useDeviceAnim.getState().masterPage)
    return p === 'engine' || p === 'envelope' || p === 'fx' || p === 'lfo' || p === 'masterFx' || p === 'eq'
      ? p
      : undefined
  } catch {
    return undefined
  }
}

/** where the live sound's engine-page knobs are heading: the screen's engine page where it was turned, else the
 *  song's own values (the device store's `encoders` follow every page, fx and master twists included) */
function engineKnobs(song: Song, focus: 0 | 1 | 2 | 3): EncoderValues | undefined {
  const own = song.tracks[focus]?.encoders
  if (!own) return undefined
  const out: EncoderValues = { ...own }
  try {
    for (const e of ENCODERS) if (pageMoved('engine', e)) out[e] = pageValueAt('engine', e, Infinity)
  } catch {
    /* anim store not ready: the song's values */
  }
  return out
}

/** the transport started again by itself (space after a pause) with our performance still loaded */
function resumed(step: number): void {
  if (current || !lastShow?.script) return
  let script: PerformanceScript | null = null
  let song: Song | null = null
  try {
    script = transport.script
    song = transport.song
  } catch {
    script = null
  }
  // the transport's song, not lastShow's: compose may have hot-loaded an edit while paused
  if (!song || script !== lastShow.script) return
  // settle() + the preview's onStart put mixer / master / encoders back to the song: re-latch the show here.
  // we run inside transport.begin() before its first tick, so the scheduler fires the catch-up at the start
  // step after every sink started (same as performSong). the event's step, not position(): still in the lead-in.
  const from = Number.isFinite(step) ? Math.max(0, step) : position()
  const base = lastShow.base ?? script
  const next = withCatchUp(base, from)
  // same song id: a hot swap (setIndex), no stop, no transport:state
  if (next !== script) transport.load(song, next)
  current = { song, script: next, base, macros: false }
  lastShow = current
  useApp.getState().setTransport({ performing: true })
}

/** a seek while a macro ran (the transport says playing again without a stop): its own undo cues are gone,
 *  so put the macro's bends (mutes, master fx / eq, tape speed) back now. a show's own state is re-latched
 *  by the perform page's catch-up after the seek. */
function undoMacrosAfterSeek(): void {
  const m = macroUndo
  macroUndo = null
  if (!m || performance.now() >= m.until) return
  const perf = current
  if (!perf || perf.song.id !== m.songId) return
  restoreNow(restoreActions(perf.song, null, { ...restoreOpts(perf), macros: true }))
}

/** undo the previous performance's bends before something new is loaded */
function release(): void {
  const perf = current
  current = null
  macroUndo = null
  if (perf && (perf.script || perf.macros)) restoreNow(restoreActions(perf.song, perf.script, restoreOpts(perf)))
}

function inLibrary(song: Song): boolean {
  return useApp.getState().songs.some((s) => s.id === song.id)
}

function clampStart(song: Song, step: number | undefined): number {
  const L = songBars(song) * 16
  const s = Number.isFinite(step) ? Math.floor(step as number) : 0
  return Math.min(Math.max(0, s), Math.max(0, L - 1))
}

/** build a performance for `song`, load it into the transport and start playing (ensures audio) */
export async function performSong(song: Song, opts?: DirectorOptions & { fromStep?: number }): Promise<void> {
  wire()
  const { fromStep: rawFrom, ...dir } = opts ?? {}
  if (songBars(song) <= 0) {
    toast('this song is empty.', 'error')
    return
  }
  const fromStep = clampStart(song, rawFrom)
  starting = true
  try {
    // a pass or the tape playback would be ruined: end it first
    stopSessionRun('pass cancelled.')
    await audio.ensure()
    audio.configureFromSong(song)
    const target = dir.target ?? 'live'
    const base = buildPerformance(song, { ...dir, target })
    const script = withCatchUp(base, fromStep)
    const app = useApp.getState()
    app.setRouting(
      target === 'tape'
        ? { mode: 'tape', follow: false }
        : { mode: 'focus', follow: true, track: focusAt(script, fromStep) },
    )
    if (isPlaying()) transport.stop()
    release()
    transport.load(song, script)
    current = { song, script, base, macros: false }
    lastShow = current
    if (inLibrary(song)) app.setCurrentSong(song.id)
    app.setTransport({ performing: true, songId: song.id })
    await transport.play({ fromStep })
  } catch (err) {
    console.error('[perform] could not start the performance', err)
    current = null
    useApp.getState().setTransport({ performing: false })
    toast('could not start the performance.', 'error')
  } finally {
    starting = false
  }
}

/** plain playback without device choreography */
export async function playSong(song: Song, fromStep?: number): Promise<void> {
  wire()
  if (songBars(song) <= 0) {
    toast('this song is empty.', 'error')
    return
  }
  const from = clampStart(song, fromStep)
  starting = true
  try {
    stopSessionRun('pass cancelled.')
    await audio.ensure()
    audio.configureFromSong(song)
    const app = useApp.getState()
    // a leftover session routing would starve the device of notes
    if (app.routing.mode === 'record' || app.routing.mode === 'tape') app.setRouting({ mode: 'focus', follow: true })
    if (isPlaying()) transport.stop()
    release()
    transport.load(song, null)
    current = { song, script: null, macros: false }
    lastShow = null
    if (inLibrary(song)) app.setCurrentSong(song.id)
    app.setTransport({ performing: false, songId: song.id })
    await transport.play({ fromStep: from })
  } catch (err) {
    console.error('[perform] could not start playback', err)
    current = null
    toast('could not start playback.', 'error')
  } finally {
    starting = false
  }
}

export function stopAll(): void {
  wire()
  // a pass stopped by hand goes to review: kept if its last note was out, else "stopped early" (redo or move on)
  if (useTapeSession.getState().step === 'recording') abortPass()
  try {
    transport.stop()
  } catch (err) {
    console.warn('[perform] transport stop failed', err)
  }
  useApp.getState().setTransport({ performing: false })
}

/** fire a macro now (no-op when nothing is playing) */
export function triggerMacro(id: string): void {
  wire()
  // never on top of a recording pass: it would land on the tape
  if (!isPlaying() || useTapeSession.getState().step === 'recording') return
  let song: Song | null = null
  try {
    song = transport.song
  } catch {
    song = null
  }
  if (!song) return
  const app = useApp.getState()
  // the field plays its own tape (preview muted, no notes routed): only mix / tape-transport moves reach it
  const tape = app.routing.mode === 'tape' && midiConnected()
  if (tape && !macroOnTape(id)) {
    narrateNow('not on tape.')
    return
  }
  const at = position()
  const script = current?.song.id === song.id ? current.script : null
  // a show moves the focus (the preview follows its 'focus' cues in every mode): aim at the track it is on
  const follows = app.routing.mode === 'all' || (app.routing.mode === 'focus' && app.routing.follow)
  const focus: Idx = script && follows ? focusAt(script, at) : app.routing.track
  const device = useDevice.getState()
  const cues = buildMacro(id, song, {
    focus,
    atStep: at,
    encoders: engineKnobs(song, focus),
    view: device.view,
    page: screenPage(),
    tape,
  })
  const fitted = beforeFocus(
    fit(cues, roomAhead(song, at, app.transport.loop)),
    script && follows ? script : null,
    at,
    song,
  )
  if (!fitted.length) return
  transport.inject(fitted, { relative: true })
  if (current && current.song.id === song.id) current.macros = true
  else current = { song, script: null, macros: true }
  for (const c of fitted) {
    const a = c.action
    if (a.type === 'encoder' && (a.page === 'fx' || a.page === 'masterFx')) (current.pages ??= new Set()).add(a.page)
  }
  // until the last cue (its undo) has played; a seek before then has to undo by hand
  const stepMs = 15000 / Math.max(20, Number.isFinite(song.bpm) ? song.bpm : 120)
  const until = performance.now() + (fitted[fitted.length - 1].step + 1) * stepMs + 150
  macroUndo = { songId: song.id, until: Math.max(until, macroUndo?.songId === song.id ? macroUndo.until : 0) }
}

/** steps left before the song (or the active loop) ends */
function roomAhead(song: Song, at: number, loop: [number, number] | null): number {
  const L = songBars(song) * 16
  if (loop) {
    const a = loop[0] * 16
    const b = loop[1] * 16
    if (at >= a && at < b) return b - at
  }
  return L - at
}

/** squeeze a macro that would run past the end so its undo (unmute, speed back) still lands */
function fit(cues: PerformanceCue[], room: number): PerformanceCue[] {
  if (!cues.length || room <= 0.5) return []
  const last = cues[cues.length - 1].step
  if (last <= room - 0.25) return cues
  const k = Math.max(0.05, (room - 0.25) / last)
  return cues.map((c) => ({ ...c, step: Math.round(c.step * k * 1000) / 1000 }))
}

/** the show moves the device to another sound during the macro: twists on the sound's own pages (engine,
 *  envelope, fx…) must be home before that focus cue, or their last cues would land on the next sound (cc after a
 *  program change hits it, and the preview turns the newly focused track). squeeze them in front of it, or leave
 *  them out when that would mangle them. master fx / eq pages are global and stay as they are. */
function beforeFocus(
  cues: PerformanceCue[],
  script: PerformanceScript | null,
  at: number,
  song: Song,
): PerformanceCue[] {
  if (!script || !cues.length) return cues
  const next = script.cues.find((c) => c.step > at && c.action.type === 'focus')
  if (!next) return cues
  const room = next.step - at - 0.25
  const stepSec = 15 / Math.max(20, Number.isFinite(song.bpm) ? song.bpm : 120)
  const sound = (c: PerformanceCue): boolean =>
    c.action.type === 'encoder' && c.action.page !== 'masterFx' && c.action.page !== 'eq'
  let end = 0
  for (const c of cues)
    if (c.action.type === 'encoder' && sound(c)) end = Math.max(end, c.step + (c.action.duration ?? 0) / stepSec)
  if (end <= room) return cues
  const k = room / end
  if (k < 0.35) return cues.filter((c) => !sound(c))
  const r3 = (v: number): number => Math.round(v * 1000) / 1000
  return cues
    .map((c) =>
      c.action.type === 'encoder' && sound(c)
        ? { step: r3(c.step * k), action: { ...c.action, duration: r3(Math.max(0.04, (c.action.duration ?? 0) * k)) } }
        : c,
    )
    .sort((a, b) => a.step - b.step)
}

wire()
