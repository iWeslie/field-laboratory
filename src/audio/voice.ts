// voice framework: build a short-lived node graph for one note, envelope it with AudioParam automation,
// stop it sample-accurately and disconnect everything once it has ended. plus a pool with a voice limit
// (oldest voice stolen) and mono-per-track behaviour for basses.
import { type Kit, disconnect, hold, stopAt } from './dsp'

/** a voice's live parameter hook (B6): called with the sound's engine knobs + shifted layer when they move.
 *  `first` = at build time (set values outright), else ramp to them from t */
export type LiveHook = (p: readonly number[], alt: readonly number[], t: number, first: boolean) => void

export interface Env {
  /** seconds */
  a: number
  d: number
  /** 0..1 of peak */
  s: number
  r: number
  /** linear gain at the top of the attack */
  peak: number
}

/** a sounding (or scheduled) note */
export class Voice {
  readonly track: number
  readonly start: number
  readonly mono: boolean
  /** when it is silent and its nodes can go */
  end: number
  done = false
  private killedAt = Infinity
  private readonly ctx: BaseAudioContext
  private readonly amp: GainNode
  private readonly srcs: AudioScheduledSourceNode[]
  private readonly nodes: AudioNode[]
  private readonly undo: (() => void)[]

  /** natural release time (seconds) for release() */
  private readonly rel: number
  private readonly lives: LiveHook[]
  private readonly onRelease: ((t: number) => void)[]
  private readonly pitch: ConstantSourceNode | null

  constructor(b: VoiceBuilder, amp: GainNode, end: number, track: number, mono: boolean, rel = 0.1) {
    this.rel = Math.max(0.01, rel)
    this.ctx = b.ctx
    this.amp = amp
    this.srcs = b.srcs
    this.nodes = b.nodes
    this.undo = b.undo
    this.lives = b.lives
    this.onRelease = b.releases
    this.pitch = b.pitchNode
    this.start = b.when
    this.end = end
    this.track = track
    this.mono = mono
    for (const s of this.srcs) {
      const off = b.offsets.get(s)
      if (off !== undefined) (s as AudioBufferSourceNode).start(this.start, off)
      else s.start(this.start)
      s.stop(end)
    }
    const first = this.srcs[0]
    if (first) first.onended = () => this.cleanup()
  }

  /** the sound's knobs moved: the voice follows (B6 live engine params) */
  update(p: readonly number[], alt: readonly number[], t: number): void {
    if (this.done) return
    for (const f of this.lives) {
      try {
        f(p, alt, Math.max(t, this.ctx.currentTime), false)
      } catch {
        /* a hook must never break the voice */
      }
    }
  }

  /** move the voice's pitch to `cents` from its note (legato, portamento) */
  glideTo(cents: number, t: number, tc: number): void {
    if (this.done || !this.pitch || !Number.isFinite(cents)) return
    const p = this.pitch.offset
    hold(p, t)
    if (tc <= 0.001) p.setValueAtTime(cents, t)
    else p.setTargetAtTime(cents, t, tc)
  }

  /** fast release at t (voice stealing, mono retrigger, transport stop) */
  kill(t: number): void {
    if (this.done || this.killedAt <= t) return
    this.killedAt = t
    const g = this.amp.gain
    if (t <= this.start + 0.001) {
      // never heard: keep it silent and stop the moment it starts
      g.cancelScheduledValues(0)
      g.setValueAtTime(0, Math.max(this.ctx.currentTime, 0))
      for (const s of this.srcs) stopAt(s, this.start + 0.002)
      this.end = this.start + 0.002
      return
    }
    hold(g, t)
    g.setTargetAtTime(0, t, 0.008)
    const stop = t + 0.05
    for (const s of this.srcs) stopAt(s, stop)
    this.end = Math.min(this.end, stop)
  }

  /** key released at t (held cue notes): natural release instead of the fast kill */
  release(t: number): void {
    if (this.done || this.killedAt <= t) return
    if (t <= this.start + 0.001) {
      this.kill(t)
      return
    }
    this.killedAt = t
    for (const f of this.onRelease) f(t)
    const g = this.amp.gain
    hold(g, t)
    g.setTargetAtTime(0, t, this.rel / 4)
    const stop = t + this.rel * 1.4 + 0.02
    for (const s of this.srcs) stopAt(s, stop)
    this.end = Math.min(this.end, stop)
  }

  /** sounding at time t? */
  covers(t: number): boolean {
    return !this.done && this.start <= t + 0.0005 && this.end > t && this.killedAt > t
  }

  cleanup(): void {
    if (this.done) return
    this.done = true
    for (const u of this.undo) u()
    for (const s of this.srcs) s.onended = null
    disconnect(this.amp, ...this.nodes)
  }
}

/** collects the nodes of one voice so they can be started, stopped and released together */
export class VoiceBuilder {
  readonly ctx: BaseAudioContext
  readonly kit: Kit
  readonly when: number
  readonly srcs: AudioScheduledSourceNode[] = []
  readonly nodes: AudioNode[] = []
  readonly undo: (() => void)[] = []
  readonly lives: LiveHook[] = []
  readonly releases: ((t: number) => void)[] = []
  /** buffer sources that start part-way in (seconds into the buffer) */
  readonly offsets = new Map<AudioScheduledSourceNode, number>()
  /** cents added to every source's pitch (unison voices, set while building) */
  detune = 0
  /** a track's pitch-bend source (cents), connected to every source */
  bendSrc: AudioNode | null = null
  /** this voice's own pitch offset (cents): legato and portamento glide it */
  pitchNode: ConstantSourceNode | null = null

