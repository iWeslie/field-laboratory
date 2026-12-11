// lookahead scheduler that drives every sink + time-aligned bus events.
// a worker tick (~25 ms) schedules everything that starts within the next ~120 ms. times come from the audio
// context clock when it runs (else performance.now) and are handed to sinks as perfMs:
//   perfMs = performance.now() + (ctxTime - ctx.currentTime) * 1000
// bus events (notes, steps, cues) are delayed to the moment they are actually heard (output latency).
import { bus } from '../core/bus'
import type { ScheduledNote, TransportSink } from '../core/sink'
import type { DeviceAction, PerformanceCue, PerformanceScript, Song } from '../core/types'
import { useApp } from '../state/store'
import { audio, audioClock, isPreviewAudible } from './engine'
import { Dispatcher, createTicker } from './clock'
import { Scheduler, type SchedulerOutput } from './scheduler'
import { STEPS_PER_BAR, buildIndex, clamp, clampBpm, stepSeconds } from './timeline'

export interface Transport {
  readonly song: Song | null
  readonly script: PerformanceScript | null
  readonly playing: boolean
  /** load a song (and optional performance script). stops playback if the song changes. */
  load(song: Song, script?: PerformanceScript | null): void
  play(opts?: { fromStep?: number }): Promise<void>
  stop(): void
  toggle(): Promise<void>
  /** jump to a step (keeps playing if playing) */
  seek(step: number): void
  /** loop a bar range [startBar, endBar) or null for whole song (song end => stop) */
  setLoop(bars: [number, number] | null): void
  setBpm(bpm: number): void
  /** loop a step range [start, end) (the device's tape loop points), null = none */
  setLoopSteps(range: [number, number] | null): void
  /** the song step heard at clock time `t` (the audio context's time while it runs); NaN when not playing */
  positionAt(t: number): number
  /** current tempo (the song's, or what setBpm set) */
  readonly tempo: number
  /** inject live cues; with relative=true their `step` is an offset from the current audible step */
  inject(cues: PerformanceCue[], opts?: { relative?: boolean }): void
  /** current audible position in steps (float) */
  position(): number
  /** hand one live action to every sink right now (local presses on the virtual device: the preview and the
   *  midi out hear it exactly like a show cue). no bus event: the caller has already shown it on the device.
   *  `perfMs` (B7 sequencers) schedules it for that moment instead of now */
  cue(action: DeviceAction, perfMs?: number): void
  /** the loaded song's length in steps (0 = nothing loaded) */
  readonly endStep: number
  addSink(sink: TransportSink): () => void
}

const TICK_MS = 25
const HORIZON_SEC = 0.12
/** first step is scheduled this far ahead so its notes are never late */
const LEAD_IN_SEC = 0.06

type HeldNote = { track: 0 | 1 | 2 | 3; pitch: number; drum?: ScheduledNote['drum']; count: number }

class TransportImpl implements Transport {
  song: Song | null = null
  script: PerformanceScript | null = null
  playing = false

  private sinks: TransportSink[] = []
  private sched: Scheduler | null = null
  private bpm = 120
  private songBpm = 120
  private loopBars: [number, number] | null = null
  private loopExact: { start: number; end: number } | null = null
  /** absolute cues injected for this song (merged into the index) */
  private extraCues: PerformanceCue[] = []
  private pausedStep = 0
  private playToken = 0
  /** shared with the preview engine, which reverses exactly this mapping */
  private clock = audioClock
  private latencyMs = 0
  private velScale = 1
  private endTimer: ReturnType<typeof setTimeout> | null = null
  private held = new Map<string, HeldNote>()
  private warned = new Set<string>()
  private ticker = createTicker(TICK_MS, () => this.tick())
  private dispatch = new Dispatcher()
  private out: SchedulerOutput

  constructor() {
    this.out = {
      step: (step, t, stepSec) => this.onStep(step, t, stepSec),
      note: (n, t, dur) => this.onNote(n.track, n.note.pitch, n.note.velocity, n.note.drum, t, dur),
      cue: (action, t) => this.onCue(action, this.clock.toPerf(t)),
      automation: (lane, v, t) => {
        const p = this.clock.toPerf(t)
        this.each('automation', (s) => s.automation?.(lane.trackIndex, lane.target, v, p))
      },
      end: (t) => this.onEnd(t),
    }
  }

  // ------------------------------------------------------------ public api

