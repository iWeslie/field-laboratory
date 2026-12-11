// drum kits of the virtual OP–1 field (parity B10), pure data + editing rules (node-testable, no audio / screen
// imports). the field has two drum engines [M p.35]: the stereo drum sampler (each of the 24 keys plays its own in →
// out part of one long recording, with tuning, play mode, direction, pan, fade and gain [M p.36]) and dbox, a two
// oscillator drum synth where every key is a different sound [M p.37]. every kit here is ours: the sampler kits play
// a recording we synthesize (drum/render.ts), the dbox kits are knob settings. never te's content.

export type KitEngine = 'drum sampler' | 'dbox'
/** the drum sampler's play modes (orange): play to the out point (→|), only while the key is held, loop in → out
 *  while held. the field draws →| for the first [M p.36]; the other two icons are ours */
export type SamplerPlay = 'end' | 'gate' | 'loop'
export const SAMPLER_PLAYS: readonly SamplerPlay[] = ['end', 'gate', 'loop']
/** channel mode (shift + ochre tap): stereo L+R, or stacked: the recording's left (A) or right (B) as its own sound */
export type ChannelMode = 'stereo' | 'a' | 'b'
export const CHANNEL_MODES: readonly ChannelMode[] = ['stereo', 'a', 'b']
/** choke groups: 0 = none, 1–4 (a key cuts the sounding keys of its group with a micro fade-out [FW 1.6.2]) */
export const CHOKE_GROUPS = 4
export const KEYS = 24

export interface SamplerKey {
  /** coarse tuning, semitones −24..24 */
  tune: number
  /** fine tuning, cents −50..50 (blue tap) */
  fine: number
  /** in / out points as fractions of the whole recording (in < out) */
  in: number
  out: number
  play: SamplerPlay
  reverse: boolean
  /** −1..1 */
  pan: number
  /** fade amount 0..1 of the part, at the start (attack) or the end (release) */
  fade: number
  fadeMode: 'attack' | 'release'
  /** dB −18..12 */
  gain: number
  channel: ChannelMode
  choke: number
}

/** a dbox key: osc 1 pitch · waveform · envelope · cross modulation, shifted osc 2 pitch · waveform · envelope ·
 *  filter cutoff [M p.37], all 0..1 */
export interface DboxKey {
  pitch: number
  wave: number
  env: number
  mod: number
  pitch2: number
  wave2: number
  env2: number
  cutoff: number
  choke: number
}

export type DrumKitData =
  | { engine: 'drum sampler'; name: string; source: string; keys: SamplerKey[] }
  | { engine: 'dbox'; name: string; keys: DboxKey[] }

const clamp = (v: number, lo: number, hi: number): number => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo)
const clamp01 = (v: number): number => clamp(v, 0, 1)

/** the kit engine an engine id stands for (the original OP–1's dsynth drum engine plays as dbox here) */
export function kitEngine(engine: string | null | undefined): KitEngine {
  return engine === 'drum sampler' || engine === 'drum' || engine === 'sampler' ? 'drum sampler' : 'dbox'
}

// ---------------------------------------------------------------- the drum sampler

/** seconds of recording per key in our sources (24 parts = 12 s, like the original's drum sampler length) */
export const SLICE_SEC = 0.5

/** the key's own part of the recording: the slice it sits on, trimmed of the silence at the end */
export function defaultSamplerKey(k: number): SamplerKey {
  const a = k / KEYS
  return {
    tune: 0,
    fine: 0,
    in: a + 0.0004,
    out: a + (1 / KEYS) * 0.94,
    play: 'end',
    reverse: false,
    pan: 0,
    fade: 0,
    fadeMode: 'attack',
    gain: 0,
    channel: 'stereo',
    // the hats choke each other (keys 7 and 8 = closed / open hat)
    choke: k === 6 || k === 7 ? 1 : 0,
  }
}

/** the 24 voices of our recordings, in the field kit order (key 1 = kick … see midi/op1map DRUM_NOTES), then extras */
export const SOURCE_VOICES = [
  'kick',
  'kick2',
  'snare',
  'snare2',
  'rim',
  'clap',
  'hatClosed',
  'hatOpen',
  'tomLow',
  'tomHigh',
  'shaker',
  'ride',
  'crash',
  'perc',
  'fx',
  'cowbell',
  'conga',
  'clave',
  'tomMid',
  'zap',
  'blip',
  'snap',
  'lowPerc',
  'noise',
] as const
export type SourceVoice = (typeof SOURCE_VOICES)[number]

