// the device's audio input (parity B11, manual p.54): one bus per audio context that carries the selected input
// source — the microphone / line in (getUserMedia, asked for only inside a gesture that needs it), a simulated fm
// radio of our own (procedural stations + static between them), usb audio (nothing to receive in a browser: silent)
// or out-to-in (the master output, for resampling). gain (orange), stereo / mono (ochre), an input safety limiter
// (com → sys → system → input). the bus feeds: the live monitor through the current track (tap input), the
// sampler's recordings, the vocoder's modulator and the element lfo's external source.
// every station's program is synthesized here (chords, arpeggios, beats, a talk-like babble, a beacon) — no
// broadcast, no te content.

export type InputSourceId = 'line' | 'radio' | 'usb' | 'resample'
export const INPUT_SOURCES: readonly InputSourceId[] = ['line', 'radio', 'usb', 'resample']

/** the radio band (MHz) and its stations */
export const FM_MIN = 87.5
export const FM_MAX = 108
export const FM_STEP = 0.05
export interface Station {
  mhz: number
  name: string
  kind: 'pad' | 'talk' | 'arp' | 'beat' | 'bass' | 'beacon'
}
export const STATIONS: readonly Station[] = [
  { mhz: 88.3, name: 'FL 88', kind: 'pad' },
  { mhz: 91.7, name: 'TALK', kind: 'talk' },
  { mhz: 96.25, name: 'ARP FM', kind: 'arp' },
  { mhz: 99.1, name: 'BEAT', kind: 'beat' },
  { mhz: 103.4, name: 'LOW', kind: 'bass' },
  { mhz: 106.8, name: 'BEACON', kind: 'beacon' },
]
/** half a station's width (MHz): inside it the program fades in over the static */
const STATION_HALF = 0.18

const clamp = (v: number, lo: number, hi: number): number => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo)

/** the station nearest to `mhz` and how clearly it comes in (0 = static, 1 = locked) */
export function radioMix(mhz: number): { station: number; signal: number } {
  let best = 0
  let d = Infinity
  STATIONS.forEach((s, i) => {
    const x = Math.abs(s.mhz - mhz)
    if (x < d) {
      d = x
      best = i
    }
  })
  const signal = d >= STATION_HALF ? 0 : Math.pow(1 - d / STATION_HALF, 1.5)
  return { station: best, signal }
}

/** auto scan (tap ochre): the next station above `mhz` (wraps) */
export function nextStation(mhz: number): number {
  const up = STATIONS.find((s) => s.mhz > mhz + 0.01)
  return (up ?? STATIONS[0]).mhz
}

/** the input safety limiter's threshold and the gain range (orange) in dB */
export const GAIN_MIN_DB = -24
export const GAIN_MAX_DB = 24

// ---------------------------------------------------------------- the stations' programs (pure, node-testable)

function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12)
export const PROGRAM_SEC = 8

