// browser preview synth (web audio) modelled loosely on op–1 engines.
// graph: voices (synths.ts, drums.ts) → 4 track channels (track.ts: tone → fx slot → fader → mute → pan) →
// master (master.ts: eq → master fx slot → …) → destination. the fx slots (fxslot.ts) run the field's ten
// effects recreated in src/fx (worklets loaded by ensure(), effects hot-swapped in once they are ready);
// fxapi.ts is the live control api over them. tape tricks in tape.ts, cue / automation meaning in mapping.ts,
// monotimbral routing in routing.ts.
// encoder semantics on the preview (other modules rely on this, see track.ts):
//   blue = tone (lowpass cutoff) · green (ochre) = resonance / character ·
//   white (gray) = fx amount · orange = envelope decay / release.
//   performance twists on the engine page follow each engine's own filter knob (mapping.ts), and land on the
//   focused sound only ('focus' cues; T1–T4 presses just pick pages). fx page twists move the focused track's
//   effect params, masterFx page twists the master effect's (mapping.ts).
// fx cues: {type:'fx'} swaps a track's effect, {type:'masterFx'} the master's (params: the slot's memory for
// that effect, else its defaults); song loads apply track.fx / fxParams and song.masterFx.
import type { ScheduledNote, TransportSink } from '../core/sink'
import type {
  AutomationTarget,
  DeviceAction,
  DrumVoice,
  EncoderColor,
  EncoderValues,
  FxId,
  FxParams,
  ScreenView,
  Song,
  TrackKind,
} from '../core/types'
import { fxReady, loadFxWorklets } from '../fx/runtime'
import type { FxProbe } from '../fx/types'
import { useApp } from '../state/store'
import { TimeBase } from './clock'
import { Kit, clamp01 } from './dsp'
import { drumForPitch } from './drums'
import { DrumKitBank, type DrumKitSpec, isGated, keyOfPitch } from './drumkit'
import { FX_TARGETS, FxBank } from './fxbank'
import type { FxSlotState, FxTarget } from './fxhub'
import { Master } from './master'
import {
  type EncoderCue,
  applyAutomation,
  applyEncoderCue,
  automationParamKey,
  cueDuration,
  cueParamKey,
} from './mapping'
import { FocusPlan, pageForView, tapeOnDevice } from './routing'
import { type SoundSpec, SoundBank, portamentoSec } from './sound'
import { playSynth } from './synths'
import { TapeTricks } from './tape'
import { keyDetuneCents } from './keytune' // B17
import { TrackChannel, type TrackState, defaultTrackState } from './track'
import { type Voice, VoicePool } from './voice'

export interface TrackParams {
  volume?: number
  pan?: number
  muted?: boolean
  engine?: string
  kind?: TrackKind
  encoders?: EncoderValues
  fx?: FxId
  /** the effect's four params (missing: the slot's memory for that effect, else its defaults) */
  fxParams?: FxParams
}

/** what fxapi.ts drives (implemented by the preview engine) */
export interface FxHost {
  /** live slot state (mid-ramp params); valid before the context exists */
  fxState(target: FxTarget): FxSlotState
  fxSet(target: FxTarget, id: FxId, params?: FxParams): void
  fxSetParams(target: FxTarget, params: FxParams, rampSec?: number): void
  fxSetBypass(target: FxTarget, on: boolean): void
  fxProbe(target: FxTarget): FxProbe | null
  fxLevel(target: FxTarget): number
  fxConnectExternal(node: AudioNode | null, track: 0 | 1 | 2 | 3): void
}

