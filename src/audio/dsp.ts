// small web-audio helpers shared by the preview synth: param moves, cached curves / waves / noise,
// and the per-context "kit" every voice is built from.

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : Number.isFinite(v) ? v : 0)

export const mtof = (pitch: number) => 440 * Math.pow(2, (Math.max(0, Math.min(127, pitch)) - 69) / 12)

/** perceptual velocity -> amplitude, 1..127 -> ~0.2..1 */
export const velAmp = (velocity: number) => 0.2 + 0.8 * Math.pow(clamp01(velocity / 127), 1.6)

/** freeze a param at time t (drops later automation) so a new move can start from its real value */
export function hold(param: AudioParam, t: number): void {
  const p = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam }
  try {
    if (typeof p.cancelAndHoldAtTime === 'function') {
      p.cancelAndHoldAtTime(t)
      return
    }
  } catch {
    /* fall through */
  }
  param.cancelScheduledValues(t)
  param.setValueAtTime(param.value, t)
}

/** smooth exponential approach to `value` starting at t (time constant tc seconds) */
export function glide(param: AudioParam, value: number, t: number, tc = 0.02): void {
  if (!Number.isFinite(value)) return
  hold(param, t)
  param.setTargetAtTime(value, t, Math.max(0.001, tc))
}

/** linear sweep to `value` over `dur` seconds starting at t */
export function sweep(param: AudioParam, value: number, t: number, dur: number): void {
  if (!Number.isFinite(value)) return
  hold(param, t)
  if (dur <= 0.005) param.setTargetAtTime(value, t, 0.005)
  else param.linearRampToValueAtTime(value, t + dur)
}

/** move a param now-ish: smooth glide, or a timed sweep (exponential for frequencies) */
export function move(param: AudioParam, value: number, t: number, dur = 0, exp = false): void {
  if (!Number.isFinite(value)) return
  hold(param, t)
  if (dur > 0.012) {
    if (exp) param.exponentialRampToValueAtTime(Math.max(1e-4, value), t + dur)
    else param.linearRampToValueAtTime(value, t + dur)
  } else {
    param.setTargetAtTime(value, t, 0.012)
  }
}

/** stop a source, ignoring "already stopped" errors from older engines */
export function stopAt(src: AudioScheduledSourceNode, t: number): void {
  try {
    src.stop(t)
  } catch {
    /* already stopped */
  }
}

export function disconnect(...nodes: (AudioNode | null | undefined)[]): void {
  for (const n of nodes) {
    try {
      n?.disconnect()
    } catch {
      /* not connected */
    }
  }
}

// ---------------------------------------------------------------- kit

/** per-context shared resources. `tape` is a ConstantSource (cents) every oscillator's detune listens to,
 *  so tape speed tricks bend everything that is sounding at once. */
export class Kit {
  readonly ctx: BaseAudioContext
  readonly tape: ConstantSourceNode
  private noiseBuf: AudioBuffer | null = null
  private waves = new Map<string, PeriodicWave>()
  private curves = new Map<string, Float32Array<ArrayBuffer>>()

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx
    this.tape = ctx.createConstantSource()
    this.tape.offset.value = 0
    this.tape.start()
  }

  /** 2 s of white noise, shared by every noise voice (started at random offsets) */
  noise(): AudioBuffer {
    if (this.noiseBuf) return this.noiseBuf
    const len = Math.floor(this.ctx.sampleRate * 2)
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    this.noiseBuf = buf
    return buf
  }

  /** cached periodic wave from a harmonic amplitude function (n = 1..count) */
  wave(key: string, amp: (n: number) => number, count = 48): PeriodicWave {
    const hit = this.waves.get(key)
    if (hit) return hit
    const real = new Float32Array(count + 1)
    const imag = new Float32Array(count + 1)
    for (let n = 1; n <= count; n++) imag[n] = amp(n)
    const w = this.ctx.createPeriodicWave(real, imag)
    this.waves.set(key, w)
    return w
  }

  /** pulse wave with duty 0.05..0.5 (quantized so the cache stays small) */
  pulse(duty: number): PeriodicWave {
    const d = Math.round(Math.max(0.05, Math.min(0.5, duty)) * 40) / 40
    return this.wave(`pulse:${d}`, (n) => ((2 / (n * Math.PI)) * Math.sin(n * Math.PI * d)) as number, 64)
  }

  /** soft saturation curve, drive 1..20 */
  saturation(drive: number): Float32Array<ArrayBuffer> {
    const k = Math.round(Math.max(1, Math.min(20, drive)) * 4) / 4
    return this.curve(`sat:${k}`, (x) => Math.tanh(x * k) / Math.tanh(k))
  }

  /** staircase curve: amplitude quantized to `bits` bits (bitcrush without a worklet) */
  crush(bits: number): Float32Array<ArrayBuffer> {
    const b = Math.max(1, Math.min(12, Math.round(bits)))
    const steps = Math.pow(2, b) / 2
    return this.curve(`crush:${b}`, (x) => Math.round(x * steps) / steps)
  }

  private curve(key: string, fn: (x: number) => number, size = 2048): Float32Array<ArrayBuffer> {
    const hit = this.curves.get(key)
    if (hit) return hit
    const c = new Float32Array(size)
    for (let i = 0; i < size; i++) c[i] = fn((i / (size - 1)) * 2 - 1)
    this.curves.set(key, c)
    return c
  }

  /** B16: true while a live note (keys, sequencer, audition) is built: the tape's speed doesn't bend it */
  untaped = false

  /** route the tape-speed detune into a source's detune param. returns the undo. */
  bend(param: AudioParam): () => void {
    if (this.untaped) return () => {}
    this.tape.connect(param)
    return () => {
      try {
        this.tape.disconnect(param)
      } catch {
        /* already gone */
      }
    }
  }
}
