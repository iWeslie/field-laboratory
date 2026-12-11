// harmony: pick progressions from the style banks, lay them over the sections, voice them.
import type { Chord, ScaleId, Section, StyleId } from '../core/types'
import { STEPS_PER_BAR, type Harm } from './ctx'
import { BANKS, GENERIC_MODAL } from './progressions'
import type { Rng } from './rng'
import {
  QUALITIES,
  SCALES,
  chordName,
  chordPcs,
  isQuality,
  melodyScale,
  mod,
  parentScale,
  romanLabel,
  scaleFamily,
  scalePcs,
  type Quality,
} from './theory'
import { voiceChord, type VoicingOptions } from './voicing'

/** one chord in the plan, before voicing */
export interface ChordPlan {
  step: number
  length: number
  root: number
  quality: Quality
  symbol: string
}

interface ProgChord {
  root: number
  quality: Quality
  symbol: string
  bars: number
}

const ROMAN_RE = /^([b#]?)([ivIV]+)(?:\/([b#]?)([ivIV]+))?:([^@]+)(?:@([\d.]+))?$/
const ROMANS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']

function degreeOf(numeral: string): number {
  return ROMANS.indexOf(numeral.toUpperCase())
}

/** parse one progression string into chords rooted in `key` */
export function parseProgression(src: string, key: number, family: 'major' | 'minor'): ProgChord[] {
  const ref = SCALES[family]
  const out: ProgChord[] = []
  for (const tok of src.trim().split(/\s+/)) {
    const m = ROMAN_RE.exec(tok)
    if (!m) continue
    const [, acc, num, acc2, target, qual, bars] = m
    const deg = degreeOf(num)
    if (deg < 0 || !isQuality(qual)) continue
    const shift = (a: string) => (a === 'b' ? -1 : a === '#' ? 1 : 0)
    let root: number
    let symbol: string
    if (target) {
      const tdeg = degreeOf(target)
      if (tdeg < 0) continue
      const troot = key + ref[tdeg] + shift(acc2)
      root = mod(troot + SCALES.major[deg] + shift(acc), 12)
      const base = romanLabel(0, mod(SCALES.major[deg] + shift(acc), 12), qual, 'major')
      symbol = `${base}/${acc2}${target}`
    } else {
      root = mod(key + ref[deg] + shift(acc), 12)
      symbol = romanLabel(key, root, qual, family)
    }
    const b = bars ? Number(bars) : 1
    out.push({ root, quality: qual, symbol, bars: b > 0 && Number.isFinite(b) ? b : 1 })
  }
  return out
}

/** modes whose colour would be lost by borrowing from the plain major / minor banks */
function isModal(scale: ScaleId): boolean {
  return (
    scale === 'dorian' ||
    scale === 'phrygian' ||
    scale === 'lydian' ||
    scale === 'mixolydian' ||
    scale === 'harmonicMinor'
  )
}

/** does every chord (secondary dominants aside) stay inside the scale? */
function fits(src: string, scale: ScaleId): boolean {
  const family = scaleFamily(scale)
  const pcs = scalePcs(0, scale)
  return parseProgression(src, 0, family).every(
    (c) => c.symbol.includes('/') || chordPcs(c.root, c.quality).every((pc) => pcs.includes(pc)),
  )
}

let bankChecked = false

/** dev only: say out loud when a modal loop would leave its own mode (it is skipped at runtime) */
function checkBanks(): void {
  if (bankChecked) return
  bankChecked = true
  if (!import.meta.env?.DEV) return
  const lists: [string, ScaleId, string[]][] = []
  for (const [id, bank] of Object.entries(BANKS)) {
    for (const [sc, list] of Object.entries(bank.modal ?? {})) lists.push([id, sc as ScaleId, list ?? []])
  }
  for (const [sc, list] of Object.entries(GENERIC_MODAL)) lists.push(['generic', sc as ScaleId, list ?? []])
  for (const [id, sc, list] of lists) {
    for (const p of list)
      if (!fits(p, sc)) console.warn(`[music] ${id} ${sc} loop leaves the mode and is skipped: ${p}`)
  }
}

/** choose a progression string for a role ('main' | 'alt') */
function chooseProgression(styleId: StyleId, scale: ScaleId, role: 'main' | 'alt', rng: Rng): string {
  checkBanks()
  const bank = BANKS[styleId]
  const family = scaleFamily(scale)
  const keep = (list: string[]) => (isModal(scale) ? list.filter((p) => fits(p, scale)) : list)
  const modal = keep(bank.modal?.[scale] ?? [])
  const generic = keep(GENERIC_MODAL[scale] ?? [])
  const fam = keep(bank[family])
  const alt = keep(bank.alt?.[family] ?? [])
  if (role === 'alt' && alt.length && rng.chance(0.75)) return rng.pick(alt)
  if (role === 'main' && modal.length && rng.chance(fam.length ? 0.7 : 1)) return rng.pick(modal)
  if (fam.length) return rng.pick(fam)
  if (modal.length) return rng.pick(modal)
  if (generic.length) return rng.pick(generic)
  return rng.pick(bank[family])
}

const SIMPLER: Partial<Record<Quality, Quality>> = {
  m9: 'm7',
  maj9: 'maj7',
  '9': '7',
  '13': '7',
  '7b9': '7',
  m11: 'm9',
  'maj7#11': 'maj7',
  madd9: 'm',
  add9: 'M',
}
const RICHER: Partial<Record<Quality, Quality>> = { m7: 'm9', maj7: 'maj9', '7': '9', M: 'add9', m: 'madd9' }
const JAZZY: StyleId[] = ['lofi', 'citypop', 'house', 'ambient', 'dnb', 'glitch', 'boombap']

/** complexity simplifies or enriches chord extensions (never adding a tone the mode lacks) */
function colour(c: ProgChord, styleId: StyleId, complexity: number, pcs: number[], rng: Rng): Quality {
  const q = c.quality
  const simpler = SIMPLER[q]
  const richer = RICHER[q]
  if (complexity < 0.3 && simpler && rng.chance(0.8 - complexity)) return simpler
  if (complexity > 0.65 && JAZZY.includes(styleId) && richer && rng.chance((complexity - 0.6) * 1.5)) {
    const own = chordPcs(c.root, q)
    if (chordPcs(c.root, richer).every((pc) => own.includes(pc) || pcs.includes(pc))) return richer
  }
  return q
}

/** sections that take the alternate progression */
function usesAlt(name: Section['name']): boolean {
  return name === 'chorus' || name === 'bridge' || name === 'break'
}

/** lay progressions over every section, with turnarounds into choruses for jazzy styles */
export function planHarmony(
  styleId: StyleId,
  key: number,
  scale: ScaleId,
  sections: Section[],
  complexity: number,
  rng: Rng,
): ChordPlan[] {
  const family = scaleFamily(scale)
  const parse = (src: string) => parseProgression(src, key, family)
  let main = parse(chooseProgression(styleId, scale, 'main', rng))
  if (main.length === 0) main = parse(BANKS[styleId][family][0])
  let alt = parse(chooseProgression(styleId, scale, 'alt', rng))
  if (alt.length === 0 || (styleId === 'techno' && rng.chance(0.5))) alt = main
  // colour each progression once so repeats stay consistent
  const pcs = scalePcs(key, parentScale(scale))
  const tint = (p: ProgChord[]) => p.map((c) => ({ ...c, quality: colour(c, styleId, complexity, pcs, rng) }))
  main = tint(main)
  alt = tint(alt)

  const plan: ChordPlan[] = []
  const turnProb = styleId === 'citypop' ? 0.75 : styleId === 'lofi' ? 0.45 : 0
  sections.forEach((sec, si) => {
    const prog = usesAlt(sec.name) ? alt : main
    const start = sec.startBar * STEPS_PER_BAR
    const end = sec.endBar * STEPS_PER_BAR
    let t = start
    let i = 0
    while (t < end - 1e-6) {
      const c = prog[i % prog.length]
      const len = Math.min(c.bars * STEPS_PER_BAR, end - t)
      plan.push({ step: t, length: len, root: c.root, quality: c.quality, symbol: c.symbol })
      t += len
      i++
    }
    // turnaround: secondary dominant of the next section's first chord in the last two beats
    const next = sections[si + 1]
    const last = plan[plan.length - 1]
    if (next && last && last.length >= 16 && turnProb > 0 && rng.chance(turnProb * (0.5 + complexity))) {
      const nextProg = usesAlt(next.name) ? alt : main
      const target = nextProg[0].root
      const domRoot = mod(target + 7, 12)
      if (domRoot !== last.root) {
        last.length -= 8
        const q: Quality = complexity > 0.6 ? '7b9' : '7'
        const numeral = romanLabel(key, target, QUALITIES[nextProg[0].quality].minor ? 'm' : 'M', family)
        const symbol = numeral.toLowerCase() === 'i' ? `V${q}` : `V${q}/${numeral}`
        plan.push({ step: last.step + last.length, length: 8, root: domRoot, quality: q, symbol })
      }
    }
  })
  return plan
}

/** diatonic quality for a root in a scale (triad or seventh) */
export function diatonicQuality(root: number, pcs: number[], seventh: boolean): Quality {
  const has = (iv: number) => pcs.includes(mod(root + iv, 12))
  const minor3 = has(3) && !has(4)
  const dim5 = has(6) && !has(7)
  const maj7 = has(11)
  if (!seventh) return dim5 ? 'dim' : minor3 ? 'm' : 'M'
  if (dim5) return 'm7b5'
  if (minor3) return 'm7'
  return maj7 ? 'maj7' : '7'
}

/** voicing preferences per style */
export function voicingFor(styleId: StyleId): VoicingOptions {
  switch (styleId) {
    case 'ambient':
      return { lo: 50, hi: 79, maxVoices: 5, center: 64 }
    case 'chiptune':
      return { lo: 55, hi: 79, maxVoices: 3, center: 66 }
    case 'synthwave':
      return { lo: 50, hi: 76, maxVoices: 4, center: 62 }
    case 'lofi':
    case 'citypop':
      return { lo: 50, hi: 76, maxVoices: 4, rootless: true, center: 62 }
    case 'house':
    case 'techno':
      return { lo: 50, hi: 74, maxVoices: 4, rootless: true, center: 61 }
    default:
      return { lo: 48, hi: 74, maxVoices: 4, center: 60 }
  }
}

/** voice the plan with voice leading; returns harmony slots + song chords */
export function realizeHarmony(
  plan: ChordPlan[],
  key: number,
  scale: ScaleId,
  styleId: StyleId,
): { harmony: Harm[]; chords: Chord[] } {
  const opts = voicingFor(styleId)
  const harmony: Harm[] = []
  const chords: Chord[] = []
  let prev: number[] | null = null
  for (const c of plan) {
    const pitches = voiceChord(c.root, c.quality, prev, opts)
    prev = pitches
    const tones = chordPcs(c.root, c.quality)
    harmony.push({
      step: c.step,
      length: c.length,
      root: c.root,
      quality: c.quality,
      tones,
      pitches,
      scale: melodyScale(key, scale, c.root, tones),
    })
    chords.push({
      step: c.step,
      length: c.length,
      symbol: c.symbol,
      name: chordName(c.root, c.quality, { key, scale }),
      pitches,
    })
  }
  return { harmony, chords }
}

/** plan back from realised harmony (to mutate an existing song) */
export function planFromHarmony(harmony: Harm[], chords: Chord[], key: number, scale: ScaleId): ChordPlan[] {
  const pcs = scalePcs(key, parentScale(scale))
  return harmony.map((h, i) => ({
    step: h.step,
    length: h.length,
    root: h.root,
    quality: h.quality ?? diatonicQuality(h.root, pcs, true),
    symbol: chords[i]?.symbol ?? '',
  }))
}

/** re-colour a proportion of chords: extensions, relative-third substitutions */
export function substitute(
  plan: ChordPlan[],
  key: number,
  scale: ScaleId,
  styleId: StyleId,
  amount: number,
  rng: Rng,
): ChordPlan[] {
  const pcs = scalePcs(key, parentScale(scale))
  const family = scaleFamily(scale)
  const seventh = JAZZY.includes(styleId)
  // substitute per distinct chord so loops stay loops
  const swaps = new Map<string, { root: number; quality: Quality }>()
  return plan.map((c) => {
    const k = `${c.root}:${c.quality}`
    if (!swaps.has(k)) {
      let next = { root: c.root, quality: c.quality }
      if (c.root !== mod(key, 12) && rng.chance(amount * 0.35)) {
        // third substitution keeps the function but changes the colour (IV -> ii, I -> vi...)
        const root = mod(c.root + rng.pick([-3, -4, 3, 4]), 12)
        if (pcs.includes(root)) next = { root, quality: diatonicQuality(root, pcs, seventh) }
      } else if (rng.chance(amount * 0.4)) {
        next = { root: c.root, quality: (RICHER[c.quality] ?? SIMPLER[c.quality] ?? c.quality) as Quality }
      }
      swaps.set(k, next)
    }
    const s = swaps.get(k) as { root: number; quality: Quality }
    const changed = s.root !== c.root || s.quality !== c.quality
    return {
      ...c,
      root: s.root,
      quality: s.quality,
      symbol: changed ? romanLabel(key, s.root, s.quality, family) : c.symbol,
    }
  })
}