  load(song: Song, script?: PerformanceScript | null): void {
    const same = !!this.song && this.song.id === song.id
    if (!same) {
      this.stop()
      this.pausedStep = 0
      this.extraCues = []
      this.bpm = clampBpm(song.bpm)
      if (this.loopBars) this.setLoop(null)
      this.loopExact = null
    }
    const prevSongBpm = this.songBpm
    this.song = song
    this.songBpm = clampBpm(song.bpm)
    if (script !== undefined) this.script = script
    else if (!same) this.script = null

    const index = buildIndex(song, this.cueList())
    if (!same || !this.sched) {
      this.sched = new Scheduler(index, this.bpm, song.swing || 0)
      if (this.loopExact) this.sched.setLoopSteps(this.loopExact)
      else this.sched.setLoop(this.loopBars)
    } else {
      // hot swap: the song was edited while loaded, keep playing from the cursor
      this.sched.setIndex(index)
      this.sched.swing = song.swing || 0
      if (this.songBpm !== prevSongBpm) this.setBpm(this.songBpm)
      if (this.playing) this.safe('preview', () => audio.configureFromSong(song))
    }
    if (!this.playing) this.pausedStep = clamp(this.pausedStep, 0, index.endStep - 1)
    useApp.getState().setTransport({ songId: song.id, playing: this.playing })
  }

  async play(opts?: { fromStep?: number }): Promise<void> {
    if (!this.song) return
    if (this.playing) {
      if (opts?.fromStep !== undefined) this.seek(opts.fromStep)
      return
    }
    const token = ++this.playToken
    try {
      await audio.ensure()
    } catch {
      /* no audio context (no gesture / unsupported): run on the performance clock */
    }
    // stop() or another play() won the race while the context was resuming
    if (token !== this.playToken || this.playing || !this.song || !this.sched) return
    this.begin(opts?.fromStep ?? this.pausedStep)
  }

  stop(): void {
    this.playToken++
    if (!this.playing) return
    const pos = this.position()
    this.halt(performance.now())
    this.pausedStep = this.sched ? clamp(Math.floor(pos), 0, this.sched.index.endStep - 1) : 0
    this.announceStopped(this.pausedStep)
  }

  async toggle(): Promise<void> {
    if (this.playing) this.stop()
    else await this.play()
  }

  seek(step: number): void {
    if (!this.song || !this.sched || !Number.isFinite(step)) return
    const s = clamp(step, 0, this.sched.index.endStep - 1)
    if (!this.playing) {
      this.pausedStep = s
      const i = Math.floor(s)
      bus.emit('transport:step', {
        step: i,
        bar: Math.floor(i / STEPS_PER_BAR),
        beat: Math.floor((i % STEPS_PER_BAR) / 4),
      })
      return
    }
    // restart every sink at the new position: the preview drops voices it already scheduled,
    // midi re-syncs its song position
    const perfNow = performance.now()
    this.clearPending()
    this.each('stop', (k) => k.stop?.(perfNow))
    this.syncClock()
    const startT = this.clock.now() + LEAD_IN_SEC / 2
    this.sched.start(s, startT)
    const p = this.clock.toPerf(startT)
    const song = this.song
    this.each('start', (k) => k.start?.(song, s, p))
    bus.emit('transport:state', { playing: true, step: s })
    this.tick()
  }

  setLoop(bars: [number, number] | null): void {
    let next: [number, number] | null = null
    if (bars && Number.isFinite(bars[0]) && Number.isFinite(bars[1]) && bars[1] > bars[0]) {
      next = [Math.max(0, Math.round(bars[0])), Math.round(bars[1])]
    }
    this.loopBars = next
    this.loopExact = null
    if (this.sched) {
      const wasEnded = this.sched.ended
      this.sched.setLoop(next)
      if (wasEnded && !this.sched.ended && this.endTimer) {
        clearTimeout(this.endTimer)
        this.endTimer = null
      }
    }
    useApp.getState().setTransport({ loop: next })
    if (this.playing) this.tick()
  }

  setLoopSteps(range: [number, number] | null): void {
    const r =
      range && Number.isFinite(range[0]) && Number.isFinite(range[1]) && range[1] > range[0]
        ? { start: Math.max(0, range[0]), end: range[1] }
        : null
    this.loopBars = null
    this.loopExact = r
    if (this.sched) {
      const wasEnded = this.sched.ended
      this.sched.setLoopSteps(r)
      if (wasEnded && !this.sched.ended && this.endTimer) {
        clearTimeout(this.endTimer)
        this.endTimer = null
      }
    }
    if (this.playing) this.tick()
  }

