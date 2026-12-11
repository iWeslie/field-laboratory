// offline render (parity B13): the preview's own voices, track channels (tone → effect → fader → mute → pan), master
// and tape tricks rebuilt on an OfflineAudioContext and driven by a plan of timed notes, automation values and
// recorded audio (device/tape/bounce.ts makes plans from the tape). the live engine (engine.ts) is untouched: the
// classes it builds take any BaseAudioContext, and this file assembles the same graph a second time.
//
// taps — what the render keeps:
//   'tape'    one track as its tape track holds it: the sound after its tone + effect, plus its recorded audio, before
//             the fader (what the field stores per tape track [M p.55])
//   'channel' one track through its mixer channel (fader, mute, pan), before the master (a stem)
//   'master'  every planned track through the master (eq, master fx, tape style, out stage): the mix
// the note → voice dispatch below mirrors PreviewEngine.play (engine.ts): the track's drum kit, else its drum
// voices, else the device sound (with portamento from the last pitch) or the song's engine.
import type { AutomationTarget, DrumVoice, TrackKind } from '../core/types'
import { loadFxWorklets } from '../fx/runtime'
import { Kit } from './dsp'
import { drumForPitch } from './drums'
import { DrumKitBank, type DrumKitSpec, keyOfPitch } from './drumkit'
import type { FxSlotState } from './fxhub'
import { applyAutomation } from './mapping'
import { type EqShape, Master, type OutShape, type TapeStyleShape } from './master'
import { type SoundSpec, SoundBank, portamentoSec } from './sound'
import { playSynth } from './synths'
import { TapeTricks } from './tape'
import { TrackChannel, type TrackState, defaultTrackState } from './track'
import type { Voice } from './voice'
import type { MasterParam } from '../core/types'

const VOICE_LIMIT = 32
export const RENDER_RATE = 48000

/** the sound setup a render plays with (what the live engine would be set to) */
export interface RenderSetup {
  bpm: number
  /** the four track channels */
  tracks: TrackState[]
  /** the effect slots: tracks 0..3, master 4 */
  fx: FxSlotState[]
  /** the device's sound per track (null: the song's engine) */
  sounds: (SoundSpec | null)[]
  /** the device's drum kit per track (null: the song's drum voices) */
  kits: (DrumKitSpec | null)[]
  master?: {
    params?: Partial<Record<MasterParam, number>>
    eq?: EqShape
    out?: OutShape
    style?: TapeStyleShape
  }
}

export interface PlanNote {
  track: 0 | 1 | 2 | 3
  kind: TrackKind
  pitch: number
  velocity: number
  drum?: DrumVoice
  /** seconds from the render start */
  at: number
  /** seconds held */
  dur: number
}

export interface PlanAutomation {
  /** 0..3, −1 = master */
  track: number
  target: AutomationTarget
  value: number
  at: number
}

/** a stretch of recorded tape audio */
export interface PlanAudio {
  track: 0 | 1 | 2 | 3
  /** the tape buffer id (device/tape/buffers.ts) */
  buf: string
  /** heard from (seconds from the render start) */
  at: number
  /** read from (seconds into the buffer) */
  offset: number
  /** for (seconds of output) */
  dur: number
  gain: number
  /** playback rate (buffer tempo / render tempo) */
  rate: number
}

export interface RenderPlan {
  /** seconds of output */
  sec: number
  stepSec: number
  notes: PlanNote[]
  automation: PlanAutomation[]
  audio: PlanAudio[]
}

export type RenderTap = { kind: 'tape'; track: number } | { kind: 'channel'; track: number } | { kind: 'master' }

/** plain sample data for a buffer id */
export type BufferSource = (id: string) => { sampleRate: number; data: Float32Array[] } | undefined

export interface RenderJob {
  setup: RenderSetup
  plan: RenderPlan
  tap: RenderTap
  buffers?: BufferSource
  sampleRate?: number
}

/** a setup with nothing loaded: default channels, no effects, the songs' engines */
export function emptySetup(bpm = 120): RenderSetup {
  return {
    bpm,
    tracks: [0, 1, 2, 3].map(defaultTrackState),
    fx: [0, 1, 2, 3, 4].map(() => ({ id: 'none', params: [0.5, 0.5, 0.5, 0.5], bypass: false }) as FxSlotState),
    sounds: [null, null, null, null],
    kits: [null, null, null, null],
  }
}

