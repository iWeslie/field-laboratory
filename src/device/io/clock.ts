// the node-testable part of midi sync (parity B14): following an incoming midi clock (24 ppqn) through jitter, the
// transport messages (start / continue / stop / song position), the phase trim that keeps the tape on the clock,
// the sys page's OUT filters and spp origin as a filter on outgoing bytes, and the ctrl mode's messages. no stores,
// no audio.
import type { FilterMode } from './pure'

/** midi clock: pulses per quarter note; one 16th step = 6 pulses */
export const PPQN = 24
export const PULSES_PER_STEP = PPQN / 4
/** no pulse for this long: the clock is gone (the link goes dark, the follower starts over) */
export const CLOCK_LOST_MS = 400
/** pulses kept for the tempo estimate (two beats) */
const WINDOW = 48
/** the newest pulses checked against the estimate: a real tempo change drops the older ones */
const RECENT = 12
const CHANGE = 0.08
/** the estimate's own smoothing per pulse */
const SMOOTH = 0.25

export const BPM_MIN = 20
export const BPM_MAX = 400

/** least-squares slope (ms per pulse) of evenly numbered pulse times */
function slope(ts: readonly number[]): number {
  const n = ts.length
  if (n < 2) return NaN
  const mx = (n - 1) / 2
  let my = 0
  for (const t of ts) my += t
  my /= n
  let sxy = 0
  let sxx = 0
  for (let i = 0; i < n; i++) {
    sxy += (i - mx) * (ts[i] - my)
    sxx += (i - mx) * (i - mx)
  }
  return sxy / sxx
}

/** an incoming midi clock: its tempo (smoothed over the jitter of usb / ble timestamps) and, once started, where it
 *  is (in 16th steps from where start / continue / song position put it) */
export class ClockFollower {
  /** recent pulse times (ms), contiguous (a gap or a tempo change starts over) */
  private ts: number[] = []
  lastAt = -Infinity
  /** the smoothed tempo, null until enough pulses came */
  bpm: number | null = null
  /** a start / continue was received (until stop) */
  running = false
  /** where the clock is while stopped, and where the run started (steps) */
  origin = 0
  /** pulses since start / continue */
  count = 0
  /** every pulse ever (tests, the monitor) */
  total = 0

  /** one clock tick (0xf8) at `t` ms */
  pulse(t: number): void {
    const dt = t - this.lastAt
    if (!(dt > 0) || dt > CLOCK_LOST_MS) this.ts = []
    else if (this.ts.length >= 3) {
      // pulses missing (a gap of several) or a burst stamped at one moment restart the window; a pulse a bit late or
      // early is only jitter
      const per = slope(this.ts)
      if (Number.isFinite(per) && (dt > per * 2.5 || dt < per * 0.3)) this.ts = []
    }
    this.ts.push(t)
    if (this.ts.length > WINDOW) this.ts.shift()
    this.lastAt = t
    this.total++
    if (this.running) this.count++
    this.estimate()
  }

  private estimate(): void {
    const ts = this.ts
    if (ts.length < 7) return
    let per = slope(ts)
    if (ts.length > RECENT + 4) {
      const recent = slope(ts.slice(-RECENT))
      if (Math.abs(recent - per) / per > CHANGE) {
        // the tempo moved: the old pulses no longer count
        this.ts = ts.slice(-RECENT)
        per = recent
        this.bpm = 60000 / (per * PPQN)
      }
    }
    if (!(per > 0)) return
    const raw = 60000 / (per * PPQN)
    if (!(raw >= BPM_MIN && raw <= BPM_MAX)) return
    this.bpm = this.bpm === null ? raw : this.bpm + (raw - this.bpm) * SMOOTH
  }

  /** ms between pulses now (the estimate, else 120 bpm) */
  pulseMs(): number {
    return 60000 / ((this.bpm ?? 120) * PPQN)
  }

  /** pulses are arriving */
  active(t: number): boolean {
    return t - this.lastAt < CLOCK_LOST_MS
  }

  /** midi start: from the origin, on the next pulse */
  start(): void {
    this.origin = 0
    this.count = 0
    this.running = true
  }

  /** midi continue: from where the clock stopped / song position put it, on the next pulse */
  resume(): void {
    this.count = 0
    this.running = true
  }

  /** midi stop: the position holds */
  stop(t: number): void {
    if (this.running) this.origin = this.position(t)
    this.running = false
    this.count = 0
  }

