// the lfo heard (parity B9): a control-rate loop (~60 hz, a worker clock so a hidden tab keeps it) evaluates the
// lfo of each mode's live sound (pure.ts) and moves what it modulates —
//   engine / envelope knobs → the track's sound spec (held notes follow the engine knobs at once, the envelope
//                             applies from the next note), the page's knobs wobble when that page is up
//   fx knobs              → the track's effect params
//   main                  → the track's lfo gain stage (volume), an offset into its pan, an offset (cents) into the
//                             pitch-bend source the device's voices detune by, its tone filter
// only while the device's own sound plays on that track (a key or a sound key loaded it there; a song load gives
// the track back to the song's setup), the lfo is on (T4 again) and an lfo is chosen. off → everything returns.
import { createTicker, type Ticker } from '../../audio/clock'
import { audio, modPort, type ModPort } from '../../audio/engine'
import { getFx, setFxParams } from '../../audio/fxapi'
import type { Quad } from '../../audio/sound'
import { transport } from '../../audio/transport'
import { bus } from '../../core/bus'
import type { TransportSink } from '../../core/sink'
import type { EncoderColor } from '../../core/types'
import { ENCODERS } from '../../core/types'
import { movePage } from '../anim'
import * as M from '../model'
import { liveTrack, modeOfTrack } from '../presets/live'
import { specOf } from '../presets/pure'
import { deviceSong, useDevice } from '../state'
import { DEFAULT_ALT, elementSource, evaluate, idle, isLfoKind, modded, type Mod } from './pure'
import { gforce, listenGforce, listenMic, micInput } from './sources'

type TrackIndex = M.TrackIndex

const TICK_MS = 16
/** ramp each control value over about one tick */
const RAMP = 0.024

interface TrackMod {
  /** the spec / fx params / main values this loop pushed last ('' = none: the preset's own) */
  specSig: string
  fxSig: string
  pageSig: string
  gain: number
  cents: number
  pan: number
  tone: number
  /** the lfo's output for the screen, and whether it runs */
  out: number
  active: boolean
  /** the last note on the track (perf ms) and its velocity 0..1 */
  noteAt: number
  velocity: number
}

const fresh = (): TrackMod => ({
  specSig: '',
  fxSig: '',
  pageSig: '',
  gain: 1,
  cents: 0,
  pan: 0,
  tone: 1,
  out: 0,
  active: false,
  noteAt: -Infinity,
  velocity: 0.75,
})
const tracks: TrackMod[] = [fresh(), fresh(), fresh(), fresh()]
const cc: (number | null)[] = [null, null, null, null]

interface Nodes {
  ctx: AudioContext
  pan: (ConstantSourceNode | null)[]
  pitch: (ConstantSourceNode | null)[]
  pitchTo: (AudioParam | null)[]
}
let nodes: Nodes | null = null

function nodesFor(port: ModPort): Nodes {
  if (!nodes || nodes.ctx !== port.ctx)
    nodes = {
      ctx: port.ctx,
      pan: [null, null, null, null],
      pitch: [null, null, null, null],
      pitchTo: [null, null, null, null],
    }
  return nodes
}

function source(ctx: AudioContext, to: AudioParam | null): ConstantSourceNode | null {
  if (!to) return null
  const s = ctx.createConstantSource()
  s.offset.value = 0
  s.connect(to)
  s.start()
  return s
}

function ramp(param: AudioParam, v: number, t: number): void {
  const p = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam }
  try {
    if (typeof p.cancelAndHoldAtTime === 'function') p.cancelAndHoldAtTime(t)
    else {
      param.cancelScheduledValues(t)
      param.setValueAtTime(param.value, t)
    }
    param.linearRampToValueAtTime(v, t + RAMP)
  } catch {
    /* a closing context */
  }
}

const r3 = (v: number): string => (Math.round(v * 1000) / 1000).toString()
const sigOf = (q: readonly number[]): string => q.map(r3).join(',')

function songEngine(t: TrackIndex): string | undefined {
  return deviceSong()?.tracks?.[t]?.engine
}

/** the page knobs of the shown sound wobble with the modulation (target visible on the page) */
const PAGE_OF: Record<'engine' | 'envelope', 'engine' | 'envelope'> = { engine: 'engine', envelope: 'envelope' }

function pushPages(t: TrackIndex, eng: Quad, env: Quad, sig: string, tm: TrackMod): void {
  if (useDevice.getState().focus !== t || tm.pageSig === sig) return
  tm.pageSig = sig
  const at = performance.now() - 5000
  ENCODERS.forEach((c: EncoderColor, i) => {
    movePage(PAGE_OF.engine, c, eng[i], 0, at)
    movePage(PAGE_OF.envelope, c, env[i], 0, at)
  })
}

