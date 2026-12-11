// punch dsp: one AudioWorkletNode (fl-punch-filter) — stereo in/out plus three telemetry outputs.
// the worklet does everything (n-stage zdf low-pass with feedback, wet/dry). see punch.worklet.js.
import type { FxParams } from '../../../core/types'
import type { FxContext, FxInstance, FxProbe } from '../../types'
import { rampParam, Telemetry } from './telemetry'

export const PUNCH_PROCESSOR = 'fl-punch-filter'
const NAMES = ['freq', 'punch', 'rounds', 'power'] as const

/** live numbers for the screen */
export interface PunchProbe extends FxProbe {
  /** output level (peak follower, 0..1) */
  out: number
  /** loop energy (k·|y|), > ~0.3 while ringing hard */
  fb: number
  /** 1 on an input transient, decays over ~150 ms */
  onset: number
}

export function createPunch(c: FxContext, params: FxParams): FxInstance {
  const { ctx } = c
  const node = new AudioWorkletNode(ctx, PUNCH_PROCESSOR, {
    numberOfInputs: 1,
    numberOfOutputs: 4,
    outputChannelCount: [2, 1, 1, 1],
    channelCount: 2,
    channelCountMode: 'explicit',
    channelInterpretation: 'speakers',
    parameterData: { freq: params[0], punch: params[1], rounds: params[2], power: params[3] },
  })
  const input = ctx.createGain()
  const output = ctx.createGain()
  input.connect(node)
  node.connect(output, 0)
  const tel = new Telemetry(ctx, node, 1, 3)
  const probe: PunchProbe = { out: 0, fb: 0, onset: 0 }
  let alive = true

  return {
    input,
    output,
    set(p, at, rampSec = 0.03) {
      if (!alive) return
      NAMES.forEach((n, i) => rampParam(node.parameters.get(n), p[i], at, rampSec))
    },
    probe() {
      if (!alive) return null
      probe.out = tel.read(0)
      probe.fb = tel.read(1)
      probe.onset = tel.read(2)
      return probe
    },
    dispose() {
      if (!alive) return
      alive = false
      node.port.postMessage('stop')
      input.disconnect()
      node.disconnect()
      output.disconnect()
      tel.dispose()
    },
  }
}
