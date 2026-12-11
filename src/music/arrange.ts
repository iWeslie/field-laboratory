// song form per style: section templates fitted to any bar count (multiples of 4).
import type { Section, SectionName, StyleId } from '../core/types'
import { clamp } from './ctx'
import type { Rng } from './rng'

interface Slot {
  name: SectionName
  /** relative length in 4-bar units at the default length */
  w: number
  energy: number
  /** active track indexes as digits, e.g. '012' */
  tracks: string
  /** when bars run short, low priority sections are dropped first */
  prio: number
}

const s = (name: SectionName, w: number, energy: number, tracks: string, prio: number): Slot => ({
  name,
  w,
  energy,
  tracks,
  prio,
})

const TEMPLATES: Record<StyleId, Slot[][]> = {
  lofi: [
    [
      s('intro', 1, 0.25, '23', 3),
      s('verse', 3, 0.5, '012', 9),
      s('chorus', 2, 0.7, '0123', 10),
      s('break', 1, 0.35, '23', 4),
      s('verse', 2, 0.55, '0123', 6),
      s('chorus', 2, 0.75, '0123', 8),
      s('outro', 1, 0.3, '23', 5),
    ],
    [
      s('intro', 1, 0.3, '2', 3),
      s('verse', 4, 0.55, '0123', 10),
      s('bridge', 2, 0.4, '123', 5),
      s('verse', 4, 0.65, '0123', 8),
      s('outro', 1, 0.25, '23', 4),
    ],
  ],
  boombap: [
    [
      s('intro', 1, 0.3, '23', 3),
      s('verse', 4, 0.6, '012', 10),
      s('chorus', 2, 0.8, '0123', 9),
      s('verse', 3, 0.6, '012', 7),
      s('chorus', 1, 0.85, '0123', 8),
      s('outro', 1, 0.35, '02', 4),
    ],
    [
      s('intro', 1, 0.25, '0', 3),
      s('verse', 3, 0.6, '012', 10),
      s('chorus', 2, 0.8, '0123', 9),
      s('break', 1, 0.4, '23', 5),
      s('verse', 3, 0.65, '0123', 7),
      s('outro', 2, 0.4, '012', 4),
    ],
  ],
  synthwave: [
    [
      s('intro', 2, 0.3, '23', 4),
      s('verse', 2, 0.5, '012', 9),
      s('build', 1, 0.65, '0123', 6),
      s('chorus', 3, 0.85, '0123', 10),
      s('break', 2, 0.4, '23', 5),
      s('build', 1, 0.7, '0123', 6),
      s('chorus', 2, 0.9, '0123', 8),
      s('outro', 1, 0.3, '23', 3),
    ],
    [
      s('intro', 2, 0.35, '123', 4),
      s('verse', 3, 0.55, '0123', 9),
      s('chorus', 3, 0.85, '0123', 10),
      s('bridge', 2, 0.45, '12', 5),
      s('chorus', 3, 0.95, '0123', 8),
      s('outro', 1, 0.3, '23', 3),
    ],
  ],
  house: [
    [
      s('intro', 2, 0.3, '0', 4),
      s('verse', 2, 0.5, '012', 8),
      s('build', 1, 0.6, '023', 6),
      s('drop', 3, 0.85, '0123', 10),
      s('break', 2, 0.35, '23', 5),
      s('build', 1, 0.65, '023', 6),
      s('drop', 3, 0.9, '0123', 9),
      s('outro', 2, 0.35, '01', 3),
    ],
    [
      s('intro', 2, 0.35, '01', 4),
      s('verse', 3, 0.55, '0123', 8),
      s('break', 2, 0.35, '23', 5),
      s('build', 1, 0.65, '023', 6),
      s('drop', 4, 0.9, '0123', 10),
      s('verse', 2, 0.6, '012', 7),
      s('outro', 2, 0.35, '01', 3),
    ],
  ],
  techno: [
    [
      s('intro', 2, 0.35, '0', 4),
      s('verse', 2, 0.55, '01', 8),
      s('build', 1, 0.65, '013', 6),
      s('drop', 4, 0.9, '0123', 10),
      s('break', 2, 0.35, '23', 5),
      s('build', 1, 0.7, '0123', 6),
      s('drop', 3, 0.95, '0123', 9),
      s('outro', 1, 0.35, '0', 3),
    ],
    [
      s('intro', 2, 0.4, '01', 4),
      s('verse', 3, 0.6, '012', 8),
      s('drop', 3, 0.85, '0123', 10),
      s('break', 1, 0.3, '3', 5),
      s('build', 1, 0.7, '013', 6),
      s('drop', 4, 0.95, '0123', 9),
      s('outro', 2, 0.35, '01', 3),
    ],
  ],
  ambient: [
    [
      s('intro', 2, 0.15, '2', 5),
      s('verse', 3, 0.35, '123', 10),
      s('bridge', 2, 0.45, '0123', 8),
      s('verse', 2, 0.3, '23', 6),
      s('outro', 1, 0.12, '2', 4),
    ],
    [
      s('intro', 1, 0.15, '12', 5),
      s('verse', 3, 0.3, '23', 10),
      s('chorus', 3, 0.45, '0123', 9),
      s('break', 2, 0.25, '12', 6),
      s('outro', 1, 0.1, '2', 4),
    ],
  ],
  citypop: [
    [
      s('intro', 1, 0.6, '0123', 4),
      s('verse', 3, 0.5, '012', 9),
      s('build', 1, 0.65, '0123', 6),
      s('chorus', 2, 0.85, '0123', 10),
      s('verse', 2, 0.55, '0123', 7),
      s('build', 1, 0.7, '0123', 5),
      s('chorus', 2, 0.9, '0123', 9),
      s('bridge', 1, 0.5, '123', 4),
      s('chorus', 2, 0.95, '0123', 8),
      s('outro', 1, 0.5, '0123', 3),
    ],
    [
      s('intro', 1, 0.55, '0123', 4),
      s('verse', 4, 0.5, '012', 9),
      s('chorus', 3, 0.85, '0123', 10),
      s('verse', 3, 0.6, '0123', 7),
      s('chorus', 3, 0.9, '0123', 8),
      s('bridge', 1, 0.45, '123', 4),
      s('outro', 1, 0.5, '0123', 3),
    ],
  ],
  dnb: [
    [
      s('intro', 2, 0.3, '23', 4),
      s('build', 2, 0.55, '023', 6),
      s('drop', 4, 0.95, '0123', 10),
      s('break', 2, 0.4, '123', 5),
      s('build', 1, 0.65, '0123', 6),
      s('drop', 4, 1, '0123', 9),
      s('outro', 1, 0.35, '01', 3),
    ],
    [
      s('intro', 3, 0.3, '123', 4),
      s('build', 1, 0.6, '023', 6),
      s('drop', 5, 0.95, '0123', 10),
      s('break', 2, 0.35, '23', 5),
      s('drop', 4, 1, '0123', 9),
      s('outro', 1, 0.35, '01', 3),
    ],
  ],
  chiptune: [
    [
      s('intro', 1, 0.45, '23', 4),
      s('verse', 2, 0.6, '0123', 9),
      s('chorus', 2, 0.85, '0123', 10),
      s('bridge', 2, 0.5, '123', 5),
      s('verse', 1, 0.6, '0123', 6),
      s('chorus', 3, 0.95, '0123', 8),
      s('outro', 1, 0.4, '023', 3),
    ],
    [
      s('intro', 1, 0.5, '012', 4),
      s('verse', 3, 0.6, '0123', 9),
      s('chorus', 2, 0.85, '0123', 10),
      s('break', 1, 0.4, '23', 5),
      s('chorus', 4, 0.95, '0123', 8),
      s('outro', 1, 0.4, '23', 3),
    ],
  ],
  glitch: [
    [
      s('intro', 1, 0.3, '02', 4),
      s('verse', 2, 0.55, '012', 8),
      s('break', 1, 0.35, '23', 5),
      s('drop', 2, 0.85, '0123', 10),
      s('bridge', 1, 0.45, '03', 4),
      s('drop', 2, 0.9, '0123', 9),
      s('outro', 1, 0.3, '2', 3),
    ],
    [
      s('intro', 1, 0.35, '0', 4),
      s('verse', 3, 0.55, '0123', 8),
      s('drop', 2, 0.85, '0123', 10),
      s('break', 2, 0.3, '23', 5),
      s('drop', 1, 0.9, '0123', 9),
      s('outro', 1, 0.3, '2', 3),
    ],
  ],
}

