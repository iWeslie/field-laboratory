// T4 lead / arp: motif-based melodies with phrase structure, or style arpeggiators.
import type { NoteEvent, Section, SectionName, StyleId } from '../core/types'
import { arpeggiate, makeSeqCell, playSeq, type ArpOrder } from './arp'
import { STEPS_PER_BAR, clamp, density, finalize, harmAt, isActive, push, type Ctx, type PartRng } from './ctx'
import { alterEnding, displace, makeMotif, ornament, shiftTones, thin, type Motif } from './motif'
import type { Rng } from './rng'
import { mod } from './theory'

interface LeadStyle {
  center: number
  lo: number
  hi: number
  legato: number
  vel: number
  /** motif length in bars */
  bars: (1 | 2)[]
}

const LEAD: Record<StyleId, LeadStyle> = {
  lofi: { center: 70, lo: 60, hi: 84, legato: 0.85, vel: 78, bars: [1, 2] },
  boombap: { center: 67, lo: 58, hi: 80, legato: 0.8, vel: 80, bars: [1, 2] },
  synthwave: { center: 72, lo: 60, hi: 84, legato: 0.9, vel: 86, bars: [2] },
  house: { center: 72, lo: 62, hi: 84, legato: 0.6, vel: 90, bars: [1, 2] },
  techno: { center: 67, lo: 55, hi: 79, legato: 0.5, vel: 88, bars: [1] },
  ambient: { center: 76, lo: 64, hi: 88, legato: 1, vel: 64, bars: [2] },
  citypop: { center: 72, lo: 62, hi: 86, legato: 0.82, vel: 88, bars: [1, 2] },
  dnb: { center: 72, lo: 62, hi: 86, legato: 0.95, vel: 84, bars: [2] },
  chiptune: { center: 74, lo: 62, hi: 86, legato: 0.72, vel: 92, bars: [1, 2] },
  glitch: { center: 70, lo: 58, hi: 84, legato: 0.5, vel: 84, bars: [1] },
}

/** index of a pitch's class inside an ascending pc list (nearest below if absent) */
function scaleIndex(scale: number[], pitch: number): number {
  const pc = mod(pitch, 12)
  let idx = 0
  for (let i = 0; i < scale.length; i++) if (scale[i] <= pc) idx = i
  return idx
}

/** move `steps` scale degrees from `pitch` inside `scale` (pcs ascending) */
function stepScale(scale: number[], pitch: number, steps: number): number {
  if (steps === 0 || scale.length === 0) return pitch
  const n = scale.length
  const pc = mod(pitch, 12)
  let i = scaleIndex(scale, pitch)
  let o = Math.floor(pitch / 12)
  // below the first tone of the list: it belongs to the previous octave's last tone
  if (scale[i] > pc) {
    i = n - 1
    o--
  }
  // a chromatic pitch sits between two tones: stepping down starts from the one above
  let k = i + steps + (scale[i] !== pc && steps < 0 ? 1 : 0)
  while (k < 0) {
    k += n
    o--
  }
  while (k >= n) {
    k -= n
    o++
  }
  return o * 12 + scale[k]
}

/** fold a melody pitch into range by octaves */
function fold(p: number, lo: number, hi: number): number {
  let x = p
  while (x > hi) x -= 12
  while (x < lo) x += 12
  return x
}

