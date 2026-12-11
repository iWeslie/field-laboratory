// effects for generated songs: the patch fx of each track (T3 in synth/drum mode) and the master fx
// (mixer → T3), per style, built from the recreated effects' own presets (src/fx). deterministic from the
// song seed through its own rng stream, so effects never reshuffle the music.
import type { FxId, FxParams, StyleId, Track } from '../core/types'
import { getFxDef, resolveFxParams } from '../fx/registry'
import type { RealFxId } from '../fx/types'
import { clamp } from './ctx'
import type { Rng } from './rng'

type Slot = 0 | 1 | 2 | 3

/** one candidate: an effect, one of its presets (else its defaults), absolute overrides, a weight */
interface Option {
  fx: FxId
  preset?: string
  set?: Partial<Record<Slot, number>>
  w: number
}

interface StyleFx {
  tracks: [Option[], Option[], Option[], Option[]]
  /** master options keep the wet low: the master glues, it never leads */
  master: Option[]
}

const o = (fx: FxId, preset?: string, set?: Partial<Record<Slot, number>>, w = 1): Option => ({ fx, preset, set, w })
const NONE = o('none')

/** the first option of each track is the style's signature (styles.ts fx mirrors it) */
const TABLE: Record<StyleId, StyleFx> = {
  lofi: {
    tracks: [
      [o('punch', 'vinyl', { 3: 0.9 }, 2), o('punch', 'jab')],
      [{ ...NONE, w: 3 }, o('nitro', 'band', { 2: 0.3, 3: 0.55 })],
      [o('spring', 'surf', { 3: 0.3 }, 3), o('mother', 'booth', { 3: 0.3 })],
      [o('cwo', 'tremolo flange', {}, 2), o('cwo', 'spiral dub', { 2: 0.55 }), o('delay', 'slap')],
    ],
    master: [o('mother', undefined, { 0: 0.3, 2: 0.45, 3: 0.16 }, 3), o('punch', 'vinyl', { 3: 0.45 }, 2)],
  },
  boombap: {
    tracks: [
      [o('punch', 'boom', { 3: 0.85 }, 2), o('punch', 'jab')],
      [NONE],
      [o('phone', 'chorus line', { 3: 0.4 }, 2), o('spring', 'drip', { 3: 0.35 })],
      [o('spring', 'surf', {}, 2), o('delay', 'slap')],
    ],
    master: [o('punch', 'vinyl', { 3: 0.55 }, 3), o('spring', 'widener')],
  },
  synthwave: {
    tracks: [
      [o('punch', 'jab', { 3: 0.7 }, 2), o('mother', 'gated', { 3: 0.3 })],
      [o('nitro', 'band', {}, 2), o('nitro', 'auto-wah')],
      [o('fazer', 'swirl', { 3: 0.45 }, 2), o('cwo', 'tremolo flange')],
      [o('delay', 'clean eighths', {}, 3), o('delay', 'long chain', { 2: 0.7 })],
    ],
    master: [o('grid', 'plate', { 3: 0.2 }, 3), o('mother', 'hall', { 3: 0.2 })],
  },
  house: {
    tracks: [
      [o('punch', 'jab', {}, 2), NONE],
      [{ ...NONE, w: 2 }, o('nitro', 'auto-wah', { 1: 0.5 })],
      [o('spring', 'surf', { 3: 0.32 }, 2), o('grid', 'slapback', { 3: 0.25 }), o('mother', 'booth')],
      [o('delay', 'clean eighths', { 3: 0.4 }, 2), o('delay', 'slap')],
    ],
    master: [o('mother', undefined, { 0: 0.5, 2: 0.55, 3: 0.18 }, 2), o('grid', 'plate', { 3: 0.16 })],
  },
  techno: {
    tracks: [
      [o('punch', 'boom', {}, 2), o('punch', 'resonator', { 1: 0.5, 3: 0.6 })],
      [o('nitro', 'band', { 0: 0.2 }, 2), o('nitro', 'underwater')],
      [o('grid', 'hall of rows', { 3: 0.3 }, 2), o('delay', 'long chain', { 2: 0.65, 3: 0.4 })],
      [o('delay', 'clean eighths', {}, 2), o('nitro', 'auto-wah'), o('cwo', 'barber pole')],
    ],
    master: [o('grid', 'slapback', { 3: 0.15 }, 2), o('spring', 'widener')],
  },
  ambient: {
    tracks: [
      [o('spring', 'birds', { 3: 0.35 }, 2), o('grid', 'singing', { 3: 0.3 })],
      [o('cwo', 'barber pole', { 2: 0.6 }, 2), o('mother', 'deep end', { 3: 0.4 })],
      [o('mother', 'cathedral', { 3: 0.45 }, 3), o('grid', 'plate', { 3: 0.35 })],
      [o('delay', 'long chain', { 2: 0.72, 3: 0.45 }, 2), o('grid', 'hall of rows')],
    ],
    master: [o('grid', 'plate', { 3: 0.22 }, 2), o('mother', 'hall', { 3: 0.22 }, 2)],
  },
  citypop: {
    tracks: [
      [o('punch', 'jab', {}, 2), o('spring', 'surf', { 3: 0.2 })],
      [{ ...NONE, w: 3 }, o('nitro', 'auto-wah', { 1: 0.55 })],
      [o('fazer', 'swirl', { 2: 0.25, 3: 0.4 }, 2), o('cwo', 'tremolo flange')],
      [o('spring', 'surf', {}, 2), o('delay', 'slap')],
    ],
    master: [o('spring', 'widener', {}, 2), o('mother', 'hall', { 3: 0.16 })],
  },
  dnb: {
    tracks: [
      [o('punch', 'boom', {}, 2), o('punch', 'jab')],
      [o('nitro', 'band', {}, 2), o('nitro', 'underwater')],
      [o('mother', 'hall', { 3: 0.4 }, 2), o('grid', 'plate', { 3: 0.3 })],
      [o('delay', 'clean eighths', {}, 2), o('delay', 'long chain', { 2: 0.66 })],
    ],
    master: [o('mother', undefined, { 0: 0.35, 3: 0.14 }, 2), o('spring', 'widener')],
  },
  chiptune: {
    tracks: [
      [o('terminal', 'handheld', { 3: 0.35 }, 2), o('terminal', 'home computer', { 3: 0.3 })],
      [{ ...NONE, w: 2 }, o('terminal', 'home computer', { 3: 0.25 })],
      [o('phone', 'octave layer', { 3: 0.35 }, 2), o('delay', 'slap')],
      [o('delay', 'clean eighths', {}, 2), o('delay', 'crushed')],
    ],
    master: [o('terminal', '12 bit sampler', { 3: 0.18 }, 2), o('terminal', 'home computer', { 3: 0.15 })],
  },
  glitch: {
    tracks: [
      [o('terminal', 'telex', { 3: 0.35 }, 2), o('grid', 'grit', { 3: 0.4 })],
      [o('grid', 'grit', { 3: 0.35 }, 2), o('nitro', 'scratch')],
      [o('phone', 'bad signal', {}, 2), o('fazer', 'warble')],
      [o('cwo', 'ring', {}, 2), o('cwo', 'fold back', { 2: 0.55 }), o('delay', 'crushed')],
    ],
    master: [o('grid', 'grit', { 3: 0.18 }, 2), o('phone', 'bad signal', { 3: 0.25 })],
  },
}