/** how a sampler kit's recording is made (drum/render.ts): its character */
export interface SourceRecipe {
  /** semitones */
  tune: number
  /** decay multiplier */
  decay: number
  /** saturation 0..1 */
  drive: number
  /** bit depth reduction 0 (none) .. 1 (6 bits) */
  crush: number
  /** low-pass tone 0 (dark) .. 1 (open) */
  tone: number
  /** a small room 0..1 */
  room: number
  /** noise floor (tape hiss / dust) 0..1 */
  hiss: number
  /** seed for the noise and the B side's variations */
  seed: number
}

/** our sampler kits (names and sounds ours) */
export const SAMPLER_SOURCES: Record<string, SourceRecipe> = {
  dust: { tune: -1, decay: 0.9, drive: 0.35, crush: 0.55, tone: 0.45, room: 0.1, hiss: 0.5, seed: 11 },
  garage: { tune: 0, decay: 1.1, drive: 0.25, crush: 0, tone: 0.75, room: 0.45, hiss: 0.05, seed: 23 },
  house: { tune: 0, decay: 1, drive: 0.4, crush: 0, tone: 0.9, room: 0.15, hiss: 0, seed: 37 },
  paper: { tune: 3, decay: 0.6, drive: 0.1, crush: 0.2, tone: 0.65, room: 0.05, hiss: 0.1, seed: 41 },
  room: { tune: -2, decay: 1.2, drive: 0.15, crush: 0, tone: 0.7, room: 0.85, hiss: 0.02, seed: 53 },
  'tape kit': { tune: -1, decay: 1, drive: 0.6, crush: 0.1, tone: 0.5, room: 0.25, hiss: 0.35, seed: 67 },
  wood: { tune: 2, decay: 0.75, drive: 0.05, crush: 0, tone: 0.8, room: 0.3, hiss: 0, seed: 71 },
}
export const SAMPLER_KIT_NAMES = Object.keys(SAMPLER_SOURCES)

export function samplerKit(name: string): DrumKitData {
  const source = SAMPLER_SOURCES[name] ? name : SAMPLER_KIT_NAMES[0]
  return {
    engine: 'drum sampler',
    name: source,
    source,
    keys: Array.from({ length: KEYS }, (_, k) => defaultSamplerKey(k)),
  }
}

// ---------------------------------------------------------------- dbox

/** dbox scales (shared with the voice and the screen) */
export const dboxFreq = (v: number): number => 30 * Math.pow(2, clamp01(v) * 8)
/** osc 2 pitch: a ratio of osc 1, 1/8 · 1/2 · 1/1 at the FREQ knob's marks [M p.37] */
export const dboxRatio = (v: number): number => {
  const x = clamp01(v)
  return x < 0.5 ? Math.pow(2, -3 + 4 * x) : Math.pow(2, -1 + 2 * (x - 0.5))
}
export type DboxWave = 'sine' | 'square' | 'sawtooth' | 'noise'
/** the waveform slider: sine at the bottom, square, saw at the top [M p.37]; the very top is noise (ours) */
export const dboxWave = (v: number): DboxWave =>
  v < 0.3 ? 'sine' : v < 0.6 ? 'square' : v < 0.875 ? 'sawtooth' : 'noise'
/** the env knob runs SHORT → LONG DECAY (top) → ATTACK [M p.37]: decay, attack seconds and the pitch drop (octaves)
 *  that makes the short side punchy */
export function dboxEnv(v: number): { attack: number; decay: number; drop: number } {
  const x = clamp01(v)
  if (x <= 0.5) return { attack: 0.0008, decay: 0.012 + Math.pow(x / 0.5, 2) * 1.4, drop: (0.5 - x) * 4 }
  return { attack: 0.0008 + Math.pow((x - 0.5) / 0.5, 2) * 0.5, decay: 1.412, drop: 0 }
}
/** the big MODE knob: cross modulation mode 0–7 */
export const dboxMode = (v: number): number => Math.max(0, Math.min(7, Math.round(clamp01(v) * 7)))
export const MOD_NAMES = ['mix', 'ring', 'fm', 'fm deep', 'am', 'noise', 'ring + fm', 'metal'] as const
export const dboxCutoff = (v: number): number => 60 * Math.pow(2, clamp01(v) * 8.3)

/** the inverse of dboxFreq (a pitch in hz → knob) */
const fk = (hz: number): number => clamp01(Math.log2(hz / 30) / 8)
/** an env knob for a decay on the short side */
const dk = (sec: number): number => clamp01(0.5 * Math.sqrt(Math.max(0, sec - 0.012) / 1.4))
const D = (
  pitch: number,
  wave: number,
  env: number,
  mod: number,
  pitch2: number,
  wave2: number,
  env2: number,
  cutoff: number,
  choke = 0,
): DboxKey => ({ pitch, wave, env, mod, pitch2, wave2, env2, cutoff, choke })

