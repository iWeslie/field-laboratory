// master bus of the preview (field sound path: Σ → eq-bus → fx-bus → master):
//   input → eq (3-band isolator) → master fx slot (mixer → T3, fxslot.ts) → dj lp/hp (fx1) → lowpass
//   (setFilter -1) → trick hp/lp → pre
//   pre → loopDry → gate ──────────────┐
//   pre → loopIn → loop delay ⟲ → loopOut ┤→ drive → tape saturation → trim → wow/flutter → glue comp
//   pre → echo send → echo delay ⟲ ─────┘     → [out drive] → volume → out l / r (po sync split) → automation
//   → analyser → enable → destination; the metronome clicks join at `click` (after the analyser, not recorded)
// the device's mixer pages (parity B8) shape it: setEqShape (eq amount, band and eq toggles), setOut (master out
// left / right, drive into the glue compressor, its release), setPoSync (left = sync pulses, right = mono mix).
// master params (cue {type:'master'}, encoder page 'masterFx' while no master effect runs / 'eq'). resting values
// match the performance director's MASTER_BASE (perform/stage.ts), so a restore after a show leaves the preview
// neutral:
//   fx1 = filter / riser: 0.25 open · above = resonant highpass climbing (builds, risers) · below = lowpass
//   fx2 = tape drive (0.5 = gentle) · fx3 = echo send (silent up to 0.5, then rising) · fx4 = echo feedback
//   eqLow / eqMid / eqHigh: the field's T2 eq (research-fx-b §6.1) as a dj isolator: linkwitz-riley lr4
//   crossovers at 400 hz and 3 khz (bands sum flat), 0.5 = 0 db, 1 = +12 db, below 0.5 the band fades to a
//   full kill at 0.
import type { MasterParam } from '../core/types'
import { clamp01, hold, move } from './dsp'
import type { FxSlotState } from './fxhub'
import { FxSlot } from './fxslot'

export const MASTER_DEFAULTS: Record<MasterParam, number> = {
  fx1: 0.25,
  fx2: 0.5,
  fx3: 0.5,
  fx4: 0.5,
  eqLow: 0.5,
  eqMid: 0.5,
  eqHigh: 0.5,
}

/** fx1 rest point: the filter is wide open here */
const FX1_OPEN = 0.25

/** fx1 -> [lowpass hz, highpass hz, resonance] */
export function riser(x: number): [number, number, number] {
  if (x <= FX1_OPEN) {
    const k = (FX1_OPEN - x) / FX1_OPEN
    return [20000 * Math.pow(250 / 20000, k), 10, 0.707 + k * 2.5]
  }
  const k = (x - FX1_OPEN) / (1 - FX1_OPEN)
  return [20000, 10 * Math.pow(3000 / 10, Math.pow(k, 1.3)), 0.707 + k * 3]
}

/** fx2 -> drive into the tape curve (trim keeps loudness level) */
export const tapeDrive = (x: number) => 0.6 + 2.4 * x * x

/** fx3 -> echo send: nothing up to 0.5 so the resting value is dry */
export const echoSend = (x: number) => (x <= 0.5 ? 0 : 0.75 * Math.pow((x - 0.5) / 0.5, 1.2))

/** tanh soft clip with unity small-signal gain (gentle tape) */
function tapeCurve(): Float32Array<ArrayBuffer> {
  const n = 2048
  const c = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1
    c[i] = Math.tanh(1.5 * x) / 1.5
  }
  return c
}

/** eq band gain (linear) for a knob value: +24 db per unit above 0.5 (max +12 db), (v / 0.5)² below */
export const eqGain = (v: number) => {
  const x = clamp01(v)
  return x >= 0.5 ? Math.pow(10, (24 * (x - 0.5)) / 20) : Math.pow(x / 0.5, 2)
}

/** isolator crossovers, hz */
const EQ_LOW_X = 400
const EQ_HIGH_X = 3000
/** butterworth q: web audio reads lowpass / highpass q in db (-3.01 db = 1/√2), allpass q linearly */
const BW_Q_DB = 20 * Math.log10(Math.SQRT1_2)
const BW_Q = Math.SQRT1_2

