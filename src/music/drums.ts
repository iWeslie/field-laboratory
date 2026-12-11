// T1 drums: style kits -> bar grooves with phrase variations, fills, builds, crashes and humanising.
import type { DrumVoice, NoteEvent, Section, StyleId } from '../core/types'
import { DRUM_NOTES } from '../midi/op1map'
import { STEPS_PER_BAR, density, endsOnDownbeat, finalize, isActive, push, type Ctx, type PartRng } from './ctx'
import { KITS, type FillKind, type Kit, type Layer } from './drumkits'
import type { Rng } from './rng'

/** general midi fallback, used until / unless the op–1 map defines a voice */
const GM: Record<DrumVoice, number> = {
  kick: 36,
  snare: 38,
  rim: 37,
  clap: 39,
  hatClosed: 42,
  hatOpen: 46,
  tomLow: 45,
  tomHigh: 50,
  shaker: 70,
  ride: 51,
  crash: 49,
  perc: 56,
  fx: 54,
  kick2: 35,
  snare2: 40,
}

/** midi note for a drum voice: op–1 field map when defined, else general midi */
export function drumPitch(v: DrumVoice): number {
  const map = DRUM_NOTES as Partial<Record<DrumVoice, number>> | undefined
  const n = map ? map[v] : undefined
  return typeof n === 'number' && Number.isFinite(n) ? n : GM[v]
}

const VEL: Record<string, number> = { X: 120, x: 104, o: 84, g: 42, r: 78 }
const CYMBALS: DrumVoice[] = ['hatClosed', 'hatOpen', 'shaker', 'ride']

function hit(out: NoteEvent[], ctx: Ctx, step: number, voice: DrumVoice, velocity: number, len = 1): void {
  const before = out.length
  push(out, ctx, step, len, drumPitch(voice), velocity)
  if (out.length > before) out[out.length - 1].drum = voice
}

/** n quick hits starting at step, `gap` steps apart (rolls / ratchets) */
function ratchet(
  out: NoteEvent[],
  ctx: Ctx,
  step: number,
  voice: DrumVoice,
  v: number,
  n: number,
  gap: number,
  rise = 0,
): void {
  for (let i = 0; i < n; i++)
    hit(out, ctx, step + i * gap, voice, v * (1 - 0.12 * (n - 1 - i) * (rise ? 1 : -0.3)), gap)
}

/** play one layer for one bar */
function playLayer(
  out: NoteEvent[],
  ctx: Ctx,
  kit: Kit,
  l: Layer,
  pat: string,
  start: number,
  half: number,
  d: number,
  rng: Rng,
): void {
  for (let s = 0; s < STEPS_PER_BAR; s++) {
    const ch = pat[half + s] ?? '.'
    if (ch === '.') continue
    let v = (VEL[ch] ?? 80) * kit.dyn
    if (CYMBALS.includes(l.voice)) v *= s % 4 === 0 ? 1 : s % 2 === 0 ? 0.86 : 0.72
    v = v * (0.8 + d * 0.25) + rng.jitter() * kit.humanize
    const t = start + s + (kit.lag?.[l.voice] ?? 0)
    if (ch === 'r') ratchet(out, ctx, t, l.voice, v, 3, 0.25, 1)
    else hit(out, ctx, t, l.voice, v, l.len ?? 1)
  }
}

/** styles whose kits take a generic closed-hat roll now and then (not lo-fi, boom bap, synthwave, ambient...) */
const HAT_ROLL_STYLES = new Set<StyleId>(['techno', 'dnb', 'chiptune'])

function meanVelocity(notes: NoteEvent[]): number {
  return notes.reduce((a, n) => a + n.velocity, 0) / notes.length
}

/**
 * small per-bar mutations driven by complexity: ghost snares, kick pushes, hat rolls / glitch ratchets.
 * `out` holds only this bar's kit notes, so it tells which voices the kit is playing right now.
 */
