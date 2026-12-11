// what a press on the 3d device does: the same shared controller as the svg drawing (device/controller.ts →
// device/input.ts gestures → device/dispatch.ts behaviour), plus the volume knob, which only the 3d device turns.
import { audio } from '../audio/engine'
import { createDeviceController, type DeviceController, type DeviceHandlers } from '../device/controller'
import { knobValueForDeg } from './anim'

export { defaultButton, defaultEncoder, defaultKey } from '../device/dispatch'

export const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

// ---------------------------------------------------------------- volume knob

/** the volume knob has no place in the device store: one value for every 3d device on the page.
 *  unity gain on the preview sits where te's top render shows the knob: the dimple 33° clockwise of the back edge,
 *  about 1 o'clock (product-top.png, 4096²: knob axis ≈ 832 / 1569, dimple ≈ 844 / 1551 px) */
const VOLUME_REST_DEG = 33
const VOLUME_UNITY = knobValueForDeg(VOLUME_REST_DEG)
/** full right: the same headroom the preview always had (+2.5 dB) */
const VOLUME_MAX_GAIN = 4 / 3
let volumeValue = VOLUME_UNITY

/** knob 0..1 → preview gain: linear up to unity, the rest of the sweep is the headroom */
function volumeGain(v: number): number {
  if (v <= VOLUME_UNITY) return v / VOLUME_UNITY
  return 1 + ((v - VOLUME_UNITY) / (1 - VOLUME_UNITY)) * (VOLUME_MAX_GAIN - 1)
}
const volumeListeners = new Set<() => void>()

export function getVolume(): number {
  return volumeValue
}

export function subscribeVolume(f: () => void): () => void {
  volumeListeners.add(f)
  return () => volumeListeners.delete(f)
}

/** set the knob; the default (no handler) rides the preview's master volume */
export function setVolumeValue(v: number, applyToAudio: boolean): void {
  const next = clamp01(v)
  if (next === volumeValue) return
  volumeValue = next
  if (applyToAudio) {
    try {
      audio?.setMasterVolume?.(volumeGain(next))
    } catch {
      /* no audio engine */
    }
  }
  for (const f of volumeListeners) f()
}

export const VOLUME_DEFAULT = VOLUME_UNITY

// ---------------------------------------------------------------- controller

export interface Handlers extends DeviceHandlers {
  onVolume?: (value: number) => void
}

export interface Controller extends DeviceController {
  volume(value: number): void
}

export function createController(handlers: () => Handlers): Controller {
  const base = createDeviceController(handlers)
  return {
    ...base,
    volume(value) {
      const f = handlers().onVolume
      setVolumeValue(value, !f)
      f?.(clamp01(value))
    },
  }
}
