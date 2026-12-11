// one preview mixer channel per tape track:
//   voices → input → tone (lowpass) ─┬→ dry (1 − fx amount) ─────────────────────┐
//                                    └→ send (fx amount) → fx slot (FxSlot) ─────┴→ fader → mute → lfo → panner → master
//   (lfo: the device's lfo volume / pan modulation, parity B9; unity unless an lfo moves it)
//   external source (fxapi.connectExternalSource) → fx slot input (full amount)      lfo → analyser (meter)
// the fx slot runs one of the field's effects (src/fx): built only when the effect changes, crossfaded on swaps,
// with the effect's own four params (fx page: blue 0 · ochre 1 · gray 2 · orange 3), see fxslot.ts.
// encoder semantics on the preview (other modules rely on this):
//   blue   = tone: lowpass cutoff (kind-aware range, 0.5 sounds "normal" for every kind)
//   green  = character: tone resonance, engine character for new notes
//   white  = fx amount (gray encoder): how much of the track goes through its effect (0 = dry, 1 = the effect
//            exactly as the field plays it; 'none' stays unity at any value)
//   orange = envelope decay + release for new notes (drums: decay)
// performance twists on the 'engine' page follow each engine's own filter knob (mapping.ts engineFilterEncoder):
// on dimension / phase / voltage (gray) and drwave (ochre) that knob moves the tone as a sweep offset around the
// song's home value (setToneKnob), so it composes with the blue lane instead of touching the fx amount / resonance.
import type { EncoderColor, EncoderValues, FxId, FxParams, TrackKind } from '../core/types'
import { clamp01, hold, move } from './dsp'
import { DrumKit } from './drums'
import type { FxSlotState } from './fxhub'
import { FxSlot } from './fxslot'

export interface TrackState {
  volume: number
  pan: number
  muted: boolean
  engine: string | undefined
  kind: TrackKind
  encoders: EncoderValues
  fx: FxId
  /** extra lowpass from 'filter' automation / setFilter, 0..1: pulls the tone cutoff down by up to
   *  FILTER_OCTAVES octaves below the blue-encoder value (1 = open) */
  filter: number
}

const KINDS: TrackKind[] = ['drums', 'bass', 'chords', 'lead']

export function defaultTrackState(i: number): TrackState {
  return {
    volume: 0.8,
    pan: 0,
    muted: false,
    engine: undefined,
    kind: KINDS[i] ?? 'lead',
    encoders: { blue: 0.5, green: 0.5, white: 0.3, orange: 0.5 },
    fx: 'none',
    filter: 1,
  }
}

/** cutoff range per kind: [min, value at blue 0.5, max, max resonance] */
const TONE: Record<TrackKind, [number, number, number, number]> = {
  drums: [300, 12000, 20000, 2],
  bass: [90, 1400, 12000, 8],
  chords: [200, 5000, 20000, 9],
  pad: [150, 3500, 20000, 9],
  lead: [250, 7000, 20000, 10],
  arp: [250, 6000, 20000, 10],
}

/** octaves the 'filter' lane (0..1) can pull the tone cutoff below the blue-encoder value */
const FILTER_OCTAVES = 4

export function toneHz(kind: TrackKind, blue: number, filter: number): number {
  const [min, mid, max] = TONE[kind] ?? TONE.lead
  // curve exponent so that blue 0.5 lands on `mid`
  const gamma = Math.log(Math.log(mid / min) / Math.log(max / min)) / Math.log(0.5)
  const f = min * Math.pow(max / min, Math.pow(clamp01(blue), gamma))
  return Math.max(30, Math.min(20000, f * Math.pow(2, -(1 - clamp01(filter)) * FILTER_OCTAVES)))
}

function toneQ(kind: TrackKind, green: number): number {
  const qmax = (TONE[kind] ?? TONE.lead)[3]
  return 0.707 + Math.pow(clamp01(green), 2) * (qmax - 0.707)
}

/** fader law: 0.8 ≈ unity */
const faderGain = (v: number) => 1.25 * Math.pow(clamp01(v), 2)

/** what apply() takes: part of a track state, plus the effect's params */
export type TrackPatch = Partial<TrackState> & { fxParams?: FxParams }

