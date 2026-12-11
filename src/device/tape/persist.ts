// parity B16: what the field keeps through a power cycle, as data ([M p.5] "data is stored automatically … everything
// will still be there, exactly as you left it"): the loaded tape (takes, undo / redo, the lift / drop clipboard
// [FW 1.2.5] and the memo clipboards, record level / pan, memos, where the head stands), the mixer, the tape's loop /
// speed / grid / track, the 8 tapes (names, styles, their content and mixers) and every recording those reference.
//
// no browser in here: `Kv` is any async key-value store (save.ts gives it IndexedDB, the tests a Map), so the round
// trip is node-tested. recordings are written once under `buf:<id>` (they never change) and dropped when nothing
// refers to them any more.
import type { TapeSlot } from '../io/tapes'
import type { MixerModel, TapeModel, TrackIndex } from '../model'
import type { TapeBuffer } from './buffers'
import type { TapeState } from './store'
import type { Lanes, Take } from './takes'

export const SAVE_VERSION = 1
export const STATE_KEY = 'state'
export const BUF_PREFIX = 'buf:'

export interface Kv {
  get(key: string): Promise<unknown>
  set(key: string, value: unknown): Promise<void>
  del(key: string): Promise<void>
  keys(): Promise<string[]>
}

export type TapeSnap = Pick<
  TapeState,
  'songId' | 'source' | 'lanes' | 'dirty' | 'clip' | 'memoClip' | 'undo' | 'redo' | 'recLevel' | 'recPan' | 'memo'
>

export interface Saved {
  v: number
  /** when it was written (ms since 1970) */
  at: number
  tape: TapeSnap
  /** where the head stood (steps) */
  head: number
  model: {
    songId: string | null
    mixer: MixerModel
    tape: Pick<TapeModel, 'tape' | 'track' | 'loop' | 'speed' | 'grid'>
  }
  slots: TapeSlot[]
}

// ---------------------------------------------------------------- what refers to which recording

function takesOf(lanes: readonly (readonly Take[] | null)[] | null | undefined, out: Take[]): void {
  if (!lanes) return
  for (const lane of lanes) if (lane) for (const t of lane) out.push(t)
}

/** every recording a save needs (lanes, clipboards, undo / redo stages, the other tapes) */
export function referencedBuffers(s: Pick<Saved, 'tape' | 'slots'>): Set<string> {
  const takes: Take[] = []
  const lanesOf = (
    x: { lanes: Lanes; undo: { lanes: Lanes }[]; redo: { lanes: Lanes }[] } | null | undefined,
  ): void => {
    if (!x) return
    takesOf(x.lanes, takes)
    for (const st of x.undo ?? []) takesOf(st.lanes, takes)
    for (const st of x.redo ?? []) takesOf(st.lanes, takes)
  }
  lanesOf(s.tape)
  takesOf(s.tape.clip?.tracks, takes)
  for (const c of s.tape.memoClip ?? []) takesOf(c?.tracks, takes)
  for (const slot of s.slots ?? []) lanesOf(slot.saved)
  const ids = new Set<string>()
  for (const t of takes) for (const l of t.layers) if (l.kind === 'audio') ids.add(l.buf)
  return ids
}

/** the highest take id in a save (new takes start past it) */
export function maxTakeId(s: Pick<Saved, 'tape' | 'slots'>): number {
  let m = 0
  const visit = (lanes: readonly (readonly Take[] | null)[] | null | undefined): void => {
    if (!lanes) return
    for (const lane of lanes) if (lane) for (const t of lane) if (t.id > m) m = t.id
  }
  visit(s.tape.lanes)
  for (const st of [...(s.tape.undo ?? []), ...(s.tape.redo ?? [])]) visit(st.lanes)
  visit(s.tape.clip?.tracks)
  for (const c of s.tape.memoClip ?? []) visit(c?.tracks)
  for (const slot of s.slots ?? []) {
    if (!slot.saved) continue
    visit(slot.saved.lanes)
    for (const st of [...(slot.saved.undo ?? []), ...(slot.saved.redo ?? [])]) visit(st.lanes)
  }
  return m
}

// ---------------------------------------------------------------- write / read

/** write a save: the state record, recordings not yet written, and drop recordings nothing refers to. `written`
 *  remembers what is already stored (recordings never change) */
export async function writeSave(
  kv: Kv,
  saved: Saved,
  buffer: (id: string) => TapeBuffer | undefined,
  written: Set<string>,
): Promise<void> {
  const need = referencedBuffers(saved)
  for (const id of need) {
    if (written.has(id)) continue
    const b = buffer(id)
    if (!b) continue
    await kv.set(BUF_PREFIX + id, { id: b.id, sampleRate: b.sampleRate, stepSec: b.stepSec, data: b.data })
    written.add(id)
  }
  await kv.set(STATE_KEY, saved)
  for (const key of await kv.keys()) {
    if (!key.startsWith(BUF_PREFIX)) continue
    const id = key.slice(BUF_PREFIX.length)
    if (need.has(id)) continue
    await kv.del(key)
    written.delete(id)
  }
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object'

function validLanes(x: unknown): x is Lanes {
  return Array.isArray(x) && x.length === 4 && x.every((l) => Array.isArray(l))
}

/** read a save back: null when there is none, or it is from another version / broken */
export async function readSave(kv: Kv): Promise<{ saved: Saved; buffers: TapeBuffer[] } | null> {
  const raw = await kv.get(STATE_KEY)
  if (
    !isObj(raw) ||
    raw.v !== SAVE_VERSION ||
    !isObj(raw.tape) ||
    !isObj(raw.model) ||
    !validLanes((raw.tape as Record<string, unknown>).lanes)
  )
    return null
  const saved = raw as unknown as Saved
  if (!Array.isArray(saved.slots)) saved.slots = []
  if (!Array.isArray(saved.tape.memoClip) || saved.tape.memoClip.length !== 2) saved.tape.memoClip = [null, null]
  if (!Array.isArray(saved.tape.memo) || saved.tape.memo.length !== 2) saved.tape.memo = [null, null]
  const buffers: TapeBuffer[] = []
  for (const id of referencedBuffers(saved)) {
    const b = await kv.get(BUF_PREFIX + id)
    if (isObj(b) && Array.isArray(b.data) && typeof b.sampleRate === 'number' && typeof b.stepSec === 'number')
      buffers.push(b as unknown as TapeBuffer)
  }
  return { saved, buffers }
}

/** a Map as a Kv (tests; and the fallback when the browser has no IndexedDB): values are cloned like IndexedDB does */
export function memoryKv(map = new Map<string, unknown>()): Kv & { map: Map<string, unknown> } {
  const clone = <T>(v: T): T =>
    typeof structuredClone === 'function' ? structuredClone(v) : (JSON.parse(JSON.stringify(v)) as T)
  return {
    map,
    get: async (k) => (map.has(k) ? clone(map.get(k)) : undefined),
    set: async (k, v) => {
      map.set(k, clone(v))
    },
    del: async (k) => {
      map.delete(k)
    },
    keys: async () => [...map.keys()],
  }
}

/** a track index guard for restored data */
export const isTrack = (t: unknown): t is TrackIndex => t === 0 || t === 1 || t === 2 || t === 3
