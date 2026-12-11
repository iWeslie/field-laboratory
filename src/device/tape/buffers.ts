// recorded tape audio (parity B3): plain sample data per recording, so takes can point into it (`AudioLayer.buf`)
// and undo / redo / lift / drop never copy audio. web audio buffers are made from it lazily per context (and a
// reversed copy for reverse play).

export interface TapeBuffer {
  id: string
  sampleRate: number
  /** seconds of buffer per 16th step of the tape (the tape tempo while it was recorded) */
  stepSec: number
  /** one Float32Array per channel (1 or 2), equal lengths */
  data: Float32Array[]
}

const pool = new Map<string, TapeBuffer>()
const made = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>()
let n = 0

export function addBuffer(b: Omit<TapeBuffer, 'id'>): TapeBuffer {
  const id = `rec${++n}`
  const buf = { ...b, id }
  pool.set(id, buf)
  return buf
}

/** B16: a recording back from the save (IndexedDB); new recordings never reuse its id */
export function restoreBuffer(b: TapeBuffer): void {
  if (!b || typeof b.id !== 'string' || !Array.isArray(b.data) || !b.data.length) return
  pool.set(b.id, b)
  const k = Number(/^rec(\d+)$/.exec(b.id)?.[1])
  if (Number.isFinite(k) && k > n) n = k
}

export function getBuffer(id: string): TapeBuffer | undefined {
  return pool.get(id)
}

export function bufferFrames(b: TapeBuffer): number {
  return b.data[0]?.length ?? 0
}

/** length in steps */
export function bufferSteps(b: TapeBuffer): number {
  return b.stepSec > 0 ? bufferFrames(b) / b.sampleRate / b.stepSec : 0
}

/** the web audio buffer for `id` on `ctx` (reversed: the samples back to front) */
export function audioBufferFor(ctx: BaseAudioContext, id: string, reversed = false): AudioBuffer | null {
  const b = pool.get(id)
  if (!b || !bufferFrames(b)) return null
  let m = made.get(ctx)
  if (!m) {
    m = new Map()
    made.set(ctx, m)
  }
  const key = reversed ? `${id}~` : id
  let ab = m.get(key)
  if (!ab) {
    ab = ctx.createBuffer(b.data.length, bufferFrames(b), b.sampleRate)
    for (let c = 0; c < b.data.length; c++) {
      const src = b.data[c]
      if (!reversed) ab.copyToChannel(src as Float32Array<ArrayBuffer>, c)
      else {
        const r = new Float32Array(src.length)
        for (let i = 0, j = src.length - 1; i < src.length; i++, j--) r[i] = src[j]
        ab.copyToChannel(r, c)
      }
    }
    m.set(key, ab)
  }
  return ab
}

/** peak 0..1 of a step range of a buffer (the lane draws recorded takes with it) */
export function peakIn(id: string, fromStep: number, toStep: number): number {
  const b = pool.get(id)
  if (!b) return 0
  const d = b.data[0]
  const i0 = Math.max(0, Math.floor(fromStep * b.stepSec * b.sampleRate))
  const i1 = Math.min(d.length, Math.ceil(toStep * b.stepSec * b.sampleRate))
  let p = 0
  for (let i = i0; i < i1; i += 16) {
    const v = Math.abs(d[i])
    if (v > p) p = v
  }
  return Math.min(1, p)
}

/** tests */
export function clearBuffers(): void {
  pool.clear()
}