/** one station's looping program, mono, `PROGRAM_SEC` long */
export function stationProgram(kind: Station['kind'], sampleRate: number, seed = 1): Float32Array<ArrayBuffer> {
  const n = Math.round(PROGRAM_SEC * sampleRate)
  const out = new Float32Array(n)
  const rnd = rng(seed * 977 + kind.length * 31)
  const TAU = Math.PI * 2
  const bpm = 96 + Math.floor(rnd() * 24)
  const beat = 60 / bpm
  const add = (from: number, dur: number, f: (t: number) => number): void => {
    const a = Math.max(0, Math.floor(from * sampleRate))
    const b = Math.min(n, Math.floor((from + dur) * sampleRate))
    for (let i = a; i < b; i++) out[i] += f((i - a) / sampleRate)
  }
  switch (kind) {
    case 'pad': {
      const chords = [
        [57, 60, 64, 67],
        [53, 57, 60, 64],
        [55, 59, 62, 65],
        [52, 55, 59, 62],
      ]
      chords.forEach((c, k) => {
        const from = k * 2
        for (const m of c)
          add(
            from,
            2.2,
            (t) => 0.07 * Math.sin(TAU * mtof(m) * t) * Math.min(1, t / 0.4) * Math.min(1, (2.2 - t) / 0.3),
          )
      })
      break
    }
    case 'arp': {
      const notes = [69, 72, 76, 79, 81, 79, 76, 72]
      for (let s = 0; s * beat * 0.5 < PROGRAM_SEC; s++) {
        const m = notes[s % notes.length] + (Math.floor(s / 16) % 2 ? -5 : 0)
        add(s * beat * 0.5, beat * 0.5, (t) => 0.16 * Math.sign(Math.sin(TAU * mtof(m) * t)) * Math.exp(-t * 9))
      }
      break
    }
    case 'beat': {
      for (let b = 0; b * beat < PROGRAM_SEC; b++) {
        add(b * beat, 0.3, (t) => 0.5 * Math.sin(TAU * (50 + 120 * Math.exp(-t * 30)) * t) * Math.exp(-t * 9))
        add(b * beat + beat / 2, 0.06, (t) => 0.12 * (rnd() * 2 - 1) * Math.exp(-t * 60))
        if (b % 2) add(b * beat, 0.18, (t) => 0.22 * (rnd() * 2 - 1) * Math.exp(-t * 18))
      }
      break
    }
    case 'bass': {
      const line = [40, 40, 43, 45, 40, 47, 45, 43]
      for (let s = 0; s * beat * 0.5 < PROGRAM_SEC; s++) {
        const m = line[s % line.length]
        add(s * beat * 0.5, beat * 0.45, (t) => 0.3 * (2 * ((mtof(m) * t) % 1) - 1) * Math.exp(-t * 4))
      }
      break
    }
    case 'talk': {
      // babble: band-limited noise in syllables with a wandering pitch, a voice-like rhythm (no words)
      let lp = 0
      let t0 = 0
      while (t0 < PROGRAM_SEC) {
        const len = 0.08 + rnd() * 0.22
        const f0 = 110 + rnd() * 60
        const vow = 500 + rnd() * 1200
        add(t0, len, (t) => {
          const env = Math.sin((Math.PI * t) / len)
          const buzz = Math.sin(TAU * f0 * t) + 0.5 * Math.sin(TAU * vow * t) * Math.sin(TAU * f0 * t)
          lp += (rnd() * 2 - 1 - lp) * 0.2
          return 0.12 * env * (buzz * 0.7 + lp * 0.6)
        })
        t0 += len + (rnd() < 0.2 ? 0.25 + rnd() * 0.3 : 0.02)
      }
      break
    }
    case 'beacon': {
      for (let k = 0; k * 0.5 < PROGRAM_SEC; k++) {
        const on = k % 4 !== 3
        if (on) add(k * 0.5, 0.18, (t) => 0.18 * Math.sin(TAU * 1000 * t) * Math.min(1, t / 0.005, (0.18 - t) / 0.005))
      }
      break
    }
  }
  // seamless loop: a short fade at both ends
  const f = Math.round(0.01 * sampleRate)
  for (let i = 0; i < f; i++) {
    out[i] *= i / f
    out[n - 1 - i] *= i / f
  }
  return out
}

// ---------------------------------------------------------------- the bus

export interface InputSettings {
  source: InputSourceId
  mono: boolean
  mhz: number
  gainDb: number
  safety: boolean
}

