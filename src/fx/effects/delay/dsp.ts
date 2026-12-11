// delay on the main thread: wraps the 'fl-delay-bbd' worklet (mono wet on a track, two lines on the master),
// schedules params and probes input onsets + wet level for the rings screen.
import type { FxParams } from '../../../core/types'
import type { FxContext, FxInstance, FxProbe } from '../../types'

export const DELAY_PROCESSOR = 'fl-delay-bbd'
const KEYS = ['range', 'speed', 'feedback', 'level'] as const

// mirrors of the worklet mappings (the ui never imports the worklet module)
export const RANGES_MS = [62.5, 125, 250, 500, 1000]
export const rangeIndex = (p: number): number =>
  Math.min(RANGES_MS.length - 1, Math.max(0, Math.floor(p * RANGES_MS.length)))
export const clockRate = (p: number): number => Math.pow(2, 3 * p) / 8
export const delayTime = (range: number, speed: number): number => RANGES_MS[rangeIndex(range)] / Math.pow(2, 3 * speed)
export const fbGain = (p: number): number => 0.93 * Math.pow(p, 0.9)

function rms(a: Float32Array): number {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * a[i]
  return Math.sqrt(s / a.length)
}

export function createDelay(c: FxContext, params: FxParams): FxInstance {
  const { ctx } = c
  const input = ctx.createGain()
  input.channelCount = 2
  input.channelCountMode = 'explicit'
  input.channelInterpretation = 'speakers'
  const node = new AudioWorkletNode(ctx, DELAY_PROCESSOR, {
    numberOfInputs: 1,
    numberOfOutputs: 2,
    outputChannelCount: [2, 1],
    channelCount: 2,
    channelCountMode: 'explicit',
    channelInterpretation: 'speakers',
    processorOptions: { params: [...params], stereo: c.master },
  })
  const output = ctx.createGain()
  input.connect(node)
  node.connect(output, 0)

  const anIn = ctx.createAnalyser()
  anIn.fftSize = 512
  input.connect(anIn)
  const anWet = ctx.createAnalyser()
  anWet.fftSize = 512
  node.connect(anWet, 1)
  const tdIn = new Float32Array(512)
  const tdWet = new Float32Array(512)

  let cur: FxParams = [params[0], params[1], params[2], params[3]]
  let rate = clockRate(cur[1])
  let lastT = ctx.currentTime
  let fast = 0
  let slow = 0
  let lastOnset = -1
  const probe: FxProbe = { in: 0, wet: 0, delayMs: delayTime(cur[0], cur[1]), onsets: 0, onsetLevel: 0, rate }
  let alive = true

  return {
    input,
    output,
    set(p: FxParams, at: number, rampSec = 0.03) {
      if (!alive) return
      cur = [p[0], p[1], p[2], p[3]]
      const tc = Math.max(0.004, rampSec / 3)
      KEYS.forEach((k, i) => {
        const ap = node.parameters.get(k)
        const v = Math.min(1, Math.max(0, p[i]))
        if (!ap) return
        // range is a stepped switch: jump, don't sweep through the steps in between
        if (k === 'range') ap.setValueAtTime(v, at)
        else ap.setTargetAtTime(v, at, tc)
      })
    },
    probe() {
      if (!alive) return null
      const now = ctx.currentTime
      const dt = Math.min(0.25, Math.max(0, now - lastT))
      lastT = now
      rate += (clockRate(cur[1]) - rate) * (1 - Math.exp(-dt / 0.02))
      anIn.getFloatTimeDomainData(tdIn)
      anWet.getFloatTimeDomainData(tdWet)
      const lv = rms(tdIn)
      // onset = fast envelope jumps over the slow one
      fast = lv
      slow += (lv - slow) * (1 - Math.exp(-dt / 0.25))
      if (fast > slow * 1.5 + 0.012 && now - lastOnset > 0.09) {
        lastOnset = now
        probe.onsets = (probe.onsets as number) + 1
        probe.onsetLevel = Math.min(1, fast * 3)
      }
      probe.in = lv
      probe.wet = rms(tdWet)
      probe.rate = rate
      probe.delayMs = RANGES_MS[rangeIndex(cur[0])] / (rate * 8)
      return probe
    },
    dispose() {
      if (!alive) return
      alive = false
      node.port.postMessage('dispose')
      input.disconnect()
      node.disconnect()
      output.disconnect()
      anIn.disconnect()
      anWet.disconnect()
    },
  }
}
