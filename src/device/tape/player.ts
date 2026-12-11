// the tape player (parity B3/B4): makes the tape model (store.ts) what the transport and the preview play.
//  · song takes: once the tape is edited, the transport plays the song derived from the lanes (song.ts), hot
//    swapped under the same id so it keeps playing (a show keeps its script)
//  · recorded takes: a transport sink starts one buffer source per audio layer on the step it begins, keeps it
//    running while the tape runs on, and restarts it on loop wraps and jumps — every start and stop with a short
//    crossfade [FW 1.6.0]. tape speed changes their rate with the tempo, like tape
//  · the head the transport can't drive: continuous rewind / fast forward while ← / → are held, and reverse play
//    (trick 5, shift + ▶): the player runs the head itself, plays notes back to front and recorded audio reversed
//  · tape speed (gray) = tempo × speed + the preview's tape pitch; the loop points (1 / 2, ochre) + loop on (3) =
//    a step-exact transport loop
import type { ScheduledNote, TransportSink } from '../../core/sink'
import type { Song } from '../../core/types'
import { audio, audioClock, tapePort, setTapeNoteGate } from '../../audio/engine'
import { transport } from '../../audio/transport'
import { useApp } from '../../state/store'
import { useDeviceModel } from '../model'
import { deviceSong } from '../state'
import { audioBufferFor, getBuffer } from './buffers'
import { blankSong, deriveSong, isDerived } from './song'
import { syncSong, tapeLimit, useTape } from './store'
import { end, lastEnd, takeAt, type Take } from './takes'
import { currentRun, setRun, type RunMode } from './runtime'

const FADE = 0.006
const STEPS_PER_BAR = 16

// ---------------------------------------------------------------- the song on the tape

function safePlaying(): boolean {
  try {
    return transport.playing
  } catch {
    return false
  }
}

/** the song the tape stands on: the loaded one (an edited tape's own derived song counts as its source), else the
 *  library's current one */
function songNow(): Song | null {
  const t = transport.song
  if (t) return isDerived(t) ? useTape.getState().source : t
  return deviceSong()
}

/** follow the song on the tape (new song: new lanes) and make the transport play an edited tape */
export function syncTape(): void {
  const song = songNow()
  if (song) syncSong(song)
  pushDerived()
}

let pushed: { rev: number; song: Song } | null = null

/** an edited tape: the transport plays the derived song (same id, hot swap) */
function pushDerived(): void {
  const s = useTape.getState()
  if (!s.dirty || !s.source) return
  const loaded = transport.song
  if (loaded && loaded.id !== s.source.id) return
  if (pushed && pushed.rev === s.rev && loaded === pushed.song) return
  const song = deriveSong(s.source, s.lanes, lastEnd(s.lanes))
  pushed = { rev: s.rev, song }
  transport.load(song)
}

/** ▶ on a device with no song at all: a blank tape */
export function ensureTapeSong(): Song | null {
  if (transport.song) return transport.song
  const song = deviceSong() ?? blankSong(useDeviceModel.getState().tempo.bpm)
  syncSong(song)
  const s = useTape.getState()
  transport.load(s.dirty && s.source ? deriveSong(s.source, s.lanes, lastEnd(s.lanes)) : song)
  return transport.song
}

/** the song's own tempo (tape speed scales it). the model's tempo follows each new song (seedFromSong) and the
 *  tempo page's blue knob / tap tempo (B8), so it comes first */
function baseBpm(): number {
  const b = useDeviceModel.getState().tempo.bpm ?? useTape.getState().source?.bpm ?? transport.song?.bpm
  return Number.isFinite(b) && b > 0 ? b : 120
}

// ---------------------------------------------------------------- head

/** where the head is now (steps) */
export function head(): number {
  const r = currentRun()
  if (r) return r.head
  try {
    if (transport.song) return transport.position()
  } catch {
    /* not ready */
  }
  return 0
}

/** the tape's length in steps (the transport's song; never shorter than the last take) */
export function tapeLength(): number {
  const e = transport.endStep
  // never past the end of the tape (6 minutes at 100 %, B12)
  return Math.min(tapeLimit(), Math.max(e, Math.ceil(lastEnd(useTape.getState().lanes))))
}

/** move the head (stopped: no sound; playing: the transport jumps, which re-syncs a connected field) */
export function seekTo(step: number): void {
  const r = currentRun()
  const s = Math.max(0, Math.min(Math.max(0, tapeLength() - 1e-3), step))
  if (r) {
    r.head = s
    resetRunVoices()
    return
  }
  if (!transport.song) ensureTapeSong()
  transport.seek(s)
}

// ---------------------------------------------------------------- speed + loop

