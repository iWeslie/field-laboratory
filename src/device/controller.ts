// the controller both playable devices share (svg OP1Field.tsx and the 3d device3d/interact.ts): which pointer
// holds which key (a finger slides across the keyboard), button presses, knob grabs / turns / releases and the
// right-click latch. every press ends in input.ts (gestures) → dispatch.ts (what the device does), unless the page
// passed its own handlers (props onKey / onButton / onEncoder), which then replace the defaults.
import type { ButtonId, EncoderColor } from '../core/types'
import { defaultButton, defaultEncoder, defaultKey, wireDevice } from './dispatch'
import { input } from './input'
import { useDevice } from './state'

export interface DeviceHandlers {
  onKey?: (keyIndex: number, down: boolean) => void
  onButton?: (id: ButtonId, down: boolean) => void
  onEncoder?: (color: EncoderColor, value: number) => void
}

export interface DeviceController {
  /** a button goes down / up (one call per press: surfaces count their own pointers) */
  button(id: ButtonId, down: boolean): void
  /** right-click: hold the button down until right-clicked again (mouse chords: tape + ←, stop + ←, ● + ▶) */
  latch(id: ButtonId): void
  /** a pointer is on key `index` (pressing or gliding onto it) */
  keyPress(index: number, pointerId: number): void
  /** the pointer slid off key `index` onto something that is not a key */
  keyLeave(index: number, pointerId: number): void
  /** the pointer went up / was cancelled */
  keyRelease(pointerId: number): void
  /** the key a pointer holds right now */
  keyHeldBy(pointerId: number): number | undefined
  /** this pointer went down on a key and is still down (it glides across keys) */
  gliding(pointerId: number): boolean
  releaseAll(): void
  /** a knob is grabbed (pointer down on it) */
  encoderDown(color: EncoderColor): void
  /** the knob's new raw value; dragging = a pointer drag (short sweeps) */
  encoder(color: EncoderColor, value: number, dragging: boolean): void
  /** the knob is let go: a grab without a turn is a tap (input.ts) */
  encoderUp(color: EncoderColor): void
  /** the knob value a drag starts from */
  encoderValue(color: EncoderColor): number
}

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

export function createDeviceController(handlers: () => DeviceHandlers): DeviceController {
  wireDevice()
  /** pointer → the key it holds */
  const keyOf = new Map<number, number>()
  /** pointers that went down on a key and are still down */
  const pressing = new Set<number>()
  const key = (index: number, down: boolean): void => {
    const f = handlers().onKey
    if (f) f(index, down)
    else defaultKey(index, down)
  }
  const ctl: DeviceController = {
    button(id, down) {
      const f = handlers().onButton
      if (f) f(id, down)
      else defaultButton(id, down)
    },
    latch(id) {
      input.toggleLatch(id)
    },
    keyPress(index, pointerId) {
      pressing.add(pointerId)
      const prev = keyOf.get(pointerId)
      if (prev === index) return
      if (prev !== undefined) key(prev, false)
      keyOf.set(pointerId, index)
      key(index, true)
    },
    keyLeave(index, pointerId) {
      if (keyOf.get(pointerId) !== index) return
      keyOf.delete(pointerId)
      key(index, false)
    },
    keyRelease(pointerId) {
      pressing.delete(pointerId)
      const prev = keyOf.get(pointerId)
      if (prev === undefined) return
      keyOf.delete(pointerId)
      key(prev, false)
    },
    keyHeldBy(pointerId) {
      return keyOf.get(pointerId)
    },
    gliding(pointerId) {
      return pressing.has(pointerId)
    },
    releaseAll() {
      const held = [...keyOf.values()]
      keyOf.clear()
      pressing.clear()
      for (const index of held) key(index, false)
    },
    encoderDown(color) {
      input.encoderDown(color, ctl.encoderValue(color))
    },
    encoder(color, value, dragging) {
      const v = clamp01(value)
      const f = handlers().onEncoder
      if (f) f(color, v)
      else defaultEncoder(color, v, dragging)
    },
    encoderUp(color) {
      input.encoderUp(color)
    },
    encoderValue(color) {
      return clamp01(useDevice.getState().encoders[color] ?? 0.5)
    },
  }
  return ctl
}
