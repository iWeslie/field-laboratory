// phone dsp: one stereo AudioWorkletNode (phone.worklet.js) between two gains. params ride k-rate AudioParams
// (sample-accurate scheduling for the show), the processor smooths them per sample (~15 ms).
import type { FxParams } from '../../../core/types'
import type { FxContext, FxInstance, FxProbe } from '../../types'

export const PHONE_PROCESSOR = 'fl-phone-grain'
const NAMES = ['tone', 'gsm', 'baud', 'telemetry'] as const

const clamp01 = (v: number): number => (Number.isFinite(v) ? (v < 0 ? 0 : v > 1 ? 1 : v) : 0.5)

/** tone encoder → semitones: unison at 1/3 (≈11 o'clock), +12 at 2/3 (≈1 o'clock), −12…+24 overall */
export const toneSemis = (v: number): number => -12 + 36 * clamp01(v)
/** gsm encoder → grain length in seconds (4 → 120 ms, exponential) */
export const gsmSeconds = (v: number): number => 0.004 * Math.pow(30, clamp01(v))

/** live numbers posted by the worklet ~40×/s */
export interface PhoneProbe extends FxProbe {
  /** current grain pitch in semitones (incl. the last glitch hop) */
  semis: number
  /** shared grain clock 0..1 */
  grain: number
  /** grain onsets so far (both voices) */
  grains: number
  /** glitch events so far (packet repeats + pitch hops) */
  glitches: number
  /** 1 while a packet repeat (stutter) runs */
  repeat: number
  /** last s&h pitch hop in semitones */
  hop: number
  /** baud data-rate hold length in samples (1 = off) */
  hold: number
  /** grain length in seconds */
  grainSec: number
  /** input / output envelope 0..1 */
  in: number
  out: number
}

export function createPhone(c: FxContext, params: FxParams): FxInstance {
  const { ctx } = c
  const p = params.map(clamp01) as FxParams
  const node = new AudioWorkletNode(ctx, PHONE_PROCESSOR, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    channelCount: 2,
    channelCountMode: 'explicit',
    channelInterpretation: 'speakers',
    processorOptions: { params: [...p], master: c.master },
    parameterData: { tone: p[0], gsm: p[1], baud: p[2], telemetry: p[3] },
  })
  const input = ctx.createGain()
  const output = ctx.createGain()
  input.connect(node)
  node.connect(output)

  let live: PhoneProbe | null = null
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    const d = e.data
    if (!(d instanceof Float32Array) || d.length < 10) return
    const o =
      live ??
      (live = { semis: 0, grain: 0, grains: 0, glitches: 0, repeat: 0, hop: 0, hold: 1, grainSec: 0.03, in: 0, out: 0 })
    o.semis = d[0]
    o.grain = d[1]
    o.grains = d[2]
    o.glitches = d[3]
    o.repeat = d[4]
    o.hop = d[5]
    o.hold = d[6]
    o.grainSec = d[7]
    o.in = d[8]
    o.out = d[9]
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
