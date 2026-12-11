// tape gestures on the preview master: speed (pitch of everything sounding via the kit's tape detune),
// tape stop, reverse-ish swells, beat loop (a real repeat of the last beat via the master looper),
// lift / drop / split filter + gate moves. like the midi side and the director, a trick's `amount` is its
// length in 16th steps (default 4 = one beat); for 'speed' it is the tape rate (1 = normal).
import type { TapeTrick } from '../core/types'
import { type Kit, hold, move } from './dsp'
import type { Master } from './master'

const cents = (rate: number) => 1200 * Math.log2(Math.max(0.03, Math.abs(rate)))

/** schedule a value curve, falling back to a linear ramp to its last value */
function curve(param: AudioParam, values: Float32Array<ArrayBuffer>, t: number, dur: number): void {
  try {
    param.setValueCurveAtTime(values, t, Math.max(0.01, dur))
  } catch {
    param.linearRampToValueAtTime(values[values.length - 1], t + dur)
  }
}

export class TapeTricks {
  /** persistent tape speed (1 = normal) */
  private rate = 1
  private loopUntil = 0
  /** context time when the running trick (tape stop / reverse) gives the tape offset back (0 = none) */
  private busyUntil = 0
  private loopTimer: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly kit: Kit,
    private readonly master: Master,
  ) {}

  get speed(): number {
    return this.rate
  }

  /** a tape trick cue. `amount` = length in steps (default one beat); for 'speed' it is the rate */
  perform(trick: TapeTrick, amount: number | undefined, t: number, stepSec: number): void {
    const n = Number.isFinite(amount) ? (amount as number) : NaN
    const steps = n > 0 ? Math.min(64, n) : 4
    switch (trick) {
      case 'speed':
        if (Number.isFinite(n)) this.setSpeed(Math.max(-2, Math.min(2, n)), t, stepSec)
        else {
          // bare speed press: a one-bar half-speed dip
          this.setSpeed(0.5, t, stepSec * 2)
          this.setSpeed(1, t + stepSec * 16, stepSec * 2)
        }
        break
      case 'tapeStop':
        this.tapeStop(t, stepSec, steps)
        break
      case 'reverse':
        this.reverse(t, stepSec, steps)
        break
      case 'loop':
        // amount ≤ 0 is the show's "loop off" cue: end the running loop, never start another beat
        if (Number.isFinite(n) && n <= 0) this.endLoop(t)
        else this.loop(t, stepSec, steps)
        break
      case 'lift':
        this.lift(t, stepSec, steps)
        break
      case 'drop':
        this.drop(t, stepSec, steps)
        break
      case 'split':
        this.split(t, stepSec, steps)
        break
    }
  }

  /** global tape speed: detune every voice, fade out near standstill. the gate / tone only move when
   *  the speed crosses standstill or changes direction, so automation never fights a running trick. */
  setSpeed(rate: number, t: number, rampSec: number): void {
    if (!Number.isFinite(rate)) return
    // a deliberate speed move (press, macro, setTapeSpeed) takes the tape over from any running trick
    const braked = this.busyUntil > t
    this.busyUntil = 0
    const wasStill = Math.abs(this.rate) < 0.08
    const wasBack = this.rate < 0
    this.rate = rate
    move(this.kit.tape.offset, cents(rate), t, rampSec)
    const still = Math.abs(rate) < 0.08
    // a running tape stop / reverse hands the tape back now (the device's break key let go)
    if (still !== wasStill || braked) move(this.master.gate.gain, still ? 0 : 1, t, rampSec)
    // negative speed: no real reverse here, just a darker tape
    if (rate < 0 !== wasBack) move(this.master.trickLp.frequency, rate < 0 ? 2500 : 20000, t, rampSec, true)
  }

  /** automation lane: while a tape trick owns the offset, remember the rate and land on it when the trick hands
   *  back. an emission exactly on the hand-back (the lane's snap to 1 on a drop downbeat) is deferred too, so it
   *  never ramps from the stopped pitch. */
  automate(rate: number, t: number, rampSec: number): void {
    if (!Number.isFinite(rate)) return
    const at = this.busyUntil
    if (t > at + 0.003) {
      this.setSpeed(rate, t, rampSec)
      return
    }
    const wasStill = Math.abs(this.rate) < 0.08
    this.rate = rate
    const off = this.kit.tape.offset
    // only the trick's restore sits at / after `at` (its curve ends earlier)
    off.cancelScheduledValues(at)
    off.setValueAtTime(cents(rate), at)
    const still = Math.abs(rate) < 0.08
    if (still !== wasStill) {
      const g = this.master.gate.gain
      g.cancelScheduledValues(at)
      g.setTargetAtTime(still ? 0 : 1, at, 0.004)
    }
  }

  /** wind down to a halt, stay silent, come back exactly `steps` later (in sync with the timeline) */
  tapeStop(t: number, stepSec: number, steps: number): void {
    const span = Math.max(0.5, steps) * stepSec
    const dur = Math.min(span * 0.8, 6 * stepSec)
    const base = cents(this.rate)
    const n = 48
    const c = new Float32Array(n)
    for (let i = 0; i < n; i++) c[i] = base + cents(Math.max(0.03, 1 - i / (n - 1)))
    const off = this.kit.tape.offset
    hold(off, t)
    curve(off, c, t + 0.001, dur)
    const g = this.master.gate.gain
    hold(g, t)
    g.setValueAtTime(1, t + dur * 0.5)
    g.linearRampToValueAtTime(0, t + dur)
    const back = t + Math.max(span, dur + 0.01)
    off.setValueAtTime(base, back)
    g.setTargetAtTime(Math.abs(this.rate) < 0.08 ? 0 : 1, back, 0.004)
    // assigned, not maxed: hold() above already cancelled any earlier trick's restore
    this.busyUntil = back
  }

  /** reversed-tape feel: each beat swells in from almost nothing while the pitch wobbles */
  reverse(t: number, stepSec: number, steps: number): void {
    const span = Math.max(1, steps) * stepSec
    const swell = Math.min(span, 4 * stepSec)
    const count = Math.max(1, Math.round(span / swell))
    const g = this.master.gate.gain
    hold(g, t)
    for (let b = 0; b < count; b++) {
      const s = t + b * swell
      g.setValueAtTime(0.1, s)
      g.exponentialRampToValueAtTime(1, s + swell * 0.96)
    }
    const end = t + count * swell
    g.setValueAtTime(1, end)
    const base = cents(this.rate)
    const n = 64
    const c = new Float32Array(n)
    for (let i = 0; i < n; i++) c[i] = base + 35 * Math.sin((i / (n - 1)) * Math.PI * 2 * count)
    const off = this.kit.tape.offset
    hold(off, t)
    curve(off, c, t + 0.001, count * swell)
    off.setValueAtTime(base, end + 0.002)
    this.busyUntil = end + 0.002
  }

  /** repeat the last beat (captured continuously by the master looper) for `steps` */
  loop(t: number, stepSec: number, steps: number): void {
    const end = t + Math.max(1, steps) * stepSec
    const m = this.master
    const set = (p: AudioParam, v: number, at: number) => {
      hold(p, at)
      p.setTargetAtTime(v, at, 0.003)
    }
    set(m.loopIn.gain, 0, t)
    set(m.loopFb.gain, 1, t)
    set(m.loopOut.gain, 1, t)
    set(m.loopDry.gain, 0, t)
    set(m.loopIn.gain, 1, end)
    set(m.loopFb.gain, 0, end)
    set(m.loopOut.gain, 0, end)
    set(m.loopDry.gain, 1, end)
    // the loop length must stay fixed while repeating
    m.setLooping(true)
    this.loopUntil = Math.max(this.loopUntil, end)
    if (this.loopTimer) clearTimeout(this.loopTimer)
    const ms = (this.loopUntil - this.kit.ctx.currentTime) * 1000 + 50
    this.loopTimer = setTimeout(
      () => {
        this.loopTimer = null
        m.setLooping(false)
      },
      Math.max(0, ms),
    )
  }

  /** hand back to the tape at `t` if a loop is still repeating then */
  endLoop(t: number): void {
    if (this.loopUntil <= t) return
    const m = this.master
    const set = (p: AudioParam, v: number) => {
      hold(p, t)
      p.setTargetAtTime(v, t, 0.003)
    }
    set(m.loopIn.gain, 1)
    set(m.loopFb.gain, 0)
    set(m.loopOut.gain, 0)
    set(m.loopDry.gain, 1)
    this.loopUntil = t
    if (this.loopTimer) clearTimeout(this.loopTimer)
    const ms = (t - this.kit.ctx.currentTime) * 1000 + 50
    this.loopTimer = setTimeout(
      () => {
        this.loopTimer = null
        m.setLooping(false)
      },
      Math.max(0, ms),
    )
  }

  /** lift: the mix is pulled up and out (highpass rise + dip), then settles back */
  lift(t: number, stepSec: number, steps: number): void {
    const span = Math.max(1, steps) * stepSec
    const hp = this.master.trickHp.frequency
    move(hp, 1400, t, span * 0.5, true)
    hp.setTargetAtTime(10, t + span, span / 8)
    const g = this.master.gate.gain
    move(g, 0.7, t, span * 0.5)
    g.setTargetAtTime(1, t + span, span / 8)
  }

  /** drop: slam the lowpass shut and let it bloom open */
  drop(t: number, stepSec: number, steps: number): void {
    const lp = this.master.trickLp.frequency
    hold(lp, t)
    lp.setValueAtTime(250, t)
    lp.exponentialRampToValueAtTime(20000, t + Math.max(1, steps) * stepSec)
  }

  /** split: 32nd-note gate chop */
  split(t: number, stepSec: number, steps: number): void {
    const g = this.master.gate.gain
    const slices = Math.max(2, Math.round(Math.max(1, steps) * 2))
    const len = stepSec / 2
    hold(g, t)
    for (let i = 0; i < slices; i++) g.setTargetAtTime(i % 2 ? 0.08 : 1, t + i * len, 0.002)
    g.setTargetAtTime(1, t + slices * len, 0.003)
  }

  /** everything back to normal (transport stop / new song) */
  reset(t: number): void {
    this.rate = 1
    this.busyUntil = 0
    const m = this.master
    move(this.kit.tape.offset, 0, t)
    move(m.gate.gain, 1, t)
    move(m.trickHp.frequency, 10, t, 0, true)
    move(m.trickLp.frequency, 20000, t, 0, true)
    move(m.loopIn.gain, 1, t)
    move(m.loopFb.gain, 0, t)
    move(m.loopOut.gain, 0, t)
    move(m.loopDry.gain, 1, t)
    if (this.loopTimer) clearTimeout(this.loopTimer)
    this.loopTimer = null
    this.loopUntil = 0
    m.setLooping(false)
  }
}