export interface AudioEngine {
  readonly ctx: AudioContext | null
  /** create / resume the AudioContext. must be called from a user gesture the first time. */
  ensure(): Promise<AudioContext>
  /** transport sink that renders notes / automation through the preview synth */
  readonly sink: TransportSink
  /** enable / disable audible preview (sink becomes silent but keeps analysers alive) */
  setEnabled(on: boolean): void
  configureFromSong(song: Song): void
  /** auditions follow this song's track setup while nothing is playing */
  prepareAudition(song: Song): void
  setTrack(index: 0 | 1 | 2 | 3, p: TrackParams): void
  /** play one note immediately (virtual keyboard, step grid clicks) */
  audition(
    track: 0 | 1 | 2 | 3,
    kind: TrackKind,
    pitch: number,
    velocity?: number,
    drum?: DrumVoice,
    durationMs?: number,
  ): void
  setMasterVolume(v: number): void
  /** per-track rms 0..1 (call every frame) */
  getLevels(): [number, number, number, number]
  /** master time-domain samples, -1..1 */
  readWaveform(out: Float32Array): void
  /** master spectrum bytes */
  readSpectrum(out: Uint8Array): void
  /** tape speed multiplier (1 = normal, 0 = stopped, -1 = reverse-ish wobble); ramps pitch of preview */
  setTapeSpeed(rate: number, rampMs?: number): void
  /** lowpass cutoff 0..1 for a track (or -1 = master) */
  setFilter(trackIndex: number, value01: number, rampMs?: number): void
  /** the device's loaded preset on a track (parity B6): engine params, adsr, play mode; null = the song's setup.
   *  sounding notes of the track follow it at once */
  setSound(track: 0 | 1 | 2 | 3, spec: SoundSpec | null): void
  soundOf(track: 0 | 1 | 2 | 3): SoundSpec | null
  /** the device's drum kit on a track (parity B10): its 24 keys, drum envelope, volume; null = the song's drum voices */
  setDrumKit(track: 0 | 1 | 2 | 3, spec: DrumKitSpec | null): void
  drumKitOf(track: 0 | 1 | 2 | 3): DrumKitSpec | null
  /** pitch bend −1..1 on a track (shift + ← / →), scaled by its sound's bend range */
  bend(track: 0 | 1 | 2 | 3, amount: number): void
}

type Idx = 0 | 1 | 2 | 3
type NoteCue = Extract<DeviceAction, { type: 'noteOn' }>

/** cue notes (noteOn without a noteOff) never ring longer than this */
const HELD_MAX_SEC = 8
const VOICE_LIMIT = 32
/** ensure() waits this long at most for the effect worklets (effects hot-swap in when they arrive later) */
const FX_WAIT_MS = 350

/** an automation value held back while a performance twist owns its param */
interface Deferred {
  i: number
  target: AutomationTarget
  v: number
}

class PreviewEngine implements AudioEngine, FxHost {
  ctx: AudioContext | null = null
  readonly sink: TransportSink
  private kit: Kit | null = null
  private master: Master | null = null
  private tape: TapeTricks | null = null
  private tracks: TrackChannel[] = []
  /** track settings before the context exists */
  private pending: TrackState[] = [0, 1, 2, 3].map(defaultTrackState)
  /** the effect slots (tracks 0..3 + master), also before the context exists */
  private readonly fx: FxBank
  private pool = new VoicePool(VOICE_LIMIT)
  /** the device's presets on the tracks (B6) */
  private readonly sounds = new SoundBank()
  /** the device's drum kits on the tracks (B10) */
  private readonly drumKits = new DrumKitBank()
  private enabled = true
  private masterVolume = 1
  private resuming: Promise<AudioContext> | null = null
  private bpm = 120
  /** track that track-page encoder cues land on: the focused sound (follows 'focus' cues only; T1–T4 presses
   *  pick pages, as on the device) */
  private selected: Idx = 0
  /** what the performer's screen shows: encoder cues without a page land on this view's page (like midi) */
  private view: ScreenView | null = null
  /** which track the real device plays, by time (monotimbral routing) */
  private focus = new FocusPlan()
  private held = new Map<string, Voice>()
  private warned = new Set<string>()
  /** between sink start and stop */
  private running = false
  /** song automation state still applied to the master after a stop */
  private dirty = false
  /** params a performance twist is moving, until a context time (`<track>:<key>` or `m:<param>`, see mapping.ts):
   *  automation on them waits, like the midi sink's rampUntil */
  private owned = new Map<string, number>()
  /** the latest automation value held back per owned param, applied once the twist hands back */
  private deferred = new Map<string, Deferred>()
  /** the song the channels were last set up from */
  private configuredFor: Song | null = null

  constructor() {
    // the bank reads the live graph (rebuilt when a context closes)
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the getters below run with the bank as `this`
    const self = this
    this.fx = new FxBank({
      get ctx() {
        return self.ctx
      },
      get tracks() {
        return self.tracks
      },
      get master() {
        return self.master
      },
      setPendingTrackFx: (i, id) => {
        if (self.pending[i]) self.pending[i].fx = id
      },
    })
    this.sink = {
      id: 'preview',
      start: (song, _step, perfMs) => this.guard('start', () => this.onStart(song, perfMs)),
      stop: (perfMs) => this.guard('stop', () => this.onStop(perfMs)),
      step: (_step, perfMs, stepMs) => {
        if (stepMs > 0 && Math.abs(15000 / stepMs - this.bpm) > 0.01)
          this.guard('tempo', () => this.setTempo(15000 / stepMs))
        if (this.deferred.size) this.guard('automation', () => this.flushDeferred(perfMs))
      },
      note: (n, perfMs) => this.guard('note', () => this.onNote(n, perfMs)),
      cue: (a, perfMs) => this.guard('cue', () => this.onCue(a, perfMs)),
      automation: (i, target, v, perfMs) => this.guard('automation', () => this.onAutomation(i, target, v, perfMs)),
      tempo: (bpm) => this.guard('tempo', () => this.setTempo(bpm)),
    }
    // tape playback on the real device: the preview keeps running (scope, meters) but must not be heard
    useApp.subscribe((s, prev) => {
      if (
        s.routing.mode !== prev.routing.mode ||
        s.midi.status !== prev.midi.status ||
        s.midi.activeOutputId !== prev.midi.activeOutputId
      ) {
        this.syncOutput()
      }
    })
  }

