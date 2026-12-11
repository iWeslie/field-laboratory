// what the tape head is doing right now, for the screen (no imports: screens read it every frame). the player
// (player.ts) owns the head while it winds (hold ← / →) or plays in reverse; the transport owns it otherwise.

export type RunMode = 'wind' | 'reverse' | 'scrub'

export interface Run {
  mode: RunMode
  /** tape position (steps, float) */
  head: number
  /** tape speed relative to playing at 100 % (negative = backwards) */
  speed: number
}

let run: Run | null = null

export function setRun(r: Run | null): void {
  run = r
}

export function currentRun(): Run | null {
  return run
}

/** the head while the player owns it, else null */
export function tapeHead(): number | null {
  return run ? run.head : null
}

let recHead: (() => number) | null = null

/** the recorder tells where the piece being recorded began */
export function setRecHead(f: (() => number) | null): void {
  recHead = f
}

/** where the take being recorded began (NaN: nothing captured yet), null when not recording */
export function recordingFrom(): number | null {
  return recHead ? recHead() : null
}