/** the 24 base sounds (kit order), each kit leans them its own way */
const DBOX_BASE: DboxKey[] = [
  D(fk(52), 0.1, dk(0.42), 0, 0.5, 0.1, dk(0.02), 0.55), // kick
  D(fk(44), 0.1, dk(0.9), 0, 0.5, 0.1, dk(0.05), 0.45), // deep kick
  D(fk(190), 0.1, dk(0.12), 5 / 7, 1, 0.95, dk(0.2), 0.85), // snare
  D(fk(240), 0.45, dk(0.08), 5 / 7, 1, 0.95, dk(0.14), 0.9), // tight snare
  D(fk(1700), 0.1, dk(0.03), 1 / 7, 0.8, 0.45, dk(0.03), 0.9), // rim
  D(fk(1100), 0.95, dk(0.14), 0, 0.8, 0.95, dk(0.18), 0.8), // clap
  D(fk(7000), 0.95, dk(0.05), 7 / 7, 0.9, 0.45, dk(0.05), 1, 1), // closed hat
  D(fk(7000), 0.95, dk(0.38), 7 / 7, 0.9, 0.45, dk(0.4), 1, 1), // open hat
  D(fk(95), 0.1, dk(0.34), 0, 0.5, 0.1, dk(0.05), 0.6), // low tom
  D(fk(150), 0.1, dk(0.26), 0, 0.5, 0.1, dk(0.05), 0.65), // high tom
  D(fk(6000), 0.95, dk(0.07), 0, 0.5, 0.95, dk(0.06), 0.95), // shaker
  D(fk(1040), 0.45, 0.48, 7 / 7, 0.9, 0.45, 0.45, 0.95), // ride
  D(fk(4500), 0.95, 0.5, 7 / 7, 0.85, 0.45, 0.5, 1), // crash
  D(fk(540), 0.45, dk(0.18), 1 / 7, 0.85, 0.45, dk(0.18), 0.8), // perc
  D(fk(400), 0.95, 0.85, 2 / 7, 0.3, 0.1, 0.8, 0.7), // fx swell
  D(fk(560), 0.45, dk(0.16), 1 / 7, 0.88, 0.45, dk(0.16), 0.75), // cowbell
  D(fk(210), 0.1, dk(0.2), 2 / 7, 0.75, 0.1, dk(0.03), 0.7), // conga
  D(fk(2500), 0.1, dk(0.05), 0, 0.5, 0.1, dk(0.02), 1), // clave
  D(fk(120), 0.1, dk(0.3), 0, 0.5, 0.1, dk(0.05), 0.62), // mid tom
  D(fk(900), 0.7, dk(0.15), 3 / 7, 0.2, 0.1, dk(0.1), 0.85), // zap
  D(fk(1500), 0.1, dk(0.06), 2 / 7, 1, 0.1, dk(0.06), 0.9), // blip
  D(fk(1800), 0.95, dk(0.06), 4 / 7, 0.7, 0.1, dk(0.05), 0.88), // snap
  D(fk(70), 0.45, dk(0.2), 2 / 7, 0.5, 0.1, dk(0.1), 0.4), // low perc
  D(fk(3000), 0.95, dk(0.6), 0, 0.5, 0.95, dk(0.6), 0.6), // noise
]

interface DboxLean {
  /** knob offsets */
  pitch: number
  env: number
  cutoff: number
  /** mode bias (added, wraps within 0..7) */
  mod: number
  /** waveform push toward square / saw on the tonal keys */
  wave: number
}

/** our dbox kits (names ours) */
export const DBOX_LEANS: Record<string, DboxLean> = {
  boom: { pitch: -0.02, env: 0.06, cutoff: -0.1, mod: 0, wave: 0 },
  club: { pitch: 0, env: 0, cutoff: 0, mod: 0, wave: 0 },
  electro: { pitch: 0.02, env: -0.03, cutoff: 0.02, mod: 1, wave: 0.2 },
  metal: { pitch: 0.05, env: 0.02, cutoff: 0.05, mod: 3, wave: 0.15 },
  snap: { pitch: 0.03, env: -0.07, cutoff: 0.05, mod: 0, wave: 0 },
  tin: { pitch: 0.08, env: -0.04, cutoff: 0.08, mod: 2, wave: 0.3 },
  zinc: { pitch: -0.04, env: 0.03, cutoff: -0.04, mod: 6, wave: 0.1 },
}
export const DBOX_KIT_NAMES = Object.keys(DBOX_LEANS)

