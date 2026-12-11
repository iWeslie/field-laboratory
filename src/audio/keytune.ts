// keyboard detune (parity B17, manual p.58: com → sys → keyboard → DETUNE CENTS / DETUNE NOTES). the manual names the
// two settings and nothing more; our reading (inferred): NOTES = how many of the octave's twelve notes are out of tune
// (0 = none, 12 = all, the same notes in every octave, in a fixed scattered order), CENTS = how far (−50..+50, the
// sign is the direction). each strike of an out-of-tune note lands somewhere between in tune and the full amount, so
// the keyboard wavers like a worn instrument. applied to the notes the device plays (its keys, midi in, its
// sequencers), not to a song's own notes on the tape. pure + a hook the preview engine reads.

/** the order in which notes go out of tune as NOTES grows (pitch classes, c = 0): scattered over the octave */
export const DETUNE_ORDER: readonly number[] = [6, 1, 10, 3, 8, 11, 4, 9, 2, 7, 0, 5]

/** is pitch class `pc` (0..11) one of the `notes` detuned ones */
export function isDetuned(pc: number, notes: number): boolean {
  const i = DETUNE_ORDER.indexOf(((Math.round(pc) % 12) + 12) % 12)
  return i >= 0 && i < Math.max(0, Math.min(12, Math.round(notes)))
}

/** the offset (cents) one strike of `pitch` gets: 0 for in-tune notes, else a fraction (0, 1] of `cents` */
export function detuneOffset(pitch: number, cents: number, notes: number, rnd: () => number = Math.random): number {
  if (!Number.isFinite(cents) || cents === 0 || !(notes > 0) || !Number.isFinite(pitch)) return 0
  if (!isDetuned(Math.round(pitch) % 12, notes)) return 0
  const u = 1 - Math.min(0.999999, Math.max(0, rnd()))
  return Math.max(-50, Math.min(50, cents)) * u
}

let source: (() => { cents: number; notes: number }) | null = null

/** the device layer says where the settings live */
export function setKeyDetuneSource(f: (() => { cents: number; notes: number }) | null): void {
  source = f
}

/** cents to add to a note the device plays now (0 without settings) */
export function keyDetuneCents(pitch: number): number {
  try {
    const s = source?.()
    return s ? detuneOffset(pitch, s.cents, s.notes) : 0
  } catch {
    return 0
  }
}