  constructor(kit: Kit, when: number) {
    this.kit = kit
    this.ctx = kit.ctx
    this.when = when
  }

  osc(type: OscillatorType | PeriodicWave, freq: number, detune = 0): OscillatorNode {
    const o = this.ctx.createOscillator()
    if (typeof type === 'string') o.type = type as OscillatorType
    else o.setPeriodicWave(type)
    o.frequency.value = Math.max(0.01, Math.min(22000, freq))
    o.detune.value = detune + this.detune
    this.undo.push(this.kit.bend(o.detune))
    this.srcs.push(o)
    this.nodes.push(o)
    this.pitched(o.detune)
    return o
  }

  /** a sample: an AudioBufferSource at `rate`, pitched like the oscillators */
  buffer(buf: AudioBuffer, rate: number): AudioBufferSourceNode {
    const n = this.ctx.createBufferSource()
    n.buffer = buf
    n.playbackRate.value = Math.max(0.01, Math.min(16, rate))
    n.detune.value = this.detune
    this.undo.push(this.kit.bend(n.detune))
    this.srcs.push(n)
    this.nodes.push(n)
    this.pitched(n.detune)
    return n
  }

  /** register a live hook and run it once now */
  live(p: readonly number[], alt: readonly number[], f: LiveHook): void {
    f(p, alt, this.when, true)
    this.lives.push(f)
  }

  /** route the voice pitch + the track bend into a detune param */
  private pitched(param: AudioParam): void {
    if (!this.pitchNode) {
      this.pitchNode = this.ctx.createConstantSource()
      this.pitchNode.offset.value = 0
      this.srcs.push(this.pitchNode)
      this.nodes.push(this.pitchNode)
    }
    this.pitchNode.connect(param)
    const b = this.bendSrc
    if (b) {
      b.connect(param)
      this.undo.push(() => {
        try {
          b.disconnect(param)
        } catch {
          /* already gone */
        }
      })
    }
  }

  noise(rate = 1): AudioBufferSourceNode {
    const n = this.ctx.createBufferSource()
    n.buffer = this.kit.noise()
    n.loop = true
    n.loopStart = 0
    n.loopEnd = n.buffer.duration
    n.playbackRate.value = rate
    n.detune.value = this.detune
    this.undo.push(this.kit.bend(n.detune))
    this.srcs.push(n)
    this.nodes.push(n)
    this.pitched(n.detune)
    return n
  }

  gain(v: number): GainNode {
    const g = this.ctx.createGain()
    g.gain.value = v
    this.nodes.push(g)
    return g
  }

  filter(type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = Math.max(10, Math.min(20000, freq))
    f.Q.value = q
    this.nodes.push(f)
    return f
  }

  shaper(curve: Float32Array<ArrayBuffer>): WaveShaperNode {
    const w = this.ctx.createWaveShaper()
    w.curve = curve
    this.nodes.push(w)
    return w
  }

  /** sustained voice: adsr on a fresh amp, released at `off`. returns the amp (connect it out). */
  adsr(env: Env, off: number): { amp: GainNode; end: number } {
    const amp = this.ctx.createGain()
    const g = amp.gain
    const w = this.when
    const a = Math.max(0.001, env.a)
    const held = Math.max(0.005, off - w)
    g.value = 0
    g.setValueAtTime(0, w)
    if (held <= a) {
      // note shorter than its attack: stop the rise where the key is released
      g.linearRampToValueAtTime(env.peak * Math.max(0.08, held / a), w + held)
    } else {
      g.linearRampToValueAtTime(env.peak, w + a)
      g.setTargetAtTime(env.peak * env.s, w + a, Math.max(0.004, env.d / 3))
    }
    const rel = Math.max(0.005, env.r)
    g.setTargetAtTime(0, w + held, rel / 4)
    return { amp, end: w + held + rel * 1.4 + 0.02 }
  }
}

/** active voices with a hard limit (oldest stolen) and mono retrigger per track */
export class VoicePool {
  private voices: Voice[] = []

  constructor(private readonly limit = 32) {}

  get size(): number {
    return this.voices.length
  }

  add(v: Voice, now: number): void {
    this.prune(now)
    if (v.mono) {
      for (const o of this.voices) if (o.mono && o.track === v.track && o.covers(v.start)) o.kill(v.start)
    }
    // voices already past their release don't count (their ended event may still be in flight)
    let live = 0
    for (const o of this.voices) if (o.end > now) live++
    for (let i = 0; live >= this.limit && i < this.voices.length; i++) {
      const o = this.voices[i]
      if (o.end <= now || o.end <= v.start - 0.004) continue
      o.kill(Math.max(now, v.start - 0.004))
      live--
    }
    this.voices.push(v)
  }

  /** quick release of everything at t (voices scheduled after t never sound) */
  killAll(t: number, track?: number): void {
    for (const v of this.voices) if (track === undefined || v.track === track) v.kill(t)
  }

  /** drop finished voices; force-clean any whose ended event never arrived */
  prune(now: number): void {
    if (!this.voices.length) return
    this.voices = this.voices.filter((v) => {
      if (v.done) return false
      if (v.end < now - 1) {
        v.cleanup()
        return false
      }
      return true
    })
  }
}
