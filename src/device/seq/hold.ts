// hold (manual p.50): keys below the break point play a chord that keeps sounding (with hold on) until ● clears it;
// keys at or above the break point transpose it (the distance from the break key). blue break point · ochre mono /
// poly (one held note, or the keys pressed together) · gray transpose (±12) · orange hold; ● clear.
// a held note is re-struck every two bars so it never runs past the preview's safety limit for a held cue.
import { Engine, KEYS, clamp, listValue, type SeqCtx, type SeqNote } from './common'

export interface HoldData {
  /** the break key 1..23 */
  brk: number
  poly: boolean
  transpose: number
  hold: boolean
  chord: number[]
}

export function holdDefaults(): HoldData {
  return { brk: 12, poly: true, transpose: 0, hold: true, chord: [] }
}

/** steps between re-strikes: the longest of 2 bars, 1 bar, … that keeps a note (up to two periods) under 7 s */
export function holdPeriod(stepSec: number): number {
  let P = 32
  while (P > 2 && 2 * P * stepSec > 7) P /= 2
  return P
}

export class HoldEngine extends Engine<HoldData> {
  readonly id = 'hold' as const
  /** input keys down (below the break point) */
  private input = new Set<number>()
  /** the transposing key's offset, and which key holds it */
  shiftBy = 0
  private shiftKey: number | null = null
  vel = 96
  /** what sounds now (keys) */
  sounding = new Set<number>()
  /** B14: each chord key's velocity, and what each sounding key plays at [FW 1.2.5] */
  private kv = new Map<number, number>()
  private sv = new Map<number, number>()
  /** when each sounding key was last struck by a gesture (no boundary re-strike right on top of it) */
  private struck = new Map<number, number>()

  target(): number[] {
    return this.targetVel().map(([k]) => k)
  }

  /** the keys to sound, each with its chord key's velocity */
  private targetVel(): [number, number][] {
    const d = this.data
    const base = d.hold ? d.chord : d.chord.filter((k) => this.input.has(k))
    return base.map((k) => [k + this.shiftBy + d.transpose, this.kv.get(k) ?? this.vel])
  }

  private update(c: SeqCtx): void {
    const tv = this.targetVel()
    const next = new Set(tv.map(([k]) => k))
    for (const [k, v] of tv) if (!this.sv.has(k) || !this.sounding.has(k)) this.sv.set(k, v)
    const P = holdPeriod(c.stepSec)
    // to the boundary after next: the next boundary may already have been scheduled without this key
    const until = Math.floor(c.now / P + 2) * P
    for (const k of this.sounding) if (!next.has(k)) this.now.cut.push(k)
    for (const k of next)
      if (!this.sounding.has(k)) {
        this.hit(c.now, k, this.sv.get(k) ?? this.vel, until - c.now)
        this.struck.set(k, c.now)
      }
    this.sounding = next
  }

  keyDown(k: number, vel: number, c: SeqCtx): boolean {
    const d = this.data
    if (k < d.brk) {
      this.vel = vel
      this.kv.set(k, vel)
      if (!d.poly) d.chord = [k]
      else if (this.input.size === 0) d.chord = [k]
      else if (!d.chord.includes(k)) d.chord = [...d.chord, k]
      this.input.add(k)
      this.changed()
    } else {
      this.shiftBy = k - d.brk
      this.shiftKey = k
    }
    this.update(c)
    return true
  }

  keyUp(k: number, c: SeqCtx): void {
    const d = this.data
    if (this.input.delete(k)) {
      if (!d.hold) d.chord = d.chord.filter((x) => x !== k)
    } else if (this.shiftKey === k && !d.hold) {
      this.shiftBy = 0
      this.shiftKey = null
    }
    this.update(c)
  }

  running(): boolean {
    return this.sounding.size > 0
  }

  collect(from: number, to: number, c: SeqCtx, out: SeqNote[]): void {
    if (!this.sounding.size) return
    const P = holdPeriod(c.stepSec)
    for (let b = Math.ceil(from / P) * P; b < to; b += P)
      for (const k of this.sounding) {
        const at = this.struck.get(k)
        if (at !== undefined && Math.abs(b - at) < 0.5) continue
        out.push({ at: b, len: P, key: k, vel: this.sv.get(k) ?? this.vel })
      }
  }

  clear(c: SeqCtx): boolean {
    this.data.chord = []
    this.shiftBy = 0
    this.shiftKey = null
    this.update(c)
    this.changed()
    return true
  }

  turn(i: number, shift: boolean, delta: number, c: SeqCtx): number {
    const d = this.data
    if (shift) return this.knobs4()[i]
    const n = this.knobs.take(String(i), delta)
    if (n) {
      if (i === 0) d.brk = clamp(d.brk + n, 1, KEYS - 1)
      else if (i === 1) {
        d.poly = n > 0
        if (!d.poly && d.chord.length > 1) d.chord = d.chord.slice(-1)
      } else if (i === 2) d.transpose = clamp(d.transpose + n, -12, 12)
      else if (n) {
        d.hold = n > 0
        if (!d.hold) d.chord = d.chord.filter((k) => this.input.has(k))
      }
      this.update(c)
      this.changed()
    }
    return this.knobs4()[i]
  }

  knobs4(): [number, number, number, number] {
    const d = this.data
    return [listValue(d.brk - 1, KEYS - 1), d.poly ? 1 : 0, (d.transpose + 12) / 24, d.hold ? 1 : 0]
  }

  holding(): boolean {
    return this.data.hold
  }

  stop(): void {
    this.input.clear()
    this.shiftBy = 0
    this.shiftKey = null
    this.sounding = new Set()
    this.now.all = true
  }
}
