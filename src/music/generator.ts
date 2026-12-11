// the composer: options -> a complete original song. deterministic for the same options + seed
// (ids and timestamps aside).
import type { GenerateOptions, NoteEvent, PitchClass, ScaleId, Section, Song, StyleId, Track } from '../core/types'
import { arrange, normalizeBars } from './arrange'
import { generateAutomation } from './automation'
import { STEPS_PER_BAR, clamp, harmonyFromChords, type Ctx, type PartRng } from './ctx'
import { planFromHarmony, planHarmony, realizeHarmony, substitute } from './harmony'
import { mutateFx, songFx } from './fx'
import { makeCover, makeDescription, makeTitle, variantTitle } from './naming'
import { Rng, randomSeed } from './rng'
import { getStyle } from './styles'
import { SCALES, keyName, mod, parseQualityName, parseRootName, scalePcs } from './theory'
import { makeTrack, partNotes, type TrackIndex } from './tracks'

export { variantTitle } from './naming'

const INDEXES: TrackIndex[] = [0, 1, 2, 3]

/** keys a style leans towards (each still possible: the rest weigh 0.3); glitch rolls any key */
const KEY_FAVOURITES: Partial<Record<StyleId, PitchClass[]>> = {
  lofi: [5, 3, 8, 10, 0, 2],
  boombap: [1, 5, 7, 9, 2],
  synthwave: [9, 4, 6, 2, 0],
  house: [9, 5, 7, 0, 2, 4],
  techno: [9, 5, 7, 0, 2, 4],
  dnb: [5, 7, 4, 9],
  ambient: [2, 4, 9, 0, 5],
  citypop: [3, 10, 5, 8, 4, 0],
  chiptune: [0, 7, 2, 5, 9],
}
const PCS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]

