// music theory primitives: scales, note names, chord qualities, chord spelling.
import type { PitchClass, ScaleId } from '../core/types'

/** semitone offsets per scale */
export const SCALES: Record<ScaleId, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  pentatonicMajor: [0, 2, 4, 7, 9],
  pentatonicMinor: [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
}

/** lowercase display names: "minor", "dorian", "pentatonic minor"... */
export const SCALE_NAMES: Record<ScaleId, string> = {
  major: 'major',
  minor: 'minor',
  dorian: 'dorian',
  phrygian: 'phrygian',
  lydian: 'lydian',
  mixolydian: 'mixolydian',
  harmonicMinor: 'harmonic minor',
  pentatonicMajor: 'pentatonic major',
  pentatonicMinor: 'pentatonic minor',
  blues: 'blues',
}

/** sharps, lowercase-free: ["C","C#",...] */
export const NOTE_NAMES: string[] = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

/** flat spellings for flat keys (ascii 'b' so parseRootName reads them back) */
export const FLAT_NAMES: string[] = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

export const SCALE_IDS = Object.keys(SCALES) as ScaleId[]

/** positive modulo */
export function mod(n: number, m: number): number {
  return ((n % m) + m) % m
}

/** 60 -> "C4" */
export function noteName(pitch: number): string {
  const p = Math.round(Number.isFinite(pitch) ? pitch : 0)
  return `${NOTE_NAMES[mod(p, 12)]}${Math.floor(p / 12) - 1}`
}

/** semitones from a mode's tonic down to its relative major tonic */
const MODE_OFFSET: Record<ScaleId, number> = {
  major: 0,
  pentatonicMajor: 0,
  dorian: 2,
  phrygian: 4,
  lydian: 5,
  mixolydian: 7,
  minor: 9,
  harmonicMinor: 9,
  pentatonicMinor: 9,
  blues: 9,
}

/** does a key spell with flats? decided by its relative major (F Bb Eb Ab Db; Gb/F# goes F# major, Eb minor) */
export function usesFlats(key: number, scale: ScaleId): boolean {
  const rel = mod(Math.round(Number.isFinite(key) ? key : 0) - (MODE_OFFSET[scale] ?? 0), 12)
  return (
    rel === 1 ||
    rel === 3 ||
    rel === 5 ||
    rel === 8 ||
    rel === 10 ||
    (rel === 6 && SCALES[scale] !== undefined && isMinorScale(scale))
  )
}

/** 9 -> "A"; with a key context, flat keys spell flats: (3, {key 3, major}) -> "Eb" */
export function pcName(pc: PitchClass | number, ctx?: { key: number; scale: ScaleId }): string {
  const names = ctx && usesFlats(ctx.key, ctx.scale) ? FLAT_NAMES : NOTE_NAMES
  return names[mod(Math.round(Number.isFinite(pc) ? pc : 0), 12)]
}

/** (9,'minor') -> "A minor", (3,'major') -> "Eb major" */
export function keyName(key: PitchClass, scale: ScaleId): string {
  return `${pcName(key, { key, scale })} ${SCALE_NAMES[scale] ?? scale}`
}

/** is the scale minor-flavoured (b3)? */
export function isMinorScale(scale: ScaleId): boolean {
  return SCALES[scale].includes(3) && !SCALES[scale].includes(4)
}

/** the 7-note mode used to build harmony for a (possibly pentatonic) scale */
export function parentScale(scale: ScaleId): ScaleId {
  if (scale === 'pentatonicMajor') return 'major'
  if (scale === 'pentatonicMinor' || scale === 'blues') return 'minor'
  return scale
}

/** reference family used to resolve roman numerals in progression banks */
export function scaleFamily(scale: ScaleId): 'major' | 'minor' {
  return isMinorScale(scale) ? 'minor' : 'major'
}

/** absolute pitch classes of a scale in a key */
export function scalePcs(key: number, scale: ScaleId): number[] {
  return SCALES[scale].map((s) => mod(key + s, 12))
}

