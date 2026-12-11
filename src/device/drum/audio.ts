// a drum preset → the preview (parity B10): the preset's kit (or its engine's first kit while it has none), its drum
// envelope and volume become the kit the preview plays on the track; the engine page's knobs show the selected key.
import { audio } from '../../audio/engine'
import type { DrumKitSpec } from '../../audio/drumkit'
import { ENCODERS } from '../../core/types'
import { movePage } from '../anim'
import type { SoundPreset, TrackIndex } from '../model'
import { type DrumKitData, KIT_NAMES, dboxParam, kitEngine, makeKit, samplerKnob, samplerParam, validKit } from './kits'
import { useDrumUi } from './store'

const defaults = new Map<string, DrumKitData>()

/** the kit a drum preset plays: its own, else the engine's kit of its name, else the engine's first kit */
export function kitOf(p: SoundPreset): DrumKitData {
  const engine = kitEngine(p.engine)
  if (validKit(p.kit) && p.kit.engine === engine) return p.kit
  const name = p.name && KIT_NAMES[engine].includes(p.name) ? p.name : KIT_NAMES[engine][engine === 'dbox' ? 1 : 0]
  const key = `${engine}:${name}`
  let k = defaults.get(key)
  if (!k) {
    k = makeKit(engine, name)
    defaults.set(key, k)
  }
  return k
}

const specs = new WeakMap<SoundPreset, DrumKitSpec>()

export function specOfKit(p: SoundPreset): DrumKitSpec {
  let s = specs.get(p)
  if (!s) {
    s = { kit: kitOf(p), env: [...p.params.envelope] as [number, number, number, number], volume: p.volume }
    specs.set(p, s)
  }
  return s
}

/** the drum preset's kit is what the preview plays on track t */
export function pushKit(t: TrackIndex, p: SoundPreset): void {
  const spec = specOfKit(p)
  if (audio.drumKitOf(t) !== spec) audio.setDrumKit(t, spec)
}

/** the engine page's knobs (plain layer) for a kit's key */
export function keyKnobs(kit: DrumKitData, key: number, fine: boolean): [number, number, number, number] {
  const k = kit.keys[key]
  return [0, 1, 2, 3].map((i) =>
    kit.engine === 'drum sampler'
      ? samplerKnob(kit.keys[key], samplerParam(i, false, fine))
      : (k as never as Record<string, number>)[dboxParam(i, false)],
  ) as [number, number, number, number]
}

/** the engine page shows the selected key (a while ago, so nothing lights up) */
export function kitPages(p: SoundPreset): void {
  const ui = useDrumUi.getState()
  const at = (typeof performance !== 'undefined' ? performance.now() : 0) - 5000
  const v = keyKnobs(kitOf(p), ui.key, ui.fine)
  ENCODERS.forEach((c, i) => movePage('engine', c, v[i], 0, at))
}
