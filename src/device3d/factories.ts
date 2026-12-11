// the three builders the component composes (model/ + look/). the dev harness can swap any of them for a
// stand-in (dev/op1-3d.html ?standin=…) while the real ones are being built; the app never does.
import { buildOP1Model } from './model'
import { createLook, createStage } from './look'
import type { BuildOptions, Look, LookPreset, OP1Model, Stage } from './types'

export interface DeviceFactories {
  createStage(canvas: HTMLCanvasElement, preset: LookPreset): Stage
  createLook(stage: Stage): Look
  buildOP1Model(opts?: BuildOptions): OP1Model
}

const defaults: DeviceFactories = { createStage, createLook, buildOP1Model }
let current: DeviceFactories = defaults

export function getFactories(): DeviceFactories {
  return current
}

/** dev only: replace some builders (pass {} to restore the real ones) */
export function overrideFactories(f: Partial<DeviceFactories>): void {
  current = { ...defaults, ...f }
}