export class TrackChannel {
  readonly index: number
  readonly input: GainNode
  readonly drums = new DrumKit()
  /** the track's effect slot (patch fx) */
  readonly fx: FxSlot
  /** the sound after its tone and effect, before the fader: what the device's tape records (device/tape) */
  readonly post: GainNode
  /** recorded tape audio of this track joins here, after the sound's effect (it was recorded with it) */
  readonly tapeIn: GainNode
  state: TrackState
  /** the song's own encoder values (performance twists are read relative to these) */
  home: EncoderValues
  private readonly ctx: BaseAudioContext
  private readonly tone: BiquadFilterNode
  private readonly dry: GainNode
  private readonly send: GainNode
  private readonly fader: GainNode
  private readonly mute: GainNode
  private readonly panner: StereoPannerNode
  /** the lfo's volume stage (B9), 1 = untouched */
  readonly lfo: GainNode
  private readonly analyser: AnalyserNode
  private readonly buf: Float32Array<ArrayBuffer>
  private external: AudioNode | null = null
  private meter = 0
  /** tone offset in blue-knob units from a filter-knob twist on another encoder (0 = none) */
  private sweep = 0

  constructor(ctx: BaseAudioContext, dest: AudioNode, index: number, state: TrackState, fx: FxSlotState, bpm: number) {
    this.ctx = ctx
    this.index = index
    this.state = { ...state, encoders: { ...state.encoders }, fx: fx.id }
    this.home = { ...this.state.encoders }
    this.input = ctx.createGain()
    this.tone = ctx.createBiquadFilter()
    this.tone.type = 'lowpass'
    this.dry = ctx.createGain()
    this.send = ctx.createGain()
    this.fader = ctx.createGain()
    this.mute = ctx.createGain()
    this.panner = ctx.createStereoPanner()
    this.lfo = ctx.createGain()
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 256
    this.analyser.smoothingTimeConstant = 0
    this.buf = new Float32Array(this.analyser.fftSize)
    this.fx = new FxSlot(ctx, false, fx, bpm)
    this.state.fx = this.fx.id
    this.post = ctx.createGain()
    this.tapeIn = ctx.createGain()
    this.input
      .connect(this.tone)
      .connect(this.dry)
      .connect(this.post)
      .connect(this.fader)
      .connect(this.mute)
      .connect(this.lfo)
      .connect(this.panner)
      .connect(dest)
    this.tone.connect(this.send).connect(this.fx.input)
    this.fx.output.connect(this.post)
    this.tapeIn.connect(this.fader)
    this.lfo.connect(this.analyser)
    // initial values, no ramps
    const s = this.state
    const a = clamp01(s.encoders.white)
    this.tone.frequency.value = this.hz()
    this.tone.Q.value = toneQ(s.kind, s.encoders.green)
    this.dry.gain.value = 1 - a
    this.send.gain.value = a
    this.fader.gain.value = faderGain(s.volume)
    this.mute.gain.value = s.muted ? 0 : 1
    this.panner.pan.value = Math.max(-1, Math.min(1, s.pan || 0))
  }

  /** apply (part of) a track state; `t` = when, ramps are short and click-free */
  apply(p: TrackPatch, t: number): void {
    const s = this.state
    if (p.kind && p.kind !== s.kind) s.kind = p.kind
    if (p.engine !== undefined) s.engine = p.engine
    if (p.volume !== undefined) this.setVolume(p.volume, t)
    if (p.pan !== undefined) this.setPan(p.pan, t)
    if (p.muted !== undefined) this.setMuted(p.muted, t)
    if (p.encoders) {
      // a new song setup: drop any sweep offset before the blue knob re-tunes the tone
      this.sweep = 0
      for (const k of Object.keys(p.encoders) as EncoderColor[]) this.setEncoder(k, p.encoders[k], t)
      this.home = { ...s.encoders }
    }
    if (p.fx !== undefined) this.setFx(p.fx, t, p.fxParams)
    else if (p.fxParams) this.fx.setParams(p.fxParams, t)
    if (p.kind) this.retone(t)
  }

  setEncoder(enc: EncoderColor, v: number, t: number, dur = 0): void {
    if (!Number.isFinite(v)) return
    const s = this.state
    s.encoders = { ...s.encoders, [enc]: clamp01(v) }
    if (enc === 'blue') move(this.tone.frequency, this.hz(), t, dur, true)
    else if (enc === 'green') move(this.tone.Q, toneQ(s.kind, s.encoders.green), t, dur)
    else if (enc === 'white') this.applyMix(t, dur)
    // orange: read by new voices at note-on
  }