  /** is the preview actually audible right now (enabled and not shadowing the device's own tape)? */
  get audible(): boolean {
    return this.enabled && !tapeOnDevice()
  }

  // ------------------------------------------------------------ public api

  ensure(): Promise<AudioContext> {
    try {
      if (!this.ctx || this.ctx.state === 'closed') this.build()
    } catch (err) {
      return Promise.reject(err)
    }
    const ctx = this.ctx!
    if (ctx.state === 'running' && fxReady(ctx)) return Promise.resolve(ctx)
    if (!this.resuming) {
      // resume() must be asked for inside the gesture (now), even when the worklets are still loading
      const resume =
        ctx.state === 'running'
          ? Promise.resolve(ctx)
          : ctx.resume().then(
              () => ctx,
              () => ctx,
            )
      // resume() can stay pending outside a user gesture: never hold the caller hostage
      const timeout = new Promise<AudioContext>((res) => setTimeout(() => res(ctx), 400))
      // give the effect worklets a moment so a song starts with its effects (they hot-swap in if later)
      const fx = Promise.race([loadFxWorklets(ctx), new Promise<void>((res) => setTimeout(res, FX_WAIT_MS))])
      this.resuming = Promise.all([Promise.race([resume, timeout]), fx])
        .then(() => ctx)
        .finally(() => {
          this.resuming = null
        })
    }
    return this.resuming
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    this.syncOutput()
  }

  private syncOutput(): void {
    if (this.ctx && this.master) this.master.setEnabled(this.audible, this.ctx.currentTime)
  }

  configureFromSong(song: Song): void {
    if (!song) return
    this.configuredFor = song
    if (Number.isFinite(song.bpm)) this.setTempo(song.bpm)
    // the song's own setup is the truth again (the device re-applies its preset on its next key)
    this.sounds.clearAll()
    this.drumKits.clearAll()
    if (!Array.isArray(song.tracks)) return
    song.tracks.forEach((tr, i) => {
      if (!tr || i > 3) return
      this.setTrack(i as Idx, {
        volume: tr.volume,
        pan: tr.pan,
        muted: tr.muted,
        engine: tr.engine,
        kind: tr.kind,
        encoders: tr.encoders,
        fx: tr.fx ?? 'none',
        fxParams: tr.fxParams,
      })
      if (this.ctx) this.tracks[i]?.setFilter(1, this.ctx.currentTime)
      else this.pending[i].filter = 1
    })
    // the song is the source of truth for every slot: its effects, params, nothing bypassed
    const m = song.masterFx
    this.fx.apply('master', m?.id ?? 'none', m?.params, this.now())
    for (const target of FX_TARGETS) this.fx.bypass(target, false, this.now())
  }

  setTrack(index: 0 | 1 | 2 | 3, p: TrackParams): void {
    const patch: Partial<TrackState> = {}
    if (Number.isFinite(p.volume)) patch.volume = clamp01(p.volume!)
    if (Number.isFinite(p.pan)) patch.pan = Math.max(-1, Math.min(1, p.pan!))
    if (typeof p.muted === 'boolean') patch.muted = p.muted
    if (typeof p.engine === 'string') patch.engine = p.engine
    if (p.kind) patch.kind = p.kind
    if (p.encoders) {
      const e: Partial<EncoderValues> = {}
      for (const k of ['blue', 'green', 'white', 'orange'] as EncoderColor[])
        if (Number.isFinite(p.encoders[k])) e[k] = clamp01(p.encoders[k])
      patch.encoders = { ...this.state(index).encoders, ...e }
    }
    const ch = this.tracks[index]
    if (ch && this.ctx) ch.apply(patch, this.ctx.currentTime)
    else if (this.pending[index]) Object.assign(this.pending[index], patch)
    if (p.fx) this.fx.apply(index, p.fx, p.fxParams, this.now())
    else if (p.fxParams) this.fx.params(index, p.fxParams, this.now())
  }