  /** song position pointer (16ths = steps) */
  songPosition(steps: number): void {
    this.origin = Math.max(0, steps)
    this.count = 0
  }

  /** the clock's step at `t`: the first pulse after start is the origin, then 1/6 step per pulse */
  position(t: number): number {
    if (!this.running || this.count === 0) return this.origin
    const frac = Math.min(1, Math.max(0, (t - this.lastAt) / this.pulseMs()))
    return this.origin + (this.count - 1 + frac) / PULSES_PER_STEP
  }

  reset(): void {
    this.ts = []
    this.lastAt = -Infinity
    this.bpm = null
    this.running = false
    this.origin = 0
    this.count = 0
    this.total = 0
  }
}

/** the tempo the device follows: whole tenths, and a hysteresis so a tenth of jitter doesn't flicker */
export function followBpm(current: number, estimate: number | null): number | null {
  if (estimate === null || !Number.isFinite(estimate)) return null
  const e = Math.min(BPM_MAX, Math.max(BPM_MIN, estimate))
  if (Math.abs(e - current) < 0.15) return null
  return Math.round(e * 10) / 10
}

/** the tape's tempo trim that pulls it onto the clock over about a beat: `err` steps behind (+) or ahead (−) of
 *  it. null = too far off to trim: jump there */
export function phaseTrim(err: number): number | null {
  if (!Number.isFinite(err)) return 1
  if (Math.abs(err) > 1.5) return null
  if (Math.abs(err) < 0.02) return 1
  return 1 + Math.max(-0.04, Math.min(0.04, err / 8))
}

/** song position pointer bytes → steps (16ths) */
export const sppSteps = (lsb: number, msb: number): number => ((msb & 0x7f) << 7) | (lsb & 0x7f)

/** where a received position lands on the tape: from its start, or from the loop in [FW 1.7.0] */
export function sppToTape(steps: number, origin: 'TAPE' | 'LOOP', loopIn: number | null): number {
  return Math.max(0, steps + (origin === 'LOOP' && loopIn !== null ? loopIn : 0))
}

// ---------------------------------------------------------------- what goes out (com → sys → midi)

export interface OutFilters {
  clock: FilterMode
  notes: FilterMode
  other: FilterMode
  spp: 'TAPE' | 'LOOP'
}

const out = (m: FilterMode): boolean => m === 'BOTH' || m === 'OUT'

/** what the OUT filters let out of the device, and the spp origin applied: null = filtered. clock = 0xf8 and, since
 *  [FW 1.6.9], start / continue / stop / song position; notes = note on (a note off always goes, so nothing hangs);
 *  other = cc, program change, pitch bend, pressure (all notes / sound off always go). sysex is never filtered. */
export function filterOut(data: readonly number[], f: OutFilters, loopIn: number | null): number[] | null {
  const st = data[0] ?? 0
  if (st >= 0xf8 || st === 0xf2) {
    if (st === 0xfe || st === 0xff) return [...data]
    if (!out(f.clock)) return null
    if (st === 0xf2 && f.spp === 'LOOP' && loopIn !== null && data.length >= 3) {
      const v = Math.max(0, sppSteps(data[1], data[2]) - Math.round(loopIn))
      return [0xf2, v & 0x7f, (v >> 7) & 0x7f]
    }
    return [...data]
  }
  if (st >= 0xf0) return [...data]
  const type = st & 0xf0
  if (type === 0x90) {
    if ((data[2] ?? 0) === 0) return [...data]
    return out(f.notes) ? [...data] : null
  }
  if (type === 0x80) return [...data]
  if (type === 0xb0 && (data[1] === 120 || data[1] === 123)) return [...data]
  return out(f.other) ? [...data] : null
}

// ---------------------------------------------------------------- ctrl mode (com → T2)

/** a key's note in ctrl mode: the keyboard's F from note 53, shifted by the page's octave */
export function ctrlNote(index: number, octave: number): number {
  return Math.max(0, Math.min(127, 53 + index + 12 * Math.round(octave)))
}

/** encoder push in ctrl mode: the original OP–1's table (blue · ochre · gray · orange) *(og)* */
export const CTRL_PUSH_CC = [64, 65, 66, 67] as const

/** a relative encoder's value for n detents: 1..7 clockwise, 127..121 counter-clockwise */
export function relativeValue(n: number): number {
  const k = Math.max(1, Math.min(7, Math.abs(Math.round(n))))
  return n > 0 ? k : 128 - k
}
