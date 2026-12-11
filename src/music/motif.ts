// melodic motifs: rhythm cells + chord-relative contour, and the variation operators applied to them.
import type { StyleId } from '../core/types'
import type { Rng } from './rng'

/** one note of a motif, relative to the motif start */
export interface MotifNote {
  at: number
  len: number
  /** 'chord': land on chord tone `ct`; 'step': move `move` scale steps from the previous note */
  kind: 'chord' | 'step'
  ct: number
  move: number
  /** direction to approach a chord tone from the previous note (-1 down, 0 nearest, 1 up) */
  dir: -1 | 0 | 1
  /** velocity multiplier */
  acc: number
}

export interface Motif {
  bars: 1 | 2
  notes: MotifNote[]
}

type Cell = [number, number][]

const CELLS: Record<string, Cell> = {
  q: [[0, 4]],
  h: [[0, 8]],
  w: [[0, 16]],
  ee: [
    [0, 2],
    [2, 2],
  ],
  re: [[2, 2]],
  dots: [
    [0, 3],
    [3, 1],
  ],
  ssss: [
    [0, 1],
    [1, 1],
    [2, 1],
    [3, 1],
  ],
  sse: [
    [0, 1],
    [1, 1],
    [2, 2],
  ],
  ess: [
    [0, 2],
    [2, 1],
    [3, 1],
  ],
  syn: [
    [0, 1],
    [1, 2],
    [3, 1],
  ],
  trip: [
    [0, 4 / 3],
    [4 / 3, 4 / 3],
    [8 / 3, 4 / 3],
  ],
  r: [],
}

/** cell weights per style: [name, weight] */
const VOCAB: Record<StyleId, [string, number][]> = {
  lofi: [
    ['q', 3],
    ['ee', 3],
    ['re', 3],
    ['dots', 2],
    ['r', 3],
    ['h', 2],
    ['trip', 1],
    ['syn', 1],
  ],
  boombap: [
    ['q', 2],
    ['re', 3],
    ['r', 5],
    ['h', 2],
    ['ee', 1],
    ['dots', 1],
  ],
  synthwave: [
    ['q', 3],
    ['ee', 3],
    ['h', 3],
    ['r', 2],
    ['dots', 2],
  ],
  house: [
    ['re', 4],
    ['syn', 3],
    ['r', 4],
    ['ee', 1],
    ['q', 1],
  ],
  techno: [
    ['re', 3],
    ['r', 5],
    ['q', 2],
    ['syn', 1],
  ],
  ambient: [
    ['w', 3],
    ['h', 4],
    ['r', 5],
    ['q', 1],
  ],
  citypop: [
    ['ee', 3],
    ['ess', 2],
    ['sse', 2],
    ['syn', 3],
    ['q', 2],
    ['re', 2],
    ['r', 1],
    ['dots', 1],
  ],
  dnb: [
    ['h', 3],
    ['q', 3],
    ['ee', 2],
    ['r', 3],
    ['re', 1],
    ['dots', 1],
  ],
  chiptune: [
    ['ee', 3],
    ['ssss', 2],
    ['sse', 2],
    ['ess', 2],
    ['q', 2],
    ['syn', 1],
    ['r', 1],
  ],
  glitch: [
    ['ssss', 2],
    ['re', 2],
    ['r', 3],
    ['syn', 2],
    ['q', 1],
  ],
}

/** rhythm for `bars` bars: list of [at, len] with cells spanning 1, 2 or 4 beats */
function rhythm(styleId: StyleId, bars: number, density: number, rng: Rng): [number, number][] {
  const vocab = VOCAB[styleId] ?? VOCAB.lofi
  const out: [number, number][] = []
  const beats = bars * 4
  let b = 0
  while (b < beats) {
    const weights = vocab.map(([name, w]) => {
      if (name === 'r') return w * (1.6 - density)
      if (name === 'ssss' || name === 'sse' || name === 'ess' || name === 'syn') return w * (0.4 + density)
      if (name === 'h' || name === 'w') return w * (1.3 - density * 0.6)
      return w
    })
    let name = rng.weighted(
      vocab.map((v) => v[0]),
      weights,
    )
    const span = name === 'w' ? 4 : name === 'h' ? 2 : 1
    if (b + span > beats || (span === 4 && b % 4 !== 0)) name = 'q'
    // the motif always opens with a note
    if (b === 0 && (name === 'r' || name === 're')) name = rng.chance(0.5) ? 'q' : 'ee'
    for (const [at, len] of CELLS[name]) out.push([b * 4 + at, len])
    b += name === 'w' ? 4 : name === 'h' ? 2 : 1
  }
  return out
}