  audition(
    track: 0 | 1 | 2 | 3,
    kind: TrackKind,
    pitch: number,
    velocity = 100,
    drum?: DrumVoice,
    durationMs = 400,
  ): void {
    const go = () => {
      const ctx = this.ctx
      if (!ctx || ctx.state !== 'running') return
      if (!this.running && this.dirty) {
        this.dirty = false
        this.master?.relax(ctx.currentTime)
        for (const ch of this.tracks) {
          ch.setFilter(1, ctx.currentTime)
          ch.resetSweep(ctx.currentTime)
        }
      }
      this.play(track, kind, pitch, velocity, drum, durationMs / 1000, ctx.currentTime + 0.005, true)
    }
    if (this.ctx?.state === 'running') this.guard('audition', go)
    else
      this.ensure().then(
        () => this.guard('audition', go),
        () => undefined,
      )
  }

  prepareAudition(song: Song): void {
    // never while a song plays: that would rewrite its live mix. songs are immutable store objects, so the
    // reference check makes repeated clicks cheap and any edit (new reference) re-applies.
    if (this.running || !song || song === this.configuredFor) return
    this.guard('prepare', () => this.configureFromSong(song))
  }

  setMasterVolume(v: number): void {
    if (!Number.isFinite(v)) return
    this.masterVolume = Math.max(0, Math.min(1.5, v))
    if (this.ctx && this.master) this.master.setVolume(this.masterVolume, this.ctx.currentTime)
  }

  getLevels(): [number, number, number, number] {
    const t = this.tracks
    if (t.length < 4) return [0, 0, 0, 0]
    return [t[0].level(), t[1].level(), t[2].level(), t[3].level()]
  }

  readWaveform(out: Float32Array): void {
    if (this.master) this.master.analyser.getFloatTimeDomainData(out as Float32Array<ArrayBuffer>)
    else out.fill(0)
  }

  readSpectrum(out: Uint8Array): void {
    if (this.master) this.master.analyser.getByteFrequencyData(out as Uint8Array<ArrayBuffer>)
    else out.fill(0)
  }

  setTapeSpeed(rate: number, rampMs = 120): void {
    if (this.ctx && this.tape)
      this.guard('tape', () => this.tape!.setSpeed(rate, this.ctx!.currentTime, Math.max(0, rampMs) / 1000))
  }

  setFilter(trackIndex: number, value01: number, rampMs = 30): void {
    if (!Number.isFinite(value01)) return
    const ctx = this.ctx
    const dur = Math.max(0, rampMs) / 1000
    if (trackIndex < 0) {
      if (ctx && this.master) this.master.setFilter(value01, ctx.currentTime, dur)
      return
    }
    const ch = this.tracks[trackIndex]
    if (ch && ctx) ch.setFilter(value01, ctx.currentTime, dur)
    else if (this.pending[trackIndex]) this.pending[trackIndex].filter = clamp01(value01)
  }

  setSound(track: 0 | 1 | 2 | 3, spec: SoundSpec | null): void {
    this.guard('sound', () => this.sounds.set(track, spec, this.now()))
  }

  soundOf(track: 0 | 1 | 2 | 3): SoundSpec | null {
    return this.sounds.get(track)
  }

  setDrumKit(track: 0 | 1 | 2 | 3, spec: DrumKitSpec | null): void {
    this.guard('kit', () => this.drumKits.set(track, spec, this.ctx))
  }

  drumKitOf(track: 0 | 1 | 2 | 3): DrumKitSpec | null {
    return this.drumKits.get(track)
  }

  bend(track: 0 | 1 | 2 | 3, amount: number): void {
    this.guard('bend', () => {
      if (this.ctx) this.sounds.bendSource(this.ctx, track)
      this.sounds.bend(track, amount, this.now())
    })
  }

  // ------------------------------------------------------------ effects (FxHost, see fxapi.ts / fxbank.ts)

  fxState(target: FxTarget): FxSlotState {
    return this.fx.state(target)
  }

  fxSet(target: FxTarget, id: FxId, params?: FxParams): void {
    this.guard('fx', () => this.fx.apply(target, id, params, this.now()))
  }

  fxSetParams(target: FxTarget, params: FxParams, rampSec?: number): void {
    this.guard('fx', () => this.fx.params(target, params, this.now(), rampSec))
  }

  fxSetBypass(target: FxTarget, on: boolean): void {
    this.guard('fx', () => this.fx.bypass(target, on, this.now()))
  }

  fxProbe(target: FxTarget): FxProbe | null {
    return this.fx.probe(target)
  }

  fxLevel(target: FxTarget): number {
    return this.fx.level(target)
  }

