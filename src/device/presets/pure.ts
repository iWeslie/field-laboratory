// pure preset logic (parity B5/B6), no audio or screen imports so node tests can run it: factory preset →
// device preset, the preset → preview sound, randomize, the browser's lists and the play mode page's steps.
import type { FxId, LfoId } from '../../core/types'
import {
  DEFAULT_ALT,
  NEUTRAL,
  PLAY_MODES,
  type PlayMode,
  type Quad,
  type SoundSpec,
  playModeValue,
} from '../../audio/sound'
import { DRUM_KITS, SYNTH_PRESETS, type FactoryPreset } from '../../music/presets'
import { type SoundMode, type SoundPreset, defaultPreset } from '../model'
import { makeKit } from '../drum/kits'

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

/** the engine browser's lists [M pp.9, 11, 35]: the 14 synth engines (amp since fw 1.6.0, B17), then the snapshot and user folders */
export const SYNTH_ENGINES = [
  'amp',
  'cluster',
  'digital',
  'dimension',
  'dna',
  'drwave',
  'dsynth',
  'fm',
  'phase',
  'pulse',
  'sampler',
  'string',
  'vocoder',
  'voltage',
] as const
export const SYNTH_FOLDERS = ['snapshot', 'user'] as const
export const DRUM_ENGINES = ['dbox', 'drum sampler'] as const
export const FX_IDS: readonly FxId[] = [
  'cwo',
  'delay',
  'fazer',
  'grid',
  'mother',
  'nitro',
  'phone',
  'punch',
  'spring',
  'terminal',
]
/** the field's lfos (bend / crank are the original OP–1's) */
export const LFO_IDS: readonly LfoId[] = ['element', 'midi', 'random', 'tremolo', 'value', 'velocity']

/** the list's capitals for an id */
export function listLabel(id: string): string {
  if (id === 'drwave') return 'DR WAVE'
  if (id === 'drum sampler') return 'DRUM'
  return id.toUpperCase()
}

/** a factory preset as the device stores it */
export function fromFactory(
  f: FactoryPreset,
  fxDefaults: (id: FxId) => Quad = () => [...NEUTRAL] as Quad,
): SoundPreset {
  const fx: FxId = f.fx ?? 'none'
  const p = defaultPreset(f.engine)
  return {
    ...p,
    name: f.name,
    params: {
      engine: [...f.params] as Quad,
      envelope: [...f.env] as Quad,
      fx: f.fxParams ? ([...f.fxParams] as Quad) : fx === 'none' ? ([...NEUTRAL] as Quad) : fxDefaults(fx),
      lfo: [...NEUTRAL] as Quad,
    },
    fx,
    fxOn: true,
    lfo: f.lfo ?? 'tremolo',
    lfoOn: !!f.lfo,
    playMode: f.playMode ?? 'poly',
    portamento: f.portamento ?? 0,
    volume: f.volume ?? 0.8,
    alt: f.alt ? { engine: [...f.alt] as Quad } : undefined,
  }
}

/** a drum kit as a preset: the four modules, the kit's 24 keys in the engine module (B10, drum/kits.ts) */
export function fromKit(engine: string, kit: string): SoundPreset {
  const data = makeKit(engine, kit)
  return { ...defaultPreset(data.engine), name: data.name, kit: data }
}

/** what the preview synth plays for a preset (engine: the preset's, else the track's) */
export function specOf(p: SoundPreset, trackEngine?: string): SoundSpec {
  return {
    engine: p.engine ?? trackEngine ?? 'fm',
    params: [...p.params.engine] as Quad,
    alt: [...(p.alt?.engine ?? DEFAULT_ALT)] as Quad,
    env: [...p.params.envelope] as Quad,
    playMode: PLAY_MODES.includes(p.playMode) ? p.playMode : 'poly',
    portamento: clamp01(p.portamento),
    bendRange: clamp01(p.bendRange),
    volume: clamp01(p.volume),
    ...(p.sample ? { sample: p.sample } : {}),
  }
}

