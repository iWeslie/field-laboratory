// finger (manual p.49, synth and drum versions): the upper octave's seven white keys hold seven patterns; the lower
// twelve keys play notes (drum: the kit's first twelve sounds). press a pattern key to play its pattern; play
// lower keys while one runs and they are written into it on the nearest step. blue move cursor · ochre swing ·
// gray pattern length · orange hold; shifted: erase notes (the cursor clears what it passes) · play mode. our
// reading of the play modes (the JOIN cross): JOIN a second pattern key plays along (A + B), SWAP it replaces
// the first, FILL it plays while held and the first comes back on release.
import { Engine, clamp, forTicks, listValue, mod, stepIndex, type SeqCtx, type SeqNote } from './common'

export const FINGER_STEPS = 32
export const FINGER_MODES = ['JOIN', 'SWAP', 'FILL'] as const
/** semitones of the white keys from f (f g a b c d e) */
export const WHITE = [0, 2, 4, 6, 7, 9, 11] as const
const GATE = 0.9

export interface FingerPattern {
  steps: number[][]
  len: number
  /** B14: each written note's velocity, beside `steps` (patterns written before have none) [FW 1.3.2] */
  vel?: number[][]
}

export interface FingerData {
  pats: FingerPattern[]
  swing: number
  hold: boolean
  mode: number
}

function blank(len = 16): FingerPattern {
  return { steps: Array.from({ length: FINGER_STEPS }, () => []), len }
}

function written(len: number, notes: [number, number[]][]): FingerPattern {
  const p = blank(len)
  for (const [k, at] of notes) for (const s of at) p.steps[s].push(k)
  return p
}

/** drum version: three beats to start from (keys: 0 kick · 2 snare · 5 clap · 6 closed hat · 7 open hat · 9 tom) */
export function fingerDefaults(drum: boolean): FingerData {
  const pats = Array.from({ length: 7 }, () => blank())
  if (drum) {
    pats[0] = written(16, [
      [0, [0, 8]],
      [2, [4, 12]],
      [6, [0, 2, 4, 6, 8, 10, 12, 14]],
    ])
    pats[1] = written(16, [
      [0, [0, 6, 10]],
      [5, [4, 12]],
      [6, [2, 6, 10, 14]],
      [7, [14]],
    ])
    pats[2] = written(16, [
      [6, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]],
      [9, [13, 15]],
    ])
  }
  return { pats, swing: 0.5, hold: false, mode: 0 }
}

/** the pattern a key holds (0..6), or null */
export function patternOfKey(k: number): number | null {
  if (k < 12 || k > 23) return null
  const i = (WHITE as readonly number[]).indexOf(k - 12)
  return i >= 0 ? i : null
}

export class FingerEngine extends Engine<FingerData> {
  readonly id = 'finger' as const
  /** playing patterns: [A, B] */
  active: number[] = []
  /** the pattern being edited (the lit mini key) */
  sel = 0
  cursor = 0
  origin = 0
  vel = 96
  private fillPrev: number[] | null = null
  private fillKey: number | null = null

  running(): boolean {
    return this.active.length > 0
  }

  pat(i = this.sel): FingerPattern {
    return this.data.pats[i] ?? this.data.pats[0]
  }

  /** the step pattern p plays at clock step s */
  stepAt(s: number, p: number): number {
    return mod(Math.floor(s - this.origin), this.pat(p).len)
  }

