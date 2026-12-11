// spring dsp wrapper: one AudioWorkletNode (fl-spring-coil) + analysers on its telemetry outputs: the loop signal
// entering each coil (for the travelling wave on screen) and the wet drive into tanh (clip flash).
import type { FxParams } from '../../../core/types'
import type { FxContext, FxInstance, FxProbe } from '../../types'

export const SPRING_PROCESSOR = 'fl-spring-coil'
const NAMES = ['tone', 'turns', 'damping', 'mix'] as const
export const SPRING_BUCKETS = 64

export interface SpringProbe extends FxProbe {
  /** loop envelope along each coil: bucket j = signal that entered the coil j/64 of its delay ago (0..1) */
  wavL: Float32Array
  wavR: Float32Array
  /** peak of the wet driven into the tanh (≥ 1 = breaking up) */
  drive: number
  /** coil turns (8..32) and left-coil delay in ms (right is 1.07×) */
  turns: number
  delayMs: number
}

/** coil delay in ms and turn count for the turns knob (mirrors the worklet) */
export function springGeometry(turns01: number): { turns: number; delayMs: number } {
  const f = 8 + 24 * Math.min(1, Math.max(0, turns01))
  return { turns: Math.round(f), delayMs: 14 + 2 * f }
}

export function createSpring(c: FxContext, params: FxParams): FxInstance {
  const { ctx } = c
  const input = ctx.createGain()
  input.channelCount = 2
  input.channelCountMode = 'explicit'
  input.channelInterpretation = 'speakers'
  const node = new AudioWorkletNode(ctx, SPRING_PROCESSOR, {
    numberOfInputs: 1,
    numberOfOutputs: 4,
    outputChannelCount: [2, 1, 1, 1],
    channelCount: 2,
    channelCountMode: 'explicit',
    channelInterpretation: 'speakers',
    parameterData: { tone: params[0], turns: params[1], damping: params[2], mix: params[3] },
    processorOptions: { master: c.master },
  })
  const output = ctx.createGain()
  input.connect(node)
  node.connect(output, 0)

  // window long enough for the longest coil (83.5 ms)
  let size = 32
  while (size < 0.09 * ctx.sampleRate) size *= 2
  const taps = [1, 2, 3].map((out) => {
    const a = ctx.createAnalyser()
    a.fftSize = out === 3 ? 32 : size
    node.connect(a, out)
    return a
  })
  const buf = new Float32Array(size)
  const dbuf = new Float32Array(32)
  const cur: FxParams = [params[0], params[1], params[2], params[3]]
  const pr: SpringProbe = {
    wavL: new Float32Array(SPRING_BUCKETS),
    wavR: new Float32Array(SPRING_BUCKETS),
    drive: 0,
    turns: 18,
    delayMs: 50,
  }

  /** peak per bucket over the last `samples`, newest first */
  const envelope = (a: AnalyserNode, out: Float32Array, samples: number): void => {
    a.getFloatTimeDomainData(buf)
    const last = size - 1
    const per = Math.max(1, samples / SPRING_BUCKETS)
    for (let j = 0; j < SPRING_BUCKETS; j++) {
      const t0 = Math.floor(j * per)
      const t1 = Math.min(last, Math.floor((j + 1) * per))
      let pk = 0
      for (let t = t0; t <= t1; t++) {
        const v = buf[last - t]
        const av = v < 0 ? -v : v
        if (av > pk) pk = av
      }
      out[j] = Math.min(1, pk * 3)
    }
  }

  return {
    input,
    output,
    set(p, at, rampSec = 0.03) {
      const tc = Math.max(0.002, rampSec / 3)
      NAMES.forEach((name, i) => {
        const ap = node.parameters.get(name)
        if (!ap || !Number.isFinite(p[i])) return
        cur[i] = Math.min(1, Math.max(0, p[i]))
        ap.setTargetAtTime(cur[i], Math.max(at, ctx.currentTime), tc)
      })
    },
    probe() {
      const geo = springGeometry(cur[1])
      pr.turns = geo.turns
      pr.delayMs = geo.delayMs
      const ds = (geo.delayMs / 1000) * ctx.sampleRate
      envelope(taps[0], pr.wavL, ds)
      envelope(taps[1], pr.wavR, ds * 1.07)
      taps[2].getFloatTimeDomainData(dbuf)
      pr.drive = dbuf[31]
      return pr
    },
    dispose() {
      try {
        node.port.postMessage('stop')
      } catch {
        /* closed context */
      }
      input.disconnect()
      node.disconnect()
      taps.forEach((a) => a.disconnect())
      output.disconnect()
    },
  }
}