export class InputBus {
  readonly ctx: AudioContext
  /** the input after gain (+ limiter) */
  readonly out: GainNode
  private readonly analyser: AnalyserNode
  private readonly buf: Float32Array<ArrayBuffer>
  private readonly gain: GainNode
  private readonly stereo: GainNode
  private readonly mono: GainNode
  private readonly safety: DynamicsCompressorNode
  private readonly safetyOn: GainNode
  private readonly safetyOff: GainNode
  private readonly lines: Record<InputSourceId, GainNode>
  private readonly radioProgram: GainNode
  private readonly radioStatic: GainNode
  private radioSrc: AudioBufferSourceNode | null = null
  private radioStation = -1
  private readonly programs = new Map<number, AudioBuffer>()
  private micStream: MediaStream | null = null
  private micNode: MediaStreamAudioSourceNode | null = null
  private micAsk: Promise<boolean> | null = null
  private resampleFrom: AudioNode | null = null
  private settings: InputSettings = { source: 'line', mono: false, mhz: 96.25, gainDb: 0, safety: true }
  private level = 0

  constructor(ctx: AudioContext) {
    this.ctx = ctx
    const g = (v = 1): GainNode => {
      const n = ctx.createGain()
      n.gain.value = v
      return n
    }
    const sum = g(1)
    this.lines = { line: g(0), radio: g(0), usb: g(0), resample: g(0) }
    for (const k of INPUT_SOURCES) this.lines[k].connect(sum)
    this.stereo = g(1)
    this.mono = g(0)
    this.mono.channelCount = 1
    this.mono.channelCountMode = 'explicit'
    this.mono.channelInterpretation = 'speakers'
    this.gain = g(1)
    sum.connect(this.stereo).connect(this.gain)
    sum.connect(this.mono).connect(this.gain)
    this.safety = ctx.createDynamicsCompressor()
    this.safety.threshold.value = -3
    this.safety.knee.value = 0
    this.safety.ratio.value = 20
    this.safety.attack.value = 0.002
    this.safety.release.value = 0.1
    this.safetyOn = g(1)
    this.safetyOff = g(0)
    this.out = g(1)
    this.gain.connect(this.safety).connect(this.safetyOn).connect(this.out)
    this.gain.connect(this.safetyOff).connect(this.out)
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 1024
    this.buf = new Float32Array(this.analyser.fftSize)
    this.out.connect(this.analyser)
    // the radio: a looping program over static
    this.radioProgram = g(0)
    this.radioStatic = g(0)
    this.radioProgram.connect(this.lines.radio)
    this.radioStatic.connect(this.lines.radio)
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = noise.getChannelData(0)
    const r = rng(7)
    let lp = 0
    for (let i = 0; i < d.length; i++) {
      lp += (r() * 2 - 1 - lp) * 0.35
      d[i] = lp * 0.5
    }
    const ns = ctx.createBufferSource()
    ns.buffer = noise
    ns.loop = true
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 300
    ns.connect(hp).connect(this.radioStatic)
    ns.start()
  }

  get source(): InputSourceId {
    return this.settings.source
  }

  /** apply the input screen's settings (sources switch with a short fade) */
  apply(s: Partial<InputSettings>): void {
    this.settings = { ...this.settings, ...s }
    const t = this.ctx.currentTime
    const st = this.settings
    for (const k of INPUT_SOURCES) this.lines[k].gain.setTargetAtTime(k === st.source ? 1 : 0, t, 0.015)
    this.stereo.gain.setTargetAtTime(st.mono ? 0 : 1, t, 0.01)
    this.mono.gain.setTargetAtTime(st.mono ? 1 : 0, t, 0.01)
    this.gain.gain.setTargetAtTime(Math.pow(10, clamp(st.gainDb, GAIN_MIN_DB, GAIN_MAX_DB) / 20), t, 0.02)
    this.safetyOn.gain.setTargetAtTime(st.safety ? 1 : 0, t, 0.01)
    this.safetyOff.gain.setTargetAtTime(st.safety ? 0 : 1, t, 0.01)
    if (st.source === 'radio') this.tune(st.mhz)
    else this.silenceRadio()
  }

  /** the master output as the out-to-in source (resampling). never monitored back into a track (feedback) */
  setResampleSource(node: AudioNode | null): void {
    if (this.resampleFrom === node) return
    if (this.resampleFrom) {
      try {
        this.resampleFrom.disconnect(this.lines.resample)
      } catch {
        /* gone */
      }
    }
    this.resampleFrom = node
    node?.connect(this.lines.resample)
  }

