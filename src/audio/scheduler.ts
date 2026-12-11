// pure lookahead scheduler core. walks the song in chunks that never cross a 16th boundary, the loop end or the
// song end, and reports every event with an absolute time on an abstract clock (seconds). the transport feeds it
// audio-context time; scratch tests feed it a fake clock.
//
// two coordinates: "linear" steps count monotonically since play() (never wrap, drive time) and "song" steps
// (wrap on loops, pick events). time(linear) = anchor.time + (linear - anchor.linear) * stepSec — always computed
// from an anchor, never accumulated, so nothing drifts. tempo changes / late recovery move the anchor.
import type { AutomationLane, DeviceAction } from '../core/types'
import {
  type IndexedNote,
  type SongIndex,
  type StepRange,
  AUTOMATION_EPSILON,
  laneValue,
  loopRange,
  stepSeconds,
  swingDelay,
} from './timeline'

const EPS = 1e-6
/** if the cursor falls this far behind the clock (throttled tab, long gc), re-anchor instead of bursting */
const LATE_SEC = 0.2
const MAX_SEGMENTS = 16
const NONE: never[] = []

export interface SchedulerOutput {
  /** a 16th boundary (unswung) */
  step(step: number, t: number, stepSec: number): void
  note(n: IndexedNote, t: number, durSec: number): void
  cue(action: DeviceAction, t: number): void
  automation(lane: AutomationLane, value: number, t: number): void
  /** scheduling reached the song end (no loop); t = when the last note has released */
  end(t: number): void
}

interface Anchor {
  time: number
  linear: number
  stepSec: number
}

/** where song position `song` begins on the linear axis (pushed on start, seek and every loop wrap) */
interface Segment {
  linear: number
  song: number
}

interface PendingCue {
  linear: number
  action: DeviceAction
}

const isInt = (x: number) => Math.abs(x - Math.round(x)) < EPS

export class Scheduler {
  index: SongIndex
  swing: number
  ended = false
  private anchor: Anchor
  private prevAnchor: Anchor | null = null
  private cursor = { linear: 0, song: 0 }
  private loopBars: [number, number] | null = null
  private loop: StepRange | null = null
  /** a step-exact loop (the device's tape loop points), instead of loopBars */
  private loopExact: StepRange | null = null
  private segments: Segment[] = [{ linear: 0, song: 0 }]
  private pending: PendingCue[] = []
  private lastAuto = new Map<string, number>()

  constructor(index: SongIndex, bpm: number, swing: number) {
    this.index = index
    this.swing = swing
    this.anchor = { time: 0, linear: 0, stepSec: stepSeconds(bpm) }
  }

  get stepSec(): number {
    return this.anchor.stepSec
  }

  get cursorSong(): number {
    return this.cursor.song
  }

  get cursorLinear(): number {
    return this.cursor.linear
  }

  get loopSteps(): StepRange | null {
    return this.loop
  }

  /** (re)start at song step `step`, heard at clock time `time` */
  start(step: number, time: number): void {
    const s = Math.max(0, Math.min(step, this.index.endStep))
    this.anchor = { time, linear: 0, stepSec: this.anchor.stepSec }
    this.prevAnchor = null
    this.cursor = { linear: 0, song: s }
    this.segments = [{ linear: 0, song: s }]
    this.pending = []
    this.lastAuto.clear()
    this.ended = false
  }

  /** hot-swap the song data (same song edited while playing): keep the cursor */
  setIndex(index: SongIndex): void {
    this.index = index
    this.loop = this.loopExact ? exactRange(this.loopExact, index.endStep) : loopRange(this.loopBars, index.endStep)
  }

  setLoop(bars: [number, number] | null): void {
    this.loopBars = bars
    this.loopExact = null
    this.loop = loopRange(bars, this.index.endStep)
    // a loop set after the end was reached revives the cursor (it wraps on the next run)
    if (this.loop && this.ended) this.ended = false
  }

  /** loop [start, end) in steps (null = none) */
  setLoopSteps(range: StepRange | null): void {
    this.loopBars = null
    this.loopExact = range
    this.loop = range ? exactRange(range, this.index.endStep) : null
    if (this.loop && this.ended) this.ended = false
  }

  /** tempo change: re-anchor at the cursor so already scheduled events keep their times */
  setTempo(bpm: number): void {
    const stepSec = stepSeconds(bpm)
    if (Math.abs(stepSec - this.anchor.stepSec) < 1e-9) return
    const linear = this.cursor.linear
    this.prevAnchor = this.anchor
    this.anchor = { time: this.timeAt(linear), linear, stepSec }
  }

  timeAt(linear: number): number {
    const a = this.prevAnchor && linear < this.anchor.linear ? this.prevAnchor : this.anchor
    return a.time + (linear - a.linear) * a.stepSec
  }

  linearAt(time: number): number {
    const a = this.prevAnchor && time < this.anchor.time ? this.prevAnchor : this.anchor
    return a.linear + (time - a.time) / a.stepSec
  }

  /** song step for a linear position (loop aware) */
  songAt(linear: number): number {
    const segs = this.segments
    if (linear <= segs[0].linear) return segs[0].song
    for (let i = segs.length - 1; i >= 0; i--) {
      const s = segs[i]
      if (s.linear <= linear + EPS) {
        const next = segs[i + 1]
        const v = s.song + (linear - s.linear)
        // never report past the next wrap / the song end
        const cap = next
          ? s.song + (next.linear - s.linear)
          : this.loop && s.song < this.loop.end
            ? this.loop.end
            : this.index.endStep
        return Math.max(0, Math.min(v, cap))
      }
    }
    return segs[0].song
  }

  /** audible song step at clock time `time` */
  position(time: number): number {
    return this.songAt(this.linearAt(time))
  }