export function dboxKit(name: string): DrumKitData {
  const n = DBOX_LEANS[name] ? name : DBOX_KIT_NAMES[1]
  const l = DBOX_LEANS[n]
  const keys = DBOX_BASE.map((b): DboxKey => {
    const tonal = b.wave < 0.3
    // modulated keys lean to the kit's modes (1–7); plain ones stay plain
    const mode = b.mod > 0 ? 1 + ((dboxMode(b.mod) - 1 + l.mod) % 7) : 0
    return {
      ...b,
      pitch: clamp01(b.pitch + l.pitch),
      env: b.env <= 0.5 ? clamp(b.env + l.env, 0, 0.5) : b.env,
      cutoff: clamp01(b.cutoff + l.cutoff),
      mod: mode / 7,
      wave: tonal && l.wave > 0.12 ? clamp01(b.wave + l.wave + 0.2) : b.wave,
    }
  })
  return { engine: 'dbox', name: n, keys }
}

/** the kits the browser lists per drum engine [M p.35] */
export const KIT_NAMES: Record<KitEngine, readonly string[]> = {
  dbox: DBOX_KIT_NAMES,
  'drum sampler': SAMPLER_KIT_NAMES,
}

/** a kit by engine and name (an unknown name: the engine's first kit) */
export function makeKit(engine: string, name?: string): DrumKitData {
  const e = kitEngine(engine)
  return e === 'dbox' ? dboxKit(name ?? 'club') : samplerKit(name ?? SAMPLER_KIT_NAMES[0])
}

/** a deep copy (presets hold kits by value: snapshots, revert) */
export function cloneKit(k: DrumKitData): DrumKitData {
  return k.engine === 'dbox'
    ? { ...k, keys: k.keys.map((x) => ({ ...x })) }
    : { ...k, keys: k.keys.map((x) => ({ ...x })) }
}

/** is this a usable kit (stored data from another version is dropped) */
export function validKit(k: unknown): k is DrumKitData {
  if (!k || typeof k !== 'object') return false
  const x = k as DrumKitData
  return (x.engine === 'dbox' || x.engine === 'drum sampler') && Array.isArray(x.keys) && x.keys.length === KEYS
}

// ---------------------------------------------------------------- editing (the encoders on the T1 page)

/** knob travel for one step of a stepped value (one encoder detent) */
export const DETENT = 0.05
/** in / out movement per knob travel: the main view, and the zoomed view [M p.36] */
export const POINT_COARSE = 0.12
export const POINT_FINE = 0.006
const MIN_PART = 0.0015

/** what a drum sampler key's T1 knob turn means */
export type SamplerParam = 'tune' | 'fine' | 'in' | 'out' | 'play' | 'reverse' | 'pan' | 'fade' | 'gain'
/** blue · ochre · gray · orange, plain and shifted [M p.36]; blue with fine tuning (blue tap) = fine */
export function samplerParam(i: number, shift: boolean, fine: boolean): SamplerParam {
  if (shift) return (['reverse', 'pan', 'fade', 'gain'] as const)[i]
  if (i === 0 && fine) return 'fine'
  return (['tune', 'in', 'out', 'play'] as const)[i]
}

/** a turn by `delta` (knob travel) or `steps` (detents) on a sampler key; zoom = the in / out point is zoomed */
export function editSamplerKey(
  k: SamplerKey,
  param: SamplerParam,
  delta: number,
  steps: number,
  zoom = false,
): SamplerKey {
  const span = zoom ? POINT_FINE : POINT_COARSE
  switch (param) {
    case 'tune':
      return steps ? { ...k, tune: clamp(Math.round(k.tune) + steps, -24, 24) } : k
    case 'fine':
      return steps ? { ...k, fine: clamp(Math.round(k.fine) + steps, -50, 50) } : k
    case 'in':
      return { ...k, in: clamp(k.in + delta * span, 0, k.out - MIN_PART) }
    case 'out':
      return { ...k, out: clamp(k.out + delta * span, k.in + MIN_PART, 1) }
    case 'play': {
      if (!steps) return k
      const i = clamp(SAMPLER_PLAYS.indexOf(k.play) + steps, 0, SAMPLER_PLAYS.length - 1)
      return { ...k, play: SAMPLER_PLAYS[i] }
    }
    case 'reverse':
      return steps ? { ...k, reverse: steps > 0 } : k
    case 'pan':
      return { ...k, pan: clamp(k.pan + delta * 2, -1, 1) }
    case 'fade':
      return { ...k, fade: clamp01(k.fade + delta) }
    case 'gain':
      return steps ? { ...k, gain: clamp(Math.round(k.gain) + steps, -18, 12) } : k
  }
}