  positionAt(t: number): number {
    if (!this.sched || !this.song || !this.playing) return NaN
    return this.sched.position(t)
  }

  get tempo(): number {
    return this.bpm
  }

  setBpm(bpm: number): void {
    const b = clampBpm(bpm)
    if (b === this.bpm) return
    this.bpm = b
    if (!this.sched) return
    this.sched.setTempo(b)
    if (this.playing) {
      const p = this.clock.toPerf(this.sched.timeAt(this.sched.cursorLinear))
      this.each('tempo', (k) => k.tempo?.(b, p))
    }
  }

  inject(cues: PerformanceCue[], opts?: { relative?: boolean }): void {
    if (!cues.length) return
    if (!opts?.relative) {
      // absolute cues become part of this song's script
      this.extraCues.push(...cues)
      if (this.song && this.sched) this.sched.setIndex(buildIndex(this.song, this.cueList()))
      if (this.playing) this.tick()
      return
    }
    if (this.playing && this.sched) {
      const audible = this.clock.now() - this.latencyMs / 1000
      for (const c of cues) this.sched.injectRelative(c.step, c.action, audible)
      this.tick()
      return
    }
    // stopped: still perform the gesture on the wall clock at the current tempo (device visuals, midi cc)
    this.refreshFrame()
    const stepMs = stepSeconds(this.bpm) * 1000
    const base = performance.now() + 20
    for (const c of cues) this.onCue(c.action, base + Math.max(0, c.step) * stepMs)
  }

  position(): number {
    if (!this.sched || !this.song) return 0
    if (!this.playing) return this.pausedStep
    return this.sched.position(this.clock.now() - this.latencyMs / 1000)
  }

  cue(action: DeviceAction, perfMs?: number): void {
    if (!action) return
    const p = perfMs !== undefined && Number.isFinite(perfMs) ? Math.max(perfMs, performance.now()) : performance.now()
    this.each('cue', (k) => k.cue?.(action, p))
  }

  get endStep(): number {
    return this.sched?.index.endStep ?? 0
  }

  addSink(sink: TransportSink): () => void {
    this.sinks = [...this.sinks.filter((s) => s.id !== sink.id), sink]
    // a late joiner picks up the running song
    if (this.playing && this.song) {
      const song = this.song
      const pos = this.position()
      this.safe(sink.id, () => sink.start?.(song, pos, performance.now()))
    }
    return () => {
      this.sinks = this.sinks.filter((s) => s !== sink)
    }
  }

  // ------------------------------------------------------------ lifecycle

  private begin(step: number): void {
    const song = this.song
    const sched = this.sched
    if (!song || !sched) return
    const from = clamp(step, 0, sched.index.endStep - 1)
    this.clock.pick()
    this.refreshFrame()
    const startT = this.clock.now() + LEAD_IN_SEC
    sched.swing = song.swing || 0
    sched.start(from, startT)
    this.playing = true
    const p = this.clock.toPerf(startT)
    this.each('start', (k) => k.start?.(song, from, p))
    useApp.getState().setTransport({ playing: true, songId: song.id })
    bus.emit('transport:state', { playing: true, step: from })
    this.ticker.start()
    this.tick()
  }

  /** stop scheduling + silence sinks + release visual notes */
  private halt(perfMs: number): void {
    this.playing = false
    this.ticker.stop()
    this.clearPending()
    this.each('stop', (k) => k.stop?.(perfMs))
  }

  private clearPending(): void {
    this.dispatch.clear()
    if (this.endTimer) clearTimeout(this.endTimer)
    this.endTimer = null
    for (const h of this.held.values())
      bus.emit('note', { track: h.track, pitch: h.pitch, velocity: 0, drum: h.drum, on: false })
    this.held.clear()
  }

  private announceStopped(step: number): void {
    useApp.getState().setTransport({ playing: false, songId: this.song?.id ?? null })
    bus.emit('transport:state', { playing: false, step })
  }

  /** natural song end, after the last note released */
  private finish(): void {
    this.endTimer = null
    if (!this.playing) return
    this.playToken++
    this.halt(performance.now())
    const loop = this.loopBars
    this.pausedStep = this.loopExact ? Math.floor(this.loopExact.start) : loop ? loop[0] * STEPS_PER_BAR : 0
    this.announceStopped(this.pausedStep)
  }