/** pitch classes a melody steps through over a chord: the parent-mode chord scale, narrowed to the song's own (pentatonic/blues) scale plus the chord tones */
export function melodyScale(key: number, scale: ScaleId, root: number, tones: number[]): number[] {
  const parentId = parentScale(scale)
  const parent = scalePcs(key, parentId)
  const base = chordScale(parent, root, tones)
  if (parentId === scale) return base // 7-note scales: unchanged behaviour
  const own = scalePcs(key, scale)
  const out = new Set(base.filter((pc) => own.includes(pc) || tones.includes(pc)))
  for (const pc of own) if (!parent.includes(pc)) out.add(pc) // blues b5 passing tone
  return [...out].sort((a, b) => a - b)
}

// ---------------------------------------------------------------------------
// chord qualities

export type Quality =
  | 'M'
  | 'm'
  | 'dim'
  | 'aug'
  | 'sus2'
  | 'sus4'
  | '5'
  | 'maj7'
  | 'm7'
  | '7'
  | 'm7b5'
  | 'dim7'
  | '6'
  | 'm6'
  | '7sus4'
  | 'maj9'
  | 'm9'
  | '9'
  | 'add9'
  | 'madd9'
  | 'm11'
  | 'maj7#11'
  | '7b9'
  | '13'

interface QualityInfo {
  intervals: number[]
  /** suffix after the root letter: "m7" -> "Am7" */
  name: string
  /** suffix after the roman numeral: "7" -> "ii7" */
  roman: string
  /** lowercase numeral */
  minor: boolean
}

export const QUALITIES: Record<Quality, QualityInfo> = {
  M: { intervals: [0, 4, 7], name: '', roman: '', minor: false },
  m: { intervals: [0, 3, 7], name: 'm', roman: '', minor: true },
  dim: { intervals: [0, 3, 6], name: 'dim', roman: '°', minor: true },
  aug: { intervals: [0, 4, 8], name: 'aug', roman: '+', minor: false },
  sus2: { intervals: [0, 2, 7], name: 'sus2', roman: 'sus2', minor: false },
  sus4: { intervals: [0, 5, 7], name: 'sus4', roman: 'sus4', minor: false },
  '5': { intervals: [0, 7, 12], name: '5', roman: '5', minor: false },
  maj7: { intervals: [0, 4, 7, 11], name: 'maj7', roman: 'maj7', minor: false },
  m7: { intervals: [0, 3, 7, 10], name: 'm7', roman: '7', minor: true },
  '7': { intervals: [0, 4, 7, 10], name: '7', roman: '7', minor: false },
  m7b5: { intervals: [0, 3, 6, 10], name: 'm7b5', roman: 'ø7', minor: true },
  dim7: { intervals: [0, 3, 6, 9], name: 'dim7', roman: '°7', minor: true },
  '6': { intervals: [0, 4, 7, 9], name: '6', roman: '6', minor: false },
  m6: { intervals: [0, 3, 7, 9], name: 'm6', roman: '6', minor: true },
  '7sus4': { intervals: [0, 5, 7, 10], name: '7sus4', roman: '7sus4', minor: false },
  maj9: { intervals: [0, 4, 7, 11, 14], name: 'maj9', roman: 'maj9', minor: false },
  m9: { intervals: [0, 3, 7, 10, 14], name: 'm9', roman: '9', minor: true },
  '9': { intervals: [0, 4, 7, 10, 14], name: '9', roman: '9', minor: false },
  add9: { intervals: [0, 4, 7, 14], name: 'add9', roman: 'add9', minor: false },
  madd9: { intervals: [0, 3, 7, 14], name: 'madd9', roman: 'add9', minor: true },
  m11: { intervals: [0, 3, 7, 10, 14, 17], name: 'm11', roman: '11', minor: true },
  'maj7#11': { intervals: [0, 4, 7, 11, 18], name: 'maj7#11', roman: 'maj7#11', minor: false },
  '7b9': { intervals: [0, 4, 7, 10, 13], name: '7b9', roman: '7b9', minor: false },
  '13': { intervals: [0, 4, 10, 14, 21], name: '13', roman: '13', minor: false },
}