/** the knob angle a sampler param shows */
export function samplerKnob(k: SamplerKey, param: SamplerParam): number {
  switch (param) {
    case 'tune':
      return (k.tune + 24) / 48
    case 'fine':
      return (k.fine + 50) / 100
    case 'in':
      return k.in
    case 'out':
      return k.out
    case 'play':
      return (SAMPLER_PLAYS.indexOf(k.play) + 0.5) / SAMPLER_PLAYS.length
    case 'reverse':
      return k.reverse ? 1 : 0
    case 'pan':
      return (k.pan + 1) / 2
    case 'fade':
      return k.fade
    case 'gain':
      return (k.gain + 18) / 30
  }
}

/** params whose turn goes in detents (the rest move smoothly) */
export const STEPPED: ReadonlySet<SamplerParam> = new Set(['tune', 'fine', 'play', 'reverse', 'gain'])

export type DboxParam = keyof Omit<DboxKey, 'choke'>
/** pitch · waveform · envelope · cross mod; shifted: osc 2 pitch · waveform · envelope · filter cutoff [M p.37] */
export function dboxParam(i: number, shift: boolean): DboxParam {
  return shift ? (['pitch2', 'wave2', 'env2', 'cutoff'] as const)[i] : (['pitch', 'wave', 'env', 'mod'] as const)[i]
}

export function editDboxKey(k: DboxKey, param: DboxParam, delta: number, steps: number): DboxKey {
  // the mode knob clicks through 0–7
  if (param === 'mod') return steps ? { ...k, mod: clamp(dboxMode(k.mod) + steps, 0, 7) / 7 } : k
  return { ...k, [param]: clamp01(k[param] + delta) }
}

/** shift + tap ochre: stereo L+R → stacked A → stacked B [M p.36] */
export function nextChannel(c: ChannelMode): ChannelMode {
  return CHANNEL_MODES[(CHANNEL_MODES.indexOf(c) + 1) % CHANNEL_MODES.length]
}

/** the next choke group (none → 1 … 4 → none) */
export function nextChoke(g: number): number {
  return (Math.round(g) + 1) % (CHOKE_GROUPS + 1)
}

/** replace one key of a kit */
export function withKey<K extends DrumKitData>(
  kit: K,
  index: number,
  f: (k: K['keys'][number]) => K['keys'][number],
): K {
  if (index < 0 || index >= KEYS) return kit
  const keys = [...kit.keys] as K['keys']
  keys[index] = f(kit.keys[index] as K['keys'][number])
  return { ...kit, keys } as K
}

/** keys that a hit on `key` chokes: every other key in its group (none for group 0) */
export function chokedBy(kit: DrumKitData, key: number): number[] {
  const g = kit.keys[key]?.choke ?? 0
  if (!g) return []
  const out: number[] = []
  kit.keys.forEach((k, i) => {
    if (i !== key && k.choke === g) out.push(i)
  })
  return out
}

/** the playback a sampler key asks for: buffer offset / length (seconds of the recording) and rate */
export function samplerPlayback(k: SamplerKey, duration: number): { offset: number; length: number; rate: number } {
  const a = clamp01(Math.min(k.in, k.out))
  const b = clamp01(Math.max(k.in, k.out))
  const rate = Math.pow(2, (k.tune + k.fine / 100) / 12)
  // reversed: the reversed recording, read from the mirrored point
  const offset = (k.reverse ? 1 - b : a) * duration
  return { offset, length: Math.max(0.001, (b - a) * duration), rate }
}

// ---------------------------------------------------------------- the drum envelope (T2) [M p.38]

/** the transient processor: attack · gain · release · timing → seconds / dB */
export function drumEnvelope(env: readonly number[]): {
  attack: number
  boost: number
  gainDb: number
  hold: number
  release: number
} {
  const a = clamp01(env[0] ?? 0.5)
  const g = clamp01(env[1] ?? 0.5)
  const r = clamp01(env[2] ?? 0.5)
  const t = clamp01(env[3] ?? 0.5)
  return {
    // low attack = a sharp, boosted transient; high = a soft swell
    attack: 0.0005 + Math.pow(a, 2) * 0.09,
    boost: a < 0.3 ? (0.3 - a) * 2.5 : 0,
    gainDb: (g - 0.5) * 24,
    // timing: how long the body holds before the release starts (the whole shape's timing)
    hold: 0.02 + Math.pow(t, 2) * 2.4,
    // release: the tail's time constant
    release: 0.006 + Math.pow(r, 2) * 1.4,
  }
}
