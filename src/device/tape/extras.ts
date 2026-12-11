// parity B16, the tape's extras as plain numbers (no stores, no audio, node-tested in tests/tape2.test.ts):
//   · the lifted head [FW 1.2.5]: the head moved by hand, which notes it crosses, the scrub's rate and grains
//   · shift + ← / → while looping: the loop moves by its own length (og)
//   · a lifted clipboard's mix (levels, pans, mutes [FW 1.2.5]) for a drop into the sampler
//   · memo blends (M1 + M2 held) including the mixer's values (og: memo in the mixer)
import type { Clipboard, Memo, MixerMemo, Quad } from './store'

// ---------------------------------------------------------------- the lifted head

/** a knob turn moves the lifted head this many steps per full turn (same as the scrub) */
export const HAND_STEPS = 64
/** the scrub's playback rate is held inside these (a hand can't rock a reel faster) */
export const SCRUB_RATE_MIN = 0.05
export const SCRUB_RATE_MAX = 4
/** one grain of recorded audio per tick, this long (s), overlapping the next */
export const GRAIN_SEC = 0.06

/** the head moved by hand, kept on the tape */
export function handHead(head: number, by: number, len: number): number {
  const top = Math.max(0, len - 1e-3)
  return Math.max(0, Math.min(top, head + (Number.isFinite(by) ? by : 0)))
}

export interface ScrubNote {
  step: number
  length: number
}

/** the notes the head crosses moving from `from` to `to`: forward = their start passes under it, backward = their
 *  end does (reversed tape plays a note from its end) */
export function scrubNotes<N extends ScrubNote>(notes: readonly N[], from: number, to: number): N[] {
  if (!(Math.abs(to - from) > 1e-9)) return []
  const out: N[] = []
  if (to > from) {
    for (const n of notes) if (n.step > from + 1e-9 && n.step <= to + 1e-9) out.push(n)
  } else {
    for (const n of notes) {
      const e = n.step + Math.max(0.05, n.length || 0.25)
      if (e < from - 1e-9 && e >= to - 1e-9) out.push(n)
    }
  }
  return out
}

/** the hand's speed (steps / s) smoothed over ticks: fast to follow a turn, slower to settle */
export function handVelocity(prev: number, moved: number, dtSec: number): number {
  const v = dtSec > 0 ? moved / dtSec : 0
  const k = Math.abs(v) > Math.abs(prev) ? 0.6 : 0.3
  const next = prev + (v - prev) * k
  return Math.abs(next) < 0.05 ? 0 : next
}

/** the scrub heard as a speed ratio of playing at 100 % (sign = direction) */
export function scrubRatio(velocity: number, playRate: number): number {
  if (!(playRate > 0) || !Number.isFinite(velocity)) return 0
  return velocity / playRate
}

/** a grain of a recorded take under the head: where to read the buffer (s), at what rate, which way.
 *  `stepSec` = the buffer's seconds per step, `velocity` = the hand's steps per second */
export function grainOf(
  take: { start: number },
  layerFrom: number,
  head: number,
  stepSec: number,
  durationSec: number,
  velocity: number,
): { offset: number; rate: number; reversed: boolean } | null {
  if (!(stepSec > 0) || !(Math.abs(velocity) > 1e-3)) return null
  const pos = (layerFrom + (head - take.start)) * stepSec
  if (pos < 0 || pos > durationSec) return null
  const reversed = velocity < 0
  const rate = Math.max(SCRUB_RATE_MIN, Math.min(SCRUB_RATE_MAX, Math.abs(velocity) * stepSec))
  return { offset: reversed ? durationSec - pos : pos, rate, reversed }
}

// ---------------------------------------------------------------- the loop

/** shift + ← / → while looping: the loop moves one loop length that way (og); it never goes before the start */
export function movedLoop(
  loop: { in: number | null; out: number | null },
  dir: -1 | 1,
  limit = Infinity,
): { in: number; out: number } | null {
  if (loop.in === null || loop.out === null || !(loop.out > loop.in)) return null
  const len = loop.out - loop.in
  let a = loop.in + dir * len
  if (a < 0) a = 0
  if (a + len > limit) a = Math.max(0, limit - len)
  if (Math.abs(a - loop.in) < 1e-9) return null
  return { in: a, out: a + len }
}

// ---------------------------------------------------------------- a clipboard's mix

/** level → gain (0.8 = unity, the fader's rest), as the merge drop uses it */
const levelGain = (level: number): number => (Number.isFinite(level) ? Math.max(0, Math.min(1.6, level / 0.8)) : 1)

/** per lifted track: its gain into the left / right of a mixdown (the lifted levels, pans and mutes [FW 1.2.5]);
 *  null = not lifted or muted when lifted */
export function clipMix(
  clip: Pick<Clipboard, 'tracks' | 'levels' | 'pans' | 'muted'>,
): ({ left: number; right: number } | null)[] {
  return clip.tracks.map((t, i) => {
    if (!t || !t.length || clip.muted?.[i]) return null
    const g = levelGain(clip.levels[i] ?? 0.8)
    const p = Math.max(-1, Math.min(1, clip.pans?.[i] ?? 0))
    // balance: the centre keeps both sides at full, a side turns the other one down
    return { left: g * Math.min(1, 1 - p), right: g * Math.min(1, 1 + p) }
  })
}

// ---------------------------------------------------------------- memo blends

const mid = (a: number, b: number): number => (a + b) / 2
const midQ = (a: Quad, b: Quad): Quad => a.map((v, i) => mid(v, b[i])) as Quad

export function blendMixer(a: MixerMemo, b: MixerMemo): MixerMemo {
  return {
    level: midQ(a.level, b.level),
    pan: midQ(a.pan, b.pan),
    eq: {
      low: mid(a.eq.low, b.eq.low),
      mid: mid(a.eq.mid, b.eq.mid),
      high: mid(a.eq.high, b.eq.high),
      amount: mid(a.eq.amount, b.eq.amount),
    },
    out: {
      left: mid(a.out.left, b.out.left),
      right: mid(a.out.right, b.out.right),
      drive: mid(a.out.drive, b.out.drive),
      release: mid(a.out.release, b.out.release),
    },
    fx: midQ(a.fx, b.fx),
  }
}

/** M1 + M2 held: halfway between the two memories (a mixer memory blends with the other's, or stands alone) */
export function blendMemo(a: Memo, b: Memo): Memo {
  const m: Memo = {
    speed: mid(a.speed, b.speed),
    recLevel: mid(a.recLevel, b.recLevel),
    recPan: mid(a.recPan, b.recPan),
  }
  if (a.mixer && b.mixer) m.mixer = blendMixer(a.mixer, b.mixer)
  else if (a.mixer || b.mixer) m.mixer = a.mixer ?? b.mixer
  return m
}
