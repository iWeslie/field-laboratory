// tiny seeded prng (mulberry32) private to perform/, so choreography never depends on other modules.

/** fnv-1a 32 bit string hash */
export function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export class Dice {
  private s: number

  constructor(seed: number) {
    this.s = seed >>> 0 || 0x9e3779b9
  }

  /** float in [0,1) */
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  chance(p: number): boolean {
    return this.next() < p
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next()
  }

  /** int in [min, max] inclusive */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1))
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.min(items.length - 1, Math.floor(this.next() * items.length))]
  }
}

/** an independent stream per purpose: changing one decision never reshuffles the others */
export function dice(seed: number, ...salt: (string | number)[]): Dice {
  return new Dice(hash(`${seed >>> 0}:${salt.join(':')}`))
}