  /** queue a cue `offset` steps after the next whole step following clock time `time` */
  injectRelative(offset: number, action: DeviceAction, time: number): void {
    const base = Math.ceil(this.linearAt(time) - EPS)
    const linear = Math.max(0, base + Math.max(0, offset))
    const p = this.pending
    let i = p.length
    while (i > 0 && p[i - 1].linear > linear) i--
    p.splice(i, 0, { linear, action })
  }

  /** schedule everything that starts before `horizon` (clock seconds) */
  run(now: number, horizon: number, out: SchedulerOutput): void {
    if (this.ended) return
    if (this.timeAt(this.cursor.linear) < now - LATE_SEC) this.rebase(now)
    this.flushPending(this.cursor.linear, out)
    for (let guard = 0; guard < 100000; guard++) {
      const c = this.cursor
      const loop = this.loop
      if (loop && c.song >= loop.end - EPS) {
        c.song = loop.start
        this.pushSegment()
      } else if (!loop && c.song >= this.index.endStep - EPS) {
        this.finish(out)
        return
      }
      if (this.timeAt(c.linear) >= horizon) break
      const limit = loop ? loop.end : this.index.endStep
      const to = Math.min(Math.floor(c.song + EPS) + 1, limit)
      this.emitChunk(c.song, to, c.linear, out)
      c.linear += to - c.song
      c.song = to
      this.flushPending(c.linear, out)
    }
  }

  /** move the whole timeline by `delta` seconds (clock domain switch) */
  shiftTime(delta: number): void {
    this.anchor = { ...this.anchor, time: this.anchor.time + delta }
    if (this.prevAnchor) this.prevAnchor = { ...this.prevAnchor, time: this.prevAnchor.time + delta }
  }

  // ------------------------------------------------------------ internals

  private rebase(now: number): void {
    this.prevAnchor = null
    this.anchor = { time: now + 0.01, linear: this.cursor.linear, stepSec: this.anchor.stepSec }
  }

  private pushSegment(): void {
    this.segments.push({ linear: this.cursor.linear, song: this.cursor.song })
    if (this.segments.length > MAX_SEGMENTS) this.segments.shift()
  }

  private flushPending(beforeLinear: number, out: SchedulerOutput): void {
    const p = this.pending
    while (p.length && p[0].linear < beforeLinear + EPS) {
      const c = p.shift()!
      out.cue(c.action, this.timeAt(c.linear))
    }
  }

  /** everything inside [from, to) of one 16th, merged in time order. on ties cues go first, then automation,
   *  then notes: a focus / mute / fx change on a step governs the notes on that step. */
  private emitChunk(from: number, to: number, linear0: number, out: SchedulerOutput): void {
    const idx = this.index
    const k = Math.floor(from + EPS)
    const stepSec = this.anchor.stepSec
    const at = (s: number) => this.timeAt(linear0 + (s - from))
    const inside = (s: number) => s >= from - EPS && s < to - EPS
    if (isInt(from)) out.step(Math.round(from), this.timeAt(linear0), stepSec)

    const cues = idx.cues[k] ?? NONE
    const notes = idx.notes[k] ?? NONE
    const halves = idx.lanes.length ? [k, k + 0.5].filter(inside) : NONE
    let ci = 0
    let hi = 0
    let ni = 0
    for (let guard = 0; guard < 100000; guard++) {
      while (ci < cues.length && !inside(cues[ci].step)) ci++
      while (ni < notes.length && !inside(notes[ni].note.step)) ni++
      const cs = ci < cues.length ? cues[ci].step : Infinity
      const hs = hi < halves.length ? halves[hi] : Infinity
      const ns = ni < notes.length ? notes[ni].note.step : Infinity
      if (cs === Infinity && hs === Infinity && ns === Infinity) break
      if (cs <= hs + EPS && cs <= ns + EPS) {
        const c = cues[ci++]
        out.cue(c.action, at(Math.max(c.step, from)) + swingDelay(c.step, this.swing, stepSec))
      } else if (hs <= ns + EPS) {
        this.emitAutomation(halves[hi++], at(hs), out)
      } else {
        const n = notes[ni++]
        const dur = Math.max(0.01, (n.note.length || 0) * stepSec)
        out.note(n, at(ns) + swingDelay(ns, this.swing, stepSec), dur)
      }
    }
  }

  /** every lane at half-step `h`, only when it moved */
  private emitAutomation(h: number, t: number, out: SchedulerOutput): void {
    const lanes = this.index.lanes
    for (let i = 0; i < lanes.length; i++) {
      const lane = lanes[i]
      const key = lane.id || `#${i}`
      const v = laneValue(lane.points, h)
      const last = this.lastAuto.get(key)
      if (last !== undefined && Math.abs(v - last) <= AUTOMATION_EPSILON) continue
      this.lastAuto.set(key, v)
      out.automation(lane, v, t)
    }
  }

  private finish(out: SchedulerOutput): void {
    const idx = this.index
    const t = this.timeAt(this.cursor.linear)
    for (const c of idx.lateCues) out.cue(c.action, t)
    const endTime = this.timeAt(this.cursor.linear + Math.max(0, idx.tailStep - this.cursor.song))
    // relative cues that still fit before the last release
    for (const c of this.pending) {
      const ct = this.timeAt(c.linear)
      if (ct <= endTime) out.cue(c.action, ct)
    }
    this.pending = []
    this.ended = true
    out.end(endTime)
  }
}

function exactRange(r: StepRange, endStep: number): StepRange | null {
  const start = Math.max(0, Math.min(endStep, r.start))
  const end = Math.max(0, Math.min(endStep, r.end))
  return end - start >= 0.25 ? { start, end } : null
}
