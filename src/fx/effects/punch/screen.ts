// punch screen (guide p. 27): four corners — FREQ needle gauge · PUNCH · ROUNDS 01–24 · POWER — around the
// boxer, with a ten-bar level ladder beside his head. what moves, as measured on the device
// (research/anim-effects.md §6; Son Wu's punch tutorial):
//   · the fighter never moves (glove and body centroid stable to ±0.1 px over 105 frames, even self-oscillating)
//   · encoders → needle and numbers, straight per detent (the host hands us the stepped values)
//   · the ladder stays dark (all gray) in normal use; once the filter rings on its own it lights from the
//     bottom with the output and flickers frame to frame (2 bars at 3:56.9, 5–7 at 4:12), no peak-hold
//   · the four impact strokes over the head appear the moment the filter is hot and vanish when it cools,
//     no fade (on at punch 99 / rounds 23, gone when rounds came down)
import type { FxDef, FxScreenState } from '../../types'
import { clamp01, FX_GRID, FX_PAL, fxCorners, fxReadout } from '../../ui'
import { drawBoxer } from './boxer'

interface PunchMem {
  /** last ladder value in bars (for the per-frame flicker in the stand-in) */
  bars: number
  seed: number
}

/** rounds readout 01..24 */
export const roundsOf = (v: number): number => 1 + Math.round(23 * clamp01(v))
const pad2 = (n: number): string => String(n).padStart(2, '0')
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/** the filter rings by itself: punch.worklet's loop gain k = punch·kc·1.15 crosses the critical kc */
export const PUNCH_HOT = 1 / 1.15

// the guide's ladder: ten 9.3 × 1.25 bars, pitch 4.29, top bar centred at y 34.84
const LAD_X = 201.35
const LAD_W = 9.32
const LAD_Y0 = 34.84
const LAD_PITCH = 4.29
const LAD_H = 1.25

function ladder(g: CanvasRenderingContext2D, lit: number): void {
  for (let i = 0; i < 10; i++) {
    // i = 0 is the bottom bar
    const cy = LAD_Y0 + (9 - i) * LAD_PITCH
    g.fillStyle = i < lit ? FX_PAL.red : FX_PAL.value
    g.fillRect(LAD_X, cy - LAD_H / 2, LAD_W, LAD_H)
  }
}

export function drawPunch(def: FxDef, g: CanvasRenderingContext2D, s: FxScreenState): void {
  const [, punch] = s.params
  const m = (s.mem.punch ??= { bars: 0, seed: 1 }) as PunchMem
  const hot = punch >= PUNCH_HOT
  // ladder: output level while the filter rings, read from the live instance when there is one
  let bars = 0
  if (hot) {
    if (s.probe) {
      // outEnv peak follower (5 ms / 180 ms); ringing hard sits near full scale
      const out = num(s.probe.out)
      bars = Math.round(clamp01((out - 0.12) / 0.75) * 10)
    } else {
      // stand-in: the ring level follows the input, with the device's one-bar frame-to-frame flicker
      m.seed = (m.seed * 16807) % 2147483647
      const jitter = (m.seed % 3) - 1
      bars = Math.max(0, Math.min(10, Math.round(2 + 5 * clamp01(s.level)) + (s.level > 0.01 ? jitter : 0)))
    }
  }
  m.bars = bars

  corners(def, g, s)
  drawBoxer(g, { stars: hot })
  ladder(g, bars)
}

/** the four-corner frame: gauge for freq, value readouts for the rest (rounds as 01–24) */
function corners(def: FxDef, g: CanvasRenderingContext2D, s: FxScreenState): void {
  fxCorners(g, def, s, { blue: 'gauge', orange: 'value', hide: [2] })
  fxReadout(g, def.params[2].label, pad2(roundsOf(s.params[2])), FX_GRID.right, FX_GRID.top, FX_PAL.gray, {
    align: 'right',
    touched: s.touched[2],
  })
}
