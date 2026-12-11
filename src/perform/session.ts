// guided "tape session": record the song onto the OP–1 field tape track by track (the field is monotimbral
// over midi), then play the tape back while the app performs a live mix.
//
//   arm ──recordPass──▶ recording ──(transport stops)──▶ review ──nextTrack──▶ arm (next T) … ▶ playback
//    ▲                                                     │                                      │
//    └──────────────────────────redoTrack─────────────────┘                     playTape ─────▶ done
import { create } from 'zustand'
import { audio } from '../audio/engine'
import { transport } from '../audio/transport'
import { bus } from '../core/bus'
import type { PerformanceCue, PerformanceScript, Song } from '../core/types'
import { getFxDef } from '../fx/registry'
import { midi } from '../midi/midi'
import { useApp } from '../state/store'
import { buildPerformance, restoreActions } from './director'
import { restoreNow, isPlaying, midiConnected, midiSupported, narrateNow, position } from './runtime'
import { NoteIndex, TRACK_IDS, drumPitch, songBars, stepSeconds, type Idx } from './sheet'

export type SessionStep = 'idle' | 'arm' | 'recording' | 'review' | 'playback' | 'done'

type Recorded = [boolean, boolean, boolean, boolean]

export interface TapeSessionState {
  songId: string | null
  step: SessionStep
  /** track currently being prepared / recorded */
  track: 0 | 1 | 2 | 3
  recorded: Recorded
  /** bars of count-in (preview metronome only) before the pass starts */
  countInBars: number
  error: string | null
  /** what to do on the device right now (te tone, lowercase), null when nothing to say */
  hint: string | null
}

export const useTapeSession = create<TapeSessionState>(() => ({
  songId: null,
  step: 'idle',
  track: 0,
  recorded: [false, false, false, false],
  countInBars: 1,
  error: null,
  hint: null,
}))

const get = (): TapeSessionState => useTapeSession.getState()
const set = (patch: Partial<TapeSessionState>): void => useTapeSession.setState(patch)

// ---------------------------------------------------------------- runtime state

interface Run {
  kind: 'pass' | 'playback'
  id: number
  track: Idx
  song: Song
  script: PerformanceScript
  /** a pass counts as complete once the playhead got past this step */
  end: number
  /** the transport is actually rolling (false during the count-in) */
  started: boolean
  startedAt: number
  /** a device was connected when the run began (else: browser-only rehearsal of the mix) */
  device: boolean
}

let sessionSong: Song | null = null
let run: Run | null = null
let runIds = 0
/** ignore transport stop events while we (re)load and start */
let starting = false
/** we silenced the preview for tape playback and owe the user their setting back */
let previewMuted = false
let countIn: { timers: number[]; done: () => void } | null = null
let wired = false

const T = (t: Idx): string => `T${t + 1}`
const barOf = (step: number): number => Math.floor(Math.max(0, step) / 16) + 1

function wire(): void {
  if (wired) return
  wired = true
  bus.on('transport:state', ({ playing, step }) => {
    if (playing || starting || !run?.started) return
    if (isPlaying()) return // a stale stop from an earlier load
    finish(Number.isFinite(step) ? step : position())
  })
  useApp.subscribe((s, prev) => {
    if (s.midi === prev.midi || !run?.device) return
    // ports flap while re-scanning: only act if the device is still gone a moment later
    const id = run.id
    window.setTimeout(() => {
      if (run?.id === id && run.device && !midiConnected()) unplugged()
    }, 300)
  })
}

function currentSong(): Song | null {
  const id = get().songId
  if (!id) return null
  return useApp.getState().songs.find((s) => s.id === id) ?? (sessionSong?.id === id ? sessionSong : null)
}

/** something to put on tape: notes, and not muted in the song (the transport skips muted tracks) */
function hasNotes(song: Song, t: Idx): boolean {
  const tr = song.tracks?.[t]
  return !!tr && !tr.muted && (tr.notes?.length ?? 0) > 0
}

