// moving parts of the 3d device, driven by the same stores as the svg drawing: held keys / buttons sink by their
// travel on a fast spring, encoders follow the eased sweep values (device/anim.ts encoderValueAt, the svg's css
// transition), the volume knob follows its own value. update() reports whether anything moved, so the view only
// renders while something is in motion.
import type * as THREE from 'three'
import type { ButtonId, EncoderColor } from '../core/types'
import { ENCODERS } from '../core/types'
import { encoderValueAt, useDevice } from '../device/state'
import type { OP1Model } from './types'

/** knob travel: 0..1 → 7:30 … 4:30, clockwise seen from above (like the svg, positive = clockwise) */
const START_DEG = -135
const SWEEP_DEG = 270
const DEG = Math.PI / 180

/** press spring: stiff and a touch under-damped on the way down, a soft bounce on release */
const SPRING_W = 70 // rad/s
const SPRING_Z_DOWN = 0.9
const SPRING_Z_UP = 0.55
const SUBSTEP = 1 / 240
const SETTLE = 1e-3
/** a press shorter than a frame (a fast hat, a button flash) still shows: the part stays down at least this long */
const MIN_PRESS_MS = 70
/** the store moved a knob without a sweep (a reset, a direct setState): ease there like the svg's css transition */
const KNOB_EASE_TAU = 0.045

/** the 0..1 value that puts a knob at `deg` (clockwise from 12 o'clock, seen from above) */
export function knobValueForDeg(deg: number): number {
  return Math.min(1, Math.max(0, (deg - START_DEG) / SWEEP_DEG))
}

/** a knob's angle (radians around +y, three's counter-clockwise-positive) for a 0..1 value */
export function knobAngle(v: number): number {
  const deg = START_DEG + Math.min(1, Math.max(0, v)) * SWEEP_DEG
  return -deg * DEG
}

interface Spring {
  x: number
  v: number
  target: number
}

function stepSpring(s: Spring, dt: number): void {
  const z = s.target > s.x ? SPRING_Z_DOWN : SPRING_Z_UP
  let t = dt
  while (t > 1e-6) {
    const h = Math.min(SUBSTEP, t)
    // semi-implicit euler on x'' = w²(target − x) − 2zw x'
    s.v += (SPRING_W * SPRING_W * (s.target - s.x) - 2 * z * SPRING_W * s.v) * h
    s.x += s.v * h
    t -= h
  }
  if (Math.abs(s.target - s.x) < SETTLE && Math.abs(s.v) < SETTLE * 20) {
    s.x = s.target
    s.v = 0
  }
}

interface Part {
  obj: THREE.Object3D
  restY: number
  travel: number
  spring: Spring
}

export interface Animator {
  /** pointers holding a key / button locally (it moves even when a handler does not touch the device store) */
  setLocalKey(index: number, held: boolean): void
  setLocalButton(id: ButtonId, held: boolean): void
  /** advance to `now` (ms); true when anything moved (render this frame) */
  update(now: number, dt: number): boolean
  /** true while a spring or a knob sweep is still under way */
  readonly busy: boolean
  /** jump every part to its target (reduced motion, first frame) */
  snap(now: number): void
  dispose(): void
}