function vary(out: NoteEvent[], ctx: Ctx, kit: Kit, start: number, amount: number, d: number, rng: Rng): void {
  const steady = ctx.styleId === 'house' || ctx.styleId === 'techno'
  const cx = ctx.complexity
  const level = kit.dyn * (0.8 + d * 0.25)
  if (rng.chance(cx * 0.3 + amount * 0.3) && ctx.styleId !== 'ambient') {
    const s = rng.pick([5, 7, 9, 11, 15])
    if (!out.some((n) => n.step === start + s))
      hit(out, ctx, start + s, rng.chance(0.5) ? 'snare2' : 'snare', 34 + rng.int(0, 14), 0.5)
  }
  // kick push: only where the kit already plays a kick, a little under its loudest one
  const kitKick = out.filter((n) => n.drum === 'kick')
  if (!steady && rng.chance(cx * 0.22 + amount * 0.25) && ctx.styleId !== 'ambient' && kitKick.length > 0) {
    const s = rng.pick([6, 7, 11, 14, 15])
    const v = Math.max(...kitKick.map((n) => n.velocity)) * (0.7 + rng.next() * 0.2)
    const near = kitKick.some((n) => Math.abs(n.step - (start + s)) < 1.5)
    if (!near) hit(out, ctx, start + s, 'kick', v)
  }
  // glitch kits stutter on their own; a few styles roll the hat they are already playing
  const kitP = (kit.ratchets ?? 0) * (0.3 + cx * 0.7)
  const genericP = HAT_ROLL_STYLES.has(ctx.styleId) ? cx * 0.15 : 0
  if (rng.chance(kitP + genericP)) {
    const n = kit.ratchets ? rng.int(1, 3) : 1
    for (let i = 0; i < n; i++) {
      const s = rng.int(0, 15)
      const voice: DrumVoice = kit.ratchets
        ? rng.pick(['hatClosed', 'snare', 'perc', 'kick', 'fx'] as DrumVoice[])
        : 'hatClosed'
      const same = out.filter((x) => x.drum === voice)
      if (!kit.ratchets && same.length === 0) continue
      const v = kit.ratchets
        ? (60 + rng.int(0, 40)) * kit.dyn
        : (same.length ? meanVelocity(same) : 80 * level) * (0.85 + rng.next() * 0.3)
      const lag = kit.lag?.[voice] ?? 0
      const t = start + s + lag
      for (let j = out.length - 1; j >= 0; j--)
        if (out[j].step >= start + s && out[j].step < t + 1 && out[j].drum === voice) out.splice(j, 1)
      ratchet(out, ctx, t, voice, v, rng.pick([2, 3, 4]), rng.pick([0.25, 0.5]), rng.chance(0.5) ? 1 : 0)
    }
  }
}

/** snare roll building over a whole section; kick drops out in the final bar */
function buildRoll(out: NoteEvent[], ctx: Ctx, kit: Kit, bi: number, len: number, start: number): void {
  const voice: DrumVoice = kit.layers.some((l) => l.voice === 'snare') ? 'snare' : 'clap'
  const p = bi / len
  const gap = p < 0.5 ? 4 : p < 0.75 ? 2 : 1
  for (let s = 0; s < STEPS_PER_BAR; s += gap) {
    const prog = (bi + s / STEPS_PER_BAR) / len
    const last = bi === len - 1 && s >= 12
    const v = 45 + prog * 75
    if (last) ratchet(out, ctx, start + s, voice, v, 2, 0.5, 1)
    else hit(out, ctx, start + s, voice, v, 1)
  }
  if (bi === len - 1) {
    for (let j = out.length - 1; j >= 0; j--) if (out[j].drum === 'kick' && out[j].step > start) out.splice(j, 1)
  }
}

/** replace the end of a bar with a fill (velocities follow the kit's dynamics) */
function fill(out: NoteEvent[], ctx: Ctx, kit: Kit, kind: FillKind, start: number, beats: number, rng: Rng): void {
  const from = start + STEPS_PER_BAR - beats * 4
  const hadKick = out.some((n) => n.drum === 'kick')
  const k = kit.dyn
  for (let j = out.length - 1; j >= 0; j--) if (out[j].step >= from && out[j].drum !== 'crash') out.splice(j, 1)
  const n = beats * 4
  switch (kind) {
    case 'snare':
      hit(out, ctx, from, 'kick', 100 * k)
      for (let i = 0; i < n; i++) {
        const v = (58 + (i / n) * 60) * k
        if (i >= n - 2 && ctx.complexity > 0.45) ratchet(out, ctx, from + i, 'snare', v, 2, 0.5, 1)
        else hit(out, ctx, from + i, 'snare', v)
      }
      break
    case 'tom':
      for (let i = 0; i < n; i++) {
        const voice: DrumVoice = i < n / 3 ? 'snare' : i < (2 * n) / 3 ? 'tomHigh' : 'tomLow'
        hit(out, ctx, from + i, voice, (80 + (i / n) * 35) * k)
      }
      hit(out, ctx, from, 'kick', 96 * k)
      break
    case 'rim':
      for (let i = 0; i < n; i++)
        if ([0, 2, 3].includes(i % 4)) hit(out, ctx, from + i, 'rim', (60 + rng.int(0, 22)) * k)
      break
    case 'ratchet':
      for (let i = 0; i < beats * 2; i++) {
        const voice = rng.pick(['snare', 'hatClosed', 'perc', 'kick'] as DrumVoice[])
        ratchet(out, ctx, from + i * 2, voice, (70 + rng.int(0, 40)) * k, rng.pick([2, 4, 8]), rng.pick([0.25, 0.5]), 1)
      }
      break
    case 'kick':
      hit(out, ctx, from, 'kick', 100 * k)
      hit(out, ctx, from + 2, 'kick', 88 * k)
      hit(out, ctx, from + 3, 'snare', 96 * k)
      break
    case 'dropout':
      // silence, then a single pickup so the next downbeat lands harder: a kick only if the kit was kicking,
      // else a soft voice the kit has (ambient never gets a kick)
      if (rng.chance(0.6)) {
        if (hadKick && ctx.styleId !== 'ambient') hit(out, ctx, from + n - 1, 'kick', 76 * k)
        else {
          const soft = (['rim', 'shaker'] as DrumVoice[]).find((v) => kit.layers.some((l) => l.voice === v))
          if (soft) hit(out, ctx, from + n - 1, soft, 45 * k)
        }
      }
      break
  }
}

