// the seven sequencers (parity B7, manual pp.47–51) share this: time in steps (1 step = one 16th, the transport's
// unit), notes as *key numbers* (0 = the keyboard's lowest key, F; the runtime turns a key into a synth pitch with
// the octave, or into a drum voice), the trigger patterns, swing, the knob detents and the hold latch.
// everything here is pure (no audio, no stores) so node tests drive the engines directly.

export type SeqId = 'arpeggio' | 'endless' | 'finger' | 'hold' | 'pattern' | 'sketch' | 'tombola'
/** the browser's order (manual p.47) */
export const SEQ_IDS: SeqId[] = ['arpeggio', 'endless', 'finger', 'hold', 'pattern', 'sketch', 'tombola']

/** the key a sequence is written against: c, the 8th key (pressing it plays a pattern as entered) */
export const ROOT = 7
export const KEYS = 24

/** what the runtime tells an engine about time */
export interface SeqCtx {
  /** the clock's step now (float) */
  now: number
  /** the next whole step (where a fresh run starts on the 16th grid) */
  next: number
  /** seconds per step at the current tempo */
  stepSec: number
  /** the tape is playing: runs lock to its bar grid */
  tape: boolean
  /** drum mode: no transposition, keys are drum voices */
  drum: boolean
}

/** one sequenced note: starts at `at` (steps), lasts `len` steps */
export interface SeqNote {
  at: number
  len: number
  key: number
  vel: number
}

/** what a key / knob / clear did right now (drained by the runtime after every gesture) */
export interface SeqNow {
  on: SeqNote[]
  /** keys to silence now */
  cut: number[]
  /** silence everything this engine started */
  all: boolean
}

export const mod = (n: number, m: number): number => ((n % m) + m) % m
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)

/** a stable 0..1 hash (pause / skip, random order) */
export function hash01(n: number): number {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453
  return s - Math.floor(s)
}

// ---------------------------------------------------------------- trigger patterns

/** four slots, a set bit = a trigger (drawn ● for a hit, – for a pause, manual p.48 `●–●●`). all hits first, then
 *  by fewer hits */
export const TRIGGERS: number[] = (() => {
  const all: number[] = []
  for (let m = 1; m < 16; m++) all.push(m)
  const pc = (m: number): number => ((m >> 3) & 1) + ((m >> 2) & 1) + ((m >> 1) & 1) + (m & 1)
  return all.sort((a, b) => pc(b) - pc(a) || b - a)
})()

export function triggerHit(mask: number, slot: number): boolean {
  return ((mask >> (3 - mod(slot, 4))) & 1) === 1
}

/** how many triggers fired before tick n (n may be negative) */
export function hitsBefore(n: number, mask: number): number {
  let per = 0
  for (let j = 0; j < 4; j++) if (triggerHit(mask, j)) per++
  const full = Math.floor(n / 4)
  let h = full * per
  for (let j = 0; j < n - full * 4; j++) if (triggerHit(mask, j)) h++
  return h
}

// ---------------------------------------------------------------- ticks + swing

/** the off-beat of each pair moves by this many units: 50% is straight, 75% a dotted feel, 25% early */
export function swingDelay(swing: number, unit: number): number {
  return unit * (2 * swing - 1)
}

/** every tick n of a grid (origin + n·unit, odd ticks swung) that falls in [from, to) */
export function forTicks(
  from: number,
  to: number,
  origin: number,
  unit: number,
  swing: number,
  fn: (n: number, at: number) => void,
): void {
  if (!(unit > 0) || !(to > from)) return
  const d = swingDelay(swing, unit)
  const n0 = Math.floor((from - origin) / unit) - 1
  const n1 = Math.ceil((to - origin) / unit) + 1
  for (let n = n0; n <= n1; n++) {
    const at = origin + n * unit + (mod(n, 2) === 1 ? d : 0)
    if (at >= from && at < to) fn(n, at)
  }
}