  fxConnectExternal(node: AudioNode | null, track: 0 | 1 | 2 | 3): void {
    const ch = this.tracks[track]
    if (!ch || !this.ctx) {
      if (node) console.warn('[fx] connectExternalSource: call audio.ensure() first and build the source on audio.ctx')
      return
    }
    if (node && node.context !== this.ctx) {
      console.warn('[fx] connectExternalSource: the source belongs to another AudioContext')
      return
    }
    this.guard('external', () => ch.setExternal(node))
  }

  /** context time now (0 before the context exists) */
  private now(): number {
    return this.ctx?.currentTime ?? 0
  }

  // ------------------------------------------------------------ graph

  private build(): void {
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
    const Ctor = w.AudioContext ?? w.webkitAudioContext
    if (!Ctor) throw new Error('web audio is not supported in this browser')
    const ctx = new Ctor({ latencyHint: 'interactive' })
    // a closed context is being replaced: carry the effect slots over (ids, params, bypass)
    if (this.ctx) {
      this.fx.snapshot()
      this.tracks.forEach((ch, i) => (this.pending[i] = { ...ch.state, encoders: { ...ch.state.encoders } }))
    }
    const kit = new Kit(ctx)
    const master = new Master(ctx, this.fx.pending[4], this.bpm)
    const now = ctx.currentTime
    this.tracks = this.pending.map((s, i) => new TrackChannel(ctx, master.input, i, s, this.fx.pending[i], this.bpm))
    this.pool = new VoicePool(VOICE_LIMIT)
    this.held.clear()
    master.setVolume(this.masterVolume, now)
    master.setEnabled(this.audible, now)
    this.tape = new TapeTricks(kit, master)
    this.ctx = ctx
    this.kit = kit
    this.master = master
    this.setTempo(this.bpm)
    // effects that need worklets pass dry until their modules are in, then fade in
    void loadFxWorklets(ctx).then(() =>
      this.guard('fx', () => {
        if (this.ctx === ctx) this.fx.refresh(ctx.currentTime)
      }),
    )
  }

  private state(i: number): TrackState {
    return this.tracks[i]?.state ?? this.pending[i] ?? defaultTrackState(i)
  }

  /** perfMs → context time (never in the past). while the transport runs on the context clock this reverses
   *  exactly the mapping it used (audioClock), so sample-accurate schedule times survive the perfMs round trip;
   *  otherwise (stopped-state cues, the performance clock) it maps against the live clocks. */
  private at(perfMs: number): number {
    const ctx = this.ctx!
    const exact = this.running ? audioClock.toContext(perfMs) : null
    const t = exact ?? ctx.currentTime + (perfMs - performance.now()) / 1000
    return Number.isFinite(t) && t > ctx.currentTime ? t : ctx.currentTime
  }

  private setTempo(bpm: number): void {
    if (!Number.isFinite(bpm) || bpm <= 0) return
    this.bpm = Math.max(20, Math.min(400, bpm))
    const ctx = this.ctx
    if (!ctx) return
    for (const t of this.tracks) t.setTempo(this.bpm, ctx.currentTime)
    this.master?.setTempo(this.bpm, ctx.currentTime)
  }

  private get stepSec(): number {
    return 60 / this.bpm / 4
  }

  /** B16: `live` = a key / sequencer / audition note (the live sound): tape speed and tape tricks bend the tape's
   *  own notes only, never what is played live [M p.39] */
  private play(
    track: number,
    kind: TrackKind,
    pitch: number,
    velocity: number,
    drum: DrumVoice | undefined,
    dur: number,
    when: number,
    live = false,
  ): Voice | null {
    const kit = this.kit
    if (!kit) return null
    kit.untaped = live
    try {
      return this.playVoice(track, kind, pitch, velocity, drum, dur, when)
    } finally {
      kit.untaped = false
    }
  }

