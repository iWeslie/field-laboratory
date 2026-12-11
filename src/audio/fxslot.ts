// one effect slot: a track's patch fx (T3 in synth / drum mode) or the master fx (mixer → T3).
//   input ─┬→ instance (FxInstance, safety-wrapped, src/fx/runtime) → gain ─┬→ output
//          ├→ direct (passthrough: 'none', bypass, worklets still loading) ─┘
//          └→ tap (analyser: the level entering the effect, for the screens)
// a new effect fades in while the old one fades out (XF) and the old one is disposed after, so swaps never
// click. params ramp per encoder: overlapping twists of different lengths are fed to the effect's set() as
// piecewise-linear segments (set() at `at` must cancel what it scheduled after `at`).
import type { FxId, FxParams } from '../core/types'
import { getFxDef, resolveFxParams } from '../fx/registry'
import { createFxInstance, fxBuildable } from '../fx/runtime'
import type { FxInstance, FxProbe } from '../fx/types'
import { clamp01, hold } from './dsp'
import type { FxSlotState } from './fxhub'

/** crossfade on swaps / bypass, seconds */
const XF = 0.04
/** default param smoothing (a twist without a duration), seconds */
const SMOOTH = 0.03

interface Live {
  id: FxId
  inst: FxInstance
  gain: GainNode
}

/** one param's linear move from v0 at t0 to v1 at t1 (context time) */
interface Ramp {
  v0: number
  t0: number
  v1: number
  t1: number
}

function fade(p: AudioParam, v: number, t: number, dur: number): void {
  hold(p, t)
  p.linearRampToValueAtTime(v, t + Math.max(0.005, dur))
}

function unlink(from: AudioNode, to: AudioNode): void {
  try {
    from.disconnect(to)
  } catch {
    /* already gone */
  }
}

export class FxSlot {
  readonly input: GainNode
  readonly output: GainNode
  private readonly direct: GainNode
  private readonly tap: AnalyserNode
  private readonly buf: Float32Array<ArrayBuffer>
  private live: Live | null = null
  private fxId: FxId = 'none'
  private ramps: Ramp[]
  private bypassed: boolean
  private bpm: number
  private meter = 0
  private meterAt = 0
  /** last params per effect, so a show swapping back finds its knobs where they were */
  private memory = new Map<FxId, FxParams>()

  constructor(
    private readonly ctx: BaseAudioContext,
    readonly master: boolean,
    init: FxSlotState,
    bpm: number,
  ) {
    this.input = ctx.createGain()
    this.output = ctx.createGain()
    this.direct = ctx.createGain()
    this.tap = ctx.createAnalyser()
    this.tap.fftSize = 1024
    this.tap.smoothingTimeConstant = 0
    this.buf = new Float32Array(this.tap.fftSize)
    this.input.connect(this.direct).connect(this.output)
    this.input.connect(this.tap)
    this.bpm = bpm
    this.fxId = getFxDef(init.id) ? init.id : 'none'
    this.bypassed = !!init.bypass
    const p = resolveFxParams(this.fxId, init.params)
    this.ramps = p.map((v) => ({ v0: v, t0: 0, v1: v, t1: 0 }))
    this.build(ctx.currentTime, false)
  }

  get id(): FxId {
    return this.fxId
  }

  get bypass(): boolean {
    return this.bypassed
  }

  /** live state: params as heard right now (mid-ramp values) */
  state(): FxSlotState {
    return { id: this.fxId, params: this.valuesAt(this.ctx.currentTime), bypass: this.bypassed }
  }

  /** where the slot is heading: params at the end of their ramps */
  target(): FxSlotState {
    return { id: this.fxId, params: this.targets(), bypass: this.bypassed }
  }

  /** swap the effect at `t`. params: given, else the ones it had last time in this slot, else its defaults.
   *  same effect = just the params. returns true when anything changed. */
  setFx(id: FxId, params: FxParams | undefined, t: number): boolean {
    const next: FxId = getFxDef(id) ? id : 'none'
    if (next === this.fxId) return params ? this.setParams(params, t) : false
    if (this.fxId !== 'none') this.memory.set(this.fxId, this.targets())
    const p = resolveFxParams(next, params ?? this.memory.get(next))
    this.fxId = next
    this.ramps = p.map((v) => ({ v0: v, t0: t, v1: v, t1: t }))
    this.build(t, true)
    return true
  }

  /** all four params, ramped over rampSec (default ~0.03) */
  setParams(params: FxParams, t: number, rampSec = SMOOTH): boolean {
    const q = resolveFxParams(this.fxId, params)
    let changed = false
    for (let i = 0; i < 4; i++) changed = this.retarget(i, q[i], t, rampSec) || changed
    if (changed) this.push(t)
    return changed
  }

  /** one param (encoder index: blue 0 · ochre 1 · gray 2 · orange 3) */
  setParam(index: number, v: number, t: number, rampSec = SMOOTH): boolean {
    if (!(index >= 0 && index < 4) || !Number.isFinite(v)) return false
    const changed = this.retarget(index | 0, clamp01(v), t, rampSec)
    if (changed) this.push(t)
    return changed
  }

  setBypass(on: boolean, t: number): boolean {
    if (on === this.bypassed) return false
    this.bypassed = on
    this.mix(t, XF)
    return true
  }

