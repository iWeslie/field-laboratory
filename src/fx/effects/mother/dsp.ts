// mother dsp wrapper: one AudioWorkletNode (fl-mother-fdn) + tiny analysers on its telemetry outputs
// (gated wet l, wet r, gate gain) for the screen.
import type { FxParams } from '../../../core/types'
import type { FxContext, FxInstance, FxProbe } from '../../types'

export const MOTHER_PROCESSOR = 'fl-mother-fdn'
const NAMES = ['distance', 'gate', 'color', 'mix'] as const

/** what probe() returns (all plain numbers) */
export interface MotherProbe extends FxProbe {
  /** smoothed wet level per side, 0..1 */
  wetL: number
  wetR: number
  /** 0 = gate shut (tail cut), 1 = open */
  gate: number
  /** decay time the room is set to, seconds */
  t60: number
  /** predelay, ms */
  predelay: number
}

export function createMother(c: FxContext, params: FxParams): FxInstance {
  const { ctx } = c
  const input = ctx.createGain()
  input.channelCount = 2
  input.channelCountMode = 'explicit'
  input.channelInterpretation = 'speakers'
  const node = new AudioWorkletNode(ctx, MOTHER_PROCESSOR, {
    numberOfInputs: 1,
    numberOfOutputs: 4,
    outputChannelCount: [2, 1, 1, 1],
    channelCount: 2,
    channelCountMode: 'explicit',
    channelInterpretation: 'speakers',
    parameterData: { distance: params[0], gate: params[1], color: params[2], mix: params[3] },
    processorOptions: { master: c.master },
  })
  const output = ctx.createGain()
  input.connect(node)
  node.connect(output, 0)

  // telemetry taps: wet l / wet r (rms over ~10 ms), gate gain (last sample)
  const taps = [1, 2, 3].map((out) => {
    const a = ctx.createAnalyser()
    a.fftSize = out === 3 ? 32 : 512
    node.connect(a, out)
    return a
  })
  const buf = new Float32Array(512)
  const gbuf = new Float32Array(32)
  const cur: FxParams = [params[0], params[1], params[2], params[3]]
  const pr: MotherProbe = { wetL: 0, wetR: 0, gate: 1, t60: 1, predelay: 2 }
  let last = 0

  const rms = (a: AnalyserNode): number => {
    a.getFloatTimeDomainData(buf)
    let s = 0
    for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]
    return Math.sqrt(s / buf.length)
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
      const now = ctx.currentTime
      const dt = Math.min(0.1, Math.max(0, now - last))
      last = now
      // fast attack, ~300 ms fall so the screen breathes with the tail
      const fall = Math.exp(-dt / 0.3)
      const l = Math.min(1, rms(taps[0]) * 3.5)
      const r = Math.min(1, rms(taps[1]) * 3.5)
      pr.wetL = l > pr.wetL ? l : pr.wetL * fall + l * (1 - fall)
      pr.wetR = r > pr.wetR ? r : pr.wetR * fall + r * (1 - fall)
      taps[2].getFloatTimeDomainData(gbuf)
      pr.gate = gbuf[31]
      const d = cur[0]
      pr.t60 = 0.3 * Math.pow(33, d)
      pr.predelay = 2 + 80 * d * d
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