/** params that may drift a little per song (discrete or exact ones stay put: sideband a / b / ring, phone
 *  unison / octave, punch rounds, terminal bits) */
const LOOSE: Record<RealFxId, Slot[]> = {
  cwo: [0, 1, 2],
  delay: [2, 3],
  fazer: [0, 1, 2, 3],
  grid: [0, 1, 2],
  mother: [0, 2],
  nitro: [0, 1, 3],
  phone: [1],
  punch: [0, 1],
  spring: [0, 1, 2],
  terminal: [2],
}

/** ceilings that keep generated songs out of runaway feedback / self-oscillation (the show may go there) */
const CEIL: Partial<Record<RealFxId, Partial<Record<Slot, number>>>> = {
  cwo: { 2: 0.75 },
  delay: { 2: 0.78 },
  grid: { 2: 0.8, 3: 0.5 },
  nitro: { 2: 0.8 },
  punch: { 1: 0.7 },
  spring: { 3: 0.6 },
  mother: { 3: 0.6 },
}

const r3 = (v: number): number => Math.round(v * 1000) / 1000

function cap(fx: FxId, p: FxParams): FxParams {
  const c = getFxDef(fx) ? CEIL[fx as RealFxId] : undefined
  return p.map((v, i) => r3(clamp(Math.min(v, c?.[i as Slot] ?? 1), 0, 1))) as FxParams
}