  private tick(): void {
    const sched = this.sched
    if (!this.playing || !sched) return
    this.syncClock()
    this.refreshFrame()
    const now = this.clock.now()
    sched.run(now, now + HORIZON_SEC, this.out)
  }

  // ------------------------------------------------------------ scheduler output

  private onStep(step: number, t: number, stepSec: number): void {
    const p = this.clock.toPerf(t)
    this.each('step', (k) => k.step?.(step, p, stepSec * 1000))
    const payload = { step, bar: Math.floor(step / STEPS_PER_BAR), beat: Math.floor((step % STEPS_PER_BAR) / 4) }
    this.later(p, () => bus.emit('transport:step', payload))
  }

  private onNote(
    track: 0 | 1 | 2 | 3,
    pitch: number,
    velocity: number,
    drum: ScheduledNote['drum'],
    t: number,
    durSec: number,
  ): void {
    const song = this.song
    if (!song) return
    const p = this.clock.toPerf(t)
    const vel = clamp(Math.round((velocity || 100) * this.velScale), 1, 127)
    const n: ScheduledNote = {
      track,
      kind: song.tracks[track]?.kind ?? 'lead',
      pitch,
      velocity: vel,
      drum,
      durationMs: durSec * 1000,
    }
    this.each('note', (k) => k.note?.(n, p))
    const key = `${track}:${pitch}:${drum ?? ''}`
    this.later(p, () => {
      const h = this.held.get(key)
      if (h) h.count++
      else this.held.set(key, { track, pitch, drum, count: 1 })
      bus.emit('note', { track, pitch, velocity: vel, drum, on: true })
    })
    this.later(p + n.durationMs, () => {
      const h = this.held.get(key)
      if (!h) return
      if (--h.count <= 0) this.held.delete(key)
      bus.emit('note', { track, pitch, velocity: 0, drum, on: false })
    })
  }

  private onCue(action: DeviceAction, perfMs: number): void {
    const p = Math.max(perfMs, performance.now())
    this.each('cue', (k) => k.cue?.(action, p))
    this.later(p, () => bus.emit('device:action', action))
  }

  private onEnd(t: number): void {
    if (this.endTimer) clearTimeout(this.endTimer)
    const wait = this.clock.toPerf(t) - performance.now() + this.latencyMs + 60
    this.endTimer = setTimeout(() => this.finish(), Math.max(0, wait))
  }

  /** run `fn` when perfMs is actually heard */
  private later(perfMs: number, fn: () => void): void {
    this.dispatch.schedule(perfMs + this.latencyMs, fn)
  }

  // ------------------------------------------------------------ clocks

  /** refresh the clock mapping; a context that stopped running moves the timeline onto performance.now */
  private syncClock(): void {
    const shift = this.clock.refresh()
    if (shift) this.sched?.shiftTime(shift)
  }

  /** per-tick snapshot of settings that affect scheduling */
  private refreshFrame(): void {
    const st = useApp.getState()
    const scale = st.settings.velocityScale
    this.velScale = Number.isFinite(scale) ? clamp(scale, 0, 1.5) : 1
    const ctx = audio.ctx
    const midiLive = st.midi.status === 'ready' && !!st.midi.activeOutputId
    // align with what is heard: the browser output, else the device (midi sink delays by midiLatencyMs)
    if (ctx && st.settings.previewAudio && isPreviewAudible())
      this.latencyMs = ((ctx.outputLatency || 0) + (ctx.baseLatency || 0)) * 1000
    else if (midiLive) this.latencyMs = Math.max(0, st.settings.midiLatencyMs || 0)
    else this.latencyMs = 0
    if (!Number.isFinite(this.latencyMs) || this.latencyMs > 500) this.latencyMs = 0
  }

  // ------------------------------------------------------------ helpers

  private cueList(): PerformanceCue[] {
    const base = this.script?.cues ?? []
    return this.extraCues.length ? [...base, ...this.extraCues] : base
  }

  /** call a sink method, isolating failures (one broken sink must never stop the music) */
  private each(method: string, fn: (s: TransportSink) => void): void {
    for (const s of this.sinks) this.safe(`${s.id}.${method}`, () => fn(s))
  }

  private safe(label: string, fn: () => void): void {
    try {
      fn()
    } catch (err) {
      if (this.warned.has(label)) return
      this.warned.add(label)
      console.error(`[transport] ${label} failed`, err)
    }
  }
}

export const transport: Transport = new TransportImpl()