/** the tape speed (gray): tempo and the preview's tape pitch follow [M p.39] */
export function applySpeed(): void {
  const speed = useDeviceModel.getState().tape.speed
  const sp = Number.isFinite(speed) && speed > 0 ? speed : 1
  try {
    if (transport.song) transport.setBpm(baseBpm() * sp)
  } catch {
    /* transport not ready */
  }
  audio.setTapeSpeed(sp, 60)
  for (const v of voices.values()) {
    const b = getBuffer(v.buf)
    if (b) v.src.playbackRate.value = b.stepSec / stepSecNow()
  }
}

/** the tape loop (tricks 1 / 2 / 3, ochre) onto the transport: step exact */
export function applyLoop(): void {
  const { loop } = useDeviceModel.getState().tape
  const on = loop.on && loop.in !== null && loop.out !== null && loop.out > loop.in
  transport.setLoopSteps(on ? [loop.in as number, loop.out as number] : null)
}

function stepSecNow(): number {
  return 60 / (transport.tempo * 4)
}

// ---------------------------------------------------------------- recorded audio (forward)

interface AudioVoice {
  src: AudioBufferSourceNode
  gain: GainNode
  buf: string
  /** the step it expects next (continuity) */
  next: number
  /** context time it fades out at (Infinity = running) */
  stopAt: number
}

const voices = new Map<string, AudioVoice>()

function fadeOut(v: AudioVoice, t: number): void {
  if (v.stopAt <= t) return
  v.stopAt = t
  try {
    v.gain.gain.cancelScheduledValues(t)
    v.gain.gain.setValueAtTime(v.gain.gain.value, t)
    v.gain.gain.linearRampToValueAtTime(0, t + FADE)
    v.src.stop(t + FADE + 0.002)
  } catch {
    /* already stopped */
  }
}

function stopVoices(t: number): void {
  for (const v of voices.values()) fadeOut(v, t)
  voices.clear()
}

/** start an audio layer of `take` heard at context time `t`, reading from tape step `at` */
function startVoice(
  ctx: AudioContext,
  take: Take,
  layer: number,
  track: number,
  at: number,
  t: number,
  reversed: boolean,
  rate: number,
): AudioVoice | null {
  const l = take.layers[layer]
  if (l.kind !== 'audio') return null
  const b = getBuffer(l.buf)
  const dest = tapePort()?.tapeIn(track)
  if (!b || !dest) return null
  const ab = audioBufferFor(ctx, l.buf, reversed)
  if (!ab) return null
  const pos = (l.from + (at - take.start)) * b.stepSec
  const offset = reversed ? ab.duration - pos : pos
  if (offset < 0 || offset >= ab.duration) return null
  const src = ctx.createBufferSource()
  src.buffer = ab
  src.playbackRate.value = rate
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(l.gain, t + FADE)
  src.connect(gain).connect(dest)
  src.start(t, offset)
  return { src, gain, buf: l.buf, next: 0, stopAt: Infinity }
}

/** the tape runs from `from` (a step boundary or the start position) to the next step, heard at context time t */
function runSteps(from: number, t: number, stepSec: number): void {
  const port = tapePort()
  if (!port) return
  const ctx = port.ctx
  const to = Math.floor(from + 1e-6) + 1
  const lanes = useTape.getState().lanes
  const live = new Set<string>()
  for (let tr = 0; tr < 4; tr++) {
    for (const take of lanes[tr]) {
      const e = end(take)
      if (e <= from + 1e-6 || take.start >= to - 1e-6) continue
      take.layers.forEach((l, li) => {
        if (l.kind !== 'audio') return
        const key = `${take.id}:${li}`
        live.add(key)
        let v = voices.get(key)
        if (v && Math.abs(v.next - from) < 1e-3 && v.stopAt === Infinity) v.next = to
        else {
          if (v) fadeOut(v, t)
          const at = Math.max(from, take.start)
          const b = getBuffer(l.buf)
          const nv = b ? startVoice(ctx, take, li, tr, at, t + (at - from) * stepSec, false, b.stepSec / stepSec) : null
          if (!nv) {
            voices.delete(key)
            return
          }
          nv.next = to
          voices.set(key, nv)
          v = nv
        }
        // the take ends inside this step
        if (e < to - 1e-6) fadeOut(v, t + (e - from) * stepSec - FADE)
      })
    }
  }
  for (const [key, v] of voices) {
    if (!live.has(key)) {
      fadeOut(v, t)
      voices.delete(key)
    }
  }
}

function ctxTime(perfMs: number): number | null {
  const ctx = audio.ctx
  if (!ctx) return null
  const exact = audioClock.toContext(perfMs)
  const t = exact ?? ctx.currentTime + (perfMs - performance.now()) / 1000
  return Math.max(ctx.currentTime, t)
}