function armHint(song: Song, t: Idx): string {
  const kind = song.tracks[t]?.kind ?? 'track'
  // the field has no cc to pick an effect: the sound's fx (its T3 page) is set by hand, it prints onto the tape
  const fx = getFxDef(song.tracks[t]?.fx)
  return `on the field: tape, select ${T(t)}, shift + record to arm. then record ${T(t)} · ${kind}.${fx ? ` sound fx: ${fx.name}.` : ''}`
}

/** before playback: the master effect the mix rides (mixer → T3), set by hand like the sound fx */
function playbackHint(song: Song | null, text: string): string {
  const fx = song ? getFxDef(song.masterFx?.id) : null
  return fx ? `${text} master fx (mixer → T3): ${fx.name}.` : text
}

function fail(message: string): void {
  set({ error: message })
}

function restorePreview(): void {
  if (!previewMuted) return
  previewMuted = false
  try {
    audio.setEnabled(useApp.getState().settings.previewAudio)
  } catch {
    /* engine not ready */
  }
}

function releaseRouting(): void {
  const app = useApp.getState()
  app.setRouting({ mode: 'focus', follow: true })
  app.setTransport({ performing: false })
}

function cancelCountIn(): void {
  countIn?.done()
}

/** stop whatever the session is running, without judging it (used when leaving / restarting) */
function stopRun(): Run | null {
  cancelCountIn()
  const r = run
  run = null
  if (!r) return null
  if (isPlaying()) transport.stop()
  restorePreview()
  releaseRouting()
  if (r.kind === 'playback') restoreNow(restoreActions(r.song, r.script))
  return r
}

/** the transport stopped on its own (song end) or was stopped by the user */
function finish(step: number): void {
  const r = run
  if (!r) return
  run = null
  restorePreview()
  releaseRouting()
  if (r.kind === 'playback') {
    restoreNow(restoreActions(r.song, r.script))
    set({ step: 'done', hint: 'that was the tape. play it again, or end the session.' })
    return
  }
  const expectedMs = r.end * stepSeconds(r.song) * 1000
  const complete = step >= r.end - 0.5 || performance.now() - r.startedAt >= expectedMs * 0.97
  review(r.track, complete, step)
}

/** a pass ended (on its own or by hand): the review step, same wording either way */
function review(t: Idx, complete: boolean, at: number, message?: string): void {
  const recorded = [...get().recorded] as Recorded
  if (complete) recorded[t] = true
  const all = recorded.every(Boolean)
  set({
    step: 'review',
    recorded,
    error: complete ? null : (message ?? `stopped at bar ${barOf(at)}. redo ${T(t)} or move on.`),
    hint: complete
      ? all
        ? playbackHint(currentSong(), 'all four on tape. play it back.')
        : `${T(t)} is on tape. next track, or redo.`
      : null,
  })
}

function unplugged(): void {
  const r = stopRun()
  if (!r) return
  narrateNow('OP–1 field unplugged.', 'warn')
  if (r.kind === 'pass') {
    set({
      step: 'arm',
      error: 'the OP–1 field was disconnected. reconnect, lift the partial take, then record again.',
      hint: null,
    })
  } else {
    set({ step: 'playback', error: 'the OP–1 field was disconnected. reconnect and play the tape again.', hint: null })
  }
}

/** narration-only script for one pass: the transport sends start + only this track's notes */
function passScript(song: Song, t: Idx): PerformanceScript {
  const L = songBars(song) * 16
  const kind = song.tracks[t]?.kind ?? 'track'
  const cues: PerformanceCue[] = [
    { step: 0, action: { type: 'mode', mode: 'tape' } },
    { step: 0, action: { type: 'track', track: t } },
    { step: 0, action: { type: 'screen', view: 'tape' } },
    // visual only: the record key + the recording light (the midi sink ignores transport cues)
    { step: 0, action: { type: 'transport', state: 'record' } },
    { step: 0, action: { type: 'narrate', text: `recording t${t + 1} · ${kind}.`, tone: 'accent' } },
    { step: Math.max(0.5, L - 1), action: { type: 'narrate', text: 'done.' } },
  ]
  return { songId: song.id, cues, lengthSteps: L }
}