  setTempo(bpm: number, t: number): void {
    if (!Number.isFinite(bpm) || bpm <= 0) return
    this.bpm = bpm
    this.live?.inst.setTempo?.(bpm, t)
  }

  /** build the wanted effect if it was waiting for its worklets */
  refresh(t: number): void {
    if (!this.live && this.fxId !== 'none' && fxBuildable(this.ctx, this.fxId)) this.build(t, true)
  }

  /** the running instance's live data for the screens (null when nothing runs) */
  probe(): FxProbe | null {
    return this.live?.inst.probe?.() ?? null
  }

  /** smoothed 0..1 level entering the slot (rms in db over -48..0, fast attack / slow release) */
  level(): number {
    this.tap.getFloatTimeDomainData(this.buf)
    let sum = 0
    for (let i = 0; i < this.buf.length; i++) sum += this.buf[i] * this.buf[i]
    const rms = Math.sqrt(sum / this.buf.length)
    const db = rms > 1e-5 ? 20 * Math.log10(rms) : -100
    const v = clamp01((db + 48) / 48)
    const now = performance.now()
    const dt = Math.min(0.5, Math.max(0, (now - this.meterAt) / 1000))
    this.meterAt = now
    const tc = v > this.meter ? 0.02 : 0.3
    this.meter += (v - this.meter) * (1 - Math.exp(-dt / tc))
    if (!Number.isFinite(this.meter) || this.meter < 0.002) this.meter = 0
    return this.meter
  }

  dispose(): void {
    if (this.live) this.retire(this.live, this.ctx.currentTime)
    this.live = null
    for (const n of [this.input, this.direct, this.tap, this.output]) {
      try {
        n.disconnect()
      } catch {
        /* gone */
      }
    }
  }

  // ------------------------------------------------------------ internals

  private build(t: number, crossfade: boolean): void {
    const old = this.live
    this.live = null
    if (this.fxId !== 'none' && fxBuildable(this.ctx, this.fxId)) {
      const inst = createFxInstance(this.ctx, this.fxId, this.valuesAt(t), { bpm: this.bpm, master: this.master })
      const gain = this.ctx.createGain()
      gain.gain.value = 0
      this.input.connect(inst.input)
      inst.output.connect(gain).connect(this.output)
      this.live = { id: this.fxId, inst, gain }
      this.push(t)
    }
    if (crossfade) this.mix(t, XF)
    else {
      const on = !!this.live && !this.bypassed
      this.direct.gain.value = on ? 0 : 1
      if (this.live) this.live.gain.gain.value = on ? 1 : 0
    }
    if (old) this.retire(old, t)
  }

  private mix(t: number, dur: number): void {
    const on = !!this.live && !this.bypassed
    fade(this.direct.gain, on ? 0 : 1, t, dur)
    if (this.live) fade(this.live.gain.gain, on ? 1 : 0, t, dur)
  }

  /** fade an instance out at `t`, tear it down once silent */
  private retire(old: Live, t: number): void {
    fade(old.gain.gain, 0, t, XF)
    const ms = Math.max(0, (t - this.ctx.currentTime) * 1000) + XF * 1000 + 80
    setTimeout(() => {
      unlink(this.input, old.inst.input)
      old.inst.dispose()
      try {
        old.gain.disconnect()
      } catch {
        /* gone */
      }
    }, ms)
  }

  private valueAt(i: number, t: number): number {
    const r = this.ramps[i]
    if (t <= r.t0) return r.v0
    if (t >= r.t1) return r.v1
    return r.v0 + ((r.v1 - r.v0) * (t - r.t0)) / (r.t1 - r.t0)
  }

  private valuesAt(t: number): FxParams {
    return [this.valueAt(0, t), this.valueAt(1, t), this.valueAt(2, t), this.valueAt(3, t)]
  }

  private targets(): FxParams {
    return [this.ramps[0].v1, this.ramps[1].v1, this.ramps[2].v1, this.ramps[3].v1]
  }

  private retarget(i: number, v: number, t: number, rampSec: number): boolean {
    const r = this.ramps[i]
    // same target: an ongoing ramp keeps its own length
    if (v === r.v1) return false
    const dur = Math.max(SMOOTH, Number.isFinite(rampSec) ? Math.min(60, rampSec) : SMOOTH)
    this.ramps[i] = { v0: this.valueAt(i, t), t0: t, v1: v, t1: t + dur }
    return true
  }

  /** drive the instance through every ramp from `at`: one set() per breakpoint, linear in between */
  private push(at: number): void {
    const inst = this.live?.inst
    if (!inst) return
    const pts: number[] = []
    for (const r of this.ramps) {
      if (r.t0 > at) pts.push(r.t0)
      if (r.t1 > at) pts.push(r.t1)
    }
    pts.sort((a, b) => a - b)
    // merge breakpoints closer than 2 ms (keep the later one)
    const times: number[] = []
    for (const tt of pts) {
      if (times.length && tt - times[times.length - 1] < 0.002) times[times.length - 1] = tt
      else times.push(tt)
    }
    let prev = at
    for (const tt of times) {
      inst.set(this.valuesAt(tt), prev, Math.max(0.001, tt - prev))
      prev = tt
    }
  }
}
