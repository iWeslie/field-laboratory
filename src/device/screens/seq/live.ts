// bits the sequencer drawings share when they draw the device's live sequencer (B7): the HOLD tag lit or dim, a
// sequencer key's drum voice, the clock position.
import type { DrumVoice } from '../../../core/types'
import { DRUM_NOTES, KEY_BASE_NOTE } from '../../../midi/op1map'
import { K, pill } from '../kit'
import type { SeqLive } from './index'

const FALLBACK: DrumVoice[] = [
  'kick',
  'kick2',
  'snare',
  'snare2',
  'rim',
  'clap',
  'hatClosed',
  'hatOpen',
  'tomLow',
  'tomHigh',
  'shaker',
  'ride',
  'crash',
  'perc',
  'fx',
]

/** a sequencer key's drum voice (the keyboard's drum map) */
export function voiceOfKey(k: number): DrumVoice {
  const i = ((Math.round(k) % 24) + 24) % 24
  for (const [v, n] of Object.entries(DRUM_NOTES)) if (n === KEY_BASE_NOTE + i) return v as DrumVoice
  return FALLBACK[i % FALLBACK.length]
}

/** the HOLD tag: red when the latch is on, a dark outline of it when off */
export function holdTag(
  ctx: CanvasRenderingContext2D,
  on: boolean,
  x: number,
  y: number,
  w: number,
  h: number,
  size = 11.2,
): void {
  pill(ctx, 'HOLD', x, y, w, h, on ? K.red : '#2a1c22', on ? '#120c0e' : '#5a3a3a', size)
}

/** the clock step for playheads: the sequencer's own clock, else the frame's */
export function livePos(live: SeqLive, step: number): number {
  return Number.isFinite(live.pos) ? live.pos : step
}