export function offlineAvailable(): boolean {
  return typeof OfflineAudioContext !== 'undefined'
}

/** fade the last few ms so a cut at the span's end never clicks */
const EDGE_SEC = 0.004

/** render a plan; resolves with the stereo buffer (length = plan.sec) */
export async function renderPlan(job: RenderJob): Promise<AudioBuffer> {
  if (!offlineAvailable()) throw new Error('offline audio is not available here')
  const sr = job.sampleRate ?? RENDER_RATE
  const frames = Math.max(1, Math.round(job.plan.sec * sr))
  const ctx = new OfflineAudioContext(2, frames, sr)
  // the effects' worklets first, so every slot is built with its real dsp
  await loadFxWorklets(ctx)
  buildGraph(ctx, job)
  return ctx.startRendering()
}

function buildGraph(ctx: OfflineAudioContext, job: RenderJob): void {
  const { setup, plan, tap } = job
  const kit = new Kit(ctx)
  const master = new Master(ctx, setup.fx[4], setup.bpm)
  master.setVolume(1, 0)
  const m = setup.master
  if (m?.params)
    for (const [p, v] of Object.entries(m.params))
      if (Number.isFinite(v)) master.setParam(p as MasterParam, v as number, 0)
  if (m?.eq) master.setEqShape(m.eq, 0)
  if (m?.out) master.setOut(m.out, 0)
  if (m?.style) master.setTapeStyle(m.style, 0)
  master.setTempo(setup.bpm, 0)
  const tape = new TapeTricks(kit, master)
  // the tap: into the destination, with a fade over the very end (a cut there never clicks)
  const out = ctx.createGain()
  out.gain.setValueAtTime(1, Math.max(0, plan.sec - EDGE_SEC))
  out.gain.linearRampToValueAtTime(0, plan.sec)
  out.connect(ctx.destination)
  // a stem / tape track never reaches the master (it is built for the automation lanes and tape tricks only, and
  // hears nothing); the mix goes through it and the master reaches the destination itself
  const sink = tap.kind === 'master' ? master.input : tap.kind === 'channel' ? out : ctx.createGain()
  if (tap.kind !== 'master') master.setEnabled(false, 0)
  const tracks = setup.tracks.map((s, i) => new TrackChannel(ctx, sink, i, s, setup.fx[i] ?? setup.fx[0], setup.bpm))
  for (const ch of tracks) ch.setTempo(setup.bpm, 0)
  if (tap.kind === 'tape') {
    const ch = tracks[tap.track]
    ch?.post.connect(out)
    ch?.tapeIn.connect(out)
  }

  // automation (song lanes) on the channels / master, as the live sink applies it
  for (const a of plan.automation) {
    const ch = a.track >= 0 ? tracks[a.track] : undefined
    if (a.track >= 0 && !ch) continue
    applyAutomation(master, tape, ch, a.target, a.value, Math.max(0, a.at), plan.stepSec)
  }

  // notes
  const sounds = new SoundBank()
  const kits = new DrumKitBank()
  setup.sounds.forEach((s, i) => sounds.set(i, s, 0))
  setup.kits.forEach((k, i) => kits.set(i, k, ctx))
  const pool = new OfflinePool(VOICE_LIMIT)
  const only = tap.kind === 'master' ? null : tap.track
  const notes = [...plan.notes].sort((a, b) => a.at - b.at)
  for (const n of notes) {
    if (only !== null && n.track !== only) continue
    if (!(n.at < plan.sec) || n.at + n.dur < -1) continue
    const when = Math.max(0, n.at)
    const ch = tracks[n.track]
    if (!ch) continue
    const vel = Math.max(1, Math.min(127, Number.isFinite(n.velocity) ? n.velocity : 100))
    const dur = Math.max(0.01, Math.min(60, Number.isFinite(n.dur) ? n.dur : 0.25))
    const s = ch.state
    const k = n.kind ?? s.kind
    if (k === 'drums' || n.drum) {
      const spec = kits.get(n.track)
      if (spec) {
        const v = kits.players[n.track].play(kit, ch.input, spec, n.track, keyOfPitch(n.pitch), vel, when, dur)
        if (v) pool.add(v)
        continue
      }
      const v = ch.drums.play(kit, ch.input, {
        track: n.track,
        engine: s.engine,
        voice: n.drum ?? drumForPitch(n.pitch),
        velocity: vel,
        when,
        dur,
        enc: s.encoders,
      })
      pool.add(v)
      continue
    }
    const sound = sounds.get(n.track)
    let glideFrom = 0
    let glideTc = 0
    if (sound) {
      const last = sounds.track(n.track)?.lastPitch
      glideTc = portamentoSec(sound.portamento)
      if (glideTc > 0 && last !== null && last !== undefined && last !== n.pitch) glideFrom = (last - n.pitch) * 100
    }
    const v = playSynth(kit, ch.input, {
      track: n.track,
      kind: k,
      engine: s.engine,
      pitch: n.pitch,
      velocity: vel,
      when,
      dur,
      enc: s.encoders,
      sound,
      bend: sound ? sounds.bendSource(ctx, n.track) : null,
      glideFrom,
      glideTc,
    })
    pool.add(v)
    if (sound) sounds.noteVoice(n.track, v, n.pitch)
  }

  // recorded tape audio, into the track after its effect (it was recorded with it), with short fades
  const made = new Map<string, AudioBuffer>()
  for (const a of plan.audio) {
    if (only !== null && a.track !== only) continue
    const ch = tracks[a.track]
    const src = job.buffers?.(a.buf)
    if (!ch || !src || !src.data.length || !src.data[0].length) continue
    let ab = made.get(a.buf)
    if (!ab) {
      ab = ctx.createBuffer(src.data.length, src.data[0].length, src.sampleRate)
      for (let c = 0; c < src.data.length; c++) ab.copyToChannel(src.data[c] as Float32Array<ArrayBuffer>, c)
      made.set(a.buf, ab)
    }
    const at = Math.max(0, a.at)
    const offset = a.offset + (at - a.at) * a.rate
    const dur = a.dur - (at - a.at)
    if (dur <= 0 || offset >= ab.duration) continue
    const node = ctx.createBufferSource()
    node.buffer = ab
    node.playbackRate.value = a.rate > 0 ? a.rate : 1
    const g = ctx.createGain()
    const fade = Math.min(0.006, dur / 4)
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(a.gain, at + fade)
    g.gain.setValueAtTime(a.gain, Math.max(at + fade, at + dur - fade))
    g.gain.linearRampToValueAtTime(0, at + dur)
    node.connect(g).connect(ch.tapeIn)
    node.start(at, Math.max(0, offset))
    node.stop(at + dur + 0.01)
  }
}

