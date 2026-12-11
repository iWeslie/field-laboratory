// nitro screen (guide p. 26): the night drive. how it moves, as filmed on the device (research/anim-effects.md §5;
// Son Wu's nitro tutorial) — everything steps with the encoder detents or the audio, nothing eases:
//   road   → the output spectrum, mirrored: low bands in the middle lanes, highs at the edges, left channel left,
//            right channel right. a lane is white while its band carries sound, blue when it doesn't (all blue in
//            silence, a white centre wedge with highs down, a blue centre with lows up); rows are time, the newest
//            at the horizon, rolling toward the viewer about one row a frame. q bends the road.
//   LOWS   → blue bar = the lows encoder; red needle = the live high-pass, follow included (jitters with the
//            envelope when follow is up, hidden under the bar when it isn't)
//   HIGHS  → red needle = the highs encoder; blue bar = the live low-pass
//   FREQ FOLLOW → L / H needles = how far the follower pushes each filter (rest at 7:30), the ladder = envelope ×
//            follow, the dots light while a filter is pushed
//   lamps  → state lamps; radio → its lamps turn red as q heads for self-oscillation
//   mirror, Q knob, dashboard → static
import type { FxDef, FxScreenState } from '../../types'
import { clamp01, FX_PAL } from '../../ui'
import { NITRO_BAND_EDGES, NITRO_HP_TOP, NITRO_LP_TOP, nitroHpHz, nitroLpHz } from './dsp'
import { bigGauge, edgeGlow, followCluster, lampGrid } from './gauges'
import { newRoad, road, ROAD_LANES, rollRoad, type RoadMem } from './road'
import { cabin, dashboard, gearStick, mirror, radio } from './scene'

interface NitroMem {
  road: RoadMem
  env: number
  fresh: Uint8Array
}

// gauge spans in octaves (research curves): lows 16 hz…5 khz, highs 40 hz…18 khz
const OCT_HP = Math.log2(5000 / 16)
const OCT_LP = Math.log2(18000 / 40)
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d)
/** the worklet's follower scale: −48..0 dbfs → 0..1 */
const envOf = (a: number): number => (a > 1e-5 ? clamp01((20 * Math.log10(a) + 48) / 48) : 0)
/** geometric centre of each road band */
const BAND_HZ = [0, 1, 2, 3, 4].map((b) => Math.sqrt(NITRO_BAND_EDGES[b] * NITRO_BAND_EDGES[b + 1]))
/** a probe band (0..1 over −90…−30 db) counts as carrying sound above −57 db */
const LIT = 0.55

/** 4-pole high-pass × low-pass magnitude at f, with the shared resonance peaking at each corner */
function passband(f: number, hp: number, lp: number, q: number): number {
  const h = 1 / Math.sqrt(1 + (hp / f) ** 8)
  const l = 1 / Math.sqrt(1 + (f / lp) ** 8)
  const peak = (fc: number): number => 1 + 2.5 * q * q * Math.exp(-4 * Math.log2(f / fc) ** 2)
  return h * l * peak(hp) * peak(lp)
}

export function drawNitro(_def: FxDef, g: CanvasRenderingContext2D, s: FxScreenState): void {
  const [lows, follow, q, highs] = s.params
  let m = s.mem.nitro as NitroMem | undefined
  if (!m?.road?.lit) m = s.mem.nitro = { road: newRoad(), env: 0, fresh: new Uint8Array(ROAD_LANES) }
  const dt = Math.min(0.25, Math.max(0, s.dt))
  const hp0 = nitroHpHz(lows)
  const lp0 = nitroLpHz(highs)

  // --- drivers: the live probe, or a stand-in follower on the input level
  let env: number
  let hp: number
  let lp: number
  let out: number
  const bands = s.probe?.bands instanceof Float32Array ? s.probe.bands : null
  if (s.probe) {
    env = num(s.probe.env)
    hp = num(s.probe.hp, hp0)
    lp = num(s.probe.lp, lp0)
    out = num(s.probe.out)
  } else {
    const target = envOf(s.level)
    env = m.env + (target - m.env) * Math.min(1, dt * (target > m.env ? 40 : 8))
    const up = Math.pow(2, follow * 5 * env)
    hp = Math.min(hp0 * up, NITRO_HP_TOP)
    lp = Math.min(lp0 * up, NITRO_LP_TOP)
    out = s.level * 0.8
  }
  m.env = env

  // --- the road: what enters at the horizon this step
  for (let c = 0; c < 2; c++) {
    for (let b = 0; b < 5; b++) {
      let v: number
      if (bands) v = bands[c * 5 + b] >= LIT ? 1 : 0
      else {
        // stand-in spectrum: the input level through the filters, each band wandering on its own
        const t = s.t
        const w =
          0.5 + 0.5 * Math.sin(t * (2.1 + b * 0.7 + c * 0.37) + b * 1.9 + c * 2.3) * Math.sin(t * (0.9 + b * 0.31) + c)
        v = clamp01(s.level * 1.4) * passband(BAND_HZ[b], hp, lp, q) * (0.35 + 0.9 * w) > 0.45 ? 1 : 0
      }
      // lanes run L4 … L0 | R0 … R4
      m.fresh[c === 0 ? 4 - b : 5 + b] = v
    }
  }
  rollRoad(m.road, dt, m.fresh)

  // octaves the follower pushes each filter
  const octH = Math.log2(Math.max(1, hp / hp0))
  const octL = Math.log2(Math.max(1, lp / lp0))
  const offH = clamp01(octH / 5)
  const offL = clamp01(octL / 5)

  // --- scene, back to front
  edgeGlow(g, 'left')
  edgeGlow(g, 'right')
  cabin(g)
  mirror(g)
  road(g, m.road, clamp01((q - 0.35) / 0.65))
  bigGauge(g, {
    cx: 41.4,
    label: 'LOWS',
    labelColor: '#25374b',
    side: 'left',
    blue: lows,
    red: lows + octH / OCT_HP,
    top: 'blue',
  })
  bigGauge(g, {
    cx: 277.2,
    label: 'HIGHS',
    labelColor: FX_PAL.red,
    side: 'right',
    red: highs,
    blue: highs + octL / OCT_LP,
    top: 'red',
  })
  dashboard(g)
  followCluster(g, { l: offH, h: offL, bars: 10 * env * follow, lLit: offH > 0.02, hLit: offL > 0.02 })
  const sing = q >= 0.95
  lampGrid(g, [
    sing ? FX_PAL.red : null,
    octL > 2.5 ? FX_PAL.red : null,
    env > 0.97 ? FX_PAL.red : null,
    out > 0.02 ? FX_PAL.red : null,
    offH > 0.02 ? FX_PAL.red : null,
    follow > 0.02 ? FX_PAL.ochre : null,
    null,
    q >= 0.25 ? '#969997' : null,
  ])
  radio(g, Math.round(clamp01((q - 0.55) / 0.4) * 7))
  gearStick(g)
}
