// the sequencer clock (parity B7): the live mode's sequencer, when it is on, plays the device's live sound in time.
// a lookahead ticker (the transport's worker clock) asks the engine for the notes of the next ~120 ms and hands
// each one to every transport sink at its exact moment (transport.cue with a time): the preview plays it on the
// focused track (so a tape recording of that track captures it), the midi out sends it to a connected field, and
// the bus shows it on the keys / screens when it is heard.
// time: while the tape plays the clock *is* the tape (transport.positionAt, so runs lock to its bars and follow
// its tempo, loops and jumps); stopped, a free clock at the device's tempo starts on the first key.
import { bus } from '../../core/bus'
import type { DeviceAction, DrumVoice } from '../../core/types'
import { audio, audioClock } from '../../audio/engine'
import { createTicker } from '../../audio/clock'
import { transport } from '../../audio/transport'
import { DRUM_NOTES, KEY_BASE_NOTE } from '../../midi/op1map'
import { useApp } from '../../state/store'
import * as M from '../model'
import { deviceSong, useDevice } from '../state'
import { KEYS, mod, type Engine, type SeqCtx, type SeqNote, type SeqNow } from './common'
import { sets, type SeqMode } from './store'

type TrackIndex = 0 | 1 | 2 | 3

const TICK_MS = 25
const HORIZON_MS = 120
const FALLBACK_KIT: DrumVoice[] = [
  'kick',
  'kick2',
  'snare',
  'snare2',
  'rim',
  'clap',
  'hatClosed',
  'hatOpen',
  'tomLow',
  'tomHigh',
  'shaker',
  'ride',
  'crash',
  'perc',
  'fx',
]
const DEFAULT_KINDS = ['drums', 'bass', 'chords', 'lead'] as const

export interface SeqHost {
  /** the preview gets the sound ready on a track (the preset loaded there, the song's setup for auditions) */
  prepare(track: TrackIndex): void
}

let host: SeqHost = { prepare: () => {} }

export function bindSeqHost(h: SeqHost): void {
  host = h
}

// ---------------------------------------------------------------- which sequencer is live

/** the live sound's mode: the focused track's kind (drums → drum mode) */
export function liveMode(): SeqMode {
  const t = useDevice.getState().focus
  const kind = deviceSong()?.tracks?.[t]?.kind ?? DEFAULT_KINDS[t]
  return kind === 'drums' ? 'drum' : 'synth'
}

/** the selected sequencer of a mode (its engine), whether on or off */
export function selectedEngine(mode: SeqMode): Engine | null {
  const id = M.useDeviceModel.getState()[mode].sequencer
  return id && id in sets[mode] ? (sets[mode] as unknown as Record<string, Engine>)[id] : null
}

/** the engine that plays now: the live mode's sequencer, when it is on */
export function liveEngine(): Engine | null {
  const mode = liveMode()
  return M.useDeviceModel.getState()[mode].seqOn ? selectedEngine(mode) : null
}

// ---------------------------------------------------------------- time

interface Map {
  pos: number
  perfNow: number
  stepMs: number
  tape: boolean
}

type Base = 'free' | 'tape' | 'ext'

/** B14: an external midi clock (midi sync, started): its step and the length of a step now */
export type ExtClock = () => { pos: number; perfNow: number; stepMs: number } | null
let extClock: ExtClock = () => null

/** B14: in midi sync the sequencers follow the incoming clock while the tape is stopped */
export function setExternalClock(f: ExtClock): void {
  extClock = f
}

function extPos(): { pos: number; perfNow: number; stepMs: number } | null {
  try {
    const e = extClock()
    return e && Number.isFinite(e.pos) && e.stepMs > 0 ? e : null
  } catch {
    return null
  }
}

let base: Base | null = null
let anchor = { perf: 0, step: 0, stepMs: 125 }
let cursor = Number.NaN
let lastPos = Number.NaN
let lastPerf = 0

function deviceBpm(): number {
  const b = M.useDeviceModel.getState().tempo.bpm
  return Number.isFinite(b) && b > 0 ? Math.max(20, Math.min(400, b)) : 120
}