/** the eq page's amount and toggles (B8): a band value v is heard as 0.5 + (v − 0.5) · scale, a band switched off
 *  (or the whole eq off) is heard flat. amount 0.82 (the device's resting knob) = scale 1 */
export interface EqShape {
  amount: number
  on: boolean
  bands: [boolean, boolean, boolean]
}

export const EQ_AMOUNT_REST = 0.82

export function eqEffective(v: number, band: number, shape: EqShape): number {
  if (!shape.on || !shape.bands[band]) return 0.5
  const scale = Math.max(0, Math.min(1.25, clamp01(shape.amount) / EQ_AMOUNT_REST))
  return clamp01(0.5 + (clamp01(v) - 0.5) * scale)
}

/** master out (mixer T4, B8): left / right levels 0..1 (0.8 = unity), drive 0..1 (0.28 = the resting glue),
 *  release 0..1 (0.24 = 0.25 s) */
export interface OutShape {
  left: number
  right: number
  drive: number
  release: number
}

export const OUT_REST: OutShape = { left: 0.8, right: 0.8, drive: 0.28, release: 0.24 }
export const outGain = (v: number): number => Math.pow(clamp01(v) / 0.8, 2)
/** drive: db into the compressor (0 at rest), the makeup after it */
export const driveDb = (d: number): number => (clamp01(d) - OUT_REST.drive) * 24
export const releaseSec = (r: number): number =>
  Math.max(0.01, Math.min(1, 0.25 * Math.pow(20, clamp01(r) - OUT_REST.release)))

/** a tape style's colour (B12): wow / flutter depth multipliers, saturation drive into the tape curve, top end (hz) */
export interface TapeStyleShape {
  wow: number
  flutter: number
  sat: number
  top: number
}
export const STYLE_REST: TapeStyleShape = { wow: 1, flutter: 1, sat: 1, top: 24000 }

export interface CompressorShape {
  /** dB */
  threshold: number
  ratio: number
  /** seconds */
  attack: number
  release: number
}
export const COMP_REST: CompressorShape = { threshold: -14, ratio: 3, attack: 0.01, release: 0.25 }

export class Master {
  readonly input: GainNode
  readonly trickHp: BiquadFilterNode
  readonly trickLp: BiquadFilterNode
  /** tape-trick gate (stops, chops, swells) */
  readonly gate: GainNode
  readonly loopDry: GainNode
  readonly loopIn: GainNode
  readonly loopFb: GainNode
  readonly loopOut: GainNode
  readonly loopDelay: DelayNode
  readonly analyser: AnalyserNode
  params: Record<MasterParam, number> = { ...MASTER_DEFAULTS }
  /** the master effect (mixer → T3), after the eq */
  readonly fx: FxSlot
  private readonly eq: Record<'eqLow' | 'eqMid' | 'eqHigh', GainNode>
  private readonly djLp: BiquadFilterNode
  private readonly djHp: BiquadFilterNode
  private readonly lp: BiquadFilterNode
  private readonly echoSend: GainNode
  private readonly echoDelay: DelayNode
  private readonly echoFb: GainNode
  private readonly drive: GainNode
  private readonly trim: GainNode
  private readonly volume: GainNode
  private readonly auto: GainNode
  private readonly enable: GainNode
  private readonly comp: DynamicsCompressorNode
  private readonly driveIn: GainNode
  private readonly makeup: GainNode
  /** out stage: l → l, r → r; po sync: ½ l + ½ r → r */
  private readonly outLL: GainNode
  private readonly outRR: GainNode
  private readonly outLR: GainNode
  /** metronome clicks (B8): after the analyser and the out stage */
  readonly click: GainNode
  /** po sync pulses (B8): the left output while po sync is on */
  readonly poPulse: GainNode
  private eqShape: EqShape = { amount: EQ_AMOUNT_REST, on: true, bands: [true, true, true] }
  private outShape: OutShape = { ...OUT_REST }
  private poSync = false
  private looping = false
  /** tape style stages (B12) */
  private readonly wowDepth: GainNode[] = []
  private readonly styleIn: GainNode
  private readonly styleOut: GainNode
  private readonly styleLp: BiquadFilterNode

