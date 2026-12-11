// timing helpers for the transport: a ticker that survives background-tab throttling (worker timer with a
// setInterval fallback) and a single-timer dispatcher for time-aligned bus events.

export interface Ticker {
  start(): void
  stop(): void
}

const WORKER_SRC = 'let t=0;onmessage=e=>{clearInterval(t);t=0;if(e.data>0)t=setInterval(()=>postMessage(0),e.data)}'

/** calls `fn` every `ms` while started. uses a worker clock when possible (main-thread timers are clamped
 *  to 1 s in hidden tabs, which would starve the lookahead scheduler while the device is driven over midi).
 *  until the worker has ticked once, a main-thread interval covers for it, so a slow or blocked worker never
 *  leaves a gap; a worker that fails is never retried. */
export function createTicker(ms: number, fn: () => void): Ticker {
  let worker: Worker | null = null
  let interval: ReturnType<typeof setInterval> | null = null
  /** the worker has ticked at least once */
  let trusted = false
  let broken = false
  let running = false

  const tick = () => {
    if (running) fn()
  }
  const mainStart = () => {
    if (running && !interval) interval = setInterval(tick, ms)
  }
  const mainStop = () => {
    if (interval) clearInterval(interval)
    interval = null
  }
  const fail = () => {
    broken = true
    worker?.terminate()
    worker = null
    mainStart()
  }

  function makeWorker(): Worker | null {
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') return null
    let url: string | null = null
    const release = () => {
      if (url) URL.revokeObjectURL(url)
      url = null
    }
    try {
      url = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }))
      const w = new Worker(url)
      // the script loads asynchronously: keep the blob url alive until the worker has spoken (or failed)
      w.onmessage = () => {
        release()
        if (!trusted) {
          trusted = true
          mainStop()
        }
        tick()
      }
      w.onerror = () => {
        // csp or sandbox refused the worker: main thread for good
        release()
        fail()
      }
      return w
    } catch {
      release()
      broken = true
      return null
    }
  }

  return {
    start() {
      if (running) return
      running = true
      if (!worker && !broken) worker = makeWorker()
      worker?.postMessage(ms)
      if (!worker || !trusted) mainStart()
    },
    stop() {
      running = false
      worker?.postMessage(0)
      mainStop()
    },
  }
}

/** the transport's scheduling clock: audio-context seconds while the context runs (sample accurate), else
 *  performance.now() seconds. maps either to perfMs, the domain every sink and the bus work in. */
export class TimeBase {
  private ctxClock = false
  /** perfMs = ctxSec * 1000 + offsetMs (smoothed) */
  private offsetMs = 0

  constructor(private readonly context: () => AudioContext | null) {}

  /** choose the clock at play() */
  pick(): void {
    const ctx = this.context()
    this.ctxClock = !!ctx && ctx.state === 'running'
    if (this.ctxClock && ctx) this.offsetMs = performance.now() - ctx.currentTime * 1000
  }

  /** keep the ctx -> perf mapping fresh. returns the seconds every scheduled time must move by when the context
   *  stopped running and the clock fell back to performance.now (else 0). */
  refresh(): number {
    if (!this.ctxClock) return 0
    const ctx = this.context()
    if (!ctx || ctx.state !== 'running') {
      this.ctxClock = false
      return this.offsetMs / 1000
    }
    // ctx.currentTime advances per render quantum, so the raw offset jitters upward: track its minimum,
    // follow slow drift between the audio and system clocks, snap on a real jump (glitch, device change)
    const raw = performance.now() - ctx.currentTime * 1000
    if (Math.abs(raw - this.offsetMs) > 30) this.offsetMs = raw
    else if (raw < this.offsetMs) this.offsetMs = raw
    else this.offsetMs += (raw - this.offsetMs) * 0.02
    return 0
  }

  /** current clock time, seconds */
  now(): number {
    const ctx = this.context()
    return this.ctxClock && ctx ? ctx.currentTime : performance.now() / 1000
  }

  /** clock seconds -> perfMs */
  toPerf(t: number): number {
    return this.ctxClock ? t * 1000 + this.offsetMs : t * 1000
  }

  /** perfMs -> audio-context seconds. while the context clock drives the transport this is the exact inverse of
   *  toPerf (same smoothed offset), so a scheduled context time survives the perfMs round trip. returns null when
   *  off the context clock, without a context, or when the stored offset is stale (> 30 ms from the live one).
   *  read-only: refresh() stays the only thing that moves the offset or leaves the context clock. */
  toContext(perfMs: number): number | null {
    const ctx = this.context()
    if (!this.ctxClock || !ctx) return null
    const raw = performance.now() - ctx.currentTime * 1000
    if (Math.abs(raw - this.offsetMs) > 30) return null
    return (perfMs - this.offsetMs) / 1000
  }
}

interface Job {
  at: number
  seq: number
  fn: () => void
}

/** runs callbacks at performance.now() times with one shared timer. clear() drops everything pending. */
export class Dispatcher {
  private q: Job[] = []
  private seq = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private armedAt = Infinity

  get size(): number {
    return this.q.length
  }

  schedule(atMs: number, fn: () => void): void {
    const job: Job = { at: atMs, seq: this.seq++, fn }
    // binary insert by time (stable for equal times)
    let lo = 0
    let hi = this.q.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (this.q[mid].at <= atMs) lo = mid + 1
      else hi = mid
    }
    this.q.splice(lo, 0, job)
    if (lo === 0) this.arm()
  }

  clear(): void {
    this.q = []
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.armedAt = Infinity
  }

  private arm(): void {
    const first = this.q[0]
    if (!first) return
    if (this.timer && this.armedAt <= first.at) return
    if (this.timer) clearTimeout(this.timer)
    this.armedAt = first.at
    this.timer = setTimeout(() => this.flush(), Math.max(0, first.at - performance.now()))
  }

  private flush(): void {
    this.timer = null
    this.armedAt = Infinity
    // 2 ms slack: setTimeout tends to wake a little early or late
    const limit = performance.now() + 2
    let n = 0
    while (this.q.length && this.q[0].at <= limit && n++ < 2000) {
      const job = this.q.shift()!
      try {
        job.fn()
      } catch (err) {
        console.error('[transport] dispatch failed', err)
      }
    }
    this.arm()
  }
}
