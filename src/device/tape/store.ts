// the tape the device holds (parity B3/B4): four lanes of takes (takes.ts), the lift / drop clipboard, the 7-stage
// undo / redo, record level and pan, the count-in, solo, memo slots. no audio and no transport in here: the edits
// take the head position as an argument, so node tests drive them directly; player.ts / gestures.ts wire them to
// the transport and the preview.
//
// the tape's loop points, speed, direction, grid and armed flag live in the device model (model.ts `tape`), the
// rest here: edits bump `rev`, and the player / screen follow it.
import { create } from 'zustand'
import type { Song } from '../../core/types'
import { seedLanes } from './song'
import {
  cut,
  emptyLanes,
  end,
  join,
  lastEnd,
  merge,
  moved,
  place,
  relative,
  slide,
  split,
  takeAt,
  type Lane,
  type Lanes,
  type Take,
  type TrackIndex,
} from './takes'

/** tape + ← steps back this many edits [NOW: seven undo stages, FW 1.7.0] */
export const UNDO_STAGES = 7
/** slide turns closer together than this are one edit (one undo stage) */
const SLIDE_GROUP_MS = 800

export type Quad = [number, number, number, number]

export interface Clipboard {
  /** per source track: its takes (positions from 0), or null when that track was not lifted */
  tracks: (Take[] | null)[]
  len: number
  /** mixer levels when lifted (merge drop mixes with them) [FW 1.5.0] */
  levels: Quad
  /** B16: pans and mutes when lifted (lifting several tracks keeps mute & pan [FW 1.2.5]) */
  pans?: Quad
  muted?: [boolean, boolean, boolean, boolean]
}

/** B16: the mixer as a lift sees it (levels + pans + mutes) */
export interface LiftMix {
  levels: Quad
  pans?: Quad
  muted?: readonly boolean[]
}

/** B16: the mixer pages' values a memo holds when it was turned in mixer mode (og: memo in the mixer) */
export interface MixerMemo {
  level: Quad
  pan: Quad
  eq: { low: number; mid: number; high: number; amount: number }
  out: { left: number; right: number; drive: number; release: number }
  /** the master effect's four params (T3) */
  fx: Quad
}

export type EditKind = 'lift' | 'drop' | 'split' | 'join' | 'record' | 'slide' | 'merge' | 'undo' | 'redo'

export interface EditMark {
  kind: EditKind
  from: number
  to: number
  tracks: number[]
  /** performance.now() ms */
  at: number
}

/** memo M1 / M2 (tricks 7 / 8): the tape encoders' values */
export interface Memo {
  speed: number
  recLevel: number
  recPan: number
  /** B16: turned in mixer mode: the mixer's values too */
  mixer?: MixerMemo
}

interface Stage {
  lanes: Lanes
  kind: EditKind
}

export interface TapeState {
  /** the song the lanes were seeded from (and whose notes song layers read) */
  songId: string | null
  source: Song | null
  lanes: Lanes
  /** edited since it was seeded: the transport plays the derived song */
  dirty: boolean
  /** bumps on every change of the lanes */
  rev: number
  clip: Clipboard | null
  undo: Stage[]
  redo: Stage[]
  /** orange: record level 0..1; shift + orange: record pan −1..1 [M p.39, FW 1.3.2] */
  recLevel: number
  recPan: number
  /** count-in before an armed recording: started at (ms), beat length (ms), beats */
  countIn: { at: number; beatMs: number; beats: number } | null
  /** count-in on / off (com → sys, [FW 1.6.9]) */
  countInOn: boolean
  /** the recording in progress: track and the step it started at (the red block on the lane) */
  rec: { track: TrackIndex; from: number } | null
  /** the last edit, for the lane flash */
  edit: EditMark | null
  /** held T key: that track solo (monitor) */
  solo: TrackIndex | null
  memo: [Memo | null, Memo | null]
  /** B16: lift / drop on M1 / M2 [FW 1.2.5]: hold 7 / 8 + lift fills that memo's own clipboard, + drop drops it */
  memoClip: [Clipboard | null, Clipboard | null]
  /** break (trick 4) held: the tape is braked */
  brake: boolean
  lastSlideAt: number
}