  private playVoice(
    track: number,
    kind: TrackKind,
    pitch: number,
    velocity: number,
    drum: DrumVoice | undefined,
    dur: number,
    when: number,
  ): Voice | null {
    const kit = this.kit
    const ch = this.tracks[track]
    // never queue voices on a suspended context (frozen clock: they would all fire at once on resume)
    if (!kit || !ch || kit.ctx.state !== 'running' || !Number.isFinite(pitch) || !Number.isFinite(when)) return null
    const s = ch.state
    const vel = Math.max(1, Math.min(127, Number.isFinite(velocity) ? velocity : 100))
    const d = Math.max(0.01, Math.min(60, Number.isFinite(dur) ? dur : 0.25))
    const k = kind ?? s.kind
    if (k === 'drums' || drum) {
      const kitSpec = this.drumKits.get(track)
      if (kitSpec) {
        const kv = this.drumKits.players[track].play(kit, ch.input, kitSpec, track, keyOfPitch(pitch), vel, when, d)
        if (kv) this.pool.add(kv, kit.ctx.currentTime)
        return kv
      }
      const dv = ch.drums.play(kit, ch.input, {
        track,
        engine: s.engine,
        voice: drum ?? drumForPitch(pitch),
        velocity: vel,
        when,
        dur: d,
        enc: s.encoders,
      })
      this.pool.add(dv, kit.ctx.currentTime)
      return dv
    }
    const sound = this.sounds.get(track)
    let glideFrom = 0
    let glideTc = 0
    if (sound) {
      const last = this.sounds.track(track)?.lastPitch
      glideTc = portamentoSec(sound.portamento)
      if (glideTc > 0 && last !== null && last !== undefined && last !== pitch) glideFrom = (last - pitch) * 100
    }
    const v = playSynth(kit, ch.input, {
      track,
      kind: k,
      engine: s.engine,
      pitch,
      velocity: vel,
      when,
      dur: d,
      enc: s.encoders,
      sound,
      bend: sound ? this.sounds.bendSource(kit.ctx, track) : null,
      glideFrom,
      glideTc,
    })
    this.pool.add(v, kit.ctx.currentTime)
    if (sound) this.sounds.noteVoice(track, v, pitch)
    return v
  }

  // ------------------------------------------------------------ sink

  private onStart(song: Song, perfMs: number): void {
    this.running = true
    this.dirty = true
    // macros without a script are built for routing.track; a director script focuses its first track at step 0
    this.selected = useApp.getState().routing.track
    this.view = null
    this.focus.clear()
    this.owned.clear()
    this.deferred.clear()
    this.configureFromSong(song)
    const ctx = this.ctx
    if (!ctx) return
    const t = Math.min(this.at(perfMs), ctx.currentTime + 0.01)
    this.master?.reset(t)
    this.tape?.reset(t)
  }

  private onStop(perfMs: number): void {
    this.running = false
    this.focus.clear()
    this.owned.clear()
    this.deferred.clear()
    // the show may have left mutes / fx / volumes behind: the next audition re-applies the song (lazily, so
    // reverb and delay tails ring out now)
    this.configuredFor = null
    const ctx = this.ctx
    if (!ctx) return
    const t = this.at(perfMs)
    this.pool.killAll(t)
    this.held.clear()
    this.tape?.reset(t + 0.05)
  }

  private onNote(n: ScheduledNote, perfMs: number): void {
    if (!this.ctx || this.focus.owns(n.track, perfMs) || noteGate?.(n.track)) return
    this.play(n.track, n.kind, n.pitch, n.velocity, n.drum, n.durationMs / 1000, this.at(perfMs))
  }