export function createAnimator(
  model: OP1Model,
  getVolume: () => number,
  opts: { reducedMotion?: boolean } = {},
): Animator {
  const keys: Part[] = model.keys.map((obj) => ({
    obj,
    restY: obj.position.y,
    travel: model.keyTravel,
    spring: { x: 0, v: 0, target: 0 },
  }))
  const buttons = new Map<ButtonId, Part>()
  for (const [id, obj] of model.buttons)
    buttons.set(id, { obj, restY: obj.position.y, travel: model.buttonTravel, spring: { x: 0, v: 0, target: 0 } })
  const knobRest = new Map<EncoderColor, number>()
  for (const c of ENCODERS) knobRest.set(c, model.encoders[c]?.knob.rotation.y ?? 0)
  const volRest = model.volume.rotation.y
  const lastKnob = new Map<EncoderColor, number>()
  let lastVol = NaN
  const localKeys = new Set<number>()
  const localButtons = new Set<ButtonId>()
  /** when a key / button last went down in the store (rising edges, caught as they happen, not once a frame) */
  const keyDownAt = new Float64Array(keys.length).fill(-Infinity)
  const buttonDownAt = new Map<ButtonId, number>()
  /** knobs the store moved without a sweep: our own eased value */
  const knobOwn = new Map<EncoderColor, number>()
  let latchUntil = 0
  let busy = true
  const reduced = !!opts.reducedMotion

  const unsub = useDevice.subscribe((s, prev) => {
    if (s.keys === prev.keys && s.buttons === prev.buttons) return
    const t = performance.now()
    if (s.keys !== prev.keys)
      for (const k in s.keys) {
        const i = Number(k)
        if ((s.keys[i] ?? 0) > 0 && !((prev.keys[i] ?? 0) > 0) && i < keys.length) {
          keyDownAt[i] = t
          latchUntil = Math.max(latchUntil, t + MIN_PRESS_MS)
        }
      }
    if (s.buttons !== prev.buttons)
      for (const id in s.buttons) {
        if (s.buttons[id as ButtonId] && !prev.buttons[id as ButtonId]) {
          buttonDownAt.set(id as ButtonId, t)
          latchUntil = Math.max(latchUntil, t + MIN_PRESS_MS)
        }
      }
  })

  const place = (p: Part): boolean => {
    const y = p.restY - p.travel * p.spring.x
    if (y === p.obj.position.y) return false
    p.obj.position.y = y
    p.obj.updateMatrix()
    return true
  }

  const setKnob = (c: EncoderColor, v: number): boolean => {
    if (lastKnob.get(c) === v) return false
    lastKnob.set(c, v)
    const knob = model.encoders[c]?.knob
    if (!knob) return false
    knob.rotation.y = (knobRest.get(c) ?? 0) + knobAngle(v)
    knob.updateMatrix()
    return true
  }

  const targets = (now: number): void => {
    const s = useDevice.getState()
    for (let i = 0; i < keys.length; i++)
      keys[i].spring.target = (s.keys[i] ?? 0) > 0 || localKeys.has(i) || now - keyDownAt[i] < MIN_PRESS_MS ? 1 : 0
    for (const [id, p] of buttons)
      p.spring.target =
        s.buttons[id] || localButtons.has(id) || now - (buttonDownAt.get(id) ?? -Infinity) < MIN_PRESS_MS ? 1 : 0
  }

  /** the knob value to draw: the device's eased sweep, or our own ease when the store moved it some other way */
  const knobValue = (c: EncoderColor, now: number, dt: number): number => {
    const swept = encoderValueAt(c, now)
    const want = useDevice.getState().encoders[c]
    if (want === undefined || Math.abs(encoderValueAt(c, Infinity) - want) < 2e-3) {
      knobOwn.delete(c)
      return swept
    }
    const from = knobOwn.get(c) ?? lastKnob.get(c) ?? swept
    const v = reduced || dt <= 0 ? want : from + (want - from) * (1 - Math.exp(-dt / KNOB_EASE_TAU))
    const out = Math.abs(want - v) < 1e-4 ? want : v
    knobOwn.set(c, out)
    return out
  }

  const anim: Animator = {
    setLocalKey(index, held) {
      if (held) localKeys.add(index)
      else localKeys.delete(index)
    },
    setLocalButton(id, held) {
      if (held) localButtons.add(id)
      else localButtons.delete(id)
    },
    get busy() {
      return busy
    },
    update(now, dt) {
      targets(now)
      let moved = false
      let moving = now < latchUntil
      const step = (p: Part): void => {
        if (p.spring.x === p.spring.target && p.spring.v === 0) return
        if (reduced) {
          p.spring.x = p.spring.target
          p.spring.v = 0
        } else stepSpring(p.spring, dt)
        if (place(p)) moved = true
        if (p.spring.x !== p.spring.target || p.spring.v !== 0) moving = true
      }
      for (const p of keys) step(p)
      for (const p of buttons.values()) step(p)
      for (const c of ENCODERS) {
        if (setKnob(c, knobValue(c, now, dt))) moved = moving = true
      }
      const vol = getVolume()
      if (vol !== lastVol) {
        lastVol = vol
        model.volume.rotation.y = volRest + knobAngle(vol)
        model.volume.updateMatrix()
        moved = moving = true
      }
      busy = moving
      return moved
    },
    snap(now) {
      targets(now)
      for (const p of [...keys, ...buttons.values()]) {
        p.spring.x = p.spring.target
        p.spring.v = 0
        place(p)
      }
      anim.update(now, 0)
    },
    dispose() {
      unsub()
      // put every part back where the model built it
      for (const p of [...keys, ...buttons.values()]) {
        p.obj.position.y = p.restY
        p.obj.updateMatrix()
      }
    },
  }
  return anim
}
