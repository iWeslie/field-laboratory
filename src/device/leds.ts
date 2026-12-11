// the level meter's leds while help is held (parity B17, manual p.5: "hold the help key … the leds will light up to
// indicate the level"): the battery level replaces the audio level on the vu strip of both devices (the svg
// device's Meters in OP1Field.tsx, the 3d device's device3d/meter.ts). the level comes from navigator.getBattery
// where the browser has it; without it (firefox, safari) the strip shows full, as a machine on mains (inferred).
import { useIo } from './io/store'

let pct: number | null = null
let asked = false

async function readBattery(): Promise<void> {
  try {
    const nav = navigator as unknown as {
      getBattery?: () => Promise<{ level: number; addEventListener?: (e: string, f: () => void) => void }>
    }
    if (!nav.getBattery) return
    const b = await nav.getBattery()
    pct = Math.round(b.level * 100)
    b.addEventListener?.('levelchange', () => (pct = Math.round(b.level * 100)))
  } catch {
    pct = null
  }
}

/** how many of `segments` leds light for a battery at `percent` (null = unknown: all of them). at least one while
 *  there is any charge, so an almost empty battery still shows */
export function batteryLeds(percent: number | null, segments: number): number {
  if (percent === null || !Number.isFinite(percent)) return segments
  const p = Math.max(0, Math.min(100, percent))
  if (p <= 0) return 0
  return Math.max(1, Math.min(segments, Math.round((p / 100) * segments)))
}

/** the meters' level while help is held (0..1, a whole number of leds), else null (the audio level shows) */
export function ledOverride(segments: number): number | null {
  let held = false
  try {
    held = useIo.getState().battery
  } catch {
    held = false
  }
  if (!held) return null
  if (!asked) {
    asked = true
    void readBattery()
  }
  return batteryLeds(pct, segments) / Math.max(1, segments)
}