/** clicks on the preview (the device waits for midi start, so its tape stays put) */
function countInClicks(song: Song, bars: number, id: number): Promise<void> {
  const beats = Math.max(0, Math.round(Number.isFinite(bars) ? bars : 0)) * 4
  if (!beats) return Promise.resolve()
  const beatMs = stepSeconds(song) * 4000
  const pitch = drumPitch(song, 'rim')
  return new Promise((resolve) => {
    const timers: number[] = []
    const done = (): void => {
      for (const t of timers) window.clearTimeout(t)
      if (countIn?.done === done) countIn = null
      resolve()
    }
    countIn = { timers, done }
    for (let k = 0; k < beats; k++) {
      timers.push(
        window.setTimeout(() => {
          if (run?.id !== id) return
          try {
            audio.audition(0, 'drums', pitch, k % 4 === 0 ? 112 : 76, 'rim', 80)
          } catch {
            /* preview unavailable: the numbers still count */
          }
          narrateNow(`${beats - k}.`)
        }, k * beatMs),
      )
    }
    timers.push(window.setTimeout(done, beats * beatMs))
  })
}

// ---------------------------------------------------------------- public api

/** reset and ask the user to arm T1 */
export function startSession(song: Song): void {
  wire()
  stopRun()
  sessionSong = song
  // tracks without notes (or muted in the song) have nothing to put on tape: they count as done
  const recorded = TRACK_IDS.map((t) => !hasNotes(song, t)) as Recorded
  const first = TRACK_IDS.find((t) => !recorded[t])
  if (first === undefined) {
    set({
      songId: song.id,
      step: 'idle',
      track: 0,
      recorded: [false, false, false, false],
      error: 'this song has no notes to record.',
      hint: null,
    })
    return
  }
  set({ songId: song.id, step: 'arm', track: first, recorded, error: null, hint: armHint(song, first) })
}

/** user confirmed the track is armed on the device: send the pass (program change, tape to start, start + notes) */
export async function recordPass(): Promise<void> {
  wire()
  const st = get()
  const song = currentSong()
  if (!song) return fail('start a session first.')
  if (run) return
  if (st.step !== 'arm' && st.step !== 'review') return
  if (!midiSupported()) return fail('web midi is not available in this browser. use chrome or edge.')
  if (!midiConnected()) return fail('connect your OP–1 field first.')
  const track = st.track
  if (!hasNotes(song, track)) return fail(`nothing to record on ${T(track)}.`)
  // an armed tape recording only starts on midi start: without clock the pass would play into a stopped tape
  if (!useApp.getState().settings.sendClock)
    return fail('turn on send clock on the device page. an armed recording starts on midi start.')

  starting = true
  try {
    try {
      await audio.ensure()
    } catch (err) {
      console.warn('[session] preview unavailable, recording without the guide', err)
    }
    if (isPlaying()) transport.stop()
    const app = useApp.getState()
    const { settings } = app
    const ch = settings.deviceChannel
    app.setRouting({ mode: 'record', track, follow: false })
    if (settings.sendProgramChange) {
      const slot = settings.slots[track]
      midi.cc(ch, 93, slot >= 8 ? 127 : 0)
      midi.programChange(ch, slot)
    }
    midi.cc(ch, 84, 127) // tape to start
    transport.setLoop(null) // the whole song, once (also clears the ui loop)
    audio.configureFromSong(song)
    const script = passScript(song, track)
    transport.load(song, script)
    if (app.songs.some((s) => s.id === song.id)) app.setCurrentSong(song.id)
    app.setTransport({ performing: false, songId: song.id })

    const id = ++runIds
    const L = script.lengthSteps
    const end = Math.min(L, Math.ceil(new NoteIndex(song).end(track)) || L)
    run = { kind: 'pass', id, track, song, script, end, started: false, startedAt: 0, device: true }
    set({ step: 'recording', error: null, hint: `recording ${T(track)}. hands off the tape until it stops.` })

    await countInClicks(song, st.countInBars, id)
    if (run?.id !== id) return
    await transport.play({ fromStep: 0 })
    if (run?.id === id) {
      run.started = true
      run.startedAt = performance.now()
    }
  } catch (err) {
    console.error('[session] pass failed to start', err)
    if (run?.kind === 'pass') {
      run = null
      releaseRouting()
    }
    set({ step: 'arm', error: 'could not start the pass.', hint: null })
  } finally {
    starting = false
  }
}

