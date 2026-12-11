// terminal dsp: one stereo AudioWorkletNode (terminal.worklet.js) between two gains. params ride k-rate
// AudioParams; the processor smooths per sample (~12 ms) and starts at its targets (no startup chirp).
import type { FxParams } from '../../../core/types'
import type { FxContext, FxInstance, FxProbe } from '../../types'

export const TERMINAL_PROCESSOR = 'fl-terminal-crush'
const NAMES = ['rate', 'bits', 'model', 'mix'] as const

const clamp01 = (v: number): number => (Number.isFinite(v) ? (v < 0 ? 0 : v > 1 ? 1 : v) : 0.5)

/** rate encoder → reduced sample rate in hz (100 hz … 20 khz, exponential) */
export const rateHz = (v: number): number => 100 * Math.pow(200, clamp01(v))
/** bits encoder → bit depth 2…16 (fractional) */
export const bitDepth = (v: number): number => 2 + 14 * clamp01(v)
/** model encoder → model index 1.0…5.0 */
export const modelIndex = (v: number): number => 1 + 4 * clamp01(v)

/** live numbers posted by the worklet ~40×/s */
export interface TerminalProbe extends FxProbe {
  /** current reduced rate (hz), bit depth, model index */
  rate: number
  bits: number
  model: number
  /** peak |held sample| since the previous post 0..1 */
  peak: number
  /** resonance ring energy of the model filter 0..1 */
  ring: number
  /** input / output envelope 0..1 */
  in: number
  out: number
  /** s&h ticks counter (mod 1e6) */
  ticks: number
  /** the 16 most recent held samples (oldest first), -1..1 */
  held: Float32Array
}

export function createTerminal(c: FxContext, params: FxParams): FxInstance {
  const { ctx } = c
  const p = params.map(clamp01) as FxParams
  const node = new AudioWorkletNode(ctx, TERMINAL_PROCESSOR, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    channelCount: 2,
    channelCountMode: 'explicit',
    channelInterpretation: 'speakers',
    processorOptions: { params: [...p], master: c.master },
    parameterData: { rate: p[0], bits: p[1], model: p[2], mix: p[3] },
  })
  const input = ctx.createGain()
  const output = ctx.createGain()
  input.connect(node)
  node.connect(output)

  let live: TerminalProbe | null = null
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    const d = e.data
    if (!(d instanceof Float32Array) || d.length < 24) return
    const o =
      live ??
      (live = { rate: 0, bits: 0, model: 0, peak: 0, ring: 0, in: 0, out: 0, ticks: 0, held: new Float32Array(16) })
    o.rate = d[0]
    o.bits = d[1]
    o.model = d[2]
    o.peak = d[3]
    o.ring = d[4]
    o.in = d[5]
    o.out = d[6]
    o.ticks = d[7]
    o.held.set(d.subarray(8, 24))
  }

  let disposed = false
  return {
    input,
    output,
    set(next: FxParams, at: number, rampSec = 0.03) {
      if (disposed) return
      const t = Math.max(at, ctx.currentTime)
      const tc = Math.max(0.002, rampSec / 3)
      NAMES.forEach((name, i) => {
        const ap = node.parameters.get(name)
        if (!ap) return
        ap.cancelScheduledValues(t)
        ap.setTargetAtTime(clamp01(next[i]), t, tc)
      })
    },
    probe: () => live,
    dispose() {
      if (disposed) return
      disposed = true
      node.port.onmessage = null
      try {
        node.port.postMessage('dispose') // processor returns false → collected
      } catch {
        // port already gone
      }
      input.disconnect()
      node.disconnect()
      output.disconnect()
    },
  }
}