function tapePos(): { pos: number; perfNow: number } | null {
  try {
    if (!transport.playing) return null
    const t = audioClock.now()
    const pos = transport.positionAt(t)
    if (!Number.isFinite(pos)) return null
    return { pos, perfNow: audioClock.toPerf(t) }
  } catch {
    return null
  }
}

function freePos(perfNow: number): number {
  return anchor.step + (perfNow - anchor.perf) / anchor.stepMs
}

/** where the clock is now; switches between the free clock and the tape, rebasing the engine */
function map(e: Engine | null): Map {
  const tp = tapePos()
  if (tp) {
    const stepMs = 15000 / Math.max(20, transport.tempo || 120)
    if (base === 'free') {
      // the tape started under a running sequence: its times move onto the tape's
      const d = tp.pos - freePos(tp.perfNow)
      e?.rebase(d, true)
      if (Number.isFinite(cursor)) cursor = tp.pos
    }
    base = 'tape'
    return { pos: tp.pos, perfNow: tp.perfNow, stepMs, tape: true }
  }
  // B14: midi sync: the incoming clock's grid, like the tape's
  const ext = extPos()
  if (ext) {
    if (base === 'free') {
      e?.rebase(ext.pos - freePos(ext.perfNow), true)
      if (Number.isFinite(cursor)) cursor = ext.pos
    }
    base = 'ext'
    return { pos: ext.pos, perfNow: ext.perfNow, stepMs: ext.stepMs, tape: true }
  }
  const perfNow = performance.now()
  const stepMs = 15000 / deviceBpm()
  if (base === 'tape' || base === 'ext') {
    // the tape stopped: the free clock carries on from where the tape was
    anchor = {
      perf: perfNow,
      step: Number.isFinite(lastPos) ? lastPos + (perfNow - lastPerf) / anchor.stepMs : 0,
      stepMs,
    }
    e?.rebase(0, false)
  } else if (base === null) {
    anchor = { perf: perfNow, step: 0, stepMs }
  } else if (stepMs !== anchor.stepMs) {
    // tempo change: keep the position, change the rate
    anchor = { perf: perfNow, step: freePos(perfNow), stepMs }
  }
  base = 'free'
  return { pos: freePos(perfNow), perfNow, stepMs, tape: false }
}

function ctxOf(m: Map, mode: SeqMode): SeqCtx {
  return { now: m.pos, next: Math.ceil(m.pos - 1e-6), stepSec: m.stepMs / 1000, tape: m.tape, drum: mode === 'drum' }
}

/** the clock's step now (screens: playheads), NaN when idle */
export function seqPos(): number {
  if (base === null) return Number.NaN
  const tp = base === 'tape' ? tapePos() : base === 'ext' ? extPos() : null
  if (tp) return tp.pos
  return freePos(performance.now())
}

// ---------------------------------------------------------------- notes out

interface Sounding {
  id: string
  track: TrackIndex
  pitch: number
  drum?: DrumVoice
  /** the sequencer key that started it */
  key: number
  onPerf: number
  offPerf: number
}

/** notes whose note on went out and whose note off has not */
let offs: Sounding[] = []

function drumVoice(index: number): DrumVoice {
  const note = KEY_BASE_NOTE + index
  for (const [voice, n] of Object.entries(DRUM_NOTES)) if (n === note) return voice as DrumVoice
  return FALLBACK_KIT[index % FALLBACK_KIT.length]
}

/** a sequencer key → what the live sound plays */
export function noteOf(key: number, mode: SeqMode): { pitch: number; drum?: DrumVoice } {
  if (mode === 'drum') {
    const i = mod(Math.round(key), KEYS)
    return { pitch: KEY_BASE_NOTE + i, drum: drumVoice(i) }
  }
  const oct = M.useDeviceModel.getState().octave.synth
  return { pitch: Math.max(0, Math.min(127, KEY_BASE_NOTE + Math.round(key) + 12 * oct)) }
}

function cueAt(action: DeviceAction, perf: number): void {
  try {
    transport.cue(action, perf)
  } catch (err) {
    console.error('[seq] cue failed', err)
  }
}