  keyDown(k: number, vel: number, c: SeqCtx): boolean {
    const p = patternOfKey(k)
    const d = this.data
    if (p !== null) {
      const fresh = !this.active.length
      if (d.mode === 1) this.active = [p]
      else if (d.mode === 2 && this.active.length) {
        this.fillPrev = [...this.active]
        this.fillKey = k
        this.active = [p]
      } else if (!this.active.includes(p)) {
        this.active = [...this.active, p].slice(-2)
      }
      this.sel = p
      this.cursor = Math.min(this.cursor, this.pat().len - 1)
      if (fresh) this.origin = c.tape ? 0 : c.next
      if (fresh) this.vel = vel
      return true
    }
    if (k >= 12 || !this.active.length) return false
    // written into pattern A at the nearest step, and heard now
    const a = this.active[0]
    const pat = this.pat(a)
    const st = mod(Math.round(c.now - this.origin), pat.len)
    if (!pat.vel) pat.vel = pat.steps.map((s) => s.map(() => this.vel))
    const vs = (pat.vel[st] ??= [])
    const at = pat.steps[st].indexOf(k)
    if (at < 0) {
      pat.steps[st].push(k)
      vs[pat.steps[st].length - 1] = vel
    } else vs[at] = vel
    this.vel = vel
    this.hit(c.now, k, vel, GATE)
    this.changed()
    return true
  }

  keyUp(k: number): void {
    const p = patternOfKey(k)
    if (p === null) return
    if (this.fillKey === k && this.fillPrev) {
      this.active = this.fillPrev
      this.fillPrev = null
      this.fillKey = null
      return
    }
    if (this.data.hold) return
    this.active = this.active.filter((x) => x !== p)
    if (!this.active.length) this.now.all = true
  }

  collect(from: number, to: number, _c: SeqCtx, out: SeqNote[]): void {
    for (const p of this.active) {
      const pat = this.pat(p)
      forTicks(from, to, this.origin, 1, this.data.swing, (n, at) => {
        const st = mod(n, pat.len)
        ;(pat.steps[st] ?? []).forEach((k, j) =>
          out.push({ at, len: GATE, key: k, vel: pat.vel?.[st]?.[j] ?? this.vel }),
        )
      })
    }
  }

  turn(i: number, shift: boolean, delta: number): number {
    const d = this.data
    const pat = this.pat()
    const n = this.knobs.take(`${i}${shift}`, delta)
    if (i === 0) {
      if (shift) {
        const dir = Math.sign(n)
        for (let k = 0; k < Math.abs(n); k++) {
          if (pat.steps[this.cursor].length) {
            pat.steps[this.cursor] = []
            if (pat.vel) pat.vel[this.cursor] = []
            this.changed()
          }
          this.cursor = clamp(this.cursor + dir, 0, pat.len - 1)
        }
      } else this.cursor = stepIndex(this.cursor, n, pat.len)
      return listValue(this.cursor, pat.len)
    }
    if (i === 1) {
      if (shift) return 0.5
      d.swing = clamp(Math.round((d.swing + delta * 0.5) * 100) / 100, 0.25, 0.75)
      this.changed()
      return (d.swing - 0.25) * 2
    }
    if (i === 2) {
      if (shift) return 0.5
      if (n) {
        pat.len = clamp(pat.len + n, 1, FINGER_STEPS)
        this.cursor = Math.min(this.cursor, pat.len - 1)
        this.changed()
      }
      return listValue(pat.len - 1, FINGER_STEPS)
    }
    if (shift) {
      if (n) {
        d.mode = stepIndex(d.mode, n, FINGER_MODES.length)
        this.changed()
      }
      return listValue(d.mode, FINGER_MODES.length)
    }
    if (n && d.hold !== n > 0) {
      d.hold = n > 0
      if (!d.hold) {
        this.active = []
        this.now.all = true
      }
      this.changed()
    }
    return d.hold ? 1 : 0
  }

  knobs4(shift: boolean): [number, number, number, number] {
    const d = this.data
    const pat = this.pat()
    if (shift) return [listValue(this.cursor, pat.len), 0.5, 0.5, listValue(d.mode, FINGER_MODES.length)]
    return [listValue(this.cursor, pat.len), (d.swing - 0.25) * 2, listValue(pat.len - 1, FINGER_STEPS), d.hold ? 1 : 0]
  }

  holding(): boolean {
    return this.data.hold
  }

  stop(): void {
    this.active = []
    this.fillPrev = null
    this.fillKey = null
    this.now.all = true
  }

  rebase(d: number, tape: boolean): void {
    this.origin = tape ? 0 : this.origin + d
  }
}
