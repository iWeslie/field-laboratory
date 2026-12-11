// help (parity B11 + B12, manual p.7): a tap on help lays a quick help over the current screen — the four encoders'
// jobs on this page and one line on what the page is for; shift + help opens the built-in guide (a quick start and
// sections, T1–T4 pick the section, blue turns the pages). all wording is ours, written from the device's
// behaviour; nothing is copied from the manual.
import { getFxDef } from '../../fx/registry'
import type { FxId } from '../../core/types'
import { ENGINE_PARAMS, ENV_PARAMS } from '../lfo/pure'

export interface QuickHelp {
  title: string
  /** blue · ochre · gray · orange (shift: in brackets) */
  knobs: [string, string, string, string]
  line: string
}

const up = (s: string): string => s.toUpperCase()

/** the quick help for a screen page (`engine` needs the engine id, `fx` / `masterFx` the effect id) */
export function quickHelp(
  page: string,
  o: { engine?: string | null; fx?: FxId | null; mode?: string; io?: string | null } = {},
): QuickHelp {
  if (o.io) return ioHelp(o.io)
  switch (page) {
    case 'engine': {
      const k =
        ENGINE_PARAMS[o.engine ?? ''] ??
        (o.mode === 'drum' ? ['PITCH', 'IN', 'OUT', 'PLAY'] : ['PARAM 1', 'PARAM 2', 'PARAM 3', 'PARAM 4'])
      return {
        title: up(o.engine ?? 'ENGINE'),
        knobs: [...k] as QuickHelp['knobs'],
        line: 'SHIFT + 1–8 BROWSES PRESETS · SHIFT + T1 THE ENGINE',
      }
    }
    case 'envelope':
      // B17: T2 on the amp is its tuner
      if (o.engine === 'amp')
        return { title: 'TUNER', knobs: ['', '', '', ''], line: 'PLAY A NOTE INTO THE INPUT: TUNE TOWARD THE LIT RAMP' }
      return o.mode === 'drum'
        ? {
            title: 'DRUM ENVELOPE',
            knobs: ['ATTACK', 'GAIN', 'RELEASE', 'TIMING'],
            line: 'SHAPES EVERY HIT OF THE KIT',
          }
        : {
            title: 'ENVELOPE',
            knobs: [...ENV_PARAMS] as QuickHelp['knobs'],
            line: 'HOLD SHIFT FOR PLAY MODE · PORTAMENTO · BEND',
          }
    case 'fx':
    case 'masterFx': {
      const def = o.fx ? getFxDef(o.fx) : undefined
      const k = def ? def.params.map((p) => up(p.label)) : ['PARAM 1', 'PARAM 2', 'PARAM 3', 'PARAM 4']
      return {
        title: def ? up(def.name ?? o.fx ?? 'FX') : 'FX',
        knobs: k.slice(0, 4) as QuickHelp['knobs'],
        line:
          page === 'fx'
            ? 'T3 AGAIN = ON / OFF · SHIFT + T3 = EFFECT BROWSER'
            : 'MASTER EFFECT · ONLY PRINTED IN MIXDOWN',
      }
    }
    case 'lfo':
      return {
        title: 'LFO',
        knobs: ['SPEED / SOURCE', 'AMOUNT', 'DESTINATION', 'PARAMETER'],
        line: 'T4 AGAIN = ON / OFF · SHIFT + T4 = LFO BROWSER',
      }
    case 'tape':
      return {
        title: 'TAPE',
        knobs: ['SCRUB (SLIDE)', 'LOOP OUT (IN)', 'SPEED (STEPS)', 'REC LEVEL (PAN)'],
        line: 'HOLD REC + KEYS TO RECORD · TAPE + LEFT / RIGHT UNDO / REDO',
      }
    case 'mixer':
      return {
        title: 'MIXER',
        knobs: ['TRACK 1 (PAN)', 'TRACK 2 (PAN)', 'TRACK 3 (PAN)', 'TRACK 4 (PAN)'],
        line: 'TAP A KNOB TO MUTE · SHIFT + MIXER = SOUND PATH',
      }
    case 'eq':
      return { title: 'EQ', knobs: ['LOW', 'MID', 'HIGH', 'AMOUNT'], line: 'TAP A KNOB: THAT BAND ON / OFF' }
    case 'out':
      return { title: 'MASTER OUT', knobs: ['LEFT', 'RIGHT', 'DRIVE', 'RELEASE'], line: 'SHIFT LINKS LEFT AND RIGHT' }
    case 'tempo':
      return {
        title: 'TEMPO',
        knobs: ['BPM (TAP)', 'SYNC', 'TAPE SPEED', 'METRONOME (TAP)'],
        line: 'LEFT / RIGHT NUDGE WHILE HELD',
      }
    case 'seq':
      return {
        title: 'SEQUENCER',
        knobs: ['PARAM 1', 'PARAM 2', 'PARAM 3', 'PARAM 4'],
        line: 'SEQUENCER KEY = ON / OFF · SHIFT + SEQUENCER = BROWSER',
      }
    default:
      return { title: up(page), knobs: ['', '', '', ''], line: '' }
  }
}

