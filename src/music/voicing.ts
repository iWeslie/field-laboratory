// chord voicing with voice leading: pick the inversion / spread nearest the previous chord
// inside a comfortable keyboard range (~C3–C5).
import { QUALITIES, mod, type Quality } from './theory'

export interface VoicingOptions {
  /** lowest allowed pitch (default C3 = 48) */
  lo?: number
  /** highest allowed pitch (default D5 = 74) */
  hi?: number
  /** max simultaneous voices (default 4) */
  maxVoices?: number
  /** allow dropping the root (bass has it) for extended chords */
  rootless?: boolean
  /** preferred centre of gravity (default 60) */
  center?: number
}

/** reduce a chord's intervals to at most `max` voices, dropping 5th, then root, then 11th */
function reduceIntervals(quality: Quality, max: number, rootless: boolean): number[] {
  let ivs = QUALITIES[quality].intervals.map((i) => mod(i, 12))
  ivs = ivs.filter((v, i) => ivs.indexOf(v) === i)
  const dropOrder = rootless ? [7, 0, 5, 6] : [7, 5]
  for (const d of dropOrder) {
    if (ivs.length <= max) break
    // never drop the 5th of a dim / aug-ish chord or the 4th of a sus chord, those define it
    if (d === 7 && (quality === 'sus2' || quality === 'sus4' || quality === '5')) continue
    if (d === 5 && (quality === 'sus4' || quality === '7sus4')) continue
    ivs = ivs.filter((v) => v !== d)
  }
  // a 9th chord with root dropped keeps 3 7 9 (+5) — classic rootless voicing
  return ivs.slice(0, Math.max(2, max))
}

/** all close-position stacks + drop-2 spreads of the pitch classes within [lo, hi] */
function candidates(pcs: number[], lo: number, hi: number): number[][] {
  const out: number[][] = []
  const n = pcs.length
  for (let rot = 0; rot < n; rot++) {
    const order = pcs.slice(rot).concat(pcs.slice(0, rot))
    for (let base = lo - 12; base <= hi; base += 12) {
      const stack: number[] = []
      let prev = -Infinity
      for (const pc of order) {
        let p = base + mod(pc - base, 12)
        while (p <= prev) p += 12
        stack.push(p)
        prev = p
      }
      if (stack[0] >= lo && stack[n - 1] <= hi) out.push(stack)
      // drop-2: second highest voice down an octave (opens up 4-note chords)
      if (n >= 4) {
        const d2 = stack.slice()
        d2[n - 2] -= 12
        d2.sort((a, b) => a - b)
        if (d2[0] >= lo && d2[n - 1] <= hi) out.push(d2)
      }
    }
  }
  return out
}

/** distance between two voicings (sorted), tolerant of different sizes */
function motion(a: number[], b: number[]): number {
  if (a.length === b.length) {
    let s = 0
    for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i])
    return s
  }
  let s = 0
  for (const p of a) {
    let m = Infinity
    for (const q of b) m = Math.min(m, Math.abs(p - q))
    s += m
  }
  return s + 2
}

/** penalty for muddy close intervals in the low register */
function mud(v: number[]): number {
  let s = 0
  for (let i = 1; i < v.length; i++) {
    const iv = v[i] - v[i - 1]
    if (v[i - 1] < 53 && iv <= 3) s += 6
    if (iv === 1) s += 3
  }
  return s
}

/**
 * voice a chord nearest to `prev`. returns ascending midi pitches.
 * the root is always available in the result's pitch classes unless rootless was requested.
 */
export function voiceChord(root: number, quality: Quality, prev: number[] | null, opts: VoicingOptions = {}): number[] {
  const lo = opts.lo ?? 48
  const hi = opts.hi ?? 74
  const center = opts.center ?? 60
  const ivs = reduceIntervals(quality, opts.maxVoices ?? 4, opts.rootless ?? false)
  const pcs = ivs.map((i) => mod(root + i, 12))
  let cands = candidates(pcs, lo, hi)
  if (cands.length === 0) cands = candidates(pcs, lo - 12, hi + 12)
  if (cands.length === 0) return pcs.map((pc) => 48 + pc).sort((a, b) => a - b)
  let best = cands[0]
  let bestCost = Infinity
  for (const c of cands) {
    const mean = c.reduce((a, b) => a + b, 0) / c.length
    let cost = Math.abs(mean - center) * (prev ? 0.35 : 1) + mud(c)
    if (prev && prev.length) {
      cost += motion(c, prev)
      // keep the top voice smooth, it is what the ear follows
      cost += Math.abs(c[c.length - 1] - prev[prev.length - 1]) * 0.5
    } else if (mod(c[0] - root, 12) !== 0) {
      cost += 2
    }
    if (cost < bestCost) {
      bestCost = cost
      best = c
    }
  }
  const out = best.slice()
  // power chords / dyads: add the octave so they still sound like a chord
  if (out.length === 2 && out[0] + 12 <= hi + 5 && !out.includes(out[0] + 12)) out.push(out[0] + 12)
  return out.sort((a, b) => a - b)
}