  private onCue(a: DeviceAction, perfMs: number): void {
    // T1–T4 presses ('track') only pick pages on the device: encoder twists stay on the focused sound
    if (a.type === 'screen') this.view = a.view
    if (a.type === 'mode') this.view = a.mode
    if (a.type === 'focus') {
      this.selected = a.track
      const r = useApp.getState().routing
      if (r.mode === 'focus' && r.follow) this.focus.add(a.track, perfMs, r.track)
    }
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master) return
    const t = this.at(perfMs)
    switch (a.type) {
      case 'encoder':
        this.encoderCue(a, t)
        break
      case 'volume':
        this.tracks[a.track]?.setVolume(a.value, t, 0.04)
        break
      case 'mute':
        this.tracks[a.track]?.setMuted(a.muted, t)
        break
      case 'pan':
        this.tracks[a.track]?.setPan(a.value, t, 0.04)
        break
      case 'fx':
        this.fx.apply(a.track, a.fx, undefined, t)
        break
      case 'masterFx':
        this.fx.apply('master', a.fx, undefined, t)
        break
      case 'engine':
        this.tracks[a.track]?.apply({ engine: a.engine }, t)
        break
      case 'master':
        master.setParam(a.param, a.value, t, 0.05)
        break
      case 'tape':
        this.tape?.perform(a.trick, a.amount, t, this.stepSec)
        break
      case 'noteOn':
        // the real device plays macro notes on the track it owns (midi sink): don't double them
        if (!this.focus.owns(a.track, perfMs)) this.cueNoteOn(a, t)
        break
      case 'noteOff':
        this.cueNoteOff(a.track, a.pitch, a.drum, t)
        break
      default:
        break
    }
  }

  /** encoder twist on the focused track (`selected`, set by 'focus' cues only); the page (named, or the one on
   *  screen) decides what the knob means. the param it moves is owned for the twist plus one step, so the
   *  song's automation does not cut the ramp short (chained twists stay owned). */
  private encoderCue(a: EncoderCue, t: number): void {
    if (!this.master) return
    const page = a.page ?? pageForView(this.view)
    // local device input names the sound it turns (the focused track); show cues follow the last focus cue
    const sel: Idx = a.track ?? this.selected
    const ch = this.tracks[sel]
    // the device's own knobs on its loaded sound: the sound already follows them (setSound)
    if (
      a.track !== undefined &&
      (page === 'engine' || page === 'envelope') &&
      this.sounds.get(sel) &&
      ch?.state.kind !== 'drums'
    )
      return
    const masterFx = this.master.fx.id !== 'none'
    const moved = applyEncoderCue(this.master, ch, a, page, t)
    if (moved !== null) this.fx.announce(moved, t)
    const key = cueParamKey(page, a.encoder, ch?.state, masterFx)
    if (!key) return
    const id = key.startsWith('m:') ? key : `${sel}:${key}`
    this.owned.set(id, t + cueDuration(a) + this.stepSec)
  }

  /** performance key presses (macros: stutters, rolls, crashes) are played by the preview */
  private cueNoteOn(a: NoteCue, t: number): void {
    const key = `${a.track}:${a.pitch}:${a.drum ?? ''}`
    this.held.get(key)?.release(t)
    this.held.delete(key)
    const kind = this.state(a.track).kind
    const sound = this.sounds.get(a.track)
    if (sound && sound.playMode !== 'poly' && kind !== 'drums' && !a.drum) return this.monoOn(a, kind, sound, t)
    // B17: keyboard detune (com → sys → keyboard) on the notes the device plays
    const pitch = kind !== 'drums' && !a.drum ? a.pitch + keyDetuneCents(a.pitch) / 100 : a.pitch
    const v = this.play(a.track, kind, pitch, a.velocity, a.drum, HELD_MAX_SEC, t, true)
    if (v && ((kind !== 'drums' && !a.drum) || isGated(v))) this.held.set(key, v)
  }

  /** mono / legato / unison keys (the play mode page): one voice per track; legato glides it, mono retriggers.
   *  letting go of the newest key returns to the one still held (last-note priority) */
  private monoOn(a: NoteCue, kind: TrackKind, sound: SoundSpec, t: number): void {
    const ts = this.sounds.track(a.track)
    if (!ts) return
    ts.stack = ts.stack.filter((p) => p !== a.pitch)
    ts.stack.push(a.pitch)
    const m = ts.mono
    const tuned = a.pitch + keyDetuneCents(a.pitch) / 100 // B17: keyboard detune
    if (sound.playMode === 'legato' && m && !m.voice.done) {
      m.voice.glideTo((tuned - m.base) * 100, t, Math.max(0.012, portamentoSec(sound.portamento)))
      m.pitch = a.pitch
      ts.lastPitch = a.pitch
      return
    }
    m?.voice.kill(t)
    const v = this.play(a.track, kind, tuned, a.velocity, undefined, HELD_MAX_SEC, t, true)
    ts.mono = v ? { voice: v, pitch: a.pitch, base: tuned } : null
  }

  private monoOff(track: number, pitch: number, t: number): boolean {
    const ts = this.sounds.track(track)
    const sound = this.sounds.get(track)
    if (!ts || !sound || sound.playMode === 'poly') return false
    const was = ts.stack.length
    ts.stack = ts.stack.filter((p) => p !== pitch)
    const m = ts.mono
    if (!m) return was > 0
    if (m.pitch !== pitch) return true
    const prev = ts.stack[ts.stack.length - 1]
    if (prev === undefined) {
      m.voice.release(t)
      ts.mono = null
      return true
    }
    if (sound.playMode === 'legato') {
      m.voice.glideTo((prev - m.base) * 100, t, Math.max(0.012, portamentoSec(sound.portamento)))
      m.pitch = prev
      return true
    }
    m.voice.kill(t)
    const kind = this.state(track).kind
    const v = this.play(track, kind, prev, 96, undefined, HELD_MAX_SEC, t, true)
    ts.mono = v ? { voice: v, pitch: prev, base: prev } : null
    return true
  }

  private cueNoteOff(track: number, pitch: number, drum: DrumVoice | undefined, t: number): void {
    if (!drum && this.monoOff(track, pitch, t)) return
    const key = `${track}:${pitch}:${drum ?? ''}`
    this.held.get(key)?.release(t)
    this.held.delete(key)
  }

  private onAutomation(i: number, target: AutomationTarget, v: number, perfMs: number): void {
    const master = this.master
    if (!this.ctx || !master || !Number.isFinite(v)) return
    const ch = i >= 0 ? this.tracks[i] : undefined
    if (i >= 0 && !ch) return
    const t = this.at(perfMs)
    const id = this.automationId(i, target)
    if (id) {
      const until = this.owned.get(id)
      if (until !== undefined && until > t) {
        // a twist is still moving this param: keep the latest value for when it hands back
        this.deferred.set(id, { i, target, v })
        return
      }
      this.owned.delete(id)
      this.deferred.delete(id)
    }
    applyAutomation(master, this.tape, ch, target, v, t, this.stepSec)
  }

  private automationId(i: number, target: AutomationTarget): string | null {
    const key = automationParamKey(i, target)
    if (!key) return null
    return key.startsWith('m:') ? key : `${i}:${key}`
  }

  /** held-back automation whose twist has handed back by the next step: apply its latest value then (the
   *  scheduler dedupes lane values, so a flat lane would never re-send it) */
  private flushDeferred(perfMs: number): void {
    const master = this.master
    if (!this.ctx || !master) return
    const ts = this.at(perfMs)
    for (const [id, d] of [...this.deferred]) {
      const until = this.owned.get(id) ?? 0
      if (until > ts + this.stepSec) continue
      this.deferred.delete(id)
      this.owned.delete(id)
      const ch = d.i >= 0 ? this.tracks[d.i] : undefined
      if (d.i >= 0 && !ch) continue
      applyAutomation(master, this.tape, ch, d.target, d.v, Math.max(until, ts), this.stepSec)
    }
  }

  /** isolate failures: a bad param value must never break the transport */
  private guard(label: string, fn: () => void): void {
    try {
      fn()
    } catch (err) {
      if (this.warned.has(label)) return
      this.warned.add(label)
      console.error(`[audio] ${label} failed`, err)
    }
  }
}

