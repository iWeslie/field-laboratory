// the tape as data (parity B3/B4): four lanes of takes. pure functions only (no stores, no audio), so every edit
// the field makes on its tape — record over, lift, drop, split, join, slide, merge — is testable in node.
//
// a take covers [start, start + len) on its lane, in 16th steps from the tape start. what it plays is a list of
// layers that all run over the same span (one layer normally; a merge drop stacks several):
//   - 'song':  the generated song's notes of `track`, read from step `from` on (the takes a song arrives with:
//              the browser preview plays a song as notes, so its tape tracks stay notes until they are recorded over)
//   - 'audio': a recorded buffer (buffers.ts), read from step `from` of the buffer on
// tape step x inside a take reads its layers at `from + (x - start)`, so cutting a take is only arithmetic.

export type TrackIndex = 0 | 1 | 2 | 3

export interface SongLayer {
  kind: 'song'
  track: TrackIndex
  from: number
  /** level (merge drop: the clipboard's mixer level), 1 = as recorded */
  gain: number
}

export interface AudioLayer {
  kind: 'audio'
  buf: string
  from: number
  gain: number
}

export type Layer = SongLayer | AudioLayer

export interface Take {
  id: number
  start: number
  len: number
  layers: Layer[]
}

export type Lane = Take[]
export type Lanes = [Lane, Lane, Lane, Lane]

/** steps shorter than this are no take (float noise of cuts) */
export const EPS = 1e-6
/** the shortest take an edit leaves behind (a 64th) */
export const MIN_LEN = 0.25

let nextId = 1
export function newId(): number {
  return nextId++
}

/** B16: takes back from a save keep their ids; new ones start past them */
export function bumpIds(max: number): void {
  if (Number.isFinite(max) && max >= nextId) nextId = Math.floor(max) + 1
}

export const end = (t: Take): number => t.start + t.len

export function emptyLanes(): Lanes {
  return [[], [], [], []]
}

/** the take whose span holds `step` (start ≤ step < end), or -1 */
export function takeAt(lane: Lane, step: number): number {
  for (let i = 0; i < lane.length; i++) {
    const t = lane[i]
    if (step >= t.start - EPS && step < end(t) - EPS) return i
  }
  return -1
}

/** the part of `t` inside [a, b) as a new take (null if nothing is left) */
export function slice(t: Take, a: number, b: number): Take | null {
  const s = Math.max(a, t.start)
  const e = Math.min(b, end(t))
  if (e - s < EPS) return null
  const d = s - t.start
  return { id: newId(), start: s, len: e - s, layers: t.layers.map((l) => ({ ...l, from: l.from + d })) }
}

/** the same take moved by `by` steps */
export function moved(t: Take, by: number): Take {
  return { ...t, id: newId(), start: t.start + by }
}

function sorted(lane: Lane): Lane {
  return lane.filter((t) => t.len >= EPS).sort((a, b) => a.start - b.start)
}

/** take [a, b) out of a lane: what stays, and the pieces that were inside (tape positions kept) */
export function cut(lane: Lane, a: number, b: number): { lane: Lane; pieces: Take[] } {
  if (!(b - a > EPS)) return { lane: [...lane], pieces: [] }
  const out: Take[] = []
  const pieces: Take[] = []
  for (const t of lane) {
    if (end(t) <= a + EPS || t.start >= b - EPS) {
      out.push(t)
      continue
    }
    const left = slice(t, t.start, a)
    const mid = slice(t, a, b)
    const right = slice(t, b, end(t))
    if (left && left.len >= EPS) out.push(left)
    if (right && right.len >= EPS) out.push(right)
    if (mid) pieces.push(mid)
  }
  return { lane: sorted(out), pieces }
}

/** write takes onto a lane, over whatever was there (recording, drop) */
export function place(lane: Lane, takes: Take[]): Lane {
  let out = lane
  for (const t of takes) {
    if (t.len < EPS) continue
    out = [...cut(out, t.start, end(t)).lane, t]
  }
  return sorted(out)
}

/** split the take under `step` in two; null when the head is on no take (or on its edge) */
export function split(lane: Lane, step: number): Lane | null {
  const i = takeAt(lane, step)
  if (i < 0) return null
  const t = lane[i]
  if (step - t.start < MIN_LEN || end(t) - step < MIN_LEN) return null
  const a = slice(t, t.start, step)!
  const b = slice(t, step, end(t))!
  const out = [...lane]
  out.splice(i, 1, a, b)
  return out
}