/** after a pass: move on to the next track, or to playback when all four are recorded */
export function nextTrack(): void {
  if (run) return
  const st = get()
  const song = currentSong()
  const order = [1, 2, 3, 0].map((k) => ((st.track + k) % 4) as Idx)
  const t = order.find((x) => !st.recorded[x])
  if (t === undefined) {
    set({
      step: 'playback',
      error: null,
      hint: playbackHint(song, 'all four on tape. play it back: the field plays, the app mixes.'),
    })
    return
  }
  set({ track: t, step: 'arm', error: null, hint: song ? armHint(song, t) : null })
}

/** re-record the current track */
export function redoTrack(): void {
  if (run) return
  const st = get()
  const recorded = [...st.recorded] as Recorded
  recorded[st.track] = false
  set({
    step: 'arm',
    recorded,
    error: null,
    hint: `the tape overdubs. lift the old ${T(st.track)} take first, then arm and record again.`,
  })
}

/** play the device's tape from the start and perform a live mix on it (routing 'tape') */
export async function playTape(opts?: { flair?: number }): Promise<void> {
  wire()
  const song = currentSong()
  if (!song) return fail('start a session first.')
  if (run?.kind === 'pass') return fail('finish the pass first.')
  stopRun()

  starting = true
  try {
    const device = midiConnected()
    try {
      await audio.ensure()
    } catch (err) {
      // with the field connected the preview is muted anyway
      if (!device) throw err
    }
    if (isPlaying()) transport.stop()
    const app = useApp.getState()
    app.setRouting({ mode: 'tape', follow: false })
    transport.setLoop(null) // the whole song, once (also clears the ui loop)
    if (device) {
      audio.setEnabled(false)
      previewMuted = true
      midi.cc(app.settings.deviceChannel, 84, 127) // tape to start
    }
    audio.configureFromSong(song)
    const script = buildPerformance(song, { target: 'tape', flair: opts?.flair })
    transport.load(song, script)
    if (app.songs.some((s) => s.id === song.id)) app.setCurrentSong(song.id)
    app.setTransport({ performing: true, songId: song.id })

    const id = ++runIds
    run = {
      kind: 'playback',
      id,
      track: 0,
      song,
      script,
      end: script.lengthSteps,
      started: false,
      startedAt: 0,
      device,
    }
    set({
      step: 'playback',
      error: null,
      hint: device
        ? 'the field plays its tape. the app mixes it live.'
        : 'no OP–1 field connected. previewing the mix in the browser.',
    })
    await transport.play({ fromStep: 0 })
    if (run?.id === id) {
      run.started = true
      run.startedAt = performance.now()
    }
  } catch (err) {
    console.error('[session] tape playback failed to start', err)
    run = null
    restorePreview()
    releaseRouting()
    set({ step: 'playback', error: 'could not start the tape.' })
  } finally {
    starting = false
  }
}

export function endSession(): void {
  stopRun()
  restorePreview()
  useApp.getState().setRouting({ mode: 'focus', follow: true })
  sessionSong = null
  set({ songId: null, step: 'idle', track: 0, recorded: [false, false, false, false], error: null, hint: null })
}

/** the user stopped mid-pass (esc / stop): keep the session, let them redo or move on */
export function abortPass(message?: string): void {
  if (run?.kind !== 'pass') return
  const at = position() // before stopRun: the live audible step
  const { started, track: t, end } = run
  stopRun()
  if (!started) {
    // stopped in the count-in: drop the stale 'recording Tn…' hint
    set({ step: 'arm', error: message ?? null, hint: null })
    return
  }
  // the track's last note is already out (end = ceil of its last note-off): only the silent outro was skipped
  review(t, at >= end, at, message)
}

/** something else takes the transport over: end a running pass (an unfinished one needs a redo) or tape playback */
export function stopSessionRun(message?: string): void {
  if (run?.kind === 'pass') {
    abortPass(message)
    return
  }
  if (stopRun()) set({ step: 'done', hint: null })
}

/** true while a pass or the tape playback owns the transport */
export function sessionRunning(): boolean {
  return run !== null
}
