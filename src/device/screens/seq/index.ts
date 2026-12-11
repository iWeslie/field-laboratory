// sequencer screens (shift + sequencer on the field): which sequencer the focused track uses, and dispatch.
// B7: once the device's sequencer has been picked (the sequencer key / browser), the screen draws that sequencer's
// live model (device/seq: steps, playhead, notes, knobs) through a source the sequencer layer sets, so the screens
// stay free of audio imports. a device whose sequencer was never touched keeps the show's drawing: each track gets
// a fitting one from its kind (stable per song) fed by the song's notes.
import type { TrackKind } from '../../../core/types'
import type { Engine } from '../../seq/common'
import type { Frame, ScreenMemory } from '../draw'
import { hash } from '../kit'
import { drawArpeggio, drawPattern } from './pattern'
import { drawEndless, drawHold, drawSketch } from './misc'
import { drawFinger } from './finger'
import { drawTombola } from './tombola'

export type SequencerId = 'tombola' | 'finger' | 'pattern' | 'arpeggio' | 'endless' | 'hold' | 'sketch'
export const SEQUENCERS: SequencerId[] = ['arpeggio', 'endless', 'finger', 'hold', 'pattern', 'sketch', 'tombola']

const BY_KIND: Record<TrackKind, SequencerId[]> = {
  drums: ['finger', 'pattern', 'endless'],
  bass: ['pattern', 'endless', 'tombola'],
  chords: ['tombola', 'hold', 'pattern'],
  pad: ['hold', 'tombola', 'sketch'],
  lead: ['sketch', 'tombola', 'arpeggio'],
  arp: ['arpeggio', 'endless', 'tombola'],
}

let override: SequencerId | null = null

/** the device's live sequencer model, for the drawings */
export interface SeqLive {
  id: SequencerId
  on: boolean
  drum: boolean
  engine: Engine
  /** the sequencer clock's step now (NaN while idle) */
  pos: number
}

export interface SeqScreenSource {
  live(): SeqLive | null
  /** the sequencer browser (shift + sequencer); false when it is not up */
  browser(ctx: CanvasRenderingContext2D, now: number): boolean
}

let source: SeqScreenSource = { live: () => null, browser: () => false }

export function setSeqScreenSource(s: SeqScreenSource): void {
  source = s
}

/** the live model (null: the show's song-fed drawing) */
export function seqLive(): SeqLive | null {
  try {
    return source.live()
  } catch {
    return null
  }
}

/** draw the open sequencer browser; false when none is up */
export function drawSeqBrowser(ctx: CanvasRenderingContext2D, now: number): boolean {
  try {
    return source.browser(ctx, now)
  } catch {
    return false
  }
}

/** force one sequencer for every track (dev harness, pages that want a specific one); null = automatic */
export function setSequencerOverride(id: string | null): void {
  override = id && (SEQUENCERS as string[]).includes(id) ? (id as SequencerId) : null
}

export function sequencerFor(f: Frame): SequencerId {
  if (override) return override
  const live = seqLive()
  if (live) return live.id
  const t = f.s.focus
  const kind = f.song?.tracks?.[t]?.kind ?? (t === 0 ? 'drums' : 'lead')
  const list = BY_KIND[kind] ?? BY_KIND.lead
  const r = hash((f.song?.seed ?? 1) * 0.37 + t * 11.3)
  return list[r < 0.6 ? 0 : r < 0.85 ? 1 : Math.min(2, list.length - 1)]
}

export function drawSequencer(ctx: CanvasRenderingContext2D, f: Frame, m: ScreenMemory): void {
  const live = override ? null : seqLive()
  switch (sequencerFor(f)) {
    case 'tombola':
      return drawTombola(ctx, f, m, live)
    case 'finger':
      return drawFinger(ctx, f, m, live)
    case 'arpeggio':
      return drawArpeggio(ctx, f, m, live)
    case 'endless':
      return drawEndless(ctx, f, live)
    case 'hold':
      return drawHold(ctx, f, live)
    case 'sketch':
      return drawSketch(ctx, f, m, live)
    default:
      return drawPattern(ctx, f, m, live)
  }
}