  /** ask for the microphone (call inside a user gesture). true when it runs */
  ensureMic(): Promise<boolean> {
    if (this.micNode) return Promise.resolve(true)
    if (this.micAsk) return this.micAsk
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return Promise.resolve(false)
    this.micAsk = navigator.mediaDevices
      .getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      .then((stream) => {
        if (this.ctx.state === 'closed') return false
        this.micStream = stream
        this.micNode = this.ctx.createMediaStreamSource(stream)
        this.micNode.connect(this.lines.line)
        return true
      })
      .catch(() => {
        this.micAsk = null
        return false
      })
    return this.micAsk
  }

  hasMic(): boolean {
    return !!this.micNode
  }

  /** stop the microphone (the browser's recording indicator goes away) */
  releaseMic(): void {
    try {
      this.micNode?.disconnect()
      for (const tr of this.micStream?.getTracks() ?? []) tr.stop()
    } catch {
      /* gone */
    }
    this.micNode = null
    this.micStream = null
    this.micAsk = null
  }

  /** 0..1 input level (rms in dB, fast up, slow down) */
  readLevel(): number {
    this.analyser.getFloatTimeDomainData(this.buf)
    let s = 0
    for (let i = 0; i < this.buf.length; i++) s += this.buf[i] * this.buf[i]
    const rms = Math.sqrt(s / this.buf.length)
    const v = clamp((20 * Math.log10(Math.max(1e-5, rms)) + 60) / 60, 0, 1)
    this.level = v > this.level ? this.level + (v - this.level) * 0.6 : this.level * 0.92 + v * 0.08
    return this.level
  }

  /** the latest input samples (the recording screen's waveform) */
  readWave(out: Float32Array): void {
    this.analyser.getFloatTimeDomainData(this.buf)
    for (let i = 0; i < out.length; i++) out[i] = this.buf[Math.floor((i / out.length) * this.buf.length)]
  }

  private program(i: number): AudioBuffer {
    let b = this.programs.get(i)
    if (!b) {
      const data = stationProgram(STATIONS[i].kind, this.ctx.sampleRate, i + 1)
      b = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate)
      b.copyToChannel(data, 0)
      this.programs.set(i, b)
    }
    return b
  }

  private tune(mhz: number): void {
    const { station, signal } = radioMix(mhz)
    const t = this.ctx.currentTime
    if (station !== this.radioStation) {
      this.radioSrc?.stop()
      this.radioSrc?.disconnect()
      const src = this.ctx.createBufferSource()
      src.buffer = this.program(station)
      src.loop = true
      src.connect(this.radioProgram)
      src.start()
      this.radioSrc = src
      this.radioStation = station
    }
    this.radioProgram.gain.setTargetAtTime(signal, t, 0.03)
    this.radioStatic.gain.setTargetAtTime(0.25 * (1 - signal) + 0.02, t, 0.03)
  }

  private silenceRadio(): void {
    const t = this.ctx.currentTime
    this.radioProgram.gain.setTargetAtTime(0, t, 0.03)
    this.radioStatic.gain.setTargetAtTime(0, t, 0.03)
  }
}

const buses = new WeakMap<AudioContext, InputBus>()

/** the input bus of ctx (made on first use) */
export function inputBus(ctx: AudioContext | null): InputBus | null {
  if (!ctx || ctx.state === 'closed') return null
  let b = buses.get(ctx)
  if (!b) {
    b = new InputBus(ctx)
    buses.set(ctx, b)
  }
  return b
}

let current: (() => InputBus | null) | null = null

/** the device layer says which bus is live (engines read it for the vocoder's modulator) */
export function setLiveInput(f: (() => InputBus | null) | null): void {
  current = f
}

export function liveInput(): InputBus | null {
  try {
    return current?.() ?? null
  } catch {
    return null
  }
}
