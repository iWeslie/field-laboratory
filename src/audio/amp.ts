// the amp engine (parity B17, manual p.12, fw 1.6.0 "new amp synth engine with tuner"): the device's input played
// through a little combo amp in the synth's place — compressor (ochre) → tone (gray) → overdrive (orange) → volume
// (blue) — then on through the track like any synth voice (its effect, fader, the master; ● records it). the keys
// don't play the amp; it sounds while the amp is the live sound. our own dsp: a dynamics compressor with make-up
// gain, a tilt eq, an asymmetric soft clipper with a fixed cabinet band, a volume stage.
// the pure parts (knob → settings, the clipper's curve) are node-testable (tests/amp.test.ts).

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5)
const db = (v: number): number => Math.pow(10, v / 20)

export interface AmpSettings {
  /** compressor: threshold (dB), ratio, make-up gain (dB) */
  threshold: number
  ratio: number
  makeupDb: number
  /** tone: a tilt around ~800 Hz, low shelf / high shelf gains (dB) */
  lowDb: number
  highDb: number
  /** overdrive: gain into the clipper (dB) and the level after it (dB, keeps the loudness roughly even) */
  driveDb: number
  postDb: number
  /** volume: output gain (linear, 1 at noon) */
  volume: number
}

/** the engine page's four knobs (blue volume · ochre compressor · gray tone · orange overdrive, 0..1) → the chain */
export function ampSettings(p: readonly number[]): AmpSettings {
  const vol = clamp01(p[0] ?? 0.5)
  const comp = clamp01(p[1] ?? 0.5)
  const tone = clamp01(p[2] ?? 0.5)
  const drive = clamp01(p[3] ?? 0.5)
  // compressor: off at 0 (threshold at 0 dB, 1:1), squashing at 1 (−40 dB, 12:1) with make-up for most of it
  const threshold = comp > 0 ? -40 * comp : 0
  const ratio = 1 + 11 * comp
  const makeupDb = comp > 0 ? -threshold * (1 - 1 / ratio) * 0.55 : 0
  // tone: dark ↔ bright, ±12 dB tilt
  const tilt = (tone - 0.5) * 2
  const lowDb = -tilt * 12
  const highDb = tilt * 12
  // overdrive: from a clean −14 dB into the clipper (it stays almost linear) to +34 dB of crunch / fuzz
  const driveDb = -14 + drive * 48
  // below 0 dB the level is given back (clean = unity); above, the clipper tops out near 0 dBFS, so the level is
  // pulled back as the drive grows and the knob is not a volume knob
  const postDb = driveDb < 0 ? -driveDb : -driveDb * 0.25
  // volume: squared taper up to noon (0 = silent, noon = unity), then linear to +6 dB
  const volume = vol < 0.5 ? (2 * vol) ** 2 : 1 + (vol - 0.5) * 2
  return { threshold, ratio, makeupDb, lowDb, highDb, driveDb, postDb, volume }
}

/** the clipper: tanh with a little asymmetry (even harmonics once it is driven, like a tube stage), within ±1 */
export function clip(x: number): number {
  const bias = 0.18
  const t = Math.tanh(bias)
  // one smooth curve (no kink at zero: small signals stay clean); the rails sit at −1 and ≈ +0.7
  return (Math.tanh(x + bias) - t) / (1 + t)
}

/** the clipper's curve for a WaveShaperNode (input −1..1 spans ±`range`) */
export function driveCurve(n = 2049, range = 4): Float32Array<ArrayBuffer> {
  const c = new Float32Array(n)
  for (let i = 0; i < n; i++) c[i] = clip(((i / (n - 1)) * 2 - 1) * range)
  return c
}

/** one sample through the overdrive stage (drive gain → clipper → post level): the test's model of the node chain */
export function overdriveSample(x: number, s: Pick<AmpSettings, 'driveDb' | 'postDb'>): number {
  return clip(x * db(s.driveDb)) * db(s.postDb)
}

/** the clipper's input range: the WaveShaper maps −1..1, so the drive gain is split around it */
const RANGE = 4

export class AmpChain {
  readonly ctx: BaseAudioContext
  readonly input: GainNode
  readonly output: GainNode
  private readonly comp: DynamicsCompressorNode
  private readonly makeup: GainNode
  private readonly low: BiquadFilterNode
  private readonly high: BiquadFilterNode
  private readonly pre: GainNode
  private readonly shaper: WaveShaperNode
  private readonly post: GainNode
  private readonly cabLo: BiquadFilterNode
  private readonly cabHi: BiquadFilterNode
  private readonly volume: GainNode

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx
    const g = (v = 1): GainNode => {
      const n = ctx.createGain()
      n.gain.value = v
      return n
    }
    const f = (type: BiquadFilterType, hz: number, q = 0.707): BiquadFilterNode => {
      const n = ctx.createBiquadFilter()
      n.type = type
      n.frequency.value = hz
      n.Q.value = q
      return n
    }
    this.input = g(1)
    this.comp = ctx.createDynamicsCompressor()
    this.comp.knee.value = 6
    this.comp.attack.value = 0.004
    this.comp.release.value = 0.16
    this.makeup = g(1)
    this.low = f('lowshelf', 350)
    this.high = f('highshelf', 1800)
    this.pre = g(1)
    this.shaper = ctx.createWaveShaper()
    this.shaper.curve = driveCurve(2049, RANGE)
    this.shaper.oversample = '4x'
    this.post = g(1)
    // a fixed cabinet band so the fuzz is an amp, not a fizz
    this.cabLo = f('highpass', 70)
    this.cabHi = f('lowpass', 6500, 0.8)
    this.volume = g(1)
    this.output = g(1)
    this.input
      .connect(this.comp)
      .connect(this.makeup)
      .connect(this.low)
      .connect(this.high)
      .connect(this.pre)
      .connect(this.shaper)
    this.shaper.connect(this.post).connect(this.cabLo).connect(this.cabHi).connect(this.volume).connect(this.output)
    this.set([0.5, 0.5, 0.5, 0.5], 0, true)
  }

  /** the knobs (blue · ochre · gray · orange); `now` jumps there, else a short glide */
  set(p: readonly number[], t: number, now = false): void {
    const s = ampSettings(p)
    const put = (param: AudioParam, v: number): void => {
      if (!Number.isFinite(v)) return
      if (now) param.value = v
      else param.setTargetAtTime(v, t, 0.03)
    }
    put(this.comp.threshold, s.threshold)
    put(this.comp.ratio, s.ratio)
    put(this.makeup.gain, db(s.makeupDb))
    put(this.low.gain, s.lowDb)
    put(this.high.gain, s.highDb)
    // the shaper's −1..1 covers ±RANGE of clipper input
    put(this.pre.gain, db(s.driveDb) / RANGE)
    put(this.post.gain, db(s.postDb))
    put(this.volume.gain, s.volume)
  }

  dispose(): void {
    for (const n of [
      this.input,
      this.comp,
      this.makeup,
      this.low,
      this.high,
      this.pre,
      this.shaper,
      this.post,
      this.cabLo,
      this.cabHi,
      this.volume,
      this.output,
    ]) {
      try {
        n.disconnect()
      } catch {
        /* gone */
      }
    }
  }
}
