// grid dsp: one AudioWorkletNode ('fl-grid-raster') between two gains. the worklet posts its raster scan
// (row, phase within the row, loop length, envelopes) ~45×/s; probe() extrapolates the scan between posts.
import type { FxParams } from '../../../core/types'
import type { FxContext, FxInstance, FxProbe } from '../../types'

export const GRID_PROCESSOR = 'fl-grid-raster'
const NAMES = ['x', 'y', 'z', 'mix'] as const

/** row length in ms for the blue (x size) encoder: 1 … 181 ms */
export const gridRowMs = (x: number): number => Math.pow(2, 7.5 * x)
/** rows for the ochre (y size) encoder: 1 … 16 */
export const gridRows = (y: number): number => 1 + Math.round(15 * Math.min(1, Math.max(0, y)))
/** whole loop length in ms (capped at 2.5 s like the worklet) */
export const gridLoopMs = (x: number, y: number): number => Math.min(2500, gridRows(y) * gridRowMs(x))
/** loop gain for the gray (z feedback) encoder; > 1 self-oscillates */
export const gridGain = (z: number): number => 1.08 * Math.pow(Math.min(1, Math.max(0, z)), 0.7)

export function createGrid(c: FxContext, params: FxParams): FxInstance {
  const { ctx } = c
  const input = ctx.createGain()
  const output = ctx.createGain()
  const node = new AudioWorkletNode(ctx, GRID_PROCESSOR, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    channelCount: 2,
    channelCountMode: 'explicit',
    channelInterpretation: 'speakers',
    parameterData: { x: params[0], y: params[1], z: params[2], mix: params[3] },
  })
  input.connect(node)
  node.connect(output)

  const last = { seg: 0, row: 0, rows: 1, rowSec: 0.01, inEnv: 0, wetEnv: 0, gain: 0, loopSec: 0.1, at: 0 }
  let have = false
  node.port.onmessage = (e: MessageEvent<Float32Array>) => {
    const m = e.data
    if (!(m instanceof Float32Array) || m.length < 9) return
    last.seg = m[1]
    last.row = m[2]
    last.rows = Math.max(1, m[3])
    last.rowSec = Math.max(1e-4, m[4])
    last.inEnv = m[5]
    last.wetEnv = m[6]
    last.gain = m[7]
    last.loopSec = Math.max(1e-4, m[8])
    last.at = performance.now()
    have = true
  }
  // head: 0..1 position of the read scan through the whole loop (row + phase) / rows
  const probe: FxProbe = { head: 0, row: 0, rows: 1, rowSec: 0.01, loopSec: 0.1, inEnv: 0, wetEnv: 0, gain: 0 }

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
        // y size cuts instantly (the worklet crossfades 3 ms); x is smoothed 120 ms inside the worklet
        if (name === 'y' || rampSec <= 0.001) ap.setValueAtTime(v, t)
        else ap.setTargetAtTime(v, t, rampSec / 3)
      })
    },
    probe() {
      if (!have || disposed) return null
      const dt = Math.min(0.25, (performance.now() - last.at) / 1000)
      const pos = last.row + last.seg + dt / last.rowSec
      const wrapped = pos - Math.floor(pos / last.rows) * last.rows
      probe.head = wrapped / last.rows
      probe.row = Math.floor(wrapped)
      probe.rows = last.rows
      probe.rowSec = last.rowSec
      probe.loopSec = last.loopSec
      probe.inEnv = last.inEnv
      probe.wetEnv = last.wetEnv
      probe.gain = last.gain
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
