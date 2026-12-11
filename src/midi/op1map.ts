// everything op–1 field specific about midi lives here (firmware 1.7+, see docs/research/midi.md).
import type { ButtonId, DrumVoice, EncoderColor, EncoderPage, MasterParam } from '../core/types'

// ---------------------------------------------------------------- ports

/** substrings that identify an op–1 / op–1 field port name (lowercased compare).
 *  the field enumerates as "OP-1" (macos), "OP-1 IN 1" style on alsa; we also accept the en-dash spelling. */
export const OP1_PORT_PATTERNS: string[] = ['op-1', 'op–1', 'op1', 'op 1']

// "op-1", "op–1", "op1" as a word: not "loop1", not "op-10"
const OP1_RE = /(?:^|[^a-z0-9])op[-–—\s]?1(?![0-9])/i

/** true for an op–1 (original or field) port. both report the same name; telling them apart needs sysex.
 *  (the manufacturer string alone is not enough: an OP–Z or OP–XY is teenage engineering too.) */
export function isOp1Port(name: string): boolean {
  return typeof name === 'string' && OP1_RE.test(name)
}

// ---------------------------------------------------------------- keys + drums

/** midi note of the leftmost key (key index 0) at octave 0 — F3 */
export const KEY_BASE_NOTE = 53
/** the 24 keys F–E over two octaves */
export const KEY_COUNT = 24
/** the drum window: 24 kit slots on notes 53–76 (F3–E5) */
export const DRUM_NOTE_MIN = 53
export const DRUM_NOTE_MAX = 76

/** midi note the op–1 drum sampler / dbox responds to for each abstract voice.
 *  kit layout from the leftmost key: kicks, snares, rim, clap, hats, toms, shaker, cymbals, perc, fx.
 *  arrange your field kit to match (key 1 = kick …) or override per voice in settings.drumMap. */
export const DRUM_NOTES: Record<DrumVoice, number> = {
  kick: 53, // F3   key 1
  kick2: 54, // F#3 key 2
  snare: 55, // G3  key 3
  snare2: 56, // G#3 key 4
  rim: 57, // A3    key 5
  clap: 58, // A#3  key 6
  hatClosed: 59, // B3 key 7
  hatOpen: 60, // C4  key 8
  tomLow: 61, // C#4  key 9
  tomHigh: 62, // D4  key 10
  shaker: 63, // D#4  key 11
  ride: 64, // E4    key 12
  crash: 65, // F4   key 13
  perc: 66, // F#4   key 14
  fx: 67, // G4      key 15
}

/** general midi drum notes (channel 10) used for daw exports */
export const GM_DRUM_NOTES: Record<DrumVoice, number> = {
  kick: 36,
  kick2: 35,
  snare: 38,
  snare2: 40,
  rim: 37,
  clap: 39,
  hatClosed: 42,
  hatOpen: 46,
  tomLow: 45,
  tomHigh: 50,
  shaker: 82,
  ride: 51,
  crash: 49,
  perc: 56,
  fx: 55,
}

export const DRUM_VOICES = Object.keys(DRUM_NOTES) as DrumVoice[]

/** 1-based kit slot (key) for a drum note, null outside the drum window */
export function drumSlotForNote(note: number): number | null {
  return note >= DRUM_NOTE_MIN && note <= DRUM_NOTE_MAX ? note - DRUM_NOTE_MIN + 1 : null
}

/** key index 0..23 for a midi note (null if out of range), given device octave shift */
export function keyIndexForNote(note: number, octave = 0): number | null {
  if (!Number.isFinite(note)) return null
  const index = Math.round(note) - (KEY_BASE_NOTE + 12 * octave)
  return index >= 0 && index < KEY_COUNT ? index : null
}

export function noteForKeyIndex(index: number, octave = 0): number {
  return KEY_BASE_NOTE + 12 * octave + Math.round(index)
}

// ---------------------------------------------------------------- cc the field receives (fw 1.7+)

/** the firmware that brought program change + the cc table (pages print it from here) */
export const MIN_FIRMWARE = '1.7.0'
/** "1.7" for compact badges */
export const MIN_FIRMWARE_SHORT = MIN_FIRMWARE.replace(/\.0$/, '')

/** cc numbers for the four encoders on the engine page (T1). other pages: PAGE_CC_BASE + encoder index */
export const ENCODER_CC: Record<EncoderColor, number> = { blue: 46, green: 47, white: 48, orange: 49 }

/** first cc of each 4-encoder parameter page, on the device channel */
export const PAGE_CC_BASE: Record<EncoderPage, number> = {
  engine: 46,
  envelope: 50,
  fx: 54,
  lfo: 58,
  masterFx: 70,
  eq: 90,
}

export const ENCODER_INDEX: Record<EncoderColor, number> = { blue: 0, green: 1, white: 2, orange: 3 }