/** bars rounded to a multiple of 4 in [8, 256] */
export function normalizeBars(bars: number): number {
  const b = Number.isFinite(bars) ? bars : 32
  return clamp(Math.round(b / 4) * 4, 8, 256)
}

/** distribute `units` over slots proportionally to their weights (every slot gets >= 1) */
function allocate(slots: Slot[], units: number): number[] {
  const W = slots.reduce((a, x) => a + x.w, 0)
  const ideal = slots.map((x) => (x.w * units) / W)
  const alloc = ideal.map((v) => Math.max(1, Math.round(v)))
  let sum = alloc.reduce((a, b) => a + b, 0)
  while (sum > units) {
    let best = -1
    for (let i = 0; i < alloc.length; i++) {
      if (alloc[i] <= 1) continue
      if (best < 0 || alloc[i] - ideal[i] > alloc[best] - ideal[best]) best = i
    }
    if (best < 0) break
    alloc[best]--
    sum--
  }
  while (sum < units) {
    let best = 0
    for (let i = 1; i < alloc.length; i++) {
      const gap = ideal[i] - alloc[i] + slots[i].prio * 0.01
      if (gap > ideal[best] - alloc[best] + slots[best].prio * 0.01) best = i
    }
    alloc[best]++
    sum++
  }
  return alloc
}

