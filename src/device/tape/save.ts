// parity B16: the device saves itself ([M p.5]). the tape (takes, recordings, clipboards, undo), the mixer, the loop
// / speed / head and the 8 tapes are written to IndexedDB a moment after every change (and at once when the power
// switch goes down or the page goes away), and come back on the next page load or power-on. the data side is
// persist.ts; this file is the browser's part: IndexedDB, the change triggers, putting a save back on the device.
import { bus } from '../../core/bus'
import { transport } from '../../audio/transport'
import * as M from '../model'
import { audio } from '../../audio/engine'
import { act } from '../dispatch'
import { applyDeviceAction } from '../state'
import { applyStyle, exportSlots, importSlots, onSlotsChange } from '../io/tapes'
import { getBuffer, restoreBuffer } from './buffers'
import * as P from './player'
import { readSave, SAVE_VERSION, writeSave, memoryKv, maxTakeId, type Kv, type Saved } from './persist'
import { useTape } from './store'
import { bumpIds } from './takes'

const DB = 'field-lab-tape'
const STORE = 'kv'
const SAVE_DELAY_MS = 700

// ---------------------------------------------------------------- IndexedDB as a Kv

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
}

function idbKv(): Kv | null {
  if (typeof indexedDB === 'undefined') return null
  let db: Promise<IDBDatabase> | null = null
  const open = (): Promise<IDBDatabase> => {
    if (!db) {
      db = new Promise((res, rej) => {
        const r = indexedDB.open(DB, 1)
        r.onupgradeneeded = () => {
          if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE)
        }
        r.onsuccess = () => res(r.result)
        r.onerror = () => rej(r.error)
      })
    }
    return db
  }
  const store = async (mode: IDBTransactionMode): Promise<IDBObjectStore> =>
    (await open()).transaction(STORE, mode).objectStore(STORE)
  return {
    get: async (k) => req((await store('readonly')).get(k)),
    set: async (k, v) => {
      await req((await store('readwrite')).put(v, k))
    },
    del: async (k) => {
      await req((await store('readwrite')).delete(k))
    },
    keys: async () => (await req((await store('readonly')).getAllKeys())).map(String),
  }
}

let kv: Kv | null = null
const written = new Set<string>()
/** nothing is written before the save on disk was read back (a fresh page must not overwrite it with blank) */
let ready = false
let timer: ReturnType<typeof setTimeout> | null = null
let writing: Promise<void> = Promise.resolve()

// ---------------------------------------------------------------- taking a save

function snapshot(): Saved {
  const t = useTape.getState()
  const m = M.useDeviceModel.getState()
  let head = 0
  try {
    head = P.head()
  } catch {
    head = 0
  }
  return {
    v: SAVE_VERSION,
    at: Date.now(),
    tape: {
      songId: t.songId,
      source: t.source,
      lanes: t.lanes,
      dirty: t.dirty,
      clip: t.clip,
      memoClip: t.memoClip,
      undo: t.undo,
      redo: t.redo,
      recLevel: t.recLevel,
      recPan: t.recPan,
      memo: t.memo,
    },
    head: Number.isFinite(head) ? head : 0,
    model: {
      songId: m.songId,
      mixer: m.mixer,
      tape: { tape: m.tape.tape, track: m.tape.track, loop: m.tape.loop, speed: m.tape.speed, grid: m.tape.grid },
    },
    slots: exportSlots(),
  }
}

/** write now (power off, page hide); resolves when written */
export function saveNow(): Promise<void> {
  if (timer) clearTimeout(timer)
  timer = null
  if (!ready || !kv) return writing
  const store = kv
  const s = snapshot()
  writing = writing
    .then(() => writeSave(store, s, getBuffer, written))
    .catch((err) => console.warn('[tape] could not save', err))
  return writing
}

function schedule(): void {
  if (!ready || !kv) return
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void saveNow(), SAVE_DELAY_MS)
}

// ---------------------------------------------------------------- putting a save back