  /** an engine's filter knob that is not blue (gray / ochre): move the tone by the knob's distance from its
   *  `home` value. kept apart from the blue value so the blue lane and the twist add up. */
  setToneKnob(v: number, home: number, t: number, dur = 0): void {
    if (!Number.isFinite(v) || !Number.isFinite(home)) return
    this.sweep = Math.max(-1, Math.min(1, v - home))
    move(this.tone.frequency, this.hz(), t, dur, true)
  }

  /** drop a leftover sweep offset (auditions after a show) */
  resetSweep(t: number): void {
    if (this.sweep === 0) return
    this.sweep = 0
    move(this.tone.frequency, this.hz(), t, 0, true)
  }

  /** swap the effect (params: given, else the slot's memory for it, else its defaults). true when changed */
  setFx(id: FxId, t: number, params?: FxParams): boolean {
    const changed = this.fx.setFx(id, params, t)
    this.state.fx = this.fx.id
    return changed
  }

  /** fx page twist: one of the effect's own params (blue 0 · ochre 1 · gray 2 · orange 3), ramped over dur */
  setFxParam(index: number, v: number, t: number, dur = 0): boolean {
    return this.fx.setParam(index, v, t, dur)
  }

  /** feed an external source (mic, file, bench) straight into the effect, at full amount. null disconnects */
  setExternal(node: AudioNode | null): void {
    if (this.external === node) return
    if (this.external) {
      try {
        this.external.disconnect(this.fx.input)
      } catch {
        /* already gone */
      }
    }
    this.external = node
    node?.connect(this.fx.input)
  }

  setVolume(v: number, t: number, dur = 0): void {
    if (!Number.isFinite(v)) return
    this.state.volume = clamp01(v)
    move(this.fader.gain, faderGain(this.state.volume), t, dur)
  }

  /** the panner's pan param (an lfo adds an offset source into it, B9) */
  get panParam(): AudioParam {
    return this.panner.pan
  }

  setPan(v: number, t: number, dur = 0): void {
    if (!Number.isFinite(v)) return
    this.state.pan = Math.max(-1, Math.min(1, v))
    move(this.panner.pan, this.state.pan, t, dur)
  }

  setMuted(m: boolean, t: number): void {
    this.state.muted = m
    hold(this.mute.gain, t)
    this.mute.gain.setTargetAtTime(m ? 0 : 1, t, 0.012)
  }

  setFilter(v: number, t: number, dur = 0): void {
    if (!Number.isFinite(v)) return
    this.state.filter = clamp01(v)
    move(this.tone.frequency, this.hz(), t, dur, true)
  }

  setTempo(bpm: number, t: number): void {
    this.fx.setTempo(bpm, t)
  }

  /** current meter value 0..1 (rms in dB, fast attack / slow release) */
  level(): number {
    this.analyser.getFloatTimeDomainData(this.buf)
    let sum = 0
    for (let i = 0; i < this.buf.length; i++) sum += this.buf[i] * this.buf[i]
    const rms = Math.sqrt(sum / this.buf.length)
    const db = rms > 1e-5 ? 20 * Math.log10(rms) : -100
    const v = clamp01((db + 48) / 48)
    this.meter = v > this.meter ? this.meter + (v - this.meter) * 0.6 : this.meter * 0.86 + v * 0.14
    if (this.meter < 0.002) this.meter = 0
    return this.meter
  }

  /** tone cutoff: blue knob + sweep offset, pulled down by the filter lane */
  private hz(): number {
    const s = this.state
    return toneHz(s.kind, clamp01(s.encoders.blue + this.sweep), s.filter)
  }

  private retone(t: number): void {
    const s = this.state
    move(this.tone.frequency, this.hz(), t, 0, true)
    move(this.tone.Q, toneQ(s.kind, s.encoders.green), t)
  }

  /** fx amount (white): the share of the track sent through its effect, the rest bypasses it. linear, so the
   *  passthrough ('none') stays exactly unity at any amount */
  private applyMix(t: number, dur: number): void {
    const a = clamp01(this.state.encoders.white)
    move(this.dry.gain, 1 - a, t, dur)
    move(this.send.gain, a, t, dur)
  }
}