/** the random preset generator (shift + drop) [M p.9, FW 1.6.0]: new engine knobs, a playable envelope, new
 *  effect params; the engine, effect and lfo choice stay */
export function randomized(p: SoundPreset, rnd: () => number = Math.random): SoundPreset {
  const r4 = (): Quad => [rnd(), rnd(), rnd(), rnd()]
  // envelope: mostly quick attacks, a sustain that holds, releases that don't ring forever
  const env: Quad = [Math.pow(rnd(), 2.2) * 0.8, 0.2 + rnd() * 0.6, 0.2 + rnd() * 0.7, 0.1 + rnd() * 0.6]
  return {
    ...p,
    name: undefined,
    params: { ...p.params, engine: r4(), envelope: env, fx: r4() },
    alt: p.alt?.engine ? { ...p.alt, engine: r4() } : p.alt,
  }
}

/** right-hand entries of the preset browser for a left entry (user: the user / custom folder's presets, B15) */
export function presetEntries(
  mode: SoundMode,
  left: string,
  snapshots: readonly { name: string; preset: SoundPreset }[],
  user: readonly { name: string; preset: SoundPreset }[] = [],
): { name: string; preset: () => SoundPreset }[] {
  if (left === 'snapshot') return snapshots.map((s) => ({ name: s.name, preset: () => ({ ...s.preset }) }))
  if (left === 'user' || isFolderId(left))
    return user.map((u) => ({ name: u.name, preset: () => ({ ...u.preset, name: u.name }) }))
  if (mode === 'drum') return (DRUM_KITS[left] ?? []).map((k) => ({ name: k, preset: () => fromKit(left, k) }))
  return (SYNTH_PRESETS[left] ?? []).map((f) => ({ name: f.name, preset: () => fromFactory(f) }))
}

/** a custom user folder's id in the preset browser's left list (B15) */
export const FOLDER_PREFIX = 'folder:'
export const isFolderId = (id: string): boolean => id.startsWith(FOLDER_PREFIX)

/** the preset browser's left list: engines, the snapshot and user folders and the custom user folders, in the
 *  alphabetical order of their labels as the manual's p.10 list shows (… SAMPLER, SNAPSHOT, STRING, USER, VOCODER) */
export function presetLefts(mode: SoundMode, folders: readonly { id: string; name: string }[] = []): string[] {
  const base = mode === 'drum' ? [...DRUM_ENGINES, 'snapshot', 'user'] : [...SYNTH_ENGINES, ...SYNTH_FOLDERS]
  const names = new Map<string, string>(folders.map((f) => [FOLDER_PREFIX + f.id, f.name.toUpperCase()]))
  const label = (id: string): string => names.get(id) ?? listLabel(id)
  return [...base, ...names.keys()].sort((a, b) => (label(a) < label(b) ? -1 : label(a) > label(b) ? 1 : 0))
}

/** the engine browser's list */
export function engineList(mode: SoundMode): string[] {
  return mode === 'drum' ? [...DRUM_ENGINES] : [...SYNTH_ENGINES]
}

/** knob travel per list row / play mode step (the field's encoders click once per row) */
export const ROW = 0.05

/** turn deltas into whole steps, keeping the remainder (one detent = one row) */
export function steps(acc: { v: number }, delta: number, row = ROW): number {
  acc.v += delta
  const n = acc.v > 0 ? Math.floor(acc.v / row) : Math.ceil(acc.v / row)
  acc.v -= n * row
  return n
}

/** the play mode after `n` steps from `m` (clamped to the list) */
export function stepPlayMode(m: PlayMode, n: number): PlayMode {
  const i = Math.max(0, Math.min(PLAY_MODES.length - 1, PLAY_MODES.indexOf(m) + n))
  return PLAY_MODES[i]
}

export { playModeValue }