  constructor(
    ctx: BaseAudioContext,
    fx: FxSlotState = { id: 'none', params: [0.5, 0.5, 0.5, 0.5], bypass: false },
    bpm = 120,
  ) {
    const g = (v = 1) => {
      const n = ctx.createGain()
      n.gain.value = v
      return n
    }
    const f = (type: BiquadFilterType, freq: number, q = 0.707) => {
      const n = ctx.createBiquadFilter()
      n.type = type
      n.frequency.value = freq
      n.Q.value = q
      return n
    }
    this.input = g()
    // isolator: low = lp400² (through the 3k allpass so it stays in phase with the rest), mid = hp400²·lp3k²,
    // high = hp400²·hp3k². lr4 pairs sum to allpasses, so the three bands at 0 db sum flat
    this.eq = { eqLow: g(), eqMid: g(), eqHigh: g() }
    const eqOut = g()
    const ap = f('allpass', EQ_HIGH_X, BW_Q)
    this.input
      .connect(f('lowpass', EQ_LOW_X, BW_Q_DB))
      .connect(f('lowpass', EQ_LOW_X, BW_Q_DB))
      .connect(ap)
    ap.connect(this.eq.eqLow).connect(eqOut)
    const rest = f('highpass', EQ_LOW_X, BW_Q_DB)
    this.input.connect(f('highpass', EQ_LOW_X, BW_Q_DB)).connect(rest)
    rest
      .connect(f('lowpass', EQ_HIGH_X, BW_Q_DB))
      .connect(f('lowpass', EQ_HIGH_X, BW_Q_DB))
      .connect(this.eq.eqMid)
      .connect(eqOut)
    rest
      .connect(f('highpass', EQ_HIGH_X, BW_Q_DB))
      .connect(f('highpass', EQ_HIGH_X, BW_Q_DB))
      .connect(this.eq.eqHigh)
      .connect(eqOut)
    this.fx = new FxSlot(ctx, true, fx, bpm)
    eqOut.connect(this.fx.input)
    this.djLp = f('lowpass', 20000)
    this.djHp = f('highpass', 10)
    this.lp = f('lowpass', 20000)
    this.trickHp = f('highpass', 10)
    this.trickLp = f('lowpass', 20000)
    const pre = g()
    this.fx.output
      .connect(this.djLp)
      .connect(this.djHp)
      .connect(this.lp)
      .connect(this.trickHp)
      .connect(this.trickLp)
      .connect(pre)

    // dry path + looper + echo all meet at the drive stage
    this.drive = g(1)
    this.loopDry = g(1)
    this.gate = g(1)
    pre.connect(this.loopDry).connect(this.gate).connect(this.drive)
    this.loopIn = g(1)
    this.loopDelay = ctx.createDelay(2)
    this.loopDelay.delayTime.value = 0.5
    this.loopFb = g(0)
    this.loopOut = g(0)
    pre.connect(this.loopIn).connect(this.loopDelay).connect(this.loopFb).connect(this.loopDelay)
    this.loopDelay.connect(this.loopOut).connect(this.gate)
    this.echoSend = g(0)
    this.echoDelay = ctx.createDelay(2)
    this.echoDelay.delayTime.value = 0.375
    const damp = f('lowpass', 2600)
    this.echoFb = g(0.4)
    pre.connect(this.echoSend).connect(this.echoDelay).connect(damp).connect(this.echoFb).connect(this.echoDelay)
    damp.connect(this.gate)

    // tape: saturation + wow/flutter, then glue
    const sat = ctx.createWaveShaper()
    sat.curve = tapeCurve()
    sat.oversample = '2x'
    this.trim = g(1)
    const wow = ctx.createDelay(0.05)
    wow.delayTime.value = 0.006
    for (const [rate, depth] of [
      [0.55, 0.0004],
      [6.3, 0.00006],
    ]) {
      const o = ctx.createOscillator()
      o.frequency.value = rate
      const d = g(depth)
      o.connect(d).connect(wow.delayTime)
      o.start()
      this.wowDepth.push(d)
    }
    // tape style (B12): extra saturation before the tape curve (undone after it) and the style's top end
    this.styleIn = g(1)
    this.styleOut = g(1)
    this.styleLp = f('lowpass', ctx.sampleRate / 2)
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.knee.value = 12
    comp.ratio.value = 3
    comp.attack.value = 0.01
    comp.release.value = 0.25
    this.comp = comp
    this.driveIn = g(1)
    this.makeup = g(1)
    this.volume = g(0.9)
    this.auto = g(1)
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 2048
    this.analyser.smoothingTimeConstant = 0.75
    this.enable = g(1)
    this.drive
      .connect(this.styleIn)
      .connect(sat)
      .connect(this.styleOut)
      .connect(this.trim)
      .connect(this.styleLp)
      .connect(wow)
      .connect(this.driveIn)
      .connect(comp)
      .connect(this.makeup)
      .connect(this.volume)
    // out stage: split, level per side, merge (po sync sums both sides into the right and frees the left)
    const split = ctx.createChannelSplitter(2)
    const merge = ctx.createChannelMerger(2)
    this.outLL = g(1)
    this.outRR = g(1)
    this.outLR = g(0)
    this.poPulse = g(0)
    this.volume.connect(split)
    split.connect(this.outLL, 0).connect(merge, 0, 0)
    split.connect(this.outRR, 1).connect(merge, 0, 1)
    split.connect(this.outLR, 0).connect(merge, 0, 1)
    this.poPulse.connect(merge, 0, 0)
    merge.connect(this.auto)
    this.auto.connect(this.analyser).connect(this.enable).connect(ctx.destination)
    this.click = g(1)
    this.click.connect(this.enable)
    this.applyAll(ctx.currentTime)
  }