/** a fresh motif: chord tones on strong beats, scale steps between */
export function makeMotif(styleId: StyleId, bars: 1 | 2, density: number, rng: Rng): Motif {
  const rh = rhythm(styleId, bars, density, rng)
  const notes: MotifNote[] = []
  const half = bars * 8
  rh.forEach(([at, len], i) => {
    const strong = Math.abs(at - Math.round(at)) < 1e-6 && Math.round(at) % 4 === 0
    // arch contour: rise through the first half, fall back in the second
    const rising = at < half
    if (strong || i === 0) {
      notes.push({
        at,
        len,
        kind: 'chord',
        ct: rng.weighted([0, 1, 2, 3], [2, 4, 3, 1]),
        move: 0,
        dir: i === 0 ? 0 : rising ? (rng.chance(0.7) ? 1 : -1) : rng.chance(0.7) ? -1 : 1,
        acc: Math.round(at) % 8 === 0 ? 1.08 : 1,
      })
    } else {
      const mag = rng.weighted([0, 1, 2, 3], [1, 6, 3, 1])
      const sign = rising ? (rng.chance(0.68) ? 1 : -1) : rng.chance(0.68) ? -1 : 1
      notes.push({ at, len, kind: 'step', ct: 0, move: mag * sign, dir: 0, acc: 0.9 })
    }
  })
  return { bars, notes }
}

function clone(m: Motif): Motif {
  return { bars: m.bars, notes: m.notes.map((n) => ({ ...n })) }
}

/** rhythmic displacement: shift by k steps, dropping anything that leaves the motif */
export function displace(m: Motif, k: number): Motif {
  const span = m.bars * 16
  const out = clone(m)
  out.notes = out.notes.map((n) => ({ ...n, at: n.at + k })).filter((n) => n.at >= 0 && n.at < span)
  for (const n of out.notes) n.len = Math.min(n.len, span - n.at)
  if (out.notes.length && out.notes[0].kind === 'step') out.notes[0] = { ...out.notes[0], kind: 'chord', ct: 1, dir: 0 }
  return out
}

/** new last notes: lands on root / third and holds (a cadence) */
export function alterEnding(m: Motif, rng: Rng, resolve: boolean): Motif {
  const out = clone(m)
  const span = m.bars * 16
  const n = out.notes.length
  if (n === 0) return out
  const last = out.notes[n - 1]
  if (resolve) {
    last.kind = 'chord'
    last.ct = rng.chance(0.6) ? 0 : 1
    last.dir = rng.chance(0.6) ? -1 : 0
    last.len = Math.max(last.len, Math.min(8, span - last.at))
  } else if (n > 1) {
    const prev = out.notes[n - 2]
    prev.move = -prev.move || 1
    last.kind = 'chord'
    last.ct = rng.pick([1, 2, 3])
    last.dir = rng.chance(0.5) ? 1 : -1
  }
  return out
}

/** thin out a motif (call / response, quiet sections); always keeps the first note */
export function thin(m: Motif, keep: number, rng: Rng): Motif {
  const out = clone(m)
  out.notes = out.notes.filter((n, i) => i === 0 || rng.chance(keep))
  // surviving notes stretch a little into the gaps
  for (let i = 0; i < out.notes.length; i++) {
    const next = out.notes[i + 1]
    const end = next ? next.at : m.bars * 16
    out.notes[i].len = Math.max(out.notes[i].len, Math.min(end - out.notes[i].at, out.notes[i].len * 2))
  }
  return out
}

/** sequence the motif up/down by chord tones */
export function shiftTones(m: Motif, by: number): Motif {
  const out = clone(m)
  for (const n of out.notes) if (n.kind === 'chord') n.ct = Math.max(0, n.ct + by)
  return out
}

/** add a grace / passing 16th before some notes */
export function ornament(m: Motif, p: number, rng: Rng): Motif {
  const out = clone(m)
  const add: MotifNote[] = []
  for (let i = 1; i < out.notes.length; i++) {
    const n = out.notes[i]
    const prev = out.notes[i - 1]
    if (n.at - (prev.at + prev.len) >= 1 && rng.chance(p)) {
      add.push({ at: n.at - 1, len: 1, kind: 'step', ct: 0, move: rng.chance(0.5) ? 1 : -1, dir: 0, acc: 0.75 })
    }
  }
  out.notes = out.notes.concat(add).sort((a, b) => a.at - b.at)
  return out
}