/** cc for an encoder on a page; null where the page has no such parameter (eq has low / mid / high only) */
export function pageEncoderCC(page: EncoderPage, encoder: EncoderColor): number | null {
  const i = ENCODER_INDEX[encoder]
  if (page === 'eq' && i > 2) return null
  return PAGE_CC_BASE[page] + i
}

/** master compressor params 1–4 */
export const COMPRESSOR_CC_BASE = 74

/** mixer cc, sent on channels 1–4 = tape tracks 1–4 (settings.trackChannels) */
export const MIXER_CC = { volume: 7, mute: 9, pan: 10 } as const

/** device-wide cc (any channel; we use settings.deviceChannel). switches fire at ≥ 64. */
export const DEVICE_CC = {
  randomize: 62,
  reset: 63,
  sustain: 64,
  tapeRecLevel: 78,
  octave: 79,
  tempo: 80,
  metronome: 81,
  prevBar: 82,
  nextBar: 83,
  jumpStart: 84,
  jumpEnd: 85,
  loopIn: 86,
  loopOut: 87,
  loopToggle: 88,
  mode: 93,
  slotSelect: 102,
  tapeStop: 104,
  tapePlay: 105,
  allNotesOff: 123,
} as const

/** master section: fx params 1–4 and the 3-band eq */
export const MASTER_PARAM_CC: Record<MasterParam, number> = {
  fx1: 70,
  fx2: 71,
  fx3: 72,
  fx4: 73,
  eqLow: 90,
  eqMid: 91,
  eqHigh: 92,
}

/** cc 93 value for a program: drum slots (8–15) select drum mode */
export function modeValueForProgram(program: number): number {
  return isDrumProgram(program) ? 127 : 0
}

export function isDrumProgram(program: number): boolean {
  return program >= 8 && program <= 15
}

/** "synth slot 3" / "drum slot 1" for a field program number */
export function programLabel(program: number): string | null {
  if (program >= 0 && program <= 7) return `synth slot ${program + 1}`
  if (isDrumProgram(program)) return `drum slot ${program - 7}`
  return null
}

// ---------------------------------------------------------------- tempo (cc 80)

/** bpm the field sets for a cc 80 value:
 *  0–5 → 40–50 (2 bpm steps) · 6–120 → 52–166 · 121–127 → 168–180 (2 bpm steps) */
export function ccToTempo(value: number): number {
  const v = Math.max(0, Math.min(127, Math.round(value)))
  if (v <= 5) return 40 + 2 * v
  if (v <= 120) return v + 46
  return 168 + 2 * (v - 121)
}

/** nearest cc 80 value for a bpm (clamped to the field's 40–180 range) */
export function tempoToCC(bpm: number): number {
  if (!Number.isFinite(bpm)) return ccToTempoIndex(120)
  return ccToTempoIndex(bpm)
}

function ccToTempoIndex(bpm: number): number {
  let best = 0
  let bestErr = Infinity
  for (let v = 0; v <= 127; v++) {
    const err = Math.abs(ccToTempo(v) - bpm)
    if (err < bestErr) {
      best = v
      bestErr = err
    }
  }
  return best
}

// ---------------------------------------------------------------- what the field sends (CTRL mode)

/** cc numbers the op–1 sends for buttons in CTRL mode (COM → T2), 127 down / 0 up.
 *  from the original op–1 table; t1–t4, k4–k8, arrows and shift are unverified on the field. */
export const BUTTON_CC: Partial<Record<ButtonId, number>> = {
  help: 5,
  metronome: 6,
  synth: 7,
  drum: 8,
  tape: 9,
  mixer: 10,
  t1: 11,
  t2: 12,
  t3: 13,
  t4: 14,
  lift: 15,
  drop: 16,
  split: 17,
  k4: 21,
  k5: 22,
  k6: 23,
  k7: 24,
  k8: 25,
  sequencer: 26,
  record: 38,
  play: 39,
  stop: 40,
  left: 41,
  right: 42,
  shift: 43,
  mic: 48,
  com: 49,
  k1: 50,
  k2: 51,
  k3: 52,
}

/** reverse lookup: CTRL-mode cc -> button */
export const BUTTON_FOR_CC: ReadonlyMap<number, ButtonId> = new Map(
  (Object.entries(BUTTON_CC) as [ButtonId, number][]).map(([button, cc]) => [cc, button]),
)

/** CTRL-mode encoder cc: relative sends 1 = clockwise, 127 = counter-clockwise; absolute sends 0–127 */
export const CTRL_ENCODER_CC: Record<EncoderColor, number> = { blue: 1, green: 2, white: 3, orange: 4 }

export const ENCODER_FOR_CTRL_CC: ReadonlyMap<number, EncoderColor> = new Map(
  (Object.entries(CTRL_ENCODER_CC) as [EncoderColor, number][]).map(([enc, cc]) => [cc, enc]),
)
