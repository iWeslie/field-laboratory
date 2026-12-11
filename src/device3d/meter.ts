// the level meter on the right strip: the model's vu segments (OP1ModelExt.leds, index 0 nearest the keyboard edge)
// light from the bottom with the preview's output level (or the note-driven synthetic level when there is no audio),
// with a short peak hold — the svg device's meter (device/OP1Field.tsx Meters), as real leds. lit segments swap to
// an emissive copy of the look's 'led' material, so they bloom on the dark presets.
import * as THREE from 'three'
import { audio } from '../audio/engine'
import { syntheticLevel } from '../device/state'
import { ledOverride } from '../device/leds' // B17
import type { OP1Model } from './types'

const PEAK_HOLD_MS = 700
/** emissive gain of a lit segment */
const LIT = 6

export interface Meter {
  /** advance; true when a segment changed (render) */
  update(now: number): boolean
  /** still showing something (keep the loop running) */
  readonly active: boolean
  /** a cheap look at the level while the loop is idle: true = start it */
  wake(now: number): boolean
  dispose(): void
}

function readLevel(now: number): number {
  let a = 0
  try {
    const lv = audio?.getLevels?.()
    if (lv) for (const x of lv) if (Number.isFinite(x) && x > a) a = x
  } catch {
    a = 0
  }
  // rms reads low: lift it perceptually; note hits carry when there is no preview audio
  return Math.min(1, Math.max(Math.sqrt(a) * 1.15, syntheticLevel(now)))
}

function litCopy(base: THREE.Material, gain: number): THREE.Material {
  const m = base.clone() as THREE.Material & { emissive?: THREE.Color; emissiveIntensity?: number; color?: THREE.Color }
  // keep the look's shader patch (clone() does not carry onBeforeCompile)
  m.onBeforeCompile = base.onBeforeCompile
  m.customProgramCacheKey = base.customProgramCacheKey
  if (m.emissive) {
    if (m.emissive.getHex() === 0) m.emissive.set('#fff4e6')
    m.emissiveIntensity = gain
  } else if (m.color) m.color.set('#fff4e6').multiplyScalar(gain)
  m.name = (base.name || 'led') + ':lit'
  return m
}

/** null when the model has no separate led segments */
export function createMeter(model: OP1Model): Meter | null {
  const leds = ((model as OP1Model & { leds?: THREE.Mesh[] }).leds ?? []).filter((m) => m && (m as THREE.Mesh).isMesh)
  if (!leds.length) return null
  const off = leds.map((m) => m.material as THREE.Material)
  const full = litCopy(off[0], LIT)
  const half = litCopy(off[0], LIT * 0.4)
  const state = new Int8Array(leds.length) // 0 off · 1 half · 2 full
  let level = 0
  let peak = 0
  let peakAt = 0
  let active = false

  const set = (i: number, s: number): boolean => {
    if (state[i] === s) return false
    state[i] = s
    leds[i].material = s === 2 ? full : s === 1 ? half : off[i]
    return true
  }

  return {
    get active() {
      return active
    },
    wake(now) {
      return readLevel(now) > 0.01 || ledOverride(leds.length) !== null
    },
    update(now) {
      const target = readLevel(now)
      level += (target - level) * (target > level ? 0.55 : 0.12)
      if (level < 0.002) level = 0
      const n = leds.length
      const ovr = ledOverride(n) // B17: hold help = the battery level on the leds [M p.5]
      const lit = (ovr ?? level) * n
      if (ovr === null && (lit >= peak || now - peakAt > PEAK_HOLD_MS)) {
        peak = lit
        peakAt = now
      }
      let changed = false
      for (let i = 0; i < n; i++) {
        const on = i < Math.floor(lit) ? 2 : i < lit && lit - i > 0.35 ? 1 : 0
        const hold = ovr === null && Math.floor(peak) === i && peak > 0.5 ? 2 : 0
        if (set(i, Math.max(on, hold))) changed = true
      }
      active = level > 0 || peak > 0.5 || ovr !== null
      return changed
    },
    dispose() {
      leds.forEach((m, i) => (m.material = off[i]))
      full.dispose()
      half.dispose()
    },
  }
}
