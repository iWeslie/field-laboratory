// cwo on the main thread: wraps the 'fl-cwo-shift' worklet, schedules params, probes for the screen.
import type { FxParams } from '../../../core/types'
import type { FxContext, FxInstance, FxProbe } from '../../types'

export const CWO_PROCESSOR = 'fl-cwo-shift'
const KEYS = ['freq', 'delay', 'feedback', 'sideband'] as const
/** ticks in the ground strip (spectrum of the output) */
export const CWO_BANDS = 44

// mirrors of the worklet mappings (kept here so the ui never imports the worklet module)
export const freqHz = (p: number): number => Math.pow(5001, p) - 1
export const delayMs = (p: number): number => 0.02 * Math.pow(50000, p)

function rms(a: Float32Array): number {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * a[i]
  return Math.sqrt(s / a.length)
}

export function createCwo(c: FxContext, params: FxParams): FxInstance {
  const { ctx } = c
  const input = ctx.createGain()
  input.channelCount = 2
  input.channelCountMode = 'explicit'
  input.channelInterpretation = 'speakers'
  const node = new AudioWorkletNode(ctx, CWO_PROCESSOR, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    channelCount: 2,
    channelCountMode: 'explicit',
    channelInterpretation: 'speakers',
    processorOptions: { params: [...params] },
  })
  const output = ctx.createGain()
  input.connect(node)
  node.connect(output)

  // probes: spectrum + rms of the output, rms of the input
  const anOut = ctx.createAnalyser()
  anOut.fftSize = 1024
  anOut.smoothingTimeConstant = 0.55
  anOut.minDecibels = -84
  anOut.maxDecibels = -18
  output.connect(anOut)
  const anIn = ctx.createAnalyser()
  anIn.fftSize = 256
  input.connect(anIn)
  const spec = new Uint8Array(anOut.frequencyBinCount)
  const tdOut = new Float32Array(256)
  const tdIn = new Float32Array(256)
  const bands = new Float32Array(CWO_BANDS)
  // log band edges 70 hz … 15 khz → fft bins
  const binHz = ctx.sampleRate / anOut.fftSize
  const edges = new Int32Array(CWO_BANDS + 1)
  for (let i = 0; i <= CWO_BANDS; i++)
    edges[i] = Math.max(1, Math.round((70 * Math.pow(15000 / 70, i / CWO_BANDS)) / binHz))

  let cur: FxParams = [params[0], params[1], params[2], params[3]]
  // smoothed mirrors for the screen (the worklet glides the delay over ~50 ms)
  let dMs = delayMs(cur[1])
  let fHz = freqHz(cur[0])
  let lastT = ctx.currentTime
  const probe: FxProbe = { in: 0, out: 0, bands, shift: fHz, delayMs: dMs }
  let alive = true

  return {
    input,
    output,
    set(p: FxParams, at: number, rampSec = 0.03) {
      if (!alive) return
      cur = [p[0], p[1], p[2], p[3]]
      const tc = Math.max(0.004, rampSec / 3)
      KEYS.forEach((k, i) => node.parameters.get(k)?.setTargetAtTime(Math.min(1, Math.max(0, p[i])), at, tc))
    },
    probe() {
      if (!alive) return null
      const now = ctx.currentTime
      const dt = Math.min(0.25, Math.max(0, now - lastT))
      lastT = now
      const k = 1 - Math.exp(-dt / 0.06)
      dMs += (delayMs(cur[1]) - dMs) * k
      fHz += (freqHz(cur[0]) - fHz) * (1 - Math.exp(-dt / 0.02))
      anOut.getFloatTimeDomainData(tdOut)
      anIn.getFloatTimeDomainData(tdIn)
      anOut.getByteFrequencyData(spec)
      for (let b = 0; b < CWO_BANDS; b++) {
        let m = 0
        const hi = Math.max(edges[b] + 1, edges[b + 1])
        for (let j = edges[b]; j < hi && j < spec.length; j++) if (spec[j] > m) m = spec[j]
        bands[b] = m / 255
      }
      probe.in = rms(tdIn)
      probe.out = rms(tdOut)
      probe.shift = fHz
      probe.delayMs = dMs
      return probe
    },
    dispose() {
      if (!alive) return
      alive = false
      node.port.postMessage('dispose')
      input.disconnect()
      node.disconnect()
      output.disconnect()
      anOut.disconnect()
      anIn.disconnect()
    },
  }
}
