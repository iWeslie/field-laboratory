// arpeggio (manual p.48): held keys play one after another. blue note value · ochre trigger mode · gray trigger
// pattern (four slots, ● hit / – pause) · orange hold; shifted: note length (n/16 of the note value) · type (the
// order) · pause / skip · swing. our reading of what the manual only names: trigger mode = when a new key restarts
// the run (ALL every key, FIRST only the first of a chord, LAST the run jumps to the newest note, RAND never: it
// stays on the grid); type = up · down · up-down · down-up · random · as played; pause / skip = the chance a
// trigger rests (left of centre) or skips a note (right).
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

/** note values in steps: 1/4 · 1/8 · 1/16 · 1/32 */
export const ARP_UNITS = [4, 2, 1, 0.5] as const
export const ARP_LABELS = ['1/4', '1/8', '1/16', '1/32'] as const
export const ARP_MODES = ['ALL', 'FIRST', 'LAST', 'RAND'] as const
export const ARP_TYPES = ['UP', 'DOWN', 'UP-DOWN', 'DOWN-UP', 'RANDOM', 'PLAYED'] as const

export interface ArpData {
  nv: number
  mode: number
  trig: number
  hold: boolean
  /** 1..16: sixteenths of the note value */
  gate: number
  type: number
  /** -10..10: pause (−) / skip (+) chance in tenths */
  pause: number
  swing: number
}

export function arpDefaults(): ArpData {
  return { nv: 1, mode: 0, trig: 0, hold: false, gate: 12, type: 0, pause: 0, swing: 0.5 }
}

/** the order notes are played in for a type */
export function arpOrder(keys: readonly number[], type: number): number[] {
  const up = [...keys].sort((a, b) => a - b)
  switch (type) {
    case 1:
      return up.reverse()
    case 2:
      return up.length < 3 ? up : [...up, ...up.slice(1, -1).reverse()]
    case 3: {
      const dn = [...up].reverse()
      return dn.length < 3 ? dn : [...dn, ...dn.slice(1, -1).reverse()]
    }
    case 5:
      return [...keys]
    default:
      return up
  }
}

export class ArpEngine extends Engine<ArpData> {
  readonly id = 'arpeggio' as const
  origin = 0
  run = false
  vel = 96
  /** added to the trigger count (trigger mode LAST jumps to the newest note) */
  hOff = 0
  private keys = new Latch()
  /** B14: each key's own velocity (a midi note's too, over the full midi range) [FW 1.2.5, 1.2.7] */
  private kv = new Map<number, number>()
  /** notes played, newest last, for the staff (screen) */
  readonly played: { at: number; key: number }[] = []

  unit(): number {
    return ARP_UNITS[clamp(this.data.nv, 0, ARP_UNITS.length - 1)]
  }

  held(): number[] {
    return this.keys.active(this.data.hold)
  }

  keyDown(k: number, vel: number, c: SeqCtx): boolean {
    const d = this.data
    const fresh = !this.run || !this.keys.down.length
    const wasRunning = this.run
    this.keys.press(k, d.hold)
    this.vel = vel
    this.kv.set(k, vel)
    if (!wasRunning) {
      this.origin = d.mode === 3 && c.tape ? 0 : c.next
      this.hOff = 0
    } else if (c.now - this.origin < this.unit()) {
      // a chord's keys rarely land together: keys within the first note join the run that just started
    } else if (d.mode === 0 || (d.mode === 1 && fresh)) {
      this.origin = c.next
      this.hOff = 0
    } else if (d.mode === 2) {
      // the next trigger plays the newest note
      const unit = this.unit()
      const mask = TRIGGERS[d.trig] ?? 15
      const n = Math.ceil((c.now - this.origin) / unit)
      const seq = arpOrder(this.held(), d.type)
      const at = seq.indexOf(k)
      if (at >= 0) this.hOff = at - hitsBefore(n, mask)
    }
    this.run = true
    return true
  }

  keyUp(k: number): void {
    this.keys.release(k)
    if (this.run && !this.held().length) {
      this.run = false
      this.now.all = true
    }
  }

  running(): boolean {
    return this.run
  }

  collect(from: number, to: number, c: SeqCtx, out: SeqNote[]): void {
    if (!this.run) return
    const d = this.data
    const seq = arpOrder(this.held(), d.type)
    if (!seq.length) return
    const unit = this.unit()
    const mask = TRIGGERS[d.trig] ?? 15
    const p = d.pause / 10
    forTicks(from, to, this.origin, unit, d.swing, (n, at) => {
      if (!triggerHit(mask, n)) return
      let h = hitsBefore(n, mask) + this.hOff
      const r = hash01(n * 7.13 + this.origin * 0.77)
      if (p < 0 && r < -p) return
      if (p > 0 && r < p) h++
      const key =
        d.type === 4 ? seq[Math.floor(hash01(h * 3.1 + 0.3) * seq.length) % seq.length] : seq[mod(h, seq.length)]
      out.push({ at, len: (unit * clamp(d.gate, 1, 16)) / 16, key, vel: this.kv.get(key) ?? this.vel })
      this.played.push({ at, key })
      if (this.played.length > 48) this.played.shift()
    })
  }

  turn(i: number, shift: boolean, delta: number): number {
    const d = this.data
    const n = this.knobs.take(`${i}${shift}`, delta)
    const edit = (f: () => void): void => {
      if (n) {
        f()
        this.changed()
      }
    }
    if (i === 0) {
      if (shift) {
        edit(() => (d.gate = clamp(d.gate + n, 1, 16)))
        return (d.gate - 1) / 15
      }
      edit(() => (d.nv = stepIndex(d.nv, n, ARP_UNITS.length)))
      return listValue(d.nv, ARP_UNITS.length)
    }
    if (i === 1) {
      if (shift) {
        edit(() => (d.type = stepIndex(d.type, n, ARP_TYPES.length)))
        return listValue(d.type, ARP_TYPES.length)
      }
      edit(() => (d.mode = stepIndex(d.mode, n, ARP_MODES.length)))
      return listValue(d.mode, ARP_MODES.length)
    }
    if (i === 2) {
      if (shift) {
        edit(() => (d.pause = clamp(d.pause + n, -10, 10)))
        return (d.pause + 10) / 20
      }
      edit(() => (d.trig = stepIndex(d.trig, n, TRIGGERS.length)))
      return listValue(d.trig, TRIGGERS.length)
    }
    if (shift) {
      d.swing = clamp(Math.round((d.swing + delta * 0.5) * 100) / 100, 0.5, 0.75)
      this.changed()
      return (d.swing - 0.5) * 4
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
    if (shift) return [(d.gate - 1) / 15, listValue(d.type, ARP_TYPES.length), (d.pause + 10) / 20, (d.swing - 0.5) * 4]
    return [
      listValue(d.nv, ARP_UNITS.length),
      listValue(d.mode, ARP_MODES.length),
      listValue(d.trig, TRIGGERS.length),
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
    this.origin = tape && this.data.mode === 3 ? 0 : this.origin + d
  }
}