/** render one motif occurrence starting at `start` over the harmony; returns the last pitch */
function render(
  out: NoteEvent[],
  ctx: Ctx,
  m: Motif,
  start: number,
  end: number,
  ls: LeadStyle,
  lift: number,
  vel: number,
  prev: number,
  rng: Rng,
): number {
  let last = prev
  const lo = ls.lo
  const hi = ls.hi
  const ordered = m.notes.slice().sort((a, b) => a.at - b.at)
  ordered.forEach((n, i) => {
    const step = start + n.at
    if (step >= end) return
    const h = harmAt(ctx, step)
    let p: number
    if (n.kind === 'chord') {
      const pc = h.tones[n.ct % h.tones.length]
      const target = last + lift
      const below = target - mod(target - pc, 12)
      const above = below === target ? target : below + 12
      if (mod(last, 12) === mod(pc, 12) && n.dir !== 0) p = last
      else
        p =
          n.dir > 0
            ? above > last
              ? above
              : above + 12
            : n.dir < 0
              ? below < last
                ? below
                : below - 12
              : target - below <= above - target
                ? below
                : above
      // never leap more than a 9th inside a motif
      if (Math.abs(p - last) > 14) p += p > last ? -12 : 12
    } else {
      p = stepScale(h.scale, last, n.move)
    }
    p = fold(p, lo, hi)
    const next = ordered[i + 1]
    const room = Math.min(end, next ? start + next.at : start + m.bars * 16) - step
    const len = Math.max(0.3, Math.min(n.len, room) * ls.legato)
    push(out, ctx, step, len, p, vel * n.acc + rng.jitter() * 6)
    last = p
  })
  return last
}

type Role = 'hook' | 'verse' | 'bridge'

function roleOf(name: SectionName): Role {
  if (name === 'chorus' || name === 'drop' || name === 'build') return 'hook'
  if (name === 'bridge' || name === 'break') return 'bridge'
  return 'verse'
}

/** play a section as 4-bar phrases: statement, variation, statement, cadence */
function phrases(
  out: NoteEvent[],
  ctx: Ctx,
  sec: Section,
  motif: Motif,
  ls: LeadStyle,
  d: number,
  amount: number,
  prevIn: number,
  rng: Rng,
): number {
  let prev = prevIn
  const start = sec.startBar * STEPS_PER_BAR
  const end = sec.endBar * STEPS_PER_BAR
  const quiet = sec.name === 'intro' || sec.name === 'outro' || d < 0.3
  const cx = clamp(ctx.complexity + amount * 0.4, 0, 1)
  const role = roleOf(sec.name)
  const lift = role === 'hook' ? 3 : quiet ? -2 : 0
  // hooks sit higher, quiet sections lower: shift the fold window, not the chord-tone targets
  const reg: LeadStyle =
    role === 'hook' ? { ...ls, lo: ls.lo + 4, hi: ls.hi + 2 } : quiet ? { ...ls, lo: ls.lo - 2, hi: ls.hi - 2 } : ls
  const span = motif.bars * STEPS_PER_BAR
  let k = 0
  for (let t = start; t < end; t += span, k++) {
    const posInPhrase = (k * motif.bars) % 4
    const lastOfPhrase = posInPhrase + motif.bars >= 4
    const lastOfSection = t + span >= end
    let m = motif
    if (quiet) m = thin(m, 0.45, rng)
    // the second 4-bar phrase answers the first: it varies more often
    const response = Math.floor((k * motif.bars) / 4) % 2 === 1
    if (k > 0 && (posInPhrase > 0 || response) && rng.chance(0.3 + cx * 0.4 + (response ? 0.2 : 0))) {
      // the variation bar: displaced, sequenced or answered by silence
      const op = rng.weighted(
        ['displace', 'shift', 'response', 'ornament'],
        [cx, 1, ctx.styleId === 'lofi' || ctx.styleId === 'boombap' ? 2 : 1, cx],
      )
      if (op === 'displace') m = displace(m, rng.pick([-2, -1, 1, 2]))
      else if (op === 'shift') m = shiftTones(m, rng.pick([1, 1, 2]))
      else if (op === 'response') m = thin(m, 0.35, rng)
      else m = ornament(m, 0.5, rng)
    }
    if (lastOfPhrase) m = alterEnding(m, rng, lastOfSection || rng.chance(0.5))
    if (cx > 0.6 && rng.chance((cx - 0.6) * 0.8)) m = ornament(m, 0.3, rng)
    // phrase arc: a touch louder towards the middle of each phrase
    const arc = 1 + 0.06 * Math.sin((posInPhrase / 4) * Math.PI)
    const v = (ls.vel - 4 + d * 12) * arc
    // each phrase re-anchors near the section's register so every statement of the motif sits alike
    if (posInPhrase === 0) prev = Math.round((prev + ls.center + lift * 2) / 2)
    prev = render(out, ctx, m, t, end, reg, 0, v, prev, rng)
  }
  return prev
}

