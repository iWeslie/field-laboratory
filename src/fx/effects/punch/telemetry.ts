// reads live numbers out of a worklet without postMessage: the processor writes each meter as a constant
// mono signal on its own extra output; a tiny analyser per output hands the latest sample to the screen.
// (analysers with an unconnected output are still pulled by the graph.) also used by nitro.

export class Telemetry {
  private readonly an: AnalyserNode[] = []
  private readonly buf = new Float32Array(32)

  /** node outputs `first .. first+count-1` are mono telemetry channels */
  constructor(ctx: BaseAudioContext, node: AudioNode, first: number, count: number) {
    for (let i = 0; i < count; i++) {
      const a = ctx.createAnalyser()
      a.fftSize = 32
      a.smoothingTimeConstant = 0
      node.connect(a, first + i)
      this.an.push(a)
    }
  }

  /** latest value of channel i (0 when unavailable) */
  read(i: number): number {
    const a = this.an[i]
    if (!a) return 0
    a.getFloatTimeDomainData(this.buf)
    const v = this.buf[this.buf.length - 1]
    return Number.isFinite(v) ? v : 0
  }

  dispose(): void {
    for (const a of this.an) a.disconnect()
    this.an.length = 0
  }
}

/** schedule a 0..1 param change on an AudioParam the way FxInstance.set wants it */
export function rampParam(p: AudioParam | undefined, v: number, at: number, rampSec: number): void {
  if (!p || !Number.isFinite(v)) return
  v = Math.min(1, Math.max(0, v))
  const t = Number.isFinite(at) ? Math.max(at, 0) : 0
  p.cancelScheduledValues(t)
  if (rampSec > 0.001) p.setTargetAtTime(v, t, rampSec / 3)
  else p.setValueAtTime(v, t)
}