/** the live VoicePool's rules on a timeline that is all scheduled up front: a mono voice cuts its track's sounding
 *  one, and past the voice limit the oldest voice still sounding at the new one's start is stolen. (the live pool
 *  also cleans finished voices up by the clock; offline nothing has played yet, so nothing may be cleaned.) */
class OfflinePool {
  private voices: Voice[] = []

  constructor(private readonly limit: number) {}

  add(v: Voice): void {
    const t = v.start
    if (v.mono) for (const o of this.voices) if (o.mono && o.track === v.track && o.covers(t)) o.kill(t)
    let live = this.voices.filter((o) => o.covers(t)).length
    for (let i = 0; live >= this.limit && i < this.voices.length; i++) {
      const o = this.voices[i]
      if (!o.covers(t)) continue
      o.kill(Math.max(0, t - 0.004))
      live--
    }
    this.voices.push(v)
    // voices long done can't be stolen any more: keep the list short
    if (this.voices.length > 256) this.voices = this.voices.filter((o) => o.end > t)
  }
}

// ---------------------------------------------------------------- buffers → numbers

/** the buffer's channels as plain arrays (stereo; a mono buffer is doubled) */
export function channelsOf(b: AudioBuffer): [Float32Array, Float32Array] {
  const l = b.getChannelData(0).slice()
  const r = b.numberOfChannels > 1 ? b.getChannelData(1).slice() : l
  return [l, r]
}

/** peak |x| over both channels */
export function peakOf(b: AudioBuffer): number {
  let p = 0
  for (let c = 0; c < b.numberOfChannels; c++) {
    const d = b.getChannelData(c)
    for (let i = 0; i < d.length; i++) {
      const v = Math.abs(d[i])
      if (v > p) p = v
    }
  }
  return p
}