function uid(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function validSeed(seed: number | undefined): number | null {
  return typeof seed === 'number' && Number.isFinite(seed) ? Math.floor(Math.abs(seed)) >>> 0 : null
}

function num(v: number | undefined, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

/** set a track's effect + params in place (no params = the effect's defaults) */
function withFx(t: Track, f: { fx: Track['fx']; fxParams?: Track['fxParams'] } | undefined): Track {
  if (!f) return t
  t.fx = f.fx
  if (f.fxParams) t.fxParams = f.fxParams
  else delete t.fxParams
  return t
}

function tagsFor(styleName: string, key: PitchClass, scale: ScaleId, bpm: number): string[] {
  return [styleName, keyName(key, scale), `${bpm} bpm`]
}

/** part randomness for a fresh song: identity + detail streams derived from the song seed */
function partRng(root: Rng, i: number): PartRng {
  return { id: root.fork(`t${i}:id`), vary: root.fork(`t${i}:vary`), amount: 0 }
}

/**
 * compose a complete original song (4 tracks, sections, chords, automation, cover, title).
 * `takenTitles` (e.g. the library's titles) only steers the title away from duplicates.
 */
export function generateSong(opts: GenerateOptions, takenTitles?: Iterable<string>): Song {
  const style = getStyle(opts.styleId)
  const seed = validSeed(opts.seed) ?? randomSeed()
  const root = new Rng(seed)
  // every top-level decision has its own stream, so overriding one option never reshuffles the rest.
  // the streams are salted with the style, so one seed doesn't give the same key / tempo / scale slot everywhere
  const [lo, hi] = style.bpmRange
  const bpm = Math.round(clamp(num(opts.bpm, root.fork(`bpm:${style.id}`).int(lo, hi)), 30, 300))
  const scale: ScaleId =
    opts.scale && SCALES[opts.scale]
      ? opts.scale
      : root.fork(`scale:${style.id}`).weighted(
          style.scales,
          style.scales.map((_, i) => 3 - i * 0.8),
        )
  const keyRng = root.fork(`key:${style.id}`)
  const fav = KEY_FAVOURITES[style.id]
  const rolled = fav
    ? keyRng.weighted(
        PCS,
        PCS.map((p) => (fav.includes(p as PitchClass) ? 1 : 0.3)),
      )
    : keyRng.int(0, 11)
  const key = mod(Math.round(num(opts.key, rolled)), 12) as PitchClass
  const bars = normalizeBars(num(opts.bars, style.defaultBars))
  const energy = clamp(num(opts.energy, 0.6), 0, 1)
  const complexity = clamp(num(opts.complexity, 0.5), 0, 1)
  const swing = clamp(num(opts.swing, style.swing), 0, 1)

  const sections = arrange(style.id, bars, energy, root.fork('arrange'))
  const plan = planHarmony(style.id, key, scale, sections, complexity, root.fork('harmony'))
  const { harmony, chords } = realizeHarmony(plan, key, scale, style.id)
  const ctx: Ctx = {
    styleId: style.id,
    style,
    key,
    scale,
    scalePcs: scalePcs(key, scale),
    bars,
    bpm,
    swing,
    energy,
    complexity,
    sections,
    harmony,
    kinds: [...style.kinds],
  }
  const mixRng = root.fork('mix')
  const tracks = INDEXES.map((i) =>
    makeTrack(ctx, i, uid(), partNotes(ctx, i, partRng(root, i)), mixRng.fork(i)),
  ) as Song['tracks']
  // effects: per-track patch fx + the master fx, from the style's palette (own stream)
  const fx = songFx(style.id, root.fork('fx'))
  tracks.forEach((t, i) => withFx(t, fx.tracks[i]))
  const automation = generateAutomation(ctx, tracks[3].encoders.blue, root.fork('automation'), uid)
  const now = Date.now()
  return {
    id: uid(),
    title: makeTitle(style.id, root.fork('title'), takenTitles && new Set(takenTitles)),
    styleId: style.id,
    seed,
    bpm,
    swing,
    key,
    scale,
    bars,
    beatsPerBar: 4,
    sections,
    chords,
    tracks,
    automation,
    masterFx: fx.masterFx,
    cover: makeCover(style.id, style.color, root.fork('cover')),
    tags: tagsFor(style.name, key, scale, bpm),
    description: makeDescription(style.id, chords, bpm, key, scale, root.fork('description')),
    favorite: false,
    createdAt: now,
    updatedAt: now,
  }
}

// ---------------------------------------------------------------------------
// working on existing songs

/** sections we can trust: contiguous, inside the song; else one section over everything */
function safeSections(song: Song, bars: number): Section[] {
  const ok =
    song.sections.length > 0 &&
    song.sections[0].startBar === 0 &&
    song.sections.every((s, i, a) => s.endBar > s.startBar && (i === 0 || s.startBar === a[i - 1].endBar)) &&
    song.sections[song.sections.length - 1].endBar === bars
  if (ok) return song.sections.map((s) => ({ ...s, activeTracks: s.activeTracks.slice() }))
  return [{ name: 'verse', startBar: 0, endBar: bars, energy: 0.6, activeTracks: [0, 1, 2, 3] }]
}

/** rebuild a generation context from a stored song (energy is estimated from the sections) */
function ctxFromSong(
  song: Song,
  harmony = harmonyFromChords(song.chords, song.key, song.scale, Math.max(1, song.bars)),
): Ctx {
  const style = getStyle(song.styleId)
  const bars = Math.max(1, Math.floor(song.bars) || 1)
  const sections = safeSections(song, bars)
  const meanEnergy = sections.reduce((a, s) => a + s.energy, 0) / sections.length
  return {
    styleId: style.id,
    style,
    key: song.key,
    scale: song.scale,
    scalePcs: scalePcs(song.key, song.scale),
    bars,
    bpm: song.bpm,
    swing: song.swing,
    energy: clamp(0.5 + (meanEnergy - 0.55) / 0.35, 0, 1),
    complexity: 0.5,
    sections,
    harmony,
    kinds: [song.tracks[0].kind, song.tracks[1].kind, song.tracks[2].kind, song.tracks[3].kind],
  }
}

function inSection(n: NoteEvent, s: Section): boolean {
  return n.step >= s.startBar * STEPS_PER_BAR && n.step < s.endBar * STEPS_PER_BAR
}

function sameChordsIn(a: Song['chords'], b: Song['chords'], s: Section): boolean {
  const lo = s.startBar * STEPS_PER_BAR
  const hi = s.endBar * STEPS_PER_BAR
  // enharmonic-proof: "D#maj7" (older songs) and "Ebmaj7" are the same chord
  const pick = (c: Song['chords']) =>
    c
      .filter((x) => x.step < hi && x.step + x.length > lo)
      .map((x) => `${x.step}:${parseRootName(x.name) ?? x.name}:${parseQualityName(x.name) ?? x.name}`)
      .join('|')
  return pick(a) === pick(b)
}

/** return a new song (new id + title suffix) that is a variation of `song`; amount 0..1. `takenTitles` keeps the suffix unique */
export function mutateSong(song: Song, amount: number, seed?: number, takenTitles?: Iterable<string>): Song {
  const amt = clamp(num(amount, 0.3), 0, 1)
  const rng = new Rng(validSeed(seed) ?? randomSeed())
  const style = getStyle(song.styleId)
  const base = ctxFromSong(song)
  // harmony: re-colour some chords at higher amounts
  let chords = song.chords
  let harmony = base.harmony
  if (amt > 0.25 && song.chords.length) {
    const plan = substitute(
      planFromHarmony(base.harmony, song.chords, song.key, song.scale),
      song.key,
      song.scale,
      style.id,
      amt,
      rng.fork('subs'),
    )
    const real = realizeHarmony(plan, song.key, song.scale, style.id)
    chords = real.chords
    harmony = real.harmony
  }
  let bpm = song.bpm
  if (amt > 0.6 && rng.chance(amt)) {
    const [lo, hi] = style.bpmRange
    bpm = Math.round(
      clamp(
        song.bpm + rng.pick([-1, 1]) * rng.int(1, Math.round(amt * 4)),
        Math.min(lo - 4, song.bpm),
        Math.max(hi + 4, song.bpm),
      ),
    )
  }
  const ctx: Ctx = { ...base, harmony, bpm, complexity: clamp(base.complexity + amt * 0.3, 0, 1) }
  const lineage = new Rng(song.seed)
  const tracks = song.tracks.map((t, i) => {
    // keep the part's identity (groove, motif) unless the dice say otherwise
    const id = rng.chance(amt * 0.45) ? rng.fork(`t${i}:id`) : lineage.fork(`t${i}:id`)
    const fresh = partNotes(ctx, i as TrackIndex, { id, vary: rng.fork(`t${i}:vary`), amount: amt })
    // re-roll a proportion of the sections; sections whose chords changed always follow the new chords
    const roll = ctx.sections.map(
      (s) => rng.chance(Math.max(0.12, amt)) || (i > 0 && !sameChordsIn(song.chords, chords, s)),
    )
    if (!roll.some(Boolean) && amt > 0) roll[rng.int(0, roll.length - 1)] = true
    const notes = fresh
      .filter((n) => ctx.sections.some((s, si) => roll[si] && inSection(n, s)))
      .concat(t.notes.filter((n) => !ctx.sections.some((s, si) => roll[si] && inSection(n, s))).map((n) => ({ ...n })))
      .sort((a, b) => a.step - b.step || a.pitch - b.pitch)
    return { ...t, id: uid(), encoders: { ...t.encoders }, notes }
  }) as Song['tracks']
  // effects stay, leaning a little; a big variation may swap one for another of the style's palette
  const fx = mutateFx(style.id, song.tracks, song.masterFx, amt, rng.fork('fx'))
  tracks.forEach((t, i) => withFx(t, fx.tracks[i]))
  const now = Date.now()
  return {
    ...song,
    id: uid(),
    title: variantTitle(song.title, takenTitles && new Set(takenTitles)),
    bpm,
    sections: ctx.sections,
    chords,
    tracks,
    ...(fx.masterFx ? { masterFx: fx.masterFx } : {}),
    automation: song.automation.map((l) => ({ ...l, id: uid(), points: l.points.map((p) => ({ ...p })) })),
    cover: { ...song.cover, colors: song.cover.colors.slice(), seed: rng.int(1, 0x7fffffff) },
    tags: tagsFor(style.name, song.key, song.scale, bpm),
    description: makeDescription(style.id, chords, bpm, song.key, song.scale, rng.fork('description')),
    favorite: false,
    createdAt: now,
    updatedAt: now,
  }
}

/** re-roll the notes of one track keeping everything else; returns updated copy (same id) */
export function regenerateTrack(song: Song, trackIndex: 0 | 1 | 2 | 3, seed?: number): Song {
  const rng = new Rng(validSeed(seed) ?? randomSeed())
  const ctx = ctxFromSong(song)
  // a track that never plays would re-roll into nothing: let it play wherever the song has music
  const silent = !ctx.sections.some((s) => s.activeTracks.includes(trackIndex))
  if (silent)
    ctx.sections = ctx.sections.map((s) => ({
      ...s,
      activeTracks: [...s.activeTracks, trackIndex].sort((a, b) => a - b),
    }))
  const notes = partNotes(ctx, trackIndex, { id: rng.fork('id'), vary: rng.fork('vary'), amount: 0 })
  const tracks = song.tracks.map((t, i) => (i === trackIndex ? ({ ...t, notes } as Track) : t)) as Song['tracks']
  return { ...song, ...(silent ? { sections: ctx.sections } : {}), tracks, updatedAt: Date.now() }
}