// ---------------------------------------------------------------- knobs

/** knob travel per detent (a full drag of the knob is ~25 detents) */
export const DETENT = 0.04

/** whole detents out of knob deltas; fractions carry over per knob */
export class Detents {
  private acc = new Map<string, number>()
  take(key: string, delta: number, per = DETENT): number {
    const v = (this.acc.get(key) ?? 0) + delta
    const n = v > 0 ? Math.floor(v / per) : Math.ceil(v / per)
    this.acc.set(key, v - n * per)
    return n
  }
}

/** step through a list by n, clamped */
export const stepIndex = (i: number, n: number, len: number): number => clamp(i + n, 0, len - 1)

/** a knob's drawn position for a list index */
export const listValue = (i: number, len: number): number => (len > 1 ? i / (len - 1) : 0)

// ---------------------------------------------------------------- the hold latch

/** the keys a sequencer follows: the ones down, or with hold the last chord played (a new chord after letting go
 *  of every key replaces it) */
export class Latch {
  down: number[] = []
  latched: number[] = []
  press(k: number, hold: boolean): void {
    if (hold && this.down.length === 0) this.latched = []
    this.down = this.down.filter((x) => x !== k)
    this.down.push(k)
    if (hold && !this.latched.includes(k)) this.latched.push(k)
  }
  release(k: number): void {
    this.down = this.down.filter((x) => x !== k)
  }
  /** hold turned off: only what is down stays */
  unhold(): void {
    this.latched = []
  }
  active(hold: boolean): number[] {
    return hold ? this.latched : this.down
  }
  clear(): void {
    this.down = []
    this.latched = []
  }
}

// ---------------------------------------------------------------- the engine contract

export abstract class Engine<D = unknown> {
  abstract readonly id: SeqId
  data: D
  readonly now: SeqNow = { on: [], cut: [], all: false }
  /** called after the stored notes / params change (persistence) */
  onChange: () => void = () => {}
  protected knobs = new Detents()

  constructor(data: D) {
    this.data = data
  }

  /** a key went down. false = not taken (the key plays the sound as usual) */
  abstract keyDown(k: number, vel: number, c: SeqCtx, shift: boolean): boolean
  /** a key it took went up */
  abstract keyUp(k: number, c: SeqCtx): void
  /** wants the clock */
  abstract running(): boolean
  /** the notes starting in [from, to) */
  abstract collect(from: number, to: number, c: SeqCtx, out: SeqNote[]): void
  /** an encoder turn (i = 0..3 blue · ochre · gray · orange); returns the knob's drawn position 0..1 */
  abstract turn(i: number, shift: boolean, delta: number, c: SeqCtx): number
  /** the knob positions to show when the page opens (blue · ochre · gray · orange) */
  abstract knobs4(shift: boolean): [number, number, number, number]
  /** an encoder tap; true when taken */
  tap(_i: number, _shift: boolean, _c: SeqCtx): boolean {
    return false
  }
  /** ● on the sequencer screen; true when taken */
  clear(_c: SeqCtx): boolean {
    return false
  }
  /** shift + ← on the sequencer screen; true when taken */
  back(_c: SeqCtx): boolean {
    return false
  }
  /** the run stops (sequencer off, the mode changed): forget the keys, silence */
  stop(): void {
    this.now.all = true
  }
  /** the clock moved to another time base (the tape started / stopped): `d` steps were added to every time */
  rebase(_d: number, _tape: boolean): void {}
  /** whether the hold latch is on (the HOLD tag) */
  abstract holding(): boolean

  drain(): SeqNow {
    const out = { on: this.now.on.splice(0), cut: this.now.cut.splice(0), all: this.now.all }
    this.now.all = false
    return out
  }

  protected changed(): void {
    this.onChange()
  }

  protected hit(at: number, key: number, vel: number, len = 1): void {
    this.now.on.push({ at, len, key, vel })
  }
}