  setParam(p: MasterParam, v: number, t: number, dur = 0): void {
    if (!Number.isFinite(v)) return
    this.params[p] = clamp01(v)
    const x = this.params[p]
    switch (p) {
      case 'fx1': {
        const [lp, hp, q] = riser(x)
        const below = x <= FX1_OPEN
        move(this.djLp.frequency, lp, t, dur, true)
        move(this.djHp.frequency, hp, t, dur, true)
        move(this.djLp.Q, below ? q : 0.707, t, dur)
        move(this.djHp.Q, below ? 0.707 : q, t, dur)
        break
      }
      case 'fx2': {
        const d = tapeDrive(x)
        move(this.drive.gain, d, t, dur)
        move(this.trim.gain, 1 / Math.sqrt(d), t, dur)
        break
      }
      case 'fx3':
        move(this.echoSend.gain, echoSend(x), t, dur)
        break
      case 'fx4':
        move(this.echoFb.gain, 0.15 + x * 0.7, t, dur)
        break
      default:
        move(this.eq[p].gain, eqGain(eqEffective(x, p === 'eqLow' ? 0 : p === 'eqMid' ? 1 : 2, this.eqShape)), t, dur)
    }
  }

  /** the eq page's amount / toggles (B8): every band is re-heard through them */
  setEqShape(shape: EqShape, t: number): void {
    this.eqShape = { amount: shape.amount, on: shape.on, bands: [...shape.bands] as EqShape['bands'] }
    for (const p of ['eqLow', 'eqMid', 'eqHigh'] as const) this.setParam(p, this.params[p], t, 0.03)
  }

  /** master out (B8): left / right levels, drive, release */
  setOut(o: OutShape, t: number): void {
    this.outShape = { ...o }
    const d = Math.pow(10, driveDb(o.drive) / 20)
    move(this.driveIn.gain, d, t, 0.03)
    // makeup keeps the loudness near rest: the glue compressor eats roughly half of what drive adds
    move(this.makeup.gain, 1 / Math.sqrt(d), t, 0.03)
    this.comp.release.setTargetAtTime(releaseSec(o.release), t, 0.02)
    this.applyOut(t)
  }

