// user samples (parity B11): what the device sampled (mic / line / radio / its own output), a dropped audio file or
// a lifted tape clip, as plain sample data. the synth sampler plays one as its sample (`SoundSpec.sample`), a drum
// sampler kit as its recording (`DrumKitData.source = 'user:<id>'`). kept in memory and, where the browser allows,
// in IndexedDB so a preset that points at one still finds it after a reload. our own recordings only — the device
// never ships any te content.

export interface UserSample {
  id: string
  name: string
  sampleRate: number
  left: Float32Array
  right: Float32Array
  /** the key it was sampled on (midi note): played there it sounds as recorded */
  root: number
}

export const USER_PREFIX = 'user:'

const pool = new Map<string, UserSample>()
const listeners = new Set<() => void>()
let n = 0

function stamp(): string {
  const t = Date.now().toString(36)
  return `s${t}${(++n).toString(36)}`
}

export function addSample(s: Omit<UserSample, 'id'> & { id?: string }): UserSample {
  const id = s.id ?? stamp()
  const out: UserSample = { ...s, id }
  pool.set(id, out)
  void persist(out)
  for (const f of listeners) f()
  return out
}

export function getSample(id: string | null | undefined): UserSample | undefined {
  if (!id) return undefined
  return pool.get(id.startsWith(USER_PREFIX) ? id.slice(USER_PREFIX.length) : id)
}

/** B15: every user sample, oldest first (the sampler's sample list in the engine browser [FW 1.1.2]) */
export function listSamples(): UserSample[] {
  return [...pool.values()]
}

export function onSamples(f: () => void): () => void {
  listeners.add(f)
  return () => listeners.delete(f)
}

export function sampleSeconds(s: UserSample): number {
  return s.sampleRate > 0 ? s.left.length / s.sampleRate : 0
}

/** tests */
export function clearSamples(): void {
  pool.clear()
}

// ---------------------------------------------------------------- web audio buffers (one per context)

const made = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>()

/** the sample as a stereo buffer on ctx (reversed: back to front) */
export function sampleBuffer(ctx: BaseAudioContext, id: string, reversed = false): AudioBuffer | null {
  const s = getSample(id)
  if (!s || !s.left.length) return null
  let m = made.get(ctx)
  if (!m) {
    m = new Map()
    made.set(ctx, m)
  }
  const key = `${s.id}${reversed ? '~' : ''}`
  let b = m.get(key)
  if (!b) {
    b = ctx.createBuffer(2, s.left.length, s.sampleRate)
    for (let c = 0; c < 2; c++) {
      const src = c ? s.right : s.left
      const d = b.getChannelData(c)
      if (!reversed) d.set(src)
      else for (let i = 0, j = src.length - 1; i < src.length; i++, j--) d[i] = src[j]
    }
    m.set(key, b)
  }
  return b
}

// ---------------------------------------------------------------- persistence (best effort)

const DB = 'field-lab-samples'
const STORE = 'samples'

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    try {
      if (typeof indexedDB === 'undefined') return res(null)
      const r = indexedDB.open(DB, 1)
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'id' })
      }
      r.onsuccess = () => res(r.result)
      r.onerror = () => res(null)
    } catch {
      res(null)
    }
  })
}

async function persist(s: UserSample): Promise<void> {
  const db = await openDb()
  if (!db) return
  try {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put({
      id: s.id,
      name: s.name,
      sampleRate: s.sampleRate,
      root: s.root,
      left: s.left,
      right: s.right,
    })
    tx.oncomplete = () => db.close()
    tx.onerror = () => db.close()
  } catch {
    db.close()
  }
}

let loading: Promise<void> | null = null

/** the stored samples back into memory (once) */
export function loadSamples(): Promise<void> {
  if (loading) return loading
  loading = (async () => {
    const db = await openDb()
    if (!db) return
    await new Promise<void>((res) => {
      try {
        const tx = db.transaction(STORE, 'readonly')
        const r = tx.objectStore(STORE).getAll()
        r.onsuccess = () => {
          for (const v of (r.result ?? []) as UserSample[]) {
            if (v && typeof v.id === 'string' && v.left instanceof Float32Array && !pool.has(v.id))
              pool.set(v.id, { ...v, right: v.right instanceof Float32Array ? v.right : v.left })
          }
          res()
        }
        r.onerror = () => res()
      } catch {
        res()
      }
    })
    db.close()
    for (const f of listeners) f()
  })()
  return loading
}
