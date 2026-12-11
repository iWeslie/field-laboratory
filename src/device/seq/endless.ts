// endless (manual p.48): hold shift and play keys to add steps, up to 999 [FW 1.2.5] (keys pressed together while
// shift is held make one chord step); a key plays the sequence transposed from its first note; ● clears and
// shift + ← takes the last step off *(og, verify)*. blue note value · ochre swing · gray trigger pattern · orange
// hold; shifted: manual mode (each key press plays the next step, no clock) · rotate pattern (start step) ·
// direction (forward, backward, ping-pong, random).
import {
  Engine,
  Latch,
  TRIGGERS,
  clamp,
  forTicks,
  hash01,
  hitsBefore,
  listValue,
  mod,
  stepIndex,
  triggerHit,
  type SeqCtx,
  type SeqNote,
} from './common'

export const ENDLESS_MAX = 999
/** note values: steps per note (1/2 · 1/4 · 1/8 · 1/16), labels as the screen prints them */
export const ENDLESS_UNITS = [8, 4, 2, 1] as const
export const ENDLESS_LABELS = ['1/2', '1/4', '1/8', '1/16'] as const
export const DIRECTIONS = ['FWD', 'BWD', 'PING', 'RAND'] as const
const GATE = 0.9

export interface EndlessData {
  steps: number[][]
  nv: number
  swing: number
  trig: number
  hold: boolean
  manual: boolean
  rotate: number
  dir: number
}

export function endlessDefaults(): EndlessData {
  return { steps: [], nv: 2, swing: 0.5, trig: 0, hold: false, manual: false, rotate: 0, dir: 0 }
}

export class EndlessEngine extends Engine<EndlessData> {
  readonly id = 'endless' as const
  origin = 0
  run = false
  vel = 96
  /** manual mode: the next step to play */
  manualPos = 0
  /** the step played last (screen) */
  shown = -1
  private keys = new Latch()
  /** keys down with shift: a chord being entered into the last step */
  private entering = new Set<number>()

  first(): number | null {
    for (const s of this.data.steps) if (s.length) return s[0]
    return null
  }

  transpose(drum: boolean): number {
    const a = this.keys.active(this.data.hold)
    const f = this.first()
    return drum || !a.length || f === null ? 0 : a[a.length - 1] - f
  }

  /** the step index for the h-th trigger */
  index(h: number): number {
    const L = this.data.steps.length
    if (!L) return -1
    const x = h + this.data.rotate
    switch (this.data.dir) {
      case 1:
        return L - 1 - mod(x, L)
      case 2: {
        if (L === 1) return 0
        const p = mod(x, 2 * L - 2)
        return p < L ? p : 2 * L - 2 - p
      }
      case 3:
        return Math.floor(hash01(x * 1.618 + 0.5) * L) % L
      default:
        return mod(x, L)
    }
  }

  unit(): number {
    return ENDLESS_UNITS[clamp(this.data.nv, 0, ENDLESS_UNITS.length - 1)]
  }

  /** the step sounding at clock step s (-1 = none) */
  stepAt(s: number): number {
    if (this.data.manual) return this.shown
    if (!this.run) return -1
    const n = Math.floor((s - this.origin) / this.unit())
    const mask = TRIGGERS[this.data.trig] ?? 15
    let m = n
    while (m > n - 4 && !triggerHit(mask, m)) m--
    return this.index(hitsBefore(m, mask))
  }

  keyDown(k: number, vel: number, c: SeqCtx, shift: boolean): boolean {
    const st = this.data.steps
    if (shift) {
      if (this.entering.size && st.length) {
        if (!st[st.length - 1].includes(k)) st[st.length - 1].push(k)
      } else if (st.length < ENDLESS_MAX) st.push([k])
      this.entering.add(k)
      this.hit(c.now, k, vel)
      this.changed()
      return true
    }
    if (!st.length) return false
    this.vel = vel
    if (this.data.manual) {
      // one step per key press, transposed from the first note
      const f = this.first() ?? k
      const i = this.index(this.manualPos++)
      this.shown = i
      for (const x of st[i] ?? []) this.hit(c.now, x + (c.drum ? 0 : k - f), vel, this.unit() * GATE)
      this.keys.press(k, false)
      return true
    }
    const fresh = !this.run
    this.keys.press(k, this.data.hold)
    if (fresh) this.origin = c.tape ? 0 : c.next
    this.run = true
    return true
  }