function initial(): TapeState {
  return {
    songId: null,
    source: null,
    lanes: emptyLanes(),
    dirty: false,
    rev: 0,
    clip: null,
    undo: [],
    redo: [],
    recLevel: 0.8,
    recPan: 0,
    countIn: null,
    countInOn: true,
    rec: null,
    edit: null,
    solo: null,
    memo: [null, null],
    memoClip: [null, null],
    brake: false,
    lastSlideAt: -1e12,
  }
}

export const useTape = create<TapeState>()(() => initial())

const get = (): TapeState => useTape.getState()
const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now())

export function resetTape(): void {
  useTape.setState(initial())
}

// ---------------------------------------------------------------- the song on the tape

/** a song arrives (or the loaded one changed): a new song seeds the lanes; an edit of the same song re-seeds an
 *  untouched tape and leaves an edited one alone (its song layers read the new notes) */
export function syncSong(song: Song | null): void {
  const s = get()
  if (!song) return
  if (song.id !== s.songId) {
    useTape.setState({
      songId: song.id,
      source: song,
      lanes: seedLanes(song),
      dirty: false,
      rev: s.rev + 1,
      undo: [],
      redo: [],
      rec: null,
      edit: null,
    })
    return
  }
  if (song === s.source) return
  if (!s.dirty) useTape.setState({ source: song, lanes: seedLanes(song), rev: s.rev + 1 })
  else useTape.setState({ source: song, rev: s.rev + 1 })
}

/** the tape's length in steps (B12: 6 minutes at 100 % [M p.39]); nothing lands past it */
let limit = Infinity

export function setTapeLimit(steps: number): void {
  limit = Number.isFinite(steps) && steps > 0 ? steps : Infinity
}

export function tapeLimit(): number {
  return limit
}

/** the lanes cut at the tape's end */
export function trimLanes(lanes: Lanes, at = limit): Lanes {
  if (!Number.isFinite(at)) return lanes
  let changed = false
  const out = lanes.map((lane) => {
    if (!lane.some((t) => end(t) > at + 1e-6)) return lane
    changed = true
    return cut(lane, at, at + 1e9).lane
  }) as Lanes
  return changed ? out : lanes
}

function commit(lanes: Lanes, kind: EditKind, mark?: Omit<EditMark, 'kind' | 'at'>): void {
  lanes = trimLanes(lanes)
  const s = get()
  const undo = [...s.undo, { lanes: s.lanes, kind }].slice(-UNDO_STAGES)
  useTape.setState({
    lanes,
    undo,
    redo: [],
    dirty: true,
    rev: s.rev + 1,
    edit: mark ? { ...mark, kind, at: now() } : s.edit,
  })
}

function withLane(lanes: Lanes, track: number, lane: Lane): Lanes {
  const out = [...lanes] as Lanes
  out[track] = lane
  return out
}

/** the span an edit at the head acts on: the region if one is given (the loop), else the take under the head */
function spanAt(lane: Lane, head: number, region: [number, number] | null): [number, number] | null {
  if (region && region[1] > region[0]) return region
  const i = takeAt(lane, head)
  return i < 0 ? null : [lane[i].start, end(lane[i])]
}

// ---------------------------------------------------------------- edits (B4)

function clipOf(tracks: (Take[] | null)[], len: number, mix: Quad | LiftMix): Clipboard {
  const m: LiftMix = Array.isArray(mix) ? { levels: mix as Quad } : (mix as LiftMix)
  const clip: Clipboard = { tracks, len, levels: [...m.levels] as Quad }
  if (m.pans) clip.pans = [...m.pans] as Quad
  if (m.muted) clip.muted = [0, 1, 2, 3].map((i) => !!m.muted![i]) as Clipboard['muted']
  return clip
}

/** where a lift lands: the clipboard, or (B16) a memo's own clipboard */
function putClip(clip: Clipboard, to: 0 | 1 | null): void {
  if (to === null) useTape.setState({ clip })
  else {
    const memoClip = [...get().memoClip] as TapeState['memoClip']
    memoClip[to] = clip
    useTape.setState({ memoClip })
  }
}

/** the clipboard a drop reads: the main one, or (B16) a memo's */
function clipFrom(from: 0 | 1 | null): Clipboard | null {
  const s = get()
  return from === null ? s.clip : s.memoClip[from]
}

