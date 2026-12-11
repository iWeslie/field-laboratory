// the output safety stage every effect instance is wrapped with (src/fx/runtime.ts): dc block + soft clip at
// ~-1 dbfs (+ nan scrub in the worklet). worklet 'fl-core-safety' when loaded, native nodes otherwise.
export const SAFETY_WORKLET = new URL('./safety.worklet.js', import.meta.url).href
export const SAFETY_PROCESSOR = 'fl-core-safety'

export interface SafetyStage {
  input: AudioNode
  output: AudioNode
  dispose(): void
}

/** same as safety.worklet.js: the clipper bends above -3 dbfs and approaches -1 dbfs */
const SAFETY_KNEE = 0.708
const SAFETY_CEIL = 0.891

/** input range the native curve covers (inputs beyond are held at the ceiling) */
const HEADROOM = 4

let curve: Float32Array<ArrayBuffer> | null = null

function clipCurve(): Float32Array<ArrayBuffer> {
  if (curve) return curve
  const n = 4096
  const c = new Float32Array(n)
  const room = SAFETY_CEIL - SAFETY_KNEE
  for (let i = 0; i < n; i++) {
    const x = ((i / (n - 1)) * 2 - 1) * HEADROOM
    const a = Math.abs(x)
    const y = a <= SAFETY_KNEE ? a : SAFETY_KNEE + room * Math.tanh((a - SAFETY_KNEE) / room)
    c[i] = x < 0 ? -y : y
  }
  curve = c
  return c
}

function nativeStage(ctx: BaseAudioContext): SafetyStage {
  const dc = ctx.createBiquadFilter()
  dc.type = 'highpass'
  dc.frequency.value = 8
  dc.Q.value = 0.707
  const pre = ctx.createGain()
  pre.gain.value = 1 / HEADROOM
  const sh = ctx.createWaveShaper()
  sh.curve = clipCurve()
  dc.connect(pre).connect(sh)
  return {
    input: dc,
    output: sh,
    dispose: () => {
      for (const n of [dc, pre, sh]) {
        try {
          n.disconnect()
        } catch {
          /* gone */
        }
      }
    },
  }
}

/** build a safety stage. `worklet` = the safety processor is registered on this context */
export function createSafetyStage(ctx: BaseAudioContext, worklet: boolean): SafetyStage {
  if (worklet && typeof AudioWorkletNode === 'function') {
    try {
      const node = new AudioWorkletNode(ctx, SAFETY_PROCESSOR, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      })
      return {
        input: node,
        output: node,
        dispose: () => {
          try {
            node.port.postMessage('dispose')
            node.disconnect()
          } catch {
            /* gone */
          }
        },
      }
    } catch {
      /* processor missing: native fallback */
    }
  }
  return nativeStage(ctx)
}