  keyUp(k: number): void {
    this.entering.delete(k)
    this.keys.release(k)
    if (this.run && !this.keys.active(this.data.hold).length) {
      this.run = false
      this.now.all = true
    }
  }

  running(): boolean {
    return this.run
  }

  collect(from: number, to: number, c: SeqCtx, out: SeqNote[]): void {
    if (!this.run || this.data.manual) return
    const unit = this.unit()
    const mask = TRIGGERS[this.data.trig] ?? 15
    const tr = this.transpose(c.drum)
    forTicks(from, to, this.origin, unit, this.data.swing, (n, at) => {
      if (!triggerHit(mask, n)) return
      const i = this.index(hitsBefore(n, mask))
      for (const k of this.data.steps[i] ?? []) out.push({ at, len: unit * GATE, key: k + tr, vel: this.vel })
    })
  }

  clear(): boolean {
    this.data.steps = []
    this.manualPos = 0
    this.shown = -1
    if (this.run) {
      this.run = false
      this.now.all = true
    }
    this.changed()
    return true
  }

  back(): boolean {
    if (!this.data.steps.length) return true
    this.data.steps.pop()
    if (!this.data.steps.length && this.run) {
      this.run = false
      this.now.all = true
    }
    this.changed()
    return true
  }

  turn(i: number, shift: boolean, delta: number): number {
    const d = this.data
    const n = this.knobs.take(`${i}${shift}`, delta)
    if (i === 0) {
      if (shift) {
        if (n) {
          d.manual = n > 0
          this.manualPos = 0
          this.changed()
        }
        return d.manual ? 1 : 0
      }
      if (n) {
        d.nv = stepIndex(d.nv, n, ENDLESS_UNITS.length)
        this.changed()
      }
      return listValue(d.nv, ENDLESS_UNITS.length)
    }
    if (i === 1) {
      if (shift) return 0.5
      d.swing = clamp(Math.round((d.swing + delta * 0.5) * 100) / 100, 0.5, 0.75)
      this.changed()
      return (d.swing - 0.5) * 4
    }
    if (i === 2) {
      if (shift) {
        if (n) {
          d.rotate = clamp(d.rotate + n, -ENDLESS_MAX, ENDLESS_MAX)
          this.changed()
        }
        return 0.5 + clamp(d.rotate / 32, -0.5, 0.5)
      }
      if (n) {
        d.trig = stepIndex(d.trig, n, TRIGGERS.length)
        this.changed()
      }
      return listValue(d.trig, TRIGGERS.length)
    }
    if (shift) {
      if (n) {
        d.dir = stepIndex(d.dir, n, DIRECTIONS.length)
        this.changed()
      }
      return listValue(d.dir, DIRECTIONS.length)
    }
    if (n) this.setHold(n > 0)
    return d.hold ? 1 : 0
  }

  setHold(on: boolean): void {
    if (this.data.hold === on) return
    this.data.hold = on
    if (!on) {
      this.keys.unhold()
      if (!this.keys.down.length && this.run) {
        this.run = false
        this.now.all = true
      }
    }
    this.changed()
  }

  knobs4(shift: boolean): [number, number, number, number] {
    const d = this.data
    if (shift)
      return [d.manual ? 1 : 0, 0.5, 0.5 + clamp(d.rotate / 32, -0.5, 0.5), listValue(d.dir, DIRECTIONS.length)]
    return [
      listValue(d.nv, ENDLESS_UNITS.length),
      (d.swing - 0.5) * 4,
      listValue(d.trig, TRIGGERS.length),
      d.hold ? 1 : 0,
    ]
  }

  holding(): boolean {
    return this.data.hold
  }

  stop(): void {
    this.keys.clear()
    this.entering.clear()
    this.run = false
    this.now.all = true
  }

  rebase(d: number, tape: boolean): void {
    this.origin = tape ? 0 : this.origin + d
  }
}
