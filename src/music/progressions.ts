// per-style progression banks.
// syntax: "<numeral>:<quality>[@bars]" separated by spaces. numerals are degrees of the reference
// scale (major for major-ish songs, natural minor for minor-ish), an optional b/# shifts the root,
// "X/Y" is a secondary chord (X of Y, e.g. "V/vi:7"). the quality is explicit (see theory QUALITIES).
// default duration is one bar.
import type { ScaleId, StyleId } from '../core/types'

export interface Bank {
  major: string[]
  minor: string[]
  /** scale-specific loops, preferred when the song uses that scale */
  modal?: Partial<Record<ScaleId, string[]>>
  /** progressions for choruses / breaks; falls back to the family bank */
  alt?: { major?: string[]; minor?: string[] }
}

export const BANKS: Record<StyleId, Bank> = {
  lofi: {
    major: [
      'ii:m7 V:7 I:maj7 vi:m7',
      'IV:maj7 iii:m7 ii:m7 I:maj7',
      'I:maj7 vi:m9 ii:m9 V:9',
      'IV:maj9 V/vi:7 vi:m9 I:maj7',
      'ii:m9 V:13 I:maj9 I:6',
    ],
    minor: ['i:m9@2 iv:m9@2', 'i:m7 iv:m7 VII:7 III:maj7', 'VI:maj7 v:m7 i:m9@2', 'i:m9 VI:maj7 ii:m7b5 V:7b9'],
    modal: { dorian: ['i:m9@2 IV:9@2', 'i:m7 IV:7 i:m7 v:m7'] },
    alt: {
      major: ['IV:maj7 iii:m7 vi:m7 V:7sus4', 'vi:m9 ii:m7 V:7 I:maj7'],
      minor: ['iv:m9 VII:9 III:maj7 VI:maj7', 'VI:maj7@2 v:m7 V:7b9'],
    },
  },
  boombap: {
    major: ['I:maj7@2 IV:maj7@2', 'ii:m7@2 I:maj7@2', 'vi:m7@2 IV:maj7@2'],
    minor: ['i:m7@2 iv:m7@2', 'i:m9@2 VI:maj7@2', 'i:m@2 v:m7@2', 'i:m7 VII:M i:m7 VI:maj7'],
    modal: { dorian: ['i:m7@2 IV:9@2'], phrygian: ['i:m7@2 bII:maj7@2', 'i:m@3 bII:M@1'] },
    alt: { minor: ['VI:maj7@2 VII:7@2', 'iv:m9@2 i:m7@2'] },
  },
  synthwave: {
    major: ['I:M V:M vi:m IV:M', 'vi:m IV:M I:M V:M'],
    minor: ['i:m VI:M III:M VII:M', 'i:m iv:m VI:M VII:M', 'VI:M VII:M i:m@2', 'i:madd9 VI:maj7 III:M VII:sus4'],
    modal: { dorian: ['i:m IV:M i:m VII:M'], harmonicMinor: ['i:m VI:M iv:m V:M'] },
    alt: { minor: ['VI:M VII:M III:M i:m', 'iv:m VI:M VII:M VII:sus4'] },
  },
  house: {
    major: ['ii:m9@2 I:maj9@2', 'vi:m9@2 IV:maj7@2', 'IV:maj9@2 V:7sus4@2'],
    minor: ['i:m9@2 iv:m9@2', 'i:m9@4', 'i:m9 VI:maj7 VII:7sus4 i:m9', 'iv:m9 v:m7 i:m9@2'],
    modal: { dorian: ['i:m9@2 IV:9@2', 'i:m7 ii:m7 i:m7 ii:m7'] },
    alt: { minor: ['VI:maj9@2 VII:7sus4@2', 'iv:m9@2 i:m9@2'] },
  },
  techno: {
    major: ['I:sus2@4', 'vi:m7@4'],
    minor: ['i:m7@4', 'i:m@4', 'i:m9@4', 'i:m7@3 VI:maj7@1'],
    modal: { phrygian: ['i:m@3 bII:M@1', 'i:m7@4'], dorian: ['i:m7@2 IV:M@2', 'i:m9@4'] },
    alt: { minor: ['VI:maj7@4', 'iv:m7@4'] },
  },
  ambient: {
    major: ['I:maj9@2 IV:maj9@2', 'I:add9@2 vi:m9@2 IV:maj7@4', 'I:sus2@4 IV:add9@4'],
    minor: ['i:m9@4 VI:maj7@4', 'i:madd9@2 III:maj7@2'],
    modal: { lydian: ['I:maj7@2 II:add9@2', 'I:maj9@4 II:add9@4', 'I:maj7#11@2 vii:m7@2'] },
    alt: { major: ['vi:m9@4 IV:maj7#11@4', 'IV:maj9@2 V:sus2@2'] },
  },
  citypop: {
    major: [
      'IV:maj7 iii:m7 vi:m7 I:maj7',
      'IV:maj7 V/vi:7 vi:m7 V/V:9',
      'ii:m9 V:13 iii:m7 vi:m7',
      'IV:maj9 iii:m7@0.5 V/ii:7b9@0.5 ii:m9 V:7sus4',
    ],
    minor: ['iv:m9 VII:13 III:maj7 VI:maj7', 'VI:maj7 VII:7 v:m7 i:m7', 'ii:m7b5 V:7b9 i:m9 i:m9'],
    alt: { major: ['IV:maj7 V:7 iii:m7 vi:m7', 'ii:m7 V/vi:7b9 vi:m9 I:maj7'], minor: ['VI:maj7 v:m7 iv:m9 VII:13'] },
  },
  dnb: {
    major: ['vi:m@2 IV:M@2 ii:m@2 iii:m@2'],
    minor: ['i:m@2 VI:M@2 iv:m@2 v:m@2', 'i:m9@4 VI:maj7@4', 'i:m@2 VII:M@2 VI:maj7@2 v:m7@2'],
    modal: { harmonicMinor: ['i:m@2 VI:M@2 iv:m@2 V:M@2'], dorian: ['i:m9@4 IV:9@4'] },
    alt: { minor: ['VI:maj7@4 iv:m9@4'] },
  },
  chiptune: {
    major: ['I:M V:M vi:m IV:M', 'I:M IV:M V:M I:M', 'vi:m IV:M I:M V:M', 'I:M vi:m IV:M V:M'],
    minor: ['i:m VI:M VII:M i:m', 'i:m iv:m VII:M III:M', 'i:m VI:M iv:m V:M'],
    alt: { major: ['IV:M V:M iii:m vi:m', 'IV:M V:M I:M I:M'] },
  },
  glitch: {
    major: ['I:maj7#11@2 IV:add9@2', 'vi:m11@2 I:maj9@2'],
    minor: ['i:m11@2 VI:maj7#11@2', 'i:m9@2 VII:sus2@2'],
    modal: {
      dorian: ['i:m11@2 IV:9@2', 'i:m9@2 VII:maj7@2'],
      phrygian: ['i:m7@2 bII:maj7@2', 'i:m7@2 VII:m7@2'],
      lydian: ['I:maj7#11@2 II:7@2', 'I:maj9@2 vii:m7@2'],
    },
  },
}

/** generic modal colour, used when a style has nothing specific for an unusual scale */
export const GENERIC_MODAL: Partial<Record<ScaleId, string[]>> = {
  lydian: ['I:maj7@2 II:M@2'],
  mixolydian: ['I:M bVII:M IV:M I:M', 'I:7@2 bVII:M@2'],
  phrygian: ['i:m@2 bII:M@2'],
  harmonicMinor: ['i:m iv:m V:7 i:m'],
  dorian: ['i:m7@2 IV:7@2'],
}
