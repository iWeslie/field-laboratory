// arpeggiators: chord-tone arps (synthwave, chiptune) and step sequences (techno acid lines, glitch).
import type { NoteEvent } from '../core/types'
import { harmAt, push, type Ctx, type Harm } from './ctx'
import type { Rng } from './rng'
import { foldInto, mod } from './theory'

export type ArpOrder = 'up' | 'down' | 'updown' | 'broken' | 'random' | 'pinky'

export interface ArpOptions {
  order: ArpOrder
  /** steps per note (1 = 16ths, 2 = 8ths, 0.5 = 32nds) */
  rate: number
  octaves: 1 | 2 | 3
  lo: number
  hi: number
  gate: number
  /** base velocity */
  vel: number
  /** accent every n notes (0 = none) */
  accentEvery: number
  /** random holes 0..1 */
  holes: number
  /** random ratchet probability per note (glitch) */
  ratchet?: number
}

/** ascending arp pool for a chord: voiced tones folded into range, repeated over octaves */
export function arpPool(h: Harm, lo: number, hi: number, octaves: number): number[] {
  const base = [...new Set(h.tones.map((pc) => foldInto(lo + mod(pc - lo, 12), lo, hi)))].sort((a, b) => a - b)
  const pool: number[] = []
  for (let o = 0; o < octaves; o++) for (const p of base) if (p + o * 12 <= hi) pool.push(p + o * 12)
  return pool.length ? [...new Set(pool)].sort((a, b) => a - b) : [foldInto(lo + mod(h.root - lo, 12), lo, hi)]
}

/** index sequence for an order over a pool of n notes */
function sequence(order: ArpOrder, n: number, rng: Rng): number[] {
  const up = Array.from({ length: n }, (_, i) => i)
  switch (order) {
    case 'up':
      return up
    case 'down':
      return up.slice().reverse()
    case 'updown':
      return n > 2 ? up.concat(up.slice(1, -1).reverse()) : up
    case 'broken': {
      // broken thirds / alberti-style: 0 2 1 3 2 4 ... ending (n-2, n-1); never repeats a note back-to-back
      if (n < 3) return up
      const out: number[] = []
      for (let i = 0; i < n - 2; i++) out.push(i, i + 2)
      out.push(n - 2, n - 1)
      return out
    }
    case 'pinky': {
      // alternate with the top note, a classic synth-pop move
      const out: number[] = []
      for (let i = 0; i < n - 1; i++) out.push(i, n - 1)
      return out.length ? out : [0]
    }
    case 'random':
      return rng.shuffle(up)
  }
}

/** play an arp from start to end (steps), following the harmony */
export function arpeggiate(out: NoteEvent[], ctx: Ctx, start: number, end: number, o: ArpOptions, rng: Rng): void {
  let i = 0
  let curHarm: Harm | null = null
  let pool: number[] = []
  let seq: number[] = []
  for (let t = start; t < end - 1e-6; t += o.rate) {
    const h = harmAt(ctx, t)
    if (h !== curHarm) {
      curHarm = h
      pool = arpPool(h, o.lo, o.hi, o.octaves)
      seq = sequence(o.order, pool.length, rng)
      // keep the arp running through chord changes instead of restarting
      i = i % Math.max(1, seq.length)
    }
    if (o.holes > 0 && rng.chance(o.holes)) {
      i++
      continue
    }
    const p = pool[seq[i % seq.length]]
    const accent = o.accentEvery > 0 && i % o.accentEvery === 0 ? 1.15 : 1
    const v = o.vel * accent + rng.jitter() * 6
    if (o.ratchet && rng.chance(o.ratchet)) {
      const n = rng.pick([2, 3, 4])
      for (let k = 0; k < n; k++) push(out, ctx, t + (k * o.rate) / n, (o.rate / n) * 0.8, p, v * (1 - k * 0.12))
    } else {
      push(out, ctx, t, o.rate * o.gate, p, v)
    }
    i++
  }
}

/** a 16-step cell: chord-tone index (0 root, 1 third, 2 fifth, 3 seventh), octave, or -1 rest */
export interface SeqCell {
  tone: number[]
  oct: number[]
  accent: boolean[]
  /** legato into the next step (acid slide) */
  slide: boolean[]
}

export function makeSeqCell(rng: Rng, densityHint: number): SeqCell {
  const tone: number[] = []
  const oct: number[] = []
  const accent: boolean[] = []
  const slide: boolean[] = []
  for (let s = 0; s < 16; s++) {
    const strong = s % 4 === 0
    const rest = !strong && rng.chance(0.55 - densityHint * 0.35)
    tone.push(rest ? -1 : strong && rng.chance(0.6) ? 0 : rng.weighted([0, 1, 2, 3], [4, 2, 3, 1]))
    oct.push(rng.chance(0.22) ? 1 : 0)
    accent.push(rng.chance(strong ? 0.5 : 0.2))
    slide.push(rng.chance(0.18))
  }
  if (tone[0] < 0) tone[0] = 0
  return { tone, oct, accent, slide }
}

/** play a step sequence over the harmony (acid / glitch lines) */
export function playSeq(
  out: NoteEvent[],
  ctx: Ctx,
  start: number,
  end: number,
  cell: SeqCell,
  lo: number,
  hi: number,
  vel: number,
  rng: Rng,
  mutate = 0,
): void {
  for (let t = start; t < end; t++) {
    const s = mod(t - start, 16)
    let tone = cell.tone[s]
    if (mutate > 0 && rng.chance(mutate)) tone = tone < 0 ? rng.int(0, 2) : rng.chance(0.5) ? -1 : rng.int(0, 3)
    if (tone < 0) continue
    const h = harmAt(ctx, t)
    const pc = h.tones[Math.min(tone, h.tones.length - 1)]
    const p = foldInto(lo + mod(pc - lo, 12) + cell.oct[s] * 12, lo, hi)
    const len = cell.slide[s] ? 0.98 : 0.55
    push(out, ctx, t, len, p, (cell.accent[s] ? vel * 1.2 : vel * 0.85) + rng.jitter() * 5)
  }
}
