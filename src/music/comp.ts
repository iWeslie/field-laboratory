// T3 chords / pad: voiced chords played with each style's comping rhythm.
// pattern syntax per bar: x hit · g soft hit · '-' hold · '.' rest
import type { NoteEvent, Section, StyleId } from '../core/types'
import { arpeggiate } from './arp'
import { STEPS_PER_BAR, density, finalize, harmAt, isActive, push, type Ctx, type Harm, type PartRng } from './ctx'
import type { Rng } from './rng'

interface CompStyle {
  mode: 'comp' | 'pad' | 'arp' | 'stutter'
  main: string[]
  calm: string[]
  gate: number
  /** seconds-free strum: step offset between voices (rolled chords) */
  strum: number
  vel: number
}

const COMP: Record<StyleId, CompStyle> = {
  lofi: {
    mode: 'comp',
    main: ['x-----------....', 'x------.x-------', 'x--.....x--.x---', 'x-------...x----'],
    calm: ['x---------------'],
    gate: 0.95,
    strum: 0.12,
    vel: 66,
  },
  boombap: {
    mode: 'comp',
    main: ['x-----x---..x---', 'x-------x-------', 'x--.x-----..x---'],
    calm: ['x---------------'],
    gate: 0.9,
    strum: 0.04,
    vel: 76,
  },
  synthwave: { mode: 'pad', main: ['x---------------'], calm: ['x---------------'], gate: 1, strum: 0, vel: 70 },
  house: {
    mode: 'comp',
    main: ['..x..x....x..x..', '...x..x...x.....', '..x...x...x...x.', 'x..x..x...x.....'],
    calm: ['x-------........', '..x-------......'],
    gate: 0.85,
    strum: 0,
    vel: 96,
  },
  techno: {
    mode: 'comp',
    main: ['x..x..x...x..x..', 'x.....x.....x...', '..x..x..x.....x.', 'x..x....x..x....'],
    calm: ['x.......x.......', 'x---------------'],
    gate: 0.7,
    strum: 0,
    vel: 92,
  },
  ambient: { mode: 'pad', main: ['x---------------'], calm: ['x---------------'], gate: 1, strum: 1.5, vel: 56 },
  citypop: {
    mode: 'comp',
    main: ['x..x..x.x..x.x..', '..x-..x-..x-.x--', 'x--x--x-..x-.x--', 'x-.x.x..x-.x..x.'],
    calm: ['x-------x---..x-', 'x---------------'],
    gate: 0.65,
    strum: 0.05,
    vel: 80,
  },
  dnb: { mode: 'pad', main: ['x---------------'], calm: ['x---------------'], gate: 1, strum: 0.3, vel: 62 },
  chiptune: { mode: 'arp', main: ['x---------------'], calm: ['x---------------'], gate: 0.85, strum: 0, vel: 78 },
  glitch: {
    mode: 'stutter',
    main: ['x..x.x......x.x.', 'x...x..x.x......', '.x..x...xx...x..'],
    calm: ['x-------........'],
    gate: 0.45,
    strum: 0,
    vel: 80,
  },
}

/** play one chord hit (with strum) clipped to the chord's slot */
function strike(
  out: NoteEvent[],
  ctx: Ctx,
  h: Harm,
  step: number,
  len: number,
  v: number,
  strum: number,
  rng: Rng,
  thin = false,
): void {
  const room = h.step + h.length - step
  const L = Math.max(0.25, Math.min(len, room) - 0.05)
  const pitches = thin && h.pitches.length > 3 ? h.pitches.slice(1) : h.pitches
  pitches.forEach((p, i) => {
    const off = strum * i * (0.7 + rng.next() * 0.6)
    push(out, ctx, step + off, Math.max(0.2, L - off), p, v * (i === pitches.length - 1 ? 1.06 : 1) + rng.jitter() * 5)
  })
}

/** sustained pads: one swell per chord, voices staggered for ambient drift */
function pads(out: NoteEvent[], ctx: Ctx, st: CompStyle, sec: Section, d: number, rng: Rng): void {
  const start = sec.startBar * STEPS_PER_BAR
  const end = sec.endBar * STEPS_PER_BAR
  let t = start
  while (t < end - 1e-6) {
    const h = harmAt(ctx, t)
    const stop = Math.min(end, h.step + h.length)
    const v = st.vel + d * 26 + rng.jitter() * 4
    // very long chords get re-voiced every 4 bars so the pad breathes
    for (let s = t; s < stop - 1e-6; s += 64) {
      const len = Math.min(64, stop - s)
      strike(out, ctx, h, s, len, v, st.strum, rng, d < 0.3)
    }
    t = stop
  }
}