  /** the tape style (B12, tape browser) colours what the tape plays: wow / flutter, saturation, top end.
   *  studio = the master as it always was */
  setTapeStyle(st: TapeStyleShape, t: number): void {
    const base = [0.0004, 0.00006]
    this.wowDepth.forEach((d, i) => move(d.gain, base[i] * (i === 0 ? st.wow : st.flutter), t, 0.2))
    move(this.styleIn.gain, st.sat, t, 0.05)
    move(this.styleOut.gain, 1 / Math.max(0.2, Math.sqrt(st.sat)), t, 0.05)
    move(this.styleLp.frequency, Math.min(this.styleLp.context.sampleRate / 2, st.top), t, 0.05, true)
  }

  /** the master compressor (midi cc 74–77, [FW 1.1.2]): threshold · ratio · attack · release; null = rest */
  setCompressor(c: CompressorShape | null, t: number): void {
    const v = c ?? COMP_REST
    this.comp.threshold.setTargetAtTime(v.threshold, t, 0.02)
    this.comp.ratio.setTargetAtTime(v.ratio, t, 0.02)
    this.comp.attack.setTargetAtTime(v.attack, t, 0.02)
    this.comp.release.setTargetAtTime(c ? v.release : releaseSec(this.outShape.release), t, 0.02)
  }

  /** po sync (B8, tempo page): left = the sync pulse, right = the mix in mono [M p.53] */
  setPoSync(on: boolean, t: number): void {
    this.poSync = on
    this.applyOut(t)
  }

  private applyOut(t: number): void {
    const l = outGain(this.outShape.left)
    const r = outGain(this.outShape.right)
    move(this.outLL.gain, this.poSync ? 0 : l, t, 0.03)
    move(this.outRR.gain, this.poSync ? 0.5 * r : r, t, 0.03)
    move(this.outLR.gain, this.poSync ? 0.5 * r : 0, t, 0.03)
    move(this.poPulse.gain, this.poSync ? 1 : 0, t, 0.01)
  }

  /** master lowpass, 0..1 (1 = open) */
  setFilter(v: number, t: number, dur = 0): void {
    move(this.lp.frequency, 60 * Math.pow(20000 / 60, clamp01(v)), t, dur, true)
  }

  setVolume(v: number, t: number): void {
    move(this.volume.gain, Math.max(0, Math.min(1.5, v)) * 0.9, t)
  }

  /** master 'volume' automation lane (1 = unity) */
  setAutoVolume(v: number, t: number, dur = 0): void {
    move(this.auto.gain, Math.pow(clamp01(v), 2), t, dur)
  }

  setEnabled(on: boolean, t: number): void {
    hold(this.enable.gain, t)
    this.enable.gain.setTargetAtTime(on ? 1 : 0, t, 0.03)
  }

  setTempo(bpm: number, t: number): void {
    this.fx.setTempo(bpm, t)
    const beat = 60 / Math.max(20, bpm)
    move(this.echoDelay.delayTime, Math.min(1.9, beat * 0.75), t, 0.05)
    // the looper's length can only change while it is not repeating
    if (!this.looping) this.loopDelay.delayTime.setValueAtTime(Math.min(1.9, beat), t)
  }

  setLooping(on: boolean): void {
    this.looping = on
  }

  /** undo what song automation left behind (fade-out volume, closed filter): auditions after a song ends
   *  must be heard. done lazily, not at stop, so reverb tails under a faded outro don't pop back up. */
  relax(t: number): void {
    this.setFilter(1, t)
    this.setAutoVolume(1, t)
  }

  /** back to defaults (new song) */
  reset(t: number): void {
    this.params = { ...MASTER_DEFAULTS }
    this.applyAll(t)
    this.setFilter(1, t)
    this.setAutoVolume(1, t)
  }

  private applyAll(t: number): void {
    for (const p of Object.keys(this.params) as MasterParam[]) this.setParam(p, this.params[p], t)
  }
}