function showAt(perf: number, n: Sounding, on: boolean, velocity: number): void {
  const fire = (): void =>
    bus.emit('note', { track: n.track, pitch: n.pitch, velocity: on ? velocity : 0, drum: n.drum, on })
  const wait = perf - performance.now()
  if (wait <= 4) fire()
  else setTimeout(fire, wait)
}

function sendOff(n: Sounding, perf: number): void {
  const at = Math.max(perf, n.onPerf + 5)
  cueAt({ type: 'noteOff', track: n.track, pitch: n.pitch, drum: n.drum }, at)
  showAt(at, n, false, 0)
}

let notesOut = 0

function play(note: SeqNote, m: Map, mode: SeqMode): void {
  const now = performance.now()
  const onPerf = Math.max(now, m.perfNow + (note.at - m.pos) * m.stepMs)
  const offPerf = onPerf + Math.max(10, note.len * m.stepMs)
  const track = useDevice.getState().focus as TrackIndex
  const { pitch, drum } = noteOf(note.key, mode)
  const id = `${track}:${pitch}:${drum ?? ''}`
  // a new strike of a sounding key replaces it (the preview re-triggers that voice): its old note off goes
  offs = offs.filter((o) => o.id !== id || o.offPerf < onPerf - 1)
  const n: Sounding = { id, track, pitch, drum, key: note.key, onPerf, offPerf }
  const velocity = Math.max(1, Math.min(127, Math.round(note.vel)))
  cueAt({ type: 'noteOn', track, pitch, velocity, drum }, onPerf)
  showAt(onPerf, n, true, velocity)
  offs.push(n)
  notesOut++
}

function flushOffs(horizonPerf: number): void {
  if (!offs.length) return
  const due = offs.filter((o) => o.offPerf < horizonPerf).sort((a, b) => a.offPerf - b.offPerf)
  if (!due.length) return
  offs = offs.filter((o) => o.offPerf >= horizonPerf)
  for (const o of due) sendOff(o, o.offPerf)
}

function cutAll(): void {
  const now = performance.now()
  const all = offs
  offs = []
  for (const o of all) sendOff(o, now)
}

function cutKeys(keys: number[]): void {
  if (!keys.length) return
  const now = performance.now()
  const hit = offs.filter((o) => keys.includes(o.key))
  offs = offs.filter((o) => !keys.includes(o.key))
  for (const o of hit) sendOff(o, now)
}

function apply(n: SeqNow, m: Map, mode: SeqMode): void {
  if (n.all) cutAll()
  cutKeys(n.cut)
  for (const note of n.on) play(note, m, mode)
}

// ---------------------------------------------------------------- the ticker

let current: Engine | null = null
let currentMode: SeqMode = 'synth'
const ticker = createTicker(TICK_MS, () => tick())
let ticking = false

function startTicker(): void {
  if (ticking) return
  ticking = true
  ticker.start()
}

function stopTicker(): void {
  if (!ticking) return
  ticking = false
  ticker.stop()
}

function idle(): void {
  base = null
  cursor = Number.NaN
  lastPos = Number.NaN
}

/** the live engine changed (sequencer off, another type, the mode): the old one stops and goes quiet */
function follow(): Engine | null {
  const e = liveEngine()
  const mode = liveMode()
  if (e !== current) {
    if (current) {
      current.stop()
      current.drain()
    }
    cutAll()
    current = e
    currentMode = mode
    idle()
  }
  return current
}

