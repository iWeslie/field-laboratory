// what the drum kit screens (drum sampler, dbox) read from the device's drum layer (parity B10), set by
// src/device/drum so the screens stay free of audio / model imports. null = no kit: the screens draw as before.
import type { DboxKey, SamplerKey } from '../../drum/kits'

export interface DrumScreen {
  engine: 'drum sampler' | 'dbox'
  /** the selected key 0..23 (the edit target) and when it was picked / confirmed (performance.now ms) */
  key: number
  confirmAt: number
  sampler: SamplerKey | null
  dbox: DboxKey | null
  /** the sampler's recording: peaks per channel over the whole file */
  peaks: { left: Float32Array; right: Float32Array } | null
  /** the zoomed point (tap ochre / gray) and fine tuning (tap blue) */
  zoom: 'in' | 'out' | null
  fine: boolean
  /** 0..1 recency of the last turn of each encoder's shifted parameter */
  shiftTouched: readonly number[]
}

let source: (focus: number, now: number) => DrumScreen | null = () => null

export function setDrumScreenSource(f: typeof source): void {
  source = f
}

export function drumScreen(focus: number, now: number): DrumScreen | null {
  try {
    return source(focus, now)
  } catch {
    return null
  }
}
