// pattern (manual p.50): a 16-step grid. shift + a key writes that note at the cursor and moves the cursor on
// *(og: "insert a note with shift + key")*; a key plays the pattern transposed from c (drum mode: as written);
// hold latches it. blue move cursor · ochre swing · gray pattern length · orange hold; shifted: erase notes (the
// cursor clears what it passes) · offset notes (±1 semitone per detent) · move section (rotate the steps) · play
// mode. our reading of the play modes: SYNC keeps the run on the grid (the tape's bars while it plays), RETRIG
// restarts at step 1 on every key, ONCE plays the pattern a single time per key.
import { Engine, Latch, ROOT, clamp, forTicks, listValue, mod, stepIndex, type SeqCtx, type SeqNote } from './common'

export const PATTERN_STEPS = 16
export const PATTERN_MODES = ['SYNC', 'RETRIG', 'ONCE'] as const
const MAX_PER_STEP = 4
const GATE = 0.92

export interface PatternData {
  steps: number[][]
  len: number
  swing: number
  mode: number
  hold: boolean
}

export function patternDefaults(): PatternData {
  return {
    steps: Array.from({ length: PATTERN_STEPS }, () => []),
    len: PATTERN_STEPS,
    swing: 0.5,
    mode: 0,
    hold: false,
  }
}

export class PatternEngine extends Engine<PatternData> {
  readonly id = 'pattern' as const
  cursor = 0
  origin = 0
  run = false
  vel = 96
  private keys = new Latch()

  empty(): boolean {
    return this.data.steps.every((s) => s.length === 0)
  }

  /** the key that transposes the run (the newest) */
  lead(): number | null {
    const a = this.keys.active(this.data.hold)
    return a.length ? a[a.length - 1] : null
  }

  transpose(drum: boolean): number {
    const k = this.lead()
    return drum || k === null ? 0 : k - ROOT
  }

  /** the step the run plays at clock step `s` (-1 = stopped or past a single shot) */
  stepAt(s: number): number {
    if (!this.run) return -1
    const n = Math.floor(s - this.origin)
    if (this.data.mode === 2 && (n < 0 || n >= this.data.len)) return -1
    return mod(n, this.data.len)
  }

  keyDown(k: number, vel: number, c: SeqCtx, shift: boolean): boolean {
    if (shift) {
      // write the note at the cursor (a second write of the same note takes it out), then step on
      const st = this.data.steps[this.cursor]
      const at = st.indexOf(k)
      if (at >= 0) st.splice(at, 1)
      else if (st.length < MAX_PER_STEP) st.push(k)
      this.cursor = mod(this.cursor + 1, this.data.len)
      this.hit(c.now, k, vel)
      this.changed()
      return true
    }
    if (this.empty()) return false
    const fresh = !this.run
    this.keys.press(k, this.data.hold)
    this.vel = vel
    const sync = this.data.mode === 0
    if (fresh || !sync) this.origin = sync && c.tape ? 0 : c.next
    this.run = true
    return true
  }

  keyUp(k: number): void {
    this.keys.release(k)
    if (!this.keys.active(this.data.hold).length && this.run) {
      this.run = false
      this.now.all = true
    }
  }

  running(): boolean {
    return this.run
  }

  collect(from: number, to: number, c: SeqCtx, out: SeqNote[]): void {
    if (!this.run) return
    const tr = this.transpose(c.drum)
    const d = this.data
    forTicks(from, to, this.origin, 1, d.swing, (n, at) => {
      if (d.mode === 2 && (n < 0 || n >= d.len)) return
      for (const k of d.steps[mod(n, d.len)] ?? []) out.push({ at, len: GATE, key: k + tr, vel: this.vel })
    })
  }

  turn(i: number, shift: boolean, delta: number): number {
    const d = this.data
    const n = this.knobs.take(`${i}${shift}`, delta)
    if (i === 0) {
      if (shift) {
        // erase notes: every step the cursor leaves is cleared
        const dir = Math.sign(n)
        for (let k = 0; k < Math.abs(n); k++) {
          if (d.steps[this.cursor].length) {
            d.steps[this.cursor] = []
            this.changed()
          }
          this.cursor = clamp(this.cursor + dir, 0, d.len - 1)
        }
      } else this.cursor = stepIndex(this.cursor, n, d.len)
      return listValue(this.cursor, PATTERN_STEPS)
    }
    if (i === 1) {
      if (shift) {
        if (n) {
          d.steps = d.steps.map((s) => s.map((k) => k + n))
          this.changed()
        }
        return 0.5
      }
      d.swing = clamp(Math.round((d.swing + delta * 0.5) * 100) / 100, 0.25, 0.75)
      this.changed()
      return (d.swing - 0.25) * 2
    }
    if (i === 2) {
      if (shift) {
        if (n) {
          const head = d.steps.slice(0, d.len)
          d.steps = [...head.map((_, j) => head[mod(j - n, d.len)]), ...d.steps.slice(d.len)]
          this.changed()
        }
        return 0.5
      }
      if (n) {
        d.len = clamp(d.len + n, 1, PATTERN_STEPS)
        this.cursor = Math.min(this.cursor, d.len - 1)
        this.changed()
      }
      return listValue(d.len - 1, PATTERN_STEPS)
    }
    if (shift) {
      if (n) {
        d.mode = stepIndex(d.mode, n, PATTERN_MODES.length)
        this.changed()
      }
      return listValue(d.mode, PATTERN_MODES.length)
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
    if (shift) return [listValue(this.cursor, PATTERN_STEPS), 0.5, 0.5, listValue(d.mode, PATTERN_MODES.length)]
    return [
      listValue(this.cursor, PATTERN_STEPS),
      (d.swing - 0.25) * 2,
      listValue(d.len - 1, PATTERN_STEPS),
      d.hold ? 1 : 0,
    ]
  }

  holding(): boolean {
    return this.data.hold
  }

  stop(): void {
    this.keys.clear()
    this.run = false
    this.now.all = true
  }

  rebase(d: number, tape: boolean): void {
    this.origin = tape && this.data.mode === 0 ? 0 : this.origin + d
  }
}