/** do two takes read the same material back to back (a split, or a gap lifted out of one take)? */
export function contiguous(a: Take, b: Take): boolean {
  if (a.layers.length !== b.layers.length || b.start < end(a) - EPS) return false
  const d = b.start - a.start
  return a.layers.every((la, i) => {
    const lb = b.layers[i]
    if (la.kind !== lb.kind || Math.abs(la.gain - lb.gain) > 1e-9) return false
    if (la.kind === 'song' && lb.kind === 'song' && la.track !== lb.track) return false
    if (la.kind === 'audio' && lb.kind === 'audio' && la.buf !== lb.buf) return false
    return Math.abs(lb.from - la.from - d) < 1e-4
  })
}

/** join the take under (or left of) `step` with the next one on the lane: two pieces of the same material become
 *  one take again (a gap between them fills back in with that material). null when there is nothing to join */
export function join(lane: Lane, step: number): Lane | null {
  let i = takeAt(lane, step)
  if (i < 0) {
    for (let k = lane.length - 1; k >= 0; k--) {
      if (end(lane[k]) <= step + EPS) {
        i = k
        break
      }
    }
  }
  if (i < 0 || i + 1 >= lane.length) return null
  const a = lane[i]
  const b = lane[i + 1]
  if (!contiguous(a, b)) return null
  const out = [...lane]
  out.splice(i, 2, { id: newId(), start: a.start, len: end(b) - a.start, layers: a.layers.map((l) => ({ ...l })) })
  return out
}

/** slide the take under `step` by `by` steps, until it meets a neighbour (or the tape start) */
export function slide(lane: Lane, step: number, by: number): { lane: Lane; by: number } | null {
  const i = takeAt(lane, step)
  if (i < 0 || !Number.isFinite(by) || Math.abs(by) < EPS) return null
  const t = lane[i]
  const lo = i > 0 ? end(lane[i - 1]) : 0
  const hi = i + 1 < lane.length ? lane[i + 1].start : Infinity
  const start = Math.min(hi - t.len, Math.max(lo, t.start + by))
  const d = start - t.start
  if (Math.abs(d) < EPS) return null
  const out = [...lane]
  out[i] = { ...t, start }
  return { lane: out, by: d }
}

/** the takes inside [a, b), moved to start at 0 (what a lift puts on the clipboard) */
export function relative(pieces: Take[], a: number): Take[] {
  return pieces.map((t) => moved(t, -a))
}

/** stack several lanes into one (merge drop): every stretch where any lane has a take becomes one take with all
 *  the layers that play there, each layer scaled by its lane's level */
export function merge(lanes: { takes: Take[]; gain: number }[]): Take[] {
  const edges = new Set<number>()
  for (const l of lanes)
    for (const t of l.takes) {
      edges.add(t.start)
      edges.add(end(t))
    }
  const xs = [...edges].sort((a, b) => a - b)
  const out: Take[] = []
  for (let k = 0; k + 1 < xs.length; k++) {
    const a = xs[k]
    const b = xs[k + 1]
    if (b - a < EPS) continue
    const layers: Layer[] = []
    for (const l of lanes) {
      const i = takeAt(l.takes, a)
      if (i < 0) continue
      const s = slice(l.takes[i], a, b)
      if (s) for (const ly of s.layers) layers.push({ ...ly, gain: ly.gain * l.gain })
    }
    if (!layers.length) continue
    const piece: Take = { id: newId(), start: a, len: b - a, layers }
    const last = out[out.length - 1]
    // neighbours reading on from each other stay one take
    if (last && Math.abs(end(last) - a) < EPS && contiguous(last, piece))
      out[out.length - 1] = { ...last, len: last.len + piece.len }
    else out.push(piece)
  }
  return out
}

/** the last take end on any lane (0 = blank tape) */
export function lastEnd(lanes: readonly Lane[]): number {
  let e = 0
  for (const lane of lanes) for (const t of lane) e = Math.max(e, end(t))
  return e
}

/** take edges on a lane, in order (stop + arrows, beat-marker jumps fall back to these) */
export function edges(lane: Lane): number[] {
  const xs: number[] = []
  for (const t of lane) xs.push(t.start, end(t))
  return xs
}
