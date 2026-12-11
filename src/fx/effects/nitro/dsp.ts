// nitro dsp: one AudioWorkletNode (fl-nitro-filter) — stereo in/out plus four telemetry outputs
// (envelope, hp cutoff, lp cutoff, output level). everything happens in nitro.worklet.js.
import type { FxParams } from '../../../core/types'
import type { FxContext, FxInstance, FxProbe } from '../../types'
import { rampParam, Telemetry } from '../punch/telemetry'

export const NITRO_PROCESSOR = 'fl-nitro-filter'
const NAMES = ['lows', 'follow', 'q', 'highs'] as const

const c01 = (v: number): number => Math.min(1, Math.max(0, v))

/** base cutoff curves (keep in sync with hpBase/lpBase in nitro.worklet.js): the research curves
 *  16 hz…5 khz and 40 hz…18 khz, opened a little further at the extremes so min lows / max highs are near-flat */
export function nitroHpHz(v: number): number {
  const p = c01(v)
  const f = 16 * Math.pow(5000 / 16, p)
  return p >= 0.15 ? f : f * Math.pow(2, -1.4 * ((0.15 - p) / 0.15) ** 2)
}
export function nitroLpHz(v: number): number {
  const p = c01(v)
  const f = 40 * Math.pow(18000 / 40, p)
  return p <= 0.85 ? f : f * Math.pow(2, 0.83 * ((p - 0.85) / 0.15) ** 2)
}
/** cutoff limits the follower can reach (hp at 0.45·sr, lp at 0.9·sr — the ladders run 2× oversampled) */
export const NITRO_HP_TOP = 0.45 * 48000
export const NITRO_LP_TOP = 0.9 * 48000

/** live numbers for the screen */
export interface NitroProbe extends FxProbe {
  /** envelope follower, 0..1 (−48..0 dbfs) */
  env: number
  /** current high-pass (lows) cutoff incl. follow, hz */
  hp: number
  /** current low-pass (highs) cutoff incl. follow, hz */
  lp: number
  /** output level (peak follower) */
  out: number
  /** output spectrum for the road: five bands per channel (L0…L4, R0…R4, low → high), 0..1 over −90…−30 db */
  bands: Float32Array
}

/** road band edges, hz: five bands per channel */
export const NITRO_BAND_EDGES = [30, 150, 500, 1500, 4500, 16000]

export function createNitro(c: FxContext, params: FxParams): FxInstance {
  const { ctx } = c
  const node = new AudioWorkletNode(ctx, NITRO_PROCESSOR, {
    numberOfInputs: 1,
    numberOfOutputs: 5,
    outputChannelCount: [2, 1, 1, 1, 1],
    channelCount: 2,
    channelCountMode: 'explicit',
    channelInterpretation: 'speakers',
    parameterData: { lows: params[0], follow: params[1], q: params[2], highs: params[3] },
  })
  const input = ctx.createGain()
  const output = ctx.createGain()
  input.connect(node)
  node.connect(output, 0)
  const tel = new Telemetry(ctx, node, 1, 4)
  // the road's spectrum: a tap on the output (listening only — the sound path is untouched)
  const split = ctx.createChannelSplitter(2)
  output.connect(split)
  const an = [ctx.createAnalyser(), ctx.createAnalyser()]
  an.forEach((a, i) => {
    a.fftSize = 1024
    a.smoothingTimeConstant = 0.2
    split.connect(a, i)
  })
  const fbuf = new Float32Array(512)
  const binHz = ctx.sampleRate / 1024
  const bins = NITRO_BAND_EDGES.map((f) => Math.max(1, Math.min(511, Math.round(f / binHz))))
  const probe: NitroProbe = {
    env: 0,
    hp: nitroHpHz(params[0]),
    lp: nitroLpHz(params[3]),
    out: 0,
    bands: new Float32Array(10),
  }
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
      probe.env = tel.read(0)
      probe.hp = tel.read(1) || probe.hp
      probe.lp = tel.read(2) || probe.lp
      probe.out = tel.read(3)
      for (let c = 0; c < 2; c++) {
        an[c].getFloatFrequencyData(fbuf)
        for (let b = 0; b < 5; b++) {
          let p = 0
          const lo = bins[b]
          const hi = Math.max(lo + 1, bins[b + 1])
          for (let i = lo; i < hi; i++) p += Math.pow(10, fbuf[i] / 10)
          const db = 10 * Math.log10(p / (hi - lo) + 1e-12)
          probe.bands[c * 5 + b] = c01((db + 90) / 60)
        }
      }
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
      split.disconnect()
      an.forEach((a) => a.disconnect())
    },
  }
}
