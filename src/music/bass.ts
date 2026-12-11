// T2 bass: style idioms written as one-bar tone patterns resolved against the harmony.
// tones: R root · 5 fifth · 8 octave · 3 third · 7 seventh · A approach to the next chord ·
// N next chord root (anticipation) · r ghost root · '-' hold · '.' rest
import type { NoteEvent, StyleId } from '../core/types'
import { STEPS_PER_BAR, density, finalize, harmAt, isActive, push, type Ctx, type Harm, type PartRng } from './ctx'
import type { Rng } from './rng'
import { mod, nearestPc } from './theory'

interface BassStyle {
  /** main grooves, one chosen per song */
  main: string[]
  /** sparse grooves for intros / quiet sections */
  calm: string[]
  /** register centre (midi) */
  center: number
  /** fraction of the written length actually held */
  gate: number
  /** play one sustained note per chord instead of patterns */
  drone?: boolean
}

const BASS: Record<StyleId, BassStyle> = {
  lofi: {
    main: ['R-------R--.A---', 'R-----R-.---5-A-', 'R--------R--5-A-'],
    calm: ['R---------------', 'R-------5-------'],
    center: 38,
    gate: 0.92,
  },
  boombap: {
    main: ['R-----R--R-----.', 'R-----R--5---A-.', 'R--.......R-5---'],
    calm: ['R-----------....'],
    center: 36,
    gate: 0.85,
  },
  synthwave: {
    main: ['R-R-R-R-R-R-R-R-', 'R-8-R-8-R-8-R-8-', 'RRRRRRRRRRRRRRRR'],
    calm: ['R-------R-------', 'R---R---R---R---'],
    center: 36,
    gate: 0.62,
  },
  house: {
    main: ['..R-..R-..R-..R-', '..R-..R-..5-..8-', 'R-.R..R-..R-.R..'],
    calm: ['..R-......R-....', 'R-------........'],
    center: 36,
    gate: 0.7,
  },
  techno: {
    main: ['.RRR.RRR.RRR.RRR', '..R-..R-..R-..R-', '.RR..RR..RR..RR.'],
    calm: ['..R...R...R...R.'],
    center: 34,
    gate: 0.5,
  },
  ambient: { main: ['R---------------'], calm: ['R---------------'], center: 33, gate: 1, drone: true },
  citypop: {
    main: ['R-.r8.R-.rR-5-A-', 'R..R..8.R.R.5.A.', 'R-.R8-.rR-.5..A.'],
    calm: ['R-----R-.---5---', 'R-------R---5---'],
    center: 38,
    gate: 0.72,
  },
  dnb: {
    main: ['R---------R-----', 'R-------.---R-A-', 'R-----------5-A-'],
    calm: ['R---------------'],
    center: 33,
    gate: 1.04,
  },
  chiptune: {
    main: ['R.3.5.8.R.3.5.8.', 'R358R358R358R358', 'R.R.5.5.8.8.5.5.'],
    calm: ['R-------5-------', 'R---5---8---5---'],
    center: 40,
    gate: 0.8,
  },
  glitch: {
    main: ['R..R.....R.R..5.', 'R-.8..R...R5.R..', 'R..R8..r.R...5R.'],
    calm: ['R-------......R.'],
    center: 38,
    gate: 0.5,
  },
}

const LO = 28
const HI = 52

function rootPitch(h: Harm, center: number): number {
  return nearestPc(h.root, center, LO, HI - 5)
}

/** the chord the line is heading to: whatever sounds right after this note ends */
function headingTo(ctx: Ctx, end: number): Harm {
  return harmAt(ctx, Math.min(end, ctx.bars * STEPS_PER_BAR - 1))
}

function resolveTone(ctx: Ctx, ch: string, step: number, end: number, center: number, prev: number, rng: Rng): number {
  const h = harmAt(ctx, step)
  const root = rootPitch(h, center)
  const up = (p: number) => (p + 12 <= HI ? p + 12 : p)
  switch (ch) {
    case '5':
      return root + 7 <= HI ? root + 7 : root - 5
    case '8':
      return up(root)
    case '3':
      return root + mod((h.tones[1] ?? h.root + 4) - h.root, 12)
    case '7':
      return h.tones[3] !== undefined ? root + mod(h.tones[3] - h.root, 12) : up(root)
    case 'N':
      return rootPitch(headingTo(ctx, end), center)
    case 'A': {
      const nx = headingTo(ctx, end)
      if (nx.root === h.root) return root + 7 <= HI ? root + 7 : root - 5
      const target = rootPitch(nx, center)
      // chromatic from below or above, or a diatonic step — pick what moves least from the previous note
      const cands = [target - 1, target + 1, target - 2, target + 2].filter((p) => p >= LO && p <= HI)
      cands.sort((a, b) => Math.abs(a - prev) - Math.abs(b - prev))
      return rng.chance(0.75) ? cands[0] : rng.pick(cands)
    }
    default:
      return root
  }
}