function pickFill(kit: Kit, next: Section | undefined, rng: Rng): FillKind {
  if (next && (next.name === 'drop' || next.name === 'chorus')) return kit.fills[0]
  return rng.pick(kit.fills)
}

export function generateDrums(ctx: Ctx, r: PartRng): NoteEvent[] {
  const kit = r.id.pick(KITS[ctx.styleId] ?? KITS.lofi)
  const rng = r.vary
  const out: NoteEvent[] = []
  ctx.sections.forEach((sec, si) => {
    if (!isActive(sec, 0)) return
    const d = density(ctx, sec)
    const cx = ctx.complexity + r.amount * 0.2
    const layers = kit.layers.filter((l) => {
      const j = rng.jitter() * 0.04
      return d >= (l.min ?? -1) + j && d <= (l.max ?? 2) + j && cx >= (l.cx ?? 0)
    })
    const len = sec.endBar - sec.startBar
    const next = ctx.sections[si + 1]
    const isBuild = sec.name === 'build' && kit.buildRoll
    const finalBar = !next && endsOnDownbeat(ctx)
    for (let bi = 0; bi < len; bi++) {
      const start = (sec.startBar + bi) * STEPS_PER_BAR
      const bar: NoteEvent[] = []
      if (finalBar && bi === len - 1) {
        // the song ends on one big downbeat
        hit(bar, ctx, start, 'kick', 108)
        hit(bar, ctx, start, kit.crash ? 'crash' : 'hatOpen', 96, 8)
        out.push(...bar)
        continue
      }
      const thin = sec.name === 'intro' && len >= 8 && bi < len / 2
      const turn = bi % 4 === 3 && rng.chance(0.55 + ctx.complexity * 0.45)
      for (const l of layers) {
        if (thin && !['kick', 'hatClosed', 'shaker', 'kick2'].includes(l.voice)) continue
        if (isBuild && (l.voice === 'snare' || l.voice === 'clap' || l.voice === 'snare2')) continue
        const pat = turn && l.b ? l.b : l.a
        const half = pat.length >= 32 ? (bi % 2) * 16 : 0
        playLayer(bar, ctx, kit, l, pat, start, half, d, rng)
      }
      vary(bar, ctx, kit, start, r.amount, d, rng)
      if (isBuild) buildRoll(bar, ctx, kit, bi, len, start)
      if (bi === len - 1 && next && !isBuild) {
        const big = next.name === 'drop' || next.name === 'chorus' || next.energy > sec.energy + 0.2
        const beats = big && ctx.complexity + d > 0.8 ? 2 : 1
        fill(bar, ctx, kit, isActive(next, 0) ? pickFill(kit, next, rng) : rng.pick(kit.fills), start, beats, rng)
      } else if (bi % 8 === 7 && bi < len - 1 && rng.chance(0.2 + ctx.complexity * 0.45 + r.amount * 0.2)) {
        fill(bar, ctx, kit, rng.pick(kit.fills), start, 1, rng)
      }
      if (
        bi === 0 &&
        kit.crash &&
        (si > 0 || sec.energy >= 0.55) &&
        (sec.energy >= 0.55 || sec.name === 'drop' || sec.name === 'chorus')
      ) {
        hit(bar, ctx, start, 'crash', 92 + rng.int(0, 16), 8)
        if (!bar.some((n) => n.drum === 'kick' && n.step === start)) hit(bar, ctx, start, 'kick', 104)
      }
      // rolls and ratchets never spill into the next bar (it may belong to a section without drums)
      for (const n of bar) if (n.step < start + STEPS_PER_BAR) out.push(n)
    }
  })
  return finalize(out)
}