/** apply one track's mod */
function apply(t: TrackIndex, mode: M.SoundMode, p: M.SoundPreset, mod: Mod, port: ModPort): void {
  const tm = tracks[t]
  tm.active = true
  tm.out = mod.out
  const now = port.ctx.currentTime

  // engine + envelope knobs → the sound (synth sounds only; drum kits keep their voices, B10)
  if (mode === 'synth') {
    const base = specOf(p, songEngine(t))
    const eng = base.params.map((v, i) => modded(v, mod.add.engine[i], mod.set.engine[i])) as Quad
    const env = base.env.map((v, i) => modded(v, mod.add.envelope[i], mod.set.envelope[i])) as Quad
    const moved =
      eng.some((v, i) => Math.abs(v - base.params[i]) > 1e-4) || env.some((v, i) => Math.abs(v - base.env[i]) > 1e-4)
    const sig = moved ? `${sigOf(eng)}|${sigOf(env)}` : ''
    if (sig !== tm.specSig) {
      tm.specSig = sig
      audio.setSound(t, moved ? { ...base, params: eng, env } : base)
      pushPages(t, eng, env, sig, tm)
    }
  }

  // fx knobs → the effect
  const fx = getFx(t)
  if (fx.id !== 'none') {
    const baseFx = p.params.fx
    const vals = baseFx.map((v, i) => modded(v, mod.add.fx[i], mod.set.fx[i])) as Quad
    const moved = vals.some((v, i) => Math.abs(v - baseFx[i]) > 1e-4)
    const sig = moved ? sigOf(vals) : ''
    if (sig !== tm.fxSig) {
      tm.fxSig = sig
      setFxParams(t, moved ? vals : [...baseFx], 0.03)
    }
  }

  // main: volume, pitch, pan, tone
  const n = nodesFor(port)
  const gainNode = port.trackGain(t)
  if (gainNode && Math.abs(mod.gain - tm.gain) > 1e-4) {
    ramp(gainNode.gain, mod.gain, now)
    tm.gain = mod.gain
  }
  if (Math.abs(mod.cents - tm.cents) > 0.05) {
    const to = port.pitch(t)
    if (to && n.pitchTo[t] !== to) {
      n.pitch[t]?.disconnect()
      n.pitch[t] = source(port.ctx, to)
      n.pitchTo[t] = to
    }
    const s = n.pitch[t]
    if (s) ramp(s.offset, mod.cents, now)
    tm.cents = mod.cents
  }
  if (Math.abs(mod.pan - tm.pan) > 1e-4) {
    if (!n.pan[t]) n.pan[t] = source(port.ctx, port.trackPan(t))
    const s = n.pan[t]
    if (s) ramp(s.offset, mod.pan, now)
    tm.pan = mod.pan
  }
  if (Math.abs(mod.tone - tm.tone) > 0.004) {
    audio.setFilter(t, mod.tone, 24)
    tm.tone = mod.tone
  }
}

/** the lfo stopped on a track: everything back to the preset's own */
function release(t: TrackIndex, port: ModPort | null, mode: M.SoundMode | null): void {
  const tm = tracks[t]
  if (!tm.active) return
  tm.active = false
  tm.out = 0
  const p = mode ? M.currentPreset(mode) : null
  if (tm.specSig && p && mode === 'synth' && audio.soundOf(t)) {
    const base = specOf(p, songEngine(t))
    audio.setSound(t, base)
    pushPages(t, base.params, base.env, '', tm)
  }
  tm.specSig = ''
  tm.pageSig = ''
  if (tm.fxSig && p && getFx(t).id !== 'none') setFxParams(t, [...p.params.fx], 0.03)
  tm.fxSig = ''
  if (port) {
    const now = port.ctx.currentTime
    const g = port.trackGain(t)
    if (g && tm.gain !== 1) ramp(g.gain, 1, now)
    const n = nodesFor(port)
    if (n.pitch[t] && tm.cents !== 0) ramp(n.pitch[t]!.offset, 0, now)
    if (n.pan[t] && tm.pan !== 0) ramp(n.pan[t]!.offset, 0, now)
  }
  if (tm.tone !== 1) audio.setFilter(t, 1, 24)
  tm.gain = 1
  tm.cents = 0
  tm.pan = 0
  tm.tone = 1
}