/** styles whose hooks (drops / choruses) must land on the 8-bar phrase grid */
const PHRASED = new Set<StyleId>(['house', 'techno', 'dnb', 'synthwave', 'chiptune'])

/** remove the lowest-priority slot (the later one on ties) until `fits` holds or one slot is left */
function dropLowest(slots: Slot[], fits: (s: Slot[]) => boolean, canDrop: (x: Slot) => boolean = () => true): Slot[] {
  let out = slots
  while (out.length > 1 && !fits(out)) {
    let worst = -1
    for (let i = 0; i < out.length; i++) if (canDrop(out[i]) && (worst < 0 || out[i].prio <= out[worst].prio)) worst = i
    if (worst < 0) break
    out = out.filter((_, i) => i !== worst)
  }
  return out
}

/**
 * phrase-grid lengths: every non-build section is a whole number of 8-bar phrases, a build borrows the
 * last 4 or 8 bars of the section before it, so every hook starts on an 8-bar line. a 4-bar remainder
 * goes on the last section (never the intro, which would shift every later boundary).
 */
function phraseLengths(input: Slot[], bars: number): { slots: Slot[]; lens: number[] } {
  const units = Math.max(1, Math.floor(bars / 8))
  const dropped = dropLowest(
    input,
    (s) => s.filter((x) => x.name !== 'build').length <= units,
    (x) => x.name !== 'build',
  )
  // a build only survives as the run-up into a hook, borrowing from a plain section
  const slots = dropped.filter((x, i, a) => {
    if (x.name !== 'build') return true
    const prev = a[i - 1]
    const next = a[i + 1]
    return (
      i > 0 &&
      prev.name !== 'build' &&
      prev.name !== 'drop' &&
      prev.name !== 'chorus' &&
      !!next &&
      (next.name === 'drop' || next.name === 'chorus')
    )
  })
  const body = slots.filter((x) => x.name !== 'build')
  if (body.length === 0) return { slots: dropped.slice(0, 1), lens: [bars] }
  const alloc = allocate(body, units)
  const lens: number[] = []
  let k = 0
  for (const slot of slots) {
    if (slot.name !== 'build') {
      lens.push(alloc[k++] * 8)
      continue
    }
    const prev = lens.length - 1
    const take = lens[prev] >= 16 ? 8 : 4
    lens[prev] -= take
    lens.push(take)
  }
  lens[lens.length - 1] += bars - units * 8
  return { slots, lens }
}

/** build the section list for a style; `bars` must already be normalised */
export function arrange(styleId: StyleId, bars: number, energy: number, rng: Rng): Section[] {
  const picked = rng.pick(TEMPLATES[styleId] ?? TEMPLATES.lofi).slice()
  let slots: Slot[]
  let lens: number[]
  if (PHRASED.has(styleId) && bars >= 16) {
    ;({ slots, lens } = phraseLengths(picked, bars))
  } else {
    // 4-bar units; too short for the whole form: drop the least important sections
    const units = Math.max(1, Math.floor(bars / 4))
    slots = dropLowest(picked, (s) => s.length <= units)
    lens = allocate(slots, units).map((u) => u * 4)
  }
  const sections: Section[] = []
  let bar = 0
  slots.forEach((slot, i) => {
    const len = lens[i]
    const e = clamp(slot.energy + (energy - 0.5) * 0.35 + rng.jitter() * 0.04, 0.05, 1)
    const tracks = new Set(slot.tracks.split('').map(Number))
    // the energy knob nudges the arrangement: busier songs bring the lead in earlier. body sections only
    // (verse/build/bridge/chorus/drop) — intros, outros and breaks stay as the template wrote them
    const edge = slot.name === 'intro' || slot.name === 'outro' || slot.name === 'break'
    if (energy > 0.7 && e > 0.45 && styleId !== 'ambient' && !edge) tracks.add(3)
    if (energy < 0.3 && slot.name === 'verse' && tracks.size > 2 && rng.chance(0.6)) tracks.delete(3)
    sections.push({
      name: slot.name,
      startBar: bar,
      endBar: bar + len,
      energy: Math.round(e * 100) / 100,
      activeTracks: [...tracks].sort((a, b) => a - b),
    })
    bar += len
  })
  ensureEveryTrack(sections)
  return sections
}

/** every track must play somewhere: add missing ones to the most energetic section */
function ensureEveryTrack(sections: Section[]): void {
  if (sections.length === 0) return
  let peak = sections[0]
  for (const sec of sections) if (sec.energy > peak.energy) peak = sec
  for (let t = 0; t < 4; t++) {
    if (sections.some((sec) => sec.activeTracks.includes(t))) continue
    peak.activeTracks = [...peak.activeTracks, t].sort((a, b) => a - b)
  }
}
