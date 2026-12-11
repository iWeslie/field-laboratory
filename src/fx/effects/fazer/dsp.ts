// fazer dsp: one AudioWorkletNode ('fl-fazer-phaser') between two gain nodes. the worklet posts a small
// probe (~45/s); probe() extrapolates the lfo phase between messages so the screen moves smoothly.
import type { FxParams } from '../../../core/types'
import type { FxContext, FxInstance, FxProbe } from '../../types'

export const FAZER_PROCESSOR = 'fl-fazer-phaser'
const NAMES = ['freq', 'fb', 'speed', 'depth'] as const

/** centre frequency in hz for the blue encoder (80 hz … 4.8 khz) */
export const fazerFreqHz = (v: number): number => 80 * Math.pow(60, v)
/** lfo rate in hz for the gray encoder (0.02 … 10 hz) */
export const fazerRateHz = (v: number): number => 0.02 * Math.pow(500, v)
/** sweep half-width in octaves for the orange encoder */
export const fazerDepthOct = (v: number): number => 4 * v

export function createFazer(c: FxContext, params: FxParams): FxInstance {
  const { ctx } = c
  const input = ctx.createGain()
  const output = ctx.createGain()
  const node = new AudioWorkletNode(ctx, FAZER_PROCESSOR, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    channelCount: 2,
    channelCountMode: 'explicit',
    channelInterpretation: 'speakers',
    // the field narrows a track's stereo image; on the master bus keep the mix wide
    processorOptions: { width: c.master ? 1 : 0.25 },
    parameterData: { freq: params[0], fb: params[1], speed: params[2], depth: params[3] },
  })
  input.connect(node)
  node.connect(output)

  // latest probe from the worklet + when it arrived (performance.now ms)
  const last = { phase: 0, rate: 0, fcL: 0, fcR: 0, env: 0, outEnv: 0, fb: 0, at: 0 }
  let have = false
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    const m = e.data
    if (!(m instanceof Float32Array) || m.length < 8) return
    last.phase = m[1]
    last.rate = m[2]
    last.fcL = m[3]
    last.fcR = m[4]
    last.env = m[5]
    last.outEnv = m[6]
    last.fb = m[7]
    last.at = performance.now()
    have = true
  }
  const probe: FxProbe = { phase: 0, rate: 0, fcL: 0, fcR: 0, env: 0, outEnv: 0, fb: 0 }

  let disposed = false
  return {
    input,
    output,
    set(p: FxParams, at: number, rampSec = 0.03) {
      if (disposed) return
      const t = Math.max(at, ctx.currentTime)
      NAMES.forEach((name, i) => {
        const ap = node.parameters.get(name)
        if (!ap) return
        const v = Math.min(1, Math.max(0, p[i]))
        ap.cancelScheduledValues(t)
        if (rampSec <= 0.001) ap.setValueAtTime(v, t)
        else ap.setTargetAtTime(v, t, rampSec / 3)
      })
    },
    probe() {
      if (!have || disposed) return null
      // extrapolate the lfo (bounded so a stalled context doesn't spin the screen)
      const dt = Math.min(0.25, (performance.now() - last.at) / 1000)
      const ph = last.phase + last.rate * dt
      probe.phase = ph - Math.floor(ph)
      probe.rate = last.rate
      probe.fcL = last.fcL
      probe.fcR = last.fcR
      probe.env = last.env
      probe.outEnv = last.outEnv
      probe.fb = last.fb
      return probe
    },
    dispose() {
      if (disposed) return
      disposed = true
      try {
        node.port.postMessage('stop')
      } catch {
        /* closed */
      }
      node.port.onmessage = null
      node.port.close()
      input.disconnect()
      node.disconnect()
      output.disconnect()
    },
  }
}