/** a save on the device: the 8 tapes, the loaded tape, the model's mixer / tape, the transport, what is heard */
export function applySaved(saved: Saved): void {
  importSlots(saved.slots)
  const t = saved.tape
  const st = useTape.getState()
  bumpIds(maxTakeId(saved))
  // the tape first: its song id change resets loop / speed (gestures.ts), the model's values come after
  useTape.setState({
    songId: t.songId,
    source: t.source,
    lanes: t.lanes,
    dirty: !!t.dirty,
    clip: t.clip ?? null,
    memoClip: t.memoClip ?? [null, null],
    undo: t.undo ?? [],
    redo: t.redo ?? [],
    recLevel: Number.isFinite(t.recLevel) ? t.recLevel : st.recLevel,
    recPan: Number.isFinite(t.recPan) ? t.recPan : st.recPan,
    memo: t.memo ?? [null, null],
    rev: st.rev + 1,
    rec: null,
    edit: null,
  })
  const m = M.useDeviceModel.getState()
  const mx = {
    ...m.mixer,
    ...saved.model.mixer,
    eq: { ...m.mixer.eq, ...saved.model.mixer.eq },
    out: { ...m.mixer.out, ...saved.model.mixer.out },
  }
  M.useDeviceModel.setState({
    songId: saved.model.songId,
    mixer: mx,
    tape: { ...m.tape, ...saved.model.tape, armed: false, reverse: false },
  })
  // the tape's song on the transport (an edited tape then plays its derived song)
  try {
    if (t.source && !transport.playing && transport.song !== t.source) transport.load(t.source)
    P.syncTape()
  } catch {
    /* no transport */
  }
  // the mixer on screen; heard now if the sound is already up (never start the audio outside a gesture), else on ▶
  // (the tape player puts the model's mixer over the song's levels at every start)
  const live = audio.ctx?.state === 'running'
  for (let i = 0; i < 4; i++) {
    const tr = i as M.TrackIndex
    const show = live ? act : applyDeviceAction
    show({ type: 'volume', track: tr, value: mx.level[i] })
    show({ type: 'pan', track: tr, value: mx.pan[i] })
    show({ type: 'mute', track: tr, muted: mx.muted[i] })
  }
  try {
    P.applyLoop()
    P.applySpeed()
    if (transport.song && !transport.playing) P.seekTo(saved.head)
  } catch {
    /* no transport */
  }
  applyStyle(true)
}

/** read the save back and put it on the device (page load, power on). false = there was none */
export async function restoreSaved(): Promise<boolean> {
  if (!kv) return false
  await writing // a save still going out (power off, then straight on) lands first
  let got: Awaited<ReturnType<typeof readSave>> = null
  try {
    got = await readSave(kv)
  } catch (err) {
    console.warn('[tape] could not read the save', err)
  }
  if (!got) return false
  for (const b of got.buffers) {
    restoreBuffer(b)
    written.add(b.id)
  }
  applySaved(got.saved)
  return true
}

// ---------------------------------------------------------------- wiring

let wired = false

/** gestures.ts wireTape: read the save once, then save after every change */
export function wireSave(store: Kv | null = idbKv()): void {
  if (wired) return
  wired = true
  kv = store ?? (typeof window !== 'undefined' ? memoryKv() : null)
  void restoreSaved().finally(() => {
    ready = true
  })
  useTape.subscribe((s, p) => {
    if (
      s.rev !== p.rev ||
      s.clip !== p.clip ||
      s.memoClip !== p.memoClip ||
      s.memo !== p.memo ||
      s.recLevel !== p.recLevel ||
      s.recPan !== p.recPan
    )
      schedule()
  })
  M.useDeviceModel.subscribe((s, p) => {
    if (
      s.mixer !== p.mixer ||
      s.tape.loop !== p.tape.loop ||
      s.tape.speed !== p.tape.speed ||
      s.tape.tape !== p.tape.tape ||
      s.tape.track !== p.tape.track ||
      s.tape.grid !== p.tape.grid
    )
      schedule()
  })
  onSlotsChange(schedule)
  // the head: where the tape stopped
  bus.on('transport:state', ({ playing }) => {
    if (!playing) schedule()
  })
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => void saveNow())
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void saveNow()
    })
  }
}

/** tests / a reset: forget the save */
export async function clearSave(): Promise<void> {
  if (!kv) return
  for (const k of await kv.keys()) await kv.del(k)
  written.clear()
}