function arps(
  out: NoteEvent[],
  ctx: Ctx,
  st: CompStyle,
  sec: Section,
  d: number,
  order: 'up' | 'updown' | 'broken',
  rng: Rng,
): void {
  const start = sec.startBar * STEPS_PER_BAR
  const end = sec.endBar * STEPS_PER_BAR
  arpeggiate(
    out,
    ctx,
    start,
    end,
    {
      order,
      rate: d > 0.55 ? 1 : 2,
      octaves: 1,
      lo: 55,
      hi: 79,
      gate: st.gate,
      vel: st.vel + d * 20,
      accentEvery: 4,
      holes: 0,
    },
    rng,
  )
}

/** bend a written pattern: low energy drops weak hits, complexity adds pushes */
function adapt(pat: string, d: number, cx: number, rng: Rng): string {
  const chars = pat.split('')
  for (let s = 1; s < chars.length; s++) {
    if (chars[s] === 'x' && s % 4 !== 0 && d < 0.4 && rng.chance(0.5 - d)) chars[s] = '.'
    else if (chars[s] === '.' && s % 2 === 1 && rng.chance(cx * 0.06)) chars[s] = 'g'
  }
  return chars.join('')
}

function comp(
  out: NoteEvent[],
  ctx: Ctx,
  st: CompStyle,
  sec: Section,
  pats: { main: string; alt: string; calm: string },
  d: number,
  amount: number,
  rng: Rng,
): void {
  const quiet = !isActive(sec, 0) || sec.name === 'intro' || sec.name === 'outro' || d < 0.28
  const stutter = st.mode === 'stutter'
  for (let bar = sec.startBar; bar < sec.endBar; bar++) {
    const bi = bar - sec.startBar
    const turn = bi % 4 === 3 && rng.chance(0.35 + ctx.complexity * 0.4 + amount * 0.3)
    const pat = adapt(quiet ? pats.calm : turn ? pats.alt : pats.main, d, ctx.complexity + amount * 0.3, rng)
    const base = bar * STEPS_PER_BAR
    for (let s = 0; s < pat.length; s++) {
      const ch = pat[s]
      if (ch !== 'x' && ch !== 'g') continue
      let len = 1
      while (pat[s + len] === '-') len++
      const step = base + s
      const h = harmAt(ctx, step)
      const accent = s % 4 === 0 ? 1 : 0.9
      const v = (ch === 'g' ? st.vel * 0.6 : st.vel * accent) * (0.82 + d * 0.3)
      if (stutter && rng.chance(0.25 + ctx.complexity * 0.35)) {
        // glitch: chord repeats in a quick ratchet
        const n = rng.pick([2, 3, 4])
        const gap = rng.pick([0.25, 0.5])
        for (let k = 0; k < n; k++) strike(out, ctx, h, step + k * gap, gap * 0.8, v * (1 - k * 0.15), 0, rng)
        continue
      }
      strike(out, ctx, h, step, len * st.gate, v, st.strum, rng)
    }
  }
}

export function generateComp(ctx: Ctx, r: PartRng): NoteEvent[] {
  const st = COMP[ctx.styleId] ?? COMP.lofi
  const pats = { main: r.id.pick(st.main), alt: r.id.pick(st.main), calm: r.id.pick(st.calm) }
  const order = r.id.pick(['up', 'updown', 'broken'] as const)
  const rng = r.vary
  const out: NoteEvent[] = []
  const padKind = ctx.kinds[2] === 'pad'
  for (const sec of ctx.sections) {
    if (!isActive(sec, 2)) continue
    const d = density(ctx, sec)
    if (st.mode === 'pad' || (padKind && st.mode === 'comp')) pads(out, ctx, st, sec, d, rng)
    else if (st.mode === 'arp' && sec.name !== 'intro' && sec.name !== 'outro') arps(out, ctx, st, sec, d, order, rng)
    else if (st.mode === 'arp') pads(out, ctx, { ...st, vel: st.vel - 10 }, sec, d, rng)
    else comp(out, ctx, st, sec, pats, d, r.amount, rng)
  }
  return finalize(out)
}