export function tick(): void {
  const e = follow()
  if (!e) {
    if (!offs.length) stopTicker()
    flushOffs(Number.POSITIVE_INFINITY)
    return
  }
  if (!e.running()) {
    apply(e.drain(), map(e), currentMode)
    flushOffs(performance.now() + HORIZON_MS)
    if (!offs.length) {
      stopTicker()
      idle()
    }
    return
  }
  const m = map(e)
  if (!Number.isFinite(cursor)) cursor = m.pos
  // the tape jumped (seek, loop, a new song): carry on from where it is now
  if (Number.isFinite(lastPos)) {
    const expect = lastPos + (m.perfNow - lastPerf) / m.stepMs
    if (Math.abs(m.pos - expect) > 1.5) cursor = m.pos
  }
  lastPos = m.pos
  lastPerf = m.perfNow
  const horizon = m.pos + HORIZON_MS / m.stepMs
  apply(e.drain(), m, currentMode)
  if (horizon > cursor) {
    const out: SeqNote[] = []
    e.collect(cursor, horizon, ctxOf(m, currentMode), out)
    cursor = horizon
    out.sort((a, b) => a.at - b.at)
    for (const n of out) play(n, m, currentMode)
  }
  flushOffs(m.perfNow + HORIZON_MS)
}

/** a gesture changed an engine (a knob, ●, shift + ←): play / silence what it asked for now */
export function afterGesture(e: Engine | null): void {
  if (!e) return
  if (e !== current) {
    // not the playing one (editing a sequencer that is off): drop what it queued
    e.drain()
    return
  }
  apply(e.drain(), map(e), currentMode)
  if (e.running()) startTicker()
  tick()
}

/** the clock's view for a gesture on the live engine (re-anchors a stopped free clock so a fresh run starts now) */
function gestureCtx(e: Engine, mode: SeqMode, fresh: boolean): { c: SeqCtx; m: Map } {
  if (fresh && !tapePos() && !extPos()) {
    const perfNow = performance.now()
    anchor = { perf: perfNow, step: 0, stepMs: 15000 / deviceBpm() }
    base = 'free'
    cursor = 0
    lastPos = Number.NaN
  }
  const m = map(e)
  return { c: ctxOf(m, mode), m }
}

/** the ctx for a knob turn on any engine (the live one's clock, else a still one) */
export function knobCtx(e: Engine, mode: SeqMode): SeqCtx {
  if (e === current && base !== null) return ctxOf(map(e), mode)
  return { now: 0, next: 0, stepSec: 15 / deviceBpm(), tape: false, drum: mode === 'drum' }
}

/** keys taken by the sequencer (their key up goes to it too) */
const taken = new Map<number, Engine>()

/** a musical key: true when the live sequencer took it */
export function seqKey(index: number, down: boolean, shift: boolean, vel: number): boolean {
  if (!down) {
    const e = taken.get(index)
    if (!e) return false
    taken.delete(index)
    if (e === follow()) {
      const { c } = gestureCtx(e, currentMode, false)
      e.keyUp(index, c)
      afterGesture(e)
    }
    return true
  }
  const e = follow()
  if (!e) return false
  const mode = currentMode
  const wasRunning = e.running()
  const { c } = gestureCtx(e, mode, !wasRunning && !offs.length)
  if (!e.keyDown(index, vel, c, shift)) return false
  taken.set(index, e)
  const track = useDevice.getState().focus as TrackIndex
  host.prepare(track)
  try {
    if (audio.ctx?.state !== 'running') void audio.ensure().catch(() => undefined)
  } catch {
    /* no audio */
  }
  afterGesture(e)
  return true
}

/** B14: the live sound gets ready on a track (midi notes in play it) */
export function prepareTrack(track: TrackIndex): void {
  host.prepare(track)
}

/** sequencer off / another selected: stop now */
export function seqStop(): void {
  tick()
}

/** wiring: follow the live sound, the tempo and the tape */
let wired = false
export function wireSeqRuntime(): void {
  if (wired) return
  wired = true
  const poke = (): void => {
    if (current || liveEngine()) tick()
  }
  useDevice.subscribe((s, prev) => {
    if (s.focus !== prev.focus) poke()
  })
  M.useDeviceModel.subscribe((s, prev) => {
    if (s.synth !== prev.synth || s.drum !== prev.drum || s.tempo !== prev.tempo) poke()
  })
  useApp.subscribe((s, prev) => {
    if (s.transport.playing !== prev.transport.playing) poke()
  })
}

/** tests / harness: what the clock sent */
export function seqStats(): { notes: number; sounding: number; base: Base | null; running: boolean } {
  return { notes: notesOut, sounding: offs.length, base, running: !!current?.running() }
}