/** the device's tape (src/device/tape): a gate that keeps the tape's notes off a track while its sound is being
 *  recorded, and the nodes it records from / plays recorded audio into */
let noteGate: ((track: number) => boolean) | null = null

const engine = new PreviewEngine()

export interface TapePort {
  ctx: AudioContext
  /** track i's sound after tone + effect, before the fader */
  post(track: number): AudioNode | null
  /** where track i's recorded tape audio plays in (before the fader, mute, pan) */
  tapeIn(track: number): AudioNode | null
}

/** null until the context exists */
export function tapePort(): TapePort | null {
  const ctx = engine.ctx
  if (!ctx || ctx.state === 'closed') return null
  const tracks = (engine as unknown as { tracks: { post: AudioNode; tapeIn: AudioNode }[] }).tracks
  return { ctx, post: (i) => tracks[i]?.post ?? null, tapeIn: (i) => tracks[i]?.tapeIn ?? null }
}

/** what the device's mixer pages (B8) and lfos (B9) reach inside the preview: the master (eq shape, out stage,
 *  metronome clicks, po sync pulses), each track's lfo volume stage + pan param, and the pitch-bend source the
 *  device's sounds detune by (an lfo adds into its offset). null until the context exists */
export interface ModPort {
  ctx: AudioContext
  master: Master
  /** track i's lfo gain (1 = untouched) */
  trackGain(track: number): GainNode | null
  /** track i's pan param (an offset source may be connected into it) */
  trackPan(track: number): AudioParam | null
  /** track i's bend offset (cents): the device sound's voices detune by it */
  pitch(track: number): AudioParam | null
}

export function modPort(): ModPort | null {
  const ctx = engine.ctx
  if (!ctx || ctx.state === 'closed') return null
  const e = engine as unknown as { master: Master | null; tracks: TrackChannel[]; sounds: SoundBank }
  if (!e.master) return null
  return {
    ctx,
    master: e.master,
    trackGain: (i) => e.tracks[i]?.lfo ?? null,
    trackPan: (i) => e.tracks[i]?.panParam ?? null,
    pitch: (i) => e.sounds.bendSource(ctx, i)?.offset ?? null,
  }
}

/** true = the transport's notes for that track are not played (null: all play) */
export function setTapeNoteGate(f: ((track: number) => boolean) | null): void {
  noteGate = f
}

/** the one ctx ↔ perfMs mapping, shared by the transport (toPerf, when it schedules) and the preview
 *  (toContext, when it plays), so a context time survives the round trip exactly */
export const audioClock = new TimeBase(() => engine.ctx)

export const audio: AudioEngine = engine

/** the effect slots of the preview (fxapi.ts is the public api over this) */
export const fxHost: FxHost = engine

/** true when the preview is heard (enabled and not muted under the device's tape playback).
 *  the transport uses it to pick which output latency to align bus events with. */
export function isPreviewAudible(): boolean {
  return engine.audible
}