const sink: TransportSink = {
  id: 'tape',
  start: (_song, step, perfMs) => {
    // a song loaded over an edited tape (a show, the library): the tape's own version again, after this start
    queueMicrotask(syncTape)
    // B16: the device's mixer (a restored one too) over the song's own levels the preview just configured
    queueMicrotask(applyMixer)
    const t = ctxTime(perfMs)
    if (t === null) return
    stopVoices(t)
    runSteps(step, t, stepSecNow())
  },
  stop: (perfMs) => {
    const t = ctxTime(perfMs)
    if (t !== null) stopVoices(t)
  },
  step: (step, perfMs, stepMs) => {
    const t = ctxTime(perfMs)
    if (t !== null) runSteps(step, t, stepMs / 1000)
  },
  tempo: () => {
    for (const v of voices.values()) {
      const b = getBuffer(v.buf)
      if (b) v.src.playbackRate.value = b.stepSec / stepSecNow()
    }
  },
}

/** B16: the model's track levels / pans / mutes onto the preview (after a start re-configured it from the song) */
export function applyMixer(): void {
  const mx = useDeviceModel.getState().mixer
  for (let i = 0; i < 4; i++) {
    try {
      audio.setTrack(i as 0 | 1 | 2 | 3, { volume: mx.level[i], pan: mx.pan[i], muted: mx.muted[i] })
    } catch {
      /* the preview isn't ready */
    }
  }
}

// ---------------------------------------------------------------- the head the player runs (wind, reverse)

interface Runner {
  mode: RunMode
  dir: 1 | -1
  /** steps per second now */
  rate: number
  startedAt: number
  last: number
  /** notes are scheduled down to this head position (reverse) */
  schedHead: number
  timer: ReturnType<typeof setInterval> | null
}

let runner: Runner | null = null
const revVoices = new Map<string, AudioVoice>()
const TICK_MS = 20
const AHEAD_SEC = 0.1
/** winding: steps per second at the start and after WIND_RAMP_SEC (× the playing rate) */
const WIND_FROM = 4
const WIND_TO = 16
const WIND_RAMP_SEC = 1.5

function playRate(): number {
  // steps per second at 100 % speed (the song tempo), scaled by the tape speed
  const sp = useDeviceModel.getState().tape.speed
  return (baseBpm() * 4 * (Number.isFinite(sp) && sp > 0 ? sp : 1)) / 60
}

function resetRunVoices(): void {
  const t = audio.ctx?.currentTime ?? 0
  for (const v of revVoices.values()) fadeOut(v, t)
  revVoices.clear()
  if (runner) runner.schedHead = currentRun()?.head ?? 0
}

export function running(): RunMode | null {
  return runner?.mode ?? null
}

/** run the head: 'wind' (silent, ← / → held) or 'reverse' play. the transport stops while the player has it */
export function startRun(mode: RunMode, dir: 1 | -1, from = head()): void {
  stopRun()
  if (safePlaying()) transport.stop()
  const len = tapeLength()
  const h = Math.max(0, Math.min(Math.max(0, len - 1e-3), from))
  const now = performance.now()
  runner = { mode, dir, rate: 0, startedAt: now, last: now, schedHead: h, timer: null }
  setRun({ mode, head: h, speed: 0 })
  if (mode === 'reverse') {
    void audio.ensure().catch(() => undefined)
    const s = transport.song ?? ensureTapeSong()
    if (s) audio.prepareAudition(s)
  }
  tick()
  runner.timer = setInterval(tick, TICK_MS)
}

/** stop running the head; returns where it is */
export function stopRun(): number | null {
  const r = runner
  if (!r) return null
  if (r.timer) clearInterval(r.timer)
  runner = null
  const h = currentRun()?.head ?? 0
  setRun(null)
  const t = audio.ctx?.currentTime ?? 0
  for (const v of revVoices.values()) fadeOut(v, t)
  revVoices.clear()
  // the transport's head lands where the player left it
  try {
    if (transport.song) transport.seek(h)
  } catch {
    /* not ready */
  }
  return h
}