function ioHelp(screen: string): QuickHelp {
  switch (screen) {
    case 'input':
      return {
        title: 'INPUT',
        knobs: ['SOURCE', 'STEREO / FM (SCAN)', 'THRESHOLD', 'GAIN'],
        line: 'INPUT KEY = INPUT ON / OFF THROUGH THE TRACK',
      }
    case 'output':
      return {
        title: 'MIXDOWN',
        knobs: ['OUTPUT (PLAY)', '(STOP)', '(SIDE A / B)', '(RECORD)'],
        line: 'T1 PLAY · T2 STOP · T3 SIDE · T4 RECORD · SHIFT + T1 SAVE',
      }
    case 'sample':
      return {
        title: 'SAMPLING',
        knobs: ['', '', 'THRESHOLD', 'GAIN'],
        line: 'HOLD A KEY WHILE SOUND COMES IN, LET GO, PLAY',
      }
    case 'mtp':
      // B13: the tape files, mixdowns and snapshots leave as downloads
      return {
        title: 'MTP',
        knobs: ['FILE (COPY)', 'TRACKS / STEMS (COPY)', '', '(EJECT)'],
        line: 'TAP BLUE: COPY THE FILE TO THE COMPUTER',
      }
    case 'tapes':
      return {
        title: 'TAPES',
        knobs: ['STYLE (RENAME)', 'TAPE (LOAD)', '(NEW)', '(ERASE)'],
        line: 'SHIFT + TAP GRAY = CLONE THE LOADED TAPE',
      }
    default:
      return {
        title: 'COM',
        knobs: ['SETTING (ADVERTISE)', 'PARAMETER', '', 'VALUE (CHARGING)'],
        line: 'T1 SYS · T2 CTRL · T3 LIST · T4 MTP',
      }
  }
}

// ---------------------------------------------------------------- the guide (shift + help)

export interface GuideSection {
  name: string
  pages: readonly string[][]
}

/** our own short guide: T1 quick start, T2 sounds, T3 tape, T4 mix + more. one page = up to 6 short lines */
export const GUIDE: readonly GuideSection[] = [
  {
    name: 'START',
    pages: [
      [
        'WELCOME. THIS IS A QUICK START.',
        'TURN BLUE FOR THE NEXT PAGE,',
        'T1–T4 FOR THE SECTIONS.',
        'HELP AGAIN TO LEAVE.',
      ],
      [
        'PRESS SYNTH, PLAY THE KEYS.',
        'LEFT / RIGHT MOVES THE OCTAVE.',
        '1–8 PICK A SOUND,',
        'SHIFT + 1–8 BROWSES THEM.',
      ],
      [
        'T1–T4 ARE THE PAGES OF A SOUND:',
        'ENGINE · ENVELOPE · FX · LFO.',
        'THE FOUR KNOBS ALWAYS MATCH',
        'THE COLOURS ON SCREEN.',
      ],
      ['PRESS TAPE. HOLD REC AND PLAY:', 'THAT IS A TAKE ON THE TAPE.', 'PLAY PLAYS IT BACK, STOP STOPS.'],
    ],
  },
  {
    name: 'SOUND',
    pages: [
      [
        'SHIFT + T1: ENGINE BROWSER.',
        'SHIFT + T3: EFFECT BROWSER.',
        'SHIFT + T4: LFO BROWSER.',
        'T3 / T4 AGAIN: ON / OFF.',
      ],
      ['HOLD 1–8 FOR TWO SECONDS', 'TO SAVE A SNAPSHOT.', 'SHIFT + DROP RANDOMIZES,', 'SHIFT + SYNTH GOES BACK.'],
      ['SAMPLER: PRESS INPUT,', 'HOLD A KEY WHILE SOUND COMES IN.', 'OR DROP AN AUDIO FILE', 'ON THE PAGE.'],
      ['DRUM: A KEY PICKS ITS SOUND,', 'T1 KNOBS EDIT IT,', 'SHIFT FOR THE SECOND LAYER.'],
    ],
  },
  {
    name: 'TAPE',
    pages: [
      ['BLUE SCRUBS, GRAY IS SPEED.', '1 / 2 SET THE LOOP, 3 LOOPS.', '4 BREAKS, 5 REVERSES, 6 CHOPS.'],
      ['LIFT · DROP · SPLIT EDIT TAKES.', 'TAPE + LEFT UNDOES (SEVEN TIMES).', 'SHIFT + REC ARMS, PLAY COUNTS IN.'],
      ['SHIFT + TAPE: THE TAPES.', 'EIGHT TAPES, FOUR STYLES,', 'SIX MINUTES EACH.'],
    ],
  },
  {
    name: 'MIX',
    pages: [
      ['MIXER: LEVELS, SHIFT FOR PAN.', 'T2 EQ · T3 MASTER FX · T4 OUT.', 'SHIFT + MIXER: THE SOUND PATH.'],
      ['METRONOME KEY: TEMPO.', 'TAP BLUE IN TIME FOR TAP TEMPO.'],
      ['OUTPUT: MIXDOWN TO SIDE A / B.', 'SHIFT + OUTPUT: COM AND SETTINGS.', 'SHIFT + INPUT: THE INPUT.'],
    ],
  },
]