/** params of an option, with a little per-song drift on the loose ones */
function realize(opt: Option, rng: Rng, drift: number): FxParams {
  const def = getFxDef(opt.fx)
  if (!def) return [0.5, 0.5, 0.5, 0.5]
  const preset = opt.preset ? def.presets.find((p) => p.name === opt.preset) : undefined
  const p = resolveFxParams(def.id, preset?.params)
  for (const [k, v] of Object.entries(opt.set ?? {})) if (Number.isFinite(v)) p[Number(k) as Slot] = v as number
  for (const i of LOOSE[def.id]) p[i] = p[i] + rng.jitter() * drift
  return cap(def.id, p)
}

function choose(opts: Option[], rng: Rng): Option {
  return rng.weighted(
    opts,
    opts.map((x) => x.w),
  )
}

export interface SongFx {
  tracks: { fx: FxId; fxParams?: FxParams }[]
  masterFx: { id: FxId; params: FxParams }
}

/** the effects of a fresh song in `styleId` (rng: the song's own 'fx' stream) */
export function songFx(styleId: StyleId, rng: Rng): SongFx {
  const t = TABLE[styleId] ?? TABLE.lofi
  const tracks = t.tracks.map((opts, i) => {
    const r = rng.fork(`t${i}`)
    const opt = choose(opts, r)
    return opt.fx === 'none' ? { fx: 'none' as FxId } : { fx: opt.fx, fxParams: realize(opt, r, 0.04) }
  })
  const r = rng.fork('master')
  const m = choose(t.master, r)
  return { tracks, masterFx: { id: m.fx, params: realize(m, r, 0.03) } }
}

/** the style's signature effect per track (StylePreset.fx) */
export function signatureFx(styleId: StyleId): [FxId, FxId, FxId, FxId] {
  const t = TABLE[styleId] ?? TABLE.lofi
  return t.tracks.map((opts) => opts[0].fx) as [FxId, FxId, FxId, FxId]
}

/** a variation keeps its effects and leans their params a little; bigger amounts sometimes swap one for
 *  another of the style's choices (the master too) */
export function mutateFx(
  styleId: StyleId,
  tracks: readonly Track[],
  master: { id: FxId; params: FxParams } | undefined,
  amount: number,
  rng: Rng,
): { tracks: SongFx['tracks']; masterFx?: SongFx['masterFx'] } {
  const t = TABLE[styleId] ?? TABLE.lofi
  const out = tracks.map((tr, i) => {
    const r = rng.fork(`t${i}`)
    const opts = t.tracks[i] ?? [NONE]
    if (amount > 0.35 && opts.length > 1 && r.chance(amount * 0.3)) {
      const opt = choose(opts, r)
      return opt.fx === 'none' ? { fx: 'none' as FxId } : { fx: opt.fx, fxParams: realize(opt, r, 0.04) }
    }
    if (!getFxDef(tr.fx)) return { fx: tr.fx ?? 'none', fxParams: tr.fxParams?.slice() as FxParams | undefined }
    return { fx: tr.fx, fxParams: lean(tr.fx, resolveFxParams(tr.fx, tr.fxParams), amount, r) }
  })
  // a stored master stays (leaning a little); now and then a big variation picks another of the style's
  const r = rng.fork('master')
  let masterFx: SongFx['masterFx'] | undefined = master
    ? { id: master.id, params: resolveFxParams(master.id, master.params) }
    : undefined
  if (master && getFxDef(master.id)) {
    if (amount > 0.5 && r.chance(amount * 0.25)) {
      const m = choose(t.master, r)
      masterFx = { id: m.fx, params: realize(m, r, 0.03) }
    } else
      masterFx = { id: master.id, params: lean(master.id, resolveFxParams(master.id, master.params), amount * 0.6, r) }
  }
  return { tracks: out, masterFx }
}

function lean(fx: FxId, p: FxParams, amount: number, rng: Rng): FxParams {
  const def = getFxDef(fx)
  if (!def) return p
  const q = p.slice() as FxParams
  const c = CEIL[def.id]
  // a value already past its ceiling was set on purpose: lean around it, never clamp it down
  for (const i of LOOSE[def.id])
    q[i] = r3(clamp(q[i] + rng.jitter() * 0.08 * clamp(amount, 0, 1), 0, Math.max(c?.[i] ?? 1, p[i])))
  return q
}