function tick(): void {
  const r = runner
  const run = currentRun()
  if (!r || !run) return
  const now = performance.now()
  const dt = Math.min(0.1, (now - r.last) / 1000)
  r.last = now
  const base = playRate()
  if (r.mode === 'wind') {
    const u = Math.min(1, (now - r.startedAt) / 1000 / WIND_RAMP_SEC)
    r.rate = base * (WIND_FROM + (WIND_TO - WIND_FROM) * u * u)
  } else r.rate = base
  const len = tapeLength()
  let h = run.head + r.dir * r.rate * dt
  const { loop } = useDeviceModel.getState().tape
  const looping = r.mode === 'reverse' && loop.on && loop.in !== null && loop.out !== null && loop.out > loop.in
  if (looping && run.head >= (loop.in as number) && h < (loop.in as number)) {
    h = (loop.out as number) - ((loop.in as number) - h)
    run.head = h
    resetRunVoices()
  }
  if (h <= 0 || h >= len) {
    run.head = Math.max(0, Math.min(len, h))
    run.speed = 0
    // the tape ran off an end: it stops there
    stopRun()
    return
  }
  run.head = h
  run.speed = (r.dir * r.rate) / base
  try {
    // the transport's stopped head follows (the screen's position, a later ▶)
    if (transport.song) transport.seek(h)
  } catch {
    /* not ready */
  }
  if (r.mode === 'reverse') scheduleReverse(r, h)
}

/** reverse play: the notes whose end the head reaches in the next moment (played forwards, back to front), and the
 *  recorded takes under the head reversed */
function scheduleReverse(r: Runner, h: number): void {
  const ctx = audio.ctx
  if (!ctx || ctx.state !== 'running') return
  const song = transport.song
  const until = Math.max(0, h - r.rate * AHEAD_SEC)
  const nowPerf = performance.now()
  const perfAt = (x: number): number => nowPerf + ((h - x) / r.rate) * 1000
  if (song) {
    for (let tr = 0; tr < 4; tr++) {
      const track = song.tracks[tr]
      if (!track || track.muted) continue
      for (const n of track.notes) {
        const e = n.step + Math.max(0.05, n.length || 0.25)
        if (e > r.schedHead + 1e-6 || e <= until) continue
        const note: ScheduledNote = {
          track: tr as 0 | 1 | 2 | 3,
          kind: track.kind,
          pitch: n.pitch,
          velocity: n.velocity || 100,
          drum: n.drum,
          durationMs: (Math.max(0.05, n.length || 0.25) / r.rate) * 1000,
        }
        try {
          audio.sink.note?.(note, perfAt(e))
        } catch {
          /* the preview isn't ready */
        }
      }
    }
  }
  r.schedHead = until
  // recorded takes: one reversed source per layer while the head is inside the take
  const lanes = useTape.getState().lanes
  const live = new Set<string>()
  for (let tr = 0; tr < 4; tr++) {
    const i = takeAt(lanes[tr], Math.max(0, h - 1e-4))
    if (i < 0) continue
    const take = lanes[tr][i]
    take.layers.forEach((l, li) => {
      if (l.kind !== 'audio') return
      const key = `r${take.id}:${li}`
      live.add(key)
      if (revVoices.has(key)) return
      const b = getBuffer(l.buf)
      if (!b) return
      // buffer seconds per step × steps per second
      const v = startVoice(ctx, take, li, tr, h, ctx.currentTime + 0.01, true, b.stepSec * r.rate)
      if (v) revVoices.set(key, v)
    })
  }
  for (const [key, v] of revVoices) {
    if (!live.has(key)) {
      fadeOut(v, ctx.currentTime)
      revVoices.delete(key)
    }
  }
}

// ---------------------------------------------------------------- brake (trick 4 held)

/** the recorded takes wind down with the tape while break is held, and come back on release */
export function brakeAudio(on: boolean): void {
  const ctx = audio.ctx
  if (!ctx) return
  const t = ctx.currentTime
  for (const v of voices.values()) {
    const b = getBuffer(v.buf)
    if (!b) continue
    const rate = b.stepSec / stepSecNow()
    const p = v.src.playbackRate
    p.cancelScheduledValues(t)
    p.setValueAtTime(p.value, t)
    if (on) p.linearRampToValueAtTime(0.03, t + 6 * stepSecNow())
    else p.setValueAtTime(rate, t + 0.005)
  }
}

// ---------------------------------------------------------------- recording gate

let gated: number | null = null

/** while the live sound of `track` is recorded, the tape's own notes on that preview track stay quiet */
export function gateNotes(track: number | null): void {
  gated = track
  setTapeNoteGate(track === null ? null : (t) => t === gated)
}

// ---------------------------------------------------------------- wiring

let wired = false

export function wireTapePlayer(): void {
  if (wired) return
  wired = true
  transport.addSink(sink)
  useTape.subscribe((s, prev) => {
    if (s.rev !== prev.rev) pushDerived()
  })
  useApp.subscribe((s, prev) => {
    if (
      s.currentSongId !== prev.currentSongId ||
      s.transport.songId !== prev.transport.songId ||
      s.songs !== prev.songs
    )
      syncTape()
  })
  syncTape()
}

/** the bar a step is in (grid helpers for gestures) */
export function barOf(step: number): number {
  return Math.floor(step / STEPS_PER_BAR)
}