/** lift: the take under the head (or the loop region) off the selected track onto the clipboard [M p.40].
 *  `mix` = the mixer levels (or B16: levels + pans + mutes); `to` = a memo's clipboard (B16, M1 / M2) */
export function lift(
  track: TrackIndex,
  head: number,
  region: [number, number] | null,
  mix: Quad | LiftMix,
  to: 0 | 1 | null = null,
): boolean {
  const s = get()
  const span = spanAt(s.lanes[track], head, region)
  if (!span) return false
  const { lane, pieces } = cut(s.lanes[track], span[0], span[1])
  if (!pieces.length) return false
  const tracks: (Take[] | null)[] = [null, null, null, null]
  tracks[track] = relative(pieces, span[0])
  putClip(clipOf(tracks, span[1] - span[0], mix), to)
  commit(withLane(s.lanes, track, lane), 'lift', { from: span[0], to: span[1], tracks: [track] })
  return true
}

/** shift + lift: all four tracks within the loop (or the take under the head on the selected track) [M p.41] */
export function liftAll(
  track: TrackIndex,
  head: number,
  region: [number, number] | null,
  mix: Quad | LiftMix,
  to: 0 | 1 | null = null,
): boolean {
  const s = get()
  const span = spanAt(s.lanes[track], head, region)
  if (!span) return false
  const tracks: (Take[] | null)[] = []
  const lanes = [...s.lanes] as Lanes
  let any = false
  for (let t = 0; t < 4; t++) {
    const { lane, pieces } = cut(s.lanes[t], span[0], span[1])
    lanes[t] = lane
    tracks.push(relative(pieces, span[0]))
    if (pieces.length) any = true
  }
  if (!any) return false
  putClip(clipOf(tracks, span[1] - span[0], mix), to)
  commit(lanes, 'lift', { from: span[0], to: span[1], tracks: [0, 1, 2, 3] })
  return true
}

/** drop: the clipboard at the head, over what is there; a one-track clipboard lands on the selected track, a
 *  four-track one back on its own tracks. returns the steps the head moves on (0 = nothing to drop) [M p.40] */
export function drop(track: TrackIndex, head: number, from: 0 | 1 | null = null): number {
  const s = get()
  const clip = clipFrom(from)
  if (!clip || clip.len <= 0) return 0
  const lifted = clip.tracks.map((t, i) => (t ? i : -1)).filter((i) => i >= 0)
  const lanes = [...s.lanes] as Lanes
  const at = Math.max(0, head)
  const write = (dst: number, takes: Take[]): void => {
    const cleared = cut(lanes[dst], at, at + clip.len).lane
    lanes[dst] = place(
      cleared,
      takes.map((t) => moved(t, at)),
    )
  }
  if (lifted.length === 1) write(track, clip.tracks[lifted[0]] ?? [])
  else for (const i of lifted) write(i, clip.tracks[i] ?? [])
  commit(lanes, 'drop', { from: at, to: at + clip.len, tracks: lifted.length === 1 ? [track] : lifted })
  return clip.len
}

/** shift + drop: merge drop — every lifted track onto the selected one, mixed with the levels they were lifted
 *  with [M p.41, FW 1.5.0, 1.5.6]. returns the steps the head moves on */
export function mergeDrop(track: TrackIndex, head: number, from: 0 | 1 | null = null): number {
  const s = get()
  const clip = clipFrom(from)
  if (!clip || clip.len <= 0) return 0
  const at = Math.max(0, head)
  // B16: a track that was muted when lifted stays out of the merge (its mute travels with it [FW 1.2.5])
  const parts = clip.tracks
    .map((takes, i) =>
      takes && !clip.muted?.[i] ? { takes: takes.map((t) => moved(t, at)), gain: levelGain(clip.levels[i]) } : null,
    )
    .filter((p): p is { takes: Take[]; gain: number } => !!p)
  const merged = merge(parts)
  const lanes = [...s.lanes] as Lanes
  lanes[track] = place(cut(lanes[track], at, at + clip.len).lane, merged)
  commit(lanes, 'merge', { from: at, to: at + clip.len, tracks: [track] })
  return clip.len
}

