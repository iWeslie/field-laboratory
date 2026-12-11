// seeded prng (mulberry32) with helpers. every random decision in the composer goes through this,
// so the same seed always yields the same song.

/** 32-bit hash of a string or number (fnv-1a + avalanche), used to derive child streams */
export function hash32(x: number | string): number {
  const s = typeof x === 'number' ? `n${x}` : x
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

/** a fresh random seed (non-deterministic), 1..2^31-1 */
export function randomSeed(): number {
  const n = Math.floor(Math.random() * 0x7ffffffe) + 1
  return n
}

export class Rng {
  private state: number

  constructor(public seed: number) {
    // normalise any number (floats, negatives, NaN) into a 32-bit state
    const s = Number.isFinite(seed) ? Math.floor(seed) : 0
    this.state = s >>> 0
  }

  /** float in [0,1) */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0
    let t = this.state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  /** int in [min, max] inclusive */
  int(min: number, max: number): number {
    const lo = Math.ceil(Math.min(min, max))
    const hi = Math.floor(Math.max(min, max))
    if (hi <= lo) return lo
    return lo + Math.floor(this.next() * (hi - lo + 1))
  }

  /** float in [min, max) */
  range(min: number, max: number): number {
    return min + this.next() * (max - min)
  }

  chance(p: number): boolean {
    if (p <= 0) return false
    if (p >= 1) return true
    return this.next() < p
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('rng.pick: empty list')
    return items[Math.floor(this.next() * items.length)]
  }

  weighted<T>(items: readonly T[], weights: readonly number[]): T {
    if (items.length === 0) throw new Error('rng.weighted: empty list')
    let total = 0
    for (let i = 0; i < items.length; i++) total += Math.max(0, weights[i] ?? 0)
    if (total <= 0) return this.pick(items)
    let r = this.next() * total
    for (let i = 0; i < items.length; i++) {
      r -= Math.max(0, weights[i] ?? 0)
      if (r < 0) return items[i]
    }
    return items[items.length - 1]
  }

  shuffle<T>(items: readonly T[]): T[] {
    const out = items.slice()
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1))
      const tmp = out[i]
      out[i] = out[j]
      out[j] = tmp
    }
    return out
  }

  /** derive an independent child stream; does not advance this stream */
  fork(salt: number | string): Rng {
    return new Rng(hash32(`${this.seed >>> 0}:${salt}`))
  }

  /** gaussian-ish value (sum of 3 uniforms), mean 0, roughly -1..1 */
  jitter(): number {
    return (this.next() + this.next() + this.next() - 1.5) / 1.5
  }
}