function melody(ctx: Ctx, r: PartRng): NoteEvent[] {
  const ls = LEAD[ctx.styleId] ?? LEAD.lofi
  const id = r.id
  const bars = id.pick(ls.bars)
  const dHook = clamp(0.45 + ctx.energy * 0.4 + ctx.complexity * 0.2, 0, 1)
  const motifs: Record<Role, Motif> = {
    hook: makeMotif(ctx.styleId, bars, dHook, id.fork('hook')),
    verse: makeMotif(ctx.styleId, bars, dHook * 0.75, id.fork('verse')),
    bridge: makeMotif(ctx.styleId, bars === 1 ? 2 : bars, dHook * 0.6, id.fork('bridge')),
  }
  // mutations re-roll some motifs outright
  if (r.amount > 0.5 && r.vary.chance(r.amount - 0.3))
    motifs.verse = makeMotif(ctx.styleId, bars, dHook * 0.75, r.vary.fork('verse'))
  if (r.amount > 0.7 && r.vary.chance(r.amount - 0.5))
    motifs.hook = makeMotif(ctx.styleId, bars, dHook, r.vary.fork('hook'))
  const out: NoteEvent[] = []
  let prev = ls.center
  for (const sec of ctx.sections) {
    if (!isActive(sec, 3)) continue
    prev = phrases(out, ctx, sec, motifs[roleOf(sec.name)], ls, density(ctx, sec), r.amount, prev, r.vary)
  }
  return out
}

function arpOrderFor(styleId: StyleId, sec: Section, rng: Rng): ArpOrder {
  if (styleId === 'glitch') return 'random'
  const role = roleOf(sec.name)
  if (role === 'hook') return rng.pick(['pinky', 'updown', 'broken'] as ArpOrder[])
  return rng.pick(['up', 'updown'] as ArpOrder[])
}

function arps(ctx: Ctx, r: PartRng): NoteEvent[] {
  const ls = LEAD[ctx.styleId] ?? LEAD.synthwave
  const out: NoteEvent[] = []
  const cell = makeSeqCell(r.id, 0.4 + ctx.energy * 0.4)
  for (const sec of ctx.sections) {
    if (!isActive(sec, 3)) continue
    const d = density(ctx, sec)
    const start = sec.startBar * STEPS_PER_BAR
    const end = sec.endBar * STEPS_PER_BAR
    if (ctx.styleId === 'techno') {
      // acid line: one cell, slowly mutating every 8 bars
      for (let t = start; t < end; t += 128) {
        const m = ((t - start) / 128) * (0.05 + ctx.complexity * 0.12) + r.amount * 0.2
        playSeq(
          out,
          ctx,
          t,
          Math.min(end, t + 128),
          cell,
          ls.lo,
          ls.hi,
          ls.vel * (0.85 + d * 0.2),
          r.vary,
          Math.min(0.4, m),
        )
      }
      continue
    }
    const glitch = ctx.styleId === 'glitch'
    arpeggiate(
      out,
      ctx,
      start,
      end,
      {
        order: arpOrderFor(ctx.styleId, sec, r.vary),
        rate: d < 0.35 ? 2 : glitch && d > 0.6 && r.vary.chance(0.35) ? 0.5 : 1,
        octaves: d > 0.7 ? 2 : 1,
        lo: ls.lo,
        hi: ls.hi,
        gate: glitch ? 0.4 : 0.55,
        vel: ls.vel * (0.8 + d * 0.25),
        accentEvery: glitch ? 3 : 4,
        holes: glitch ? 0.22 : d < 0.4 ? 0.15 : 0,
        ratchet: glitch ? 0.12 + ctx.complexity * 0.1 : 0,
      },
      r.vary,
    )
  }
  return out
}

export function generateLead(ctx: Ctx, r: PartRng): NoteEvent[] {
  const notes = ctx.kinds[3] === 'arp' ? arps(ctx, r) : melody(ctx, r)
  return finalize(notes)
}