/** a mixer level as a layer gain (0.8 = unity, the fader's rest) */
export function levelGain(level: number): number {
  return Number.isFinite(level) ? Math.max(0, Math.min(1.6, level / 0.8)) : 1
}

/** split: the take under the head in two [M p.40] */
export function splitAt(track: TrackIndex, head: number): boolean {
  const s = get()
  const lane = split(s.lanes[track], head)
  if (!lane) return false
  commit(withLane(s.lanes, track, lane), 'split', { from: head, to: head, tracks: [track] })
  return true
}

/** shift + split: join the take at the head with the next one [M p.41] */
export function joinAt(track: TrackIndex, head: number): boolean {
  const s = get()
  const lane = join(s.lanes[track], head)
  if (!lane) return false
  const i = lane.findIndex((t) => t.start <= head + 1e-6 && end(t) > head)
  const t = lane[i >= 0 ? i : 0]
  commit(withLane(s.lanes, track, lane), 'join', { from: t?.start ?? head, to: t ? end(t) : head, tracks: [track] })
  return true
}

/** shift + blue: slide the take under the head until it meets another [M p.39]; returns the steps it moved */
export function slideAt(track: TrackIndex, head: number, by: number): number {
  const s = get()
  const r = slide(s.lanes[track], head, by)
  if (!r) return 0
  const t = now()
  const grouped = t - s.lastSlideAt < SLIDE_GROUP_MS && s.undo[s.undo.length - 1]?.kind === 'slide'
  const lanes = withLane(s.lanes, track, r.lane)
  if (grouped) useTape.setState({ lanes, rev: s.rev + 1, redo: [], dirty: true, lastSlideAt: t })
  else {
    commit(lanes, 'slide')
    useTape.setState({ lastSlideAt: t })
  }
  return r.by
}

/** a finished recording: its takes over the track (one undo stage for the whole pass) */
export function recordTakes(track: TrackIndex, takes: Take[]): void {
  if (!takes.length) return
  const s = get()
  const from = Math.min(...takes.map((t) => t.start))
  const to = Math.max(...takes.map(end))
  commit(withLane(s.lanes, track, place(s.lanes[track], takes)), 'record', { from, to, tracks: [track] })
}

/** tape + ←: back one edit (7 stages) [M p.40] */
export function undo(): boolean {
  const s = get()
  const st = s.undo[s.undo.length - 1]
  if (!st) return false
  useTape.setState({
    lanes: st.lanes,
    undo: s.undo.slice(0, -1),
    redo: [...s.redo, { lanes: s.lanes, kind: st.kind }],
    rev: s.rev + 1,
    dirty: true,
    edit: null,
  })
  return true
}

/** tape + →: the undone edit again */
export function redo(): boolean {
  const s = get()
  const st = s.redo[s.redo.length - 1]
  if (!st) return false
  useTape.setState({
    lanes: st.lanes,
    redo: s.redo.slice(0, -1),
    undo: [...s.undo, { lanes: s.lanes, kind: st.kind }].slice(-UNDO_STAGES),
    rev: s.rev + 1,
    dirty: true,
    edit: null,
  })
  return true
}

// ---------------------------------------------------------------- the rest of the tape page

export function setRecLevel(v: number): void {
  if (Number.isFinite(v)) useTape.setState({ recLevel: Math.max(0, Math.min(1, v)) })
}

export function setRecPan(v: number): void {
  if (Number.isFinite(v)) useTape.setState({ recPan: Math.max(-1, Math.min(1, v)) })
}

export function setSolo(t: TrackIndex | null): void {
  if (get().solo !== t) useTape.setState({ solo: t })
}

export function setBrake(on: boolean): void {
  if (get().brake !== on) useTape.setState({ brake: on })
}

export function setRec(rec: TapeState['rec']): void {
  useTape.setState({ rec })
}

export function setCountIn(c: TapeState['countIn']): void {
  useTape.setState({ countIn: c })
}

export function setCountInOn(on: boolean): void {
  useTape.setState({ countInOn: !!on })
}

export function setMemo(slot: 0 | 1, m: Memo | null): void {
  const memo = [...get().memo] as TapeState['memo']
  memo[slot] = m
  useTape.setState({ memo })
}

/** the end of the last take (■ + →) */
export function tapeEnd(): number {
  return lastEnd(get().lanes)
}