export function isQuality(q: string): q is Quality {
  return Object.prototype.hasOwnProperty.call(QUALITIES, q)
}

const ROMANS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']

/** display name: (9,'m7') -> "Am7"; pass the key to spell flat keys with flats ("Bb9" in Eb major) */
export function chordName(root: number, quality: Quality, ctx?: { key: number; scale: ScaleId }): string {
  return pcName(root, ctx) + QUALITIES[quality].name
}

/** roman label relative to the key: (key 0, root 2, 'm7') -> "ii7"; chromatic roots get b/# */
export function romanLabel(key: number, root: number, quality: Quality, family: 'major' | 'minor'): string {
  const rel = mod(root - key, 12)
  const ref = SCALES[family]
  let deg = ref.indexOf(rel)
  let acc = ''
  if (deg < 0) {
    // prefer flats (bVII, bVI) like a session player would write them
    deg = ref.indexOf(mod(rel + 1, 12))
    acc = 'b'
    if (deg < 0) {
      deg = ref.indexOf(mod(rel - 1, 12))
      acc = '#'
    }
  }
  const info = QUALITIES[quality]
  const numeral = deg < 0 ? '?' : ROMANS[deg]
  return acc + (info.minor ? numeral.toLowerCase() : numeral) + info.roman
}

/** the chord tones (pitch classes) of a chord, root first */
export function chordPcs(root: number, quality: Quality): number[] {
  const out: number[] = []
  for (const iv of QUALITIES[quality].intervals) {
    const pc = mod(root + iv, 12)
    if (!out.includes(pc)) out.push(pc)
  }
  return out
}

/** parse the root of a display name like "F#m7" -> 6 (sharps or flats) */
export function parseRootName(name: string): number | null {
  const m = /^([A-Ga-g])([#b]?)/.exec(name)
  if (!m) return null
  const base = NOTE_NAMES.indexOf(m[1].toUpperCase())
  if (base < 0) return null
  return mod(base + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0), 12)
}

/** parse quality from a display name like "F#m7" -> 'm7' */
export function parseQualityName(name: string): Quality | null {
  const suffix = name.replace(/^([A-Ga-g])([#b]?)/, '')
  for (const q of Object.keys(QUALITIES) as Quality[]) {
    if (QUALITIES[q].name === suffix) return q
  }
  return null
}

/** rough degree class (2nd, 3rd, 4th, 5th...) of an interval above the root */
function degreeClass(iv: number): number {
  return [1, 2, 2, 3, 3, 4, 5, 5, 6, 6, 7, 7][mod(iv, 12)]
}

/**
 * the scale a melody should use over a chord: song scale with clashing notes replaced by the
 * chord's altered tones (borrowed chords, secondary dominants). returns sorted pitch classes.
 */
export function chordScale(scale: number[], root: number, tones: number[]): number[] {
  const out = new Set(scale)
  for (const t of tones) {
    if (out.has(t)) continue
    const cls = degreeClass(t - root)
    const cands = [mod(t - 1, 12), mod(t + 1, 12)].filter((c) => out.has(c) && !tones.includes(c))
    const same = cands.filter((c) => degreeClass(c - root) === cls)
    for (const c of same.length ? same : cands.length === 1 ? cands : []) out.delete(c)
    out.add(t)
  }
  return [...out].sort((a, b) => a - b)
}

/** nearest pitch >= lo and <= hi with the given pitch class, closest to `target` */
export function nearestPc(pc: number, target: number, lo = 0, hi = 127): number {
  let best = -1
  let bestD = Infinity
  for (let p = lo; p <= hi; p++) {
    if (mod(p, 12) !== mod(pc, 12)) continue
    const d = Math.abs(p - target)
    if (d < bestD) {
      bestD = d
      best = p
    }
  }
  return best < 0 ? Math.max(lo, Math.min(hi, target)) : best
}

/** clamp a pitch into [lo, hi] by octaves */
export function foldInto(pitch: number, lo: number, hi: number): number {
  let p = pitch
  while (p < lo) p += 12
  while (p > hi) p -= 12
  return p < lo ? lo : p
}