/** lengths of every onset in a pattern: 1 + following holds */
function onsets(pat: string): { s: number; ch: string; len: number }[] {
  const out: { s: number; ch: string; len: number }[] = []
  for (let s = 0; s < pat.length; s++) {
    const ch = pat[s]
    if (ch === '.' || ch === '-') continue
    let len = 1
    while (pat[s + len] === '-') len++
    out.push({ s, ch, len })
  }
  return out
}

/** complexity swaps some weak roots for fifths / octaves; energy thins or keeps the groove */
function adapt(pat: string, d: number, cx: number, rng: Rng): string {
  const chars = pat.split('')
  for (let s = 1; s < chars.length; s++) {
    const c = chars[s]
    if (c === '.' || c === '-') continue
    const weak = s % 4 !== 0
    if (weak && d < 0.45 && rng.chance((0.45 - d) * 1.4)) {
      chars[s] = '.'
      continue
    }
    if (c === 'R' && weak && rng.chance(cx * 0.25)) chars[s] = rng.pick(['5', '8'])
  }
  return chars.join('')
}

function drone(out: NoteEvent[], ctx: Ctx, start: number, end: number, center: number, rng: Rng): void {
  let t = start
  while (t < end) {
    const h = harmAt(ctx, t)
    const stop = Math.min(end, h.step + h.length)
    const p = rootPitch(h, center)
    push(out, ctx, t, stop - t - 0.1, p, 58 + rng.int(0, 14))
    // a quiet fifth an octave up now and then, like a second oscillator fading in
    if (ctx.complexity > 0.5 && rng.chance(0.3) && stop - t >= 16) push(out, ctx, t + 8, stop - t - 8.1, p + 7, 40)
    t = stop
  }
}

export function generateBass(ctx: Ctx, r: PartRng): NoteEvent[] {
  const st = BASS[ctx.styleId] ?? BASS.lofi
  const main = r.id.pick(st.main)
  const alt = r.id.pick(st.main)
  const calm = r.id.pick(st.calm)
  const rng = r.vary
  const out: NoteEvent[] = []
  for (const sec of ctx.sections) {
    if (!isActive(sec, 1)) continue
    const start = sec.startBar * STEPS_PER_BAR
    const end = sec.endBar * STEPS_PER_BAR
    if (st.drone) {
      drone(out, ctx, start, end, st.center, rng)
      continue
    }
    const d = density(ctx, sec)
    const quiet = sec.name === 'intro' || sec.name === 'break' || sec.name === 'outro' || !isActive(sec, 0) || d < 0.3
    let prev = st.center
    for (let bar = sec.startBar; bar < sec.endBar; bar++) {
      const bi = bar - sec.startBar
      let pat = quiet ? calm : bi % 4 === 3 && rng.chance(0.4 + ctx.complexity * 0.4 + r.amount * 0.3) ? alt : main
      // busier songs swap the groove in the second half of long sections
      if (!quiet && bi >= 8 && rng.chance(r.amount * 0.5)) pat = alt
      pat = adapt(pat, d, ctx.complexity + r.amount * 0.3, rng)
      const base = bar * STEPS_PER_BAR
      for (const o of onsets(pat)) {
        const step = base + o.s
        // never hold across a chord change
        const h = harmAt(ctx, step)
        const room = h.step + h.length - step
        const len = Math.min(o.len, room > 0 ? room : o.len)
        const p = resolveTone(ctx, o.ch, step, step + o.len, st.center, prev, rng)
        const ghost = o.ch === 'r'
        const accent = o.s % 4 === 0 ? 1 : o.s % 2 === 0 ? 0.88 : 0.8
        const v = ghost ? 42 + rng.int(0, 10) : (86 + d * 20) * accent + rng.jitter() * 6
        push(out, ctx, step, ghost ? 0.4 : Math.max(0.25, len * st.gate), p, v)
        prev = p
      }
    }
  }
  return finalize(out)
}