/** does the device's own sound play on this track now (so its lfo may move it)? */
function engaged(mode: M.SoundMode, t: TrackIndex): boolean {
  if (mode === 'synth') return modeOfTrack(t) === 'synth' && audio.soundOf(t) !== null
  // a drum preset's kit is on the track (B10): its fx and main modulation apply (kit knobs as destinations: not yet)
  return modeOfTrack(t) === 'drum' && audio.drumKitOf(t) !== null
}

function bpmNow(): number {
  try {
    if (transport.song) return transport.tempo
  } catch {
    /* not ready */
  }
  return M.useDeviceModel.getState().tempo.bpm
}

let lastTick = 0

function tick(): void {
  const nowMs = performance.now()
  const dt = lastTick ? Math.min(0.1, (nowMs - lastTick) / 1000) : TICK_MS / 1000
  lastTick = nowMs
  const g = gforce(dt)
  const port = modPort()
  const done = new Set<TrackIndex>()
  for (const mode of ['synth', 'drum'] as const) {
    let t: TrackIndex
    try {
      t = liveTrack(mode)
    } catch {
      continue
    }
    if (done.has(t)) continue
    const p = M.currentPreset(mode)
    const kind = p.lfo
    if (!port || port.ctx.state !== 'running' || !p.lfoOn || !isLfoKind(kind) || !engaged(mode, t)) continue
    done.add(t)
    const alt = (p.alt?.lfo ?? DEFAULT_ALT) as Quad
    let mic = 0
    if (kind === 'element') {
      const src = elementSource(p.params.lfo[0])
      if (src === 'G' || src === 'SUM') listenGforce()
      if (src === 'MIC' || src === 'SUM') {
        listenMic(port.ctx)
        mic = micInput()
      }
    }
    const tm = tracks[t]
    let env = 0
    try {
      env = audio.getLevels()[t] ?? 0
    } catch {
      env = 0
    }
    const mod = evaluate(
      kind,
      p.params.lfo,
      alt,
      {
        t: nowMs / 1000,
        bpm: bpmNow(),
        sinceNote: (nowMs - tm.noteAt) / 1000,
        velocity: tm.velocity,
        gforce: g,
        mic,
        env,
        cc,
      },
      t + 1,
    )
    if (idle(mod) && !tm.active) {
      tm.out = mod.out
      tm.active = true
      continue
    }
    apply(t, mode, p, mod, port)
  }
  for (const t of [0, 1, 2, 3] as TrackIndex[]) {
    if (done.has(t)) continue
    if (tracks[t].active) {
      let mode: M.SoundMode | null = null
      try {
        mode = modeOfTrack(t)
      } catch {
        mode = null
      }
      release(t, port, mode)
    }
  }
}

// ---------------------------------------------------------------- notes + midi cc

const sink: TransportSink = {
  id: 'device-lfo',
  cue: (a, perfMs) => {
    if (a.type === 'noteOn' && a.velocity > 0 && tracks[a.track]) {
      tracks[a.track].noteAt = perfMs
      tracks[a.track].velocity = Math.min(1, Math.max(0, a.velocity / 127))
    }
  },
  note: (n, perfMs) => {
    const tm = tracks[n.track]
    if (!tm) return
    tm.noteAt = perfMs
    tm.velocity = Math.min(1, Math.max(0, n.velocity / 127))
  },
}

/** cc 1–4 on any channel drive the midi lfo [M p.31] */
export function noteMidiCc(controller: number, value: number): void {
  if (controller >= 1 && controller <= 4 && Number.isFinite(value))
    cc[controller - 1] = Math.max(0, Math.min(127, value))
}

let ticker: Ticker | null = null

/** once (wireDevice): the loop, the note sink, midi cc in */
export function wireLfo(): void {
  if (ticker) return
  ticker = createTicker(TICK_MS, () => {
    try {
      tick()
    } catch (err) {
      console.error('[lfo] tick failed', err)
    }
  })
  ticker.start()
  transport.addSink(sink)
  bus.on('midi:in', (e) => {
    const d = e?.data
    if (!Array.isArray(d) || d.length < 3 || (d[0] & 0xf0) !== 0xb0) return
    noteMidiCc(d[1], d[2])
  })
}

// ---------------------------------------------------------------- the screen's view

/** what the lfo page draws live: the output and whether it runs on that track */
export function lfoLive(track: number): { out: number; active: boolean; cc: readonly (number | null)[] } {
  const tm = tracks[track]
  return { out: tm?.out ?? 0, active: !!tm?.active, cc }
}

/** tests / harnesses: the last cc values */
export function midiCc(): readonly (number | null)[] {
  return cc
}
