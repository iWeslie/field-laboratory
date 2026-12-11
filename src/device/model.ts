// the device model (parity B2): what the OP–1 field *holds*, apart from what its screen shows (state.ts holds
// that). sounds per mode (synth and drum slots 1–8, a preset per slot), octave, velocity mode, tempo, the mixer and
// the tape transport state. local input (dispatch.ts) writes here first and then reaches the preview engine and
// the midi out; screens and later batches (tape, presets, sequencers, mixer pages) read from here.
//
// the store is plain data: every change goes through the exported functions below, so later batches add a
// function, not a reducer. sounds, octave, velocity and tempo persist (the field saves everything by itself,
// [M p.5]); the mixer and the tape follow the loaded song, and runtime flags (armed) never persist.
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import type { FxId, LfoId, Song } from '../core/types'
import { KIND_ENVELOPE, legacyParams } from '../audio/sound'
import type { DrumKitData } from './drum/kits'

export type TrackIndex = 0 | 1 | 2 | 3
export type SoundMode = 'synth' | 'drum'
/** the four pages of a sound (T1–T4 in synth / drum mode) */
export type SoundPage = 'engine' | 'envelope' | 'fx' | 'lfo'
export type PlayMode = 'poly' | 'mono' | 'legato' | 'unison'
export type Quad = [number, number, number, number]
/** tempo sync (ochre on the tempo page); 'sixteenth' = po sync's 1/16 pulse (shift + ochre) */
export type SyncMode = 'free' | 'beat' | 'midi' | 'po' | 'sixteenth'
export type VelocityMode = 'off' | 'soft' | 'hard'

/** one preset slot: engine + its four params, envelope, effect, lfo, play mode (the envelope's shifted page) */
export interface SoundPreset {
  /** engine id (SynthEngineId / DrumEngineId); null = whatever the mapped track plays */
  engine: string | null
  /** the four knob values per page, 0..1 (encoder order blue · ochre · gray · orange) */
  params: Record<SoundPage, Quad>
  fx: FxId | null
  fxOn: boolean
  lfo: LfoId | null
  lfoOn: boolean
  playMode: PlayMode
  portamento: number
  bendRange: number
  volume: number
  /** the preset's name in the browser (B5); missing = an edited / seeded sound */
  name?: string
  /** shifted knob layers per page (B6: sampler direction · fine tune · loop fade · gain, dsynth osc 2) */
  alt?: Partial<Record<SoundPage, Quad>>
  /** a drum preset's kit: every key's settings (B10, drum/kits.ts); missing = the engine's first kit */
  kit?: DrumKitData
  /** the sampler engine's user sample (B11, audio/samples.ts): sampled from the input, a dropped file or a tape clip */
  sample?: string
}

export interface InstrumentModel {
  /** the selected slot 0..7 (sound keys 1–8) */
  slot: number
  presets: SoundPreset[]
  /** the preview track that plays this mode's sound when the slot maps to none (settings.slots) */
  track: TrackIndex
  /** the selected sequencer (B7) and whether it runs */
  sequencer: string | null
  seqOn: boolean
}

export interface MixerModel {
  /** tape track levels 0..1 (mixer T1, encoders) */
  level: Quad
  /** pans -1..1 (shift + encoders) */
  pan: Quad
  muted: [boolean, boolean, boolean, boolean]
  /** B8: bands = the low / mid / high toggles (taps on the eq page), on = the whole eq */
  eq: { low: number; mid: number; high: number; amount: number; on: boolean; bands: [boolean, boolean, boolean] }
  masterFxOn: boolean
  /** B8: master out left / right levels (blue / ochre), drive (gray), release (orange) */
  out: { volume: number; balance: number; link: boolean; drive: number; release: number; left: number; right: number }
}

export interface TempoModel {
  bpm: number
  sync: SyncMode
  metronome: { on: boolean; level: number; sound: number }
}

export interface TapeModel {
  /** tape 0..7 (tape browser, B12) */
  tape: number
  /** selected tape track (T1–T4 in tape mode) */
  track: TrackIndex
  /** loop points in steps (tricks 1 / 2), loop on (trick 3) */
  loop: { in: number | null; out: number | null; on: boolean }
  /** 1 = normal; gray encoder on the tape page (B3) */
  speed: number
  reverse: boolean
  /** shift + ● armed the deck: ▶ starts the recording (count-in, B3) */
  armed: boolean
  /** shift + ■ grid resolution in steps (16 = one bar … 2 = 1/8 note) */
  grid: number
  /** tape + ← / tape + → presses (B4 replaces these counters with the 7-stage undo stack) */
  undos: number
  redos: number
}

export interface DeviceModel {
  synth: InstrumentModel
  drum: InstrumentModel
  /** octave per mode, −4..4 (← / → in synth mode) */
  octave: Record<SoundMode, number>
  velocity: VelocityMode
  tempo: TempoModel
  mixer: MixerModel
  tape: TapeModel
  /** the song the mixer / tape / mapped presets were last seeded from */
  songId: string | null
}

// ---------------------------------------------------------------- defaults

export const SLOT_COUNT = 8
export const OCTAVE_RANGE = 4
const DEFAULT_SYNTH_ENGINES = ['dimension', 'string', 'fm', 'cluster', 'digital', 'drwave', 'phase', 'pulse']
const DEFAULT_DRUM_ENGINES = [
  'drum sampler',
  'dbox',
  'dsynth',
  'drum sampler',
  'dbox',
  'drum sampler',
  'dsynth',
  'drum sampler',
]

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
const clampPan = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(-1, v)) : 0)
const isTrack = (t: unknown): t is TrackIndex => t === 0 || t === 1 || t === 2 || t === 3

export function defaultPreset(engine: string | null = null): SoundPreset {
  return {
    engine,
    params: {
      engine: [0.5, 0.5, 0.5, 0.5],
      envelope: [0.5, 0.5, 0.5, 0.5],
      fx: [0.5, 0.5, 0.5, 0.5],
      lfo: [0.5, 0.5, 0.5, 0.5],
    },
    fx: null,
    fxOn: true,
    lfo: null,
    lfoOn: true,
    playMode: 'poly',
    portamento: 0,
    bendRange: 0.5,
    volume: 0.8,
  }
}

export function initialModel(): DeviceModel {
  return {
    synth: {
      slot: 0,
      presets: DEFAULT_SYNTH_ENGINES.map((e) => defaultPreset(e)),
      track: 1,
      sequencer: null,
      seqOn: false,
    },
    drum: {
      slot: 0,
      presets: DEFAULT_DRUM_ENGINES.map((e) => defaultPreset(e)),
      track: 0,
      sequencer: null,
      seqOn: false,
    },
    octave: { synth: 0, drum: 0 },
    velocity: 'off',
    tempo: { bpm: 120, sync: 'free', metronome: { on: false, level: 0.6, sound: 0 } },
    mixer: {
      level: [0.8, 0.8, 0.8, 0.8],
      pan: [0, 0, 0, 0],
      muted: [false, false, false, false],
      eq: { low: 0.5, mid: 0.5, high: 0.5, amount: 0.82, on: true, bands: [true, true, true] },
      masterFxOn: true,
      out: { volume: 0.8, balance: 0.5, link: true, drive: 0.28, release: 0.24, left: 0.8, right: 0.8 },
    },
    tape: {
      tape: 0,
      track: 0,
      loop: { in: null, out: null, on: false },
      speed: 1,
      reverse: false,
      armed: false,
      grid: 16,
      undos: 0,
      redos: 0,
    },
    songId: null,
  }
}

type Persisted = Pick<DeviceModel, 'synth' | 'drum' | 'octave' | 'velocity' | 'tempo'>

function storage() {
  return createJSONStorage<Persisted>(() => {
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage?.setItem === 'function') return localStorage
    } catch {
      /* blocked */
    }
    const none: StateStorage = {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    }
    return none
  })
}

export const useDeviceModel = create<DeviceModel>()(
  persist(() => initialModel(), {
    name: 'field-lab-device',
    version: 1,
    storage: storage(),
    partialize: (s): Persisted => ({
      synth: s.synth,
      drum: s.drum,
      octave: s.octave,
      velocity: s.velocity,
      tempo: s.tempo,
    }),
    // a stored model from another version only keeps what still fits
    merge: (stored, current) => {
      const p = (stored ?? {}) as Partial<Persisted>
      const ok = (m: unknown): m is InstrumentModel =>
        !!m &&
        typeof m === 'object' &&
        Array.isArray((m as InstrumentModel).presets) &&
        (m as InstrumentModel).presets.length === SLOT_COUNT
      return {
        ...current,
        synth: ok(p.synth) ? p.synth : current.synth,
        drum: ok(p.drum) ? p.drum : current.drum,
        octave: p.octave && typeof p.octave.synth === 'number' ? p.octave : current.octave,
        velocity: p.velocity ?? current.velocity,
        tempo: p.tempo && typeof p.tempo.bpm === 'number' ? { ...current.tempo, ...p.tempo } : current.tempo,
      }
    },
  }),
)

const get = (): DeviceModel => useDeviceModel.getState()
const set = (patch: Partial<DeviceModel>): void => {
  useDeviceModel.setState(patch)
}

// ---------------------------------------------------------------- sounds ↔ tracks

/** program number of a slot (0–7 synth, 8–15 drum), as in settings.slots */
export function programOf(mode: SoundMode, slot: number): number {
  return (mode === 'drum' ? 8 : 0) + Math.max(0, Math.min(SLOT_COUNT - 1, Math.round(slot)))
}

/** the preview track a slot is mapped to by settings.slots (program per track), or null */
export function trackForSlot(mode: SoundMode, slot: number, slots: readonly number[]): TrackIndex | null {
  const program = programOf(mode, slot)
  const t = slots.findIndex((p) => p === program)
  return isTrack(t) ? t : null
}

/** the slot a track's program selects ({mode, slot}), null when its program is out of range */
export function slotForTrack(track: TrackIndex, slots: readonly number[]): { mode: SoundMode; slot: number } | null {
  const p = slots[track]
  if (!Number.isInteger(p) || p < 0 || p > 15) return null
  return p >= 8 ? { mode: 'drum', slot: p - 8 } : { mode: 'synth', slot: p }
}

/** the track that plays `mode`'s current sound: the selected slot's mapped track, else the mode's last track */
export function instrumentTrack(mode: SoundMode, slots: readonly number[]): TrackIndex {
  const m = get()[mode]
  return trackForSlot(mode, m.slot, slots) ?? m.track
}

export function currentPreset(mode: SoundMode): SoundPreset {
  const m = get()[mode]
  return m.presets[m.slot] ?? defaultPreset()
}

function patchInstrument(mode: SoundMode, f: (m: InstrumentModel) => Partial<InstrumentModel>): void {
  const m = get()[mode]
  set({ [mode]: { ...m, ...f(m) } } as Partial<DeviceModel>)
}

function patchPreset(mode: SoundMode, slot: number, f: (p: SoundPreset) => Partial<SoundPreset>): void {
  patchInstrument(mode, (m) => {
    const presets = [...m.presets]
    const p = presets[slot] ?? defaultPreset()
    presets[slot] = { ...p, ...f(p) }
    return { presets }
  })
}

/** replace a slot's whole preset (B5: loading from the browser, snapshots, revert) */
export function setPreset(mode: SoundMode, slot: number, preset: SoundPreset): void {
  if (slot < 0 || slot >= SLOT_COUNT) return
  patchPreset(mode, slot, () => preset)
}

/** change part of a slot's preset (B5/B6 module toggles, the play mode page, shifted layers) */
export function updatePreset(mode: SoundMode, slot: number, f: (p: SoundPreset) => Partial<SoundPreset>): void {
  if (slot < 0 || slot >= SLOT_COUNT) return
  patchPreset(mode, slot, f)
}

/** sound keys 1–8 in synth / drum mode (B5 adds the preset browser and saving) */
export function selectSlot(mode: SoundMode, slot: number): void {
  const s = Math.max(0, Math.min(SLOT_COUNT - 1, Math.round(slot)))
  if (get()[mode].slot !== s) patchInstrument(mode, () => ({ slot: s }))
}

/** the device's one live sound moved to `track` (a mode key here, a show's focus cue, midi): remember it */
export function noteFocus(track: TrackIndex, slots: readonly number[]): void {
  const sl = slotForTrack(track, slots)
  const mode: SoundMode = sl?.mode ?? (track === 0 ? 'drum' : 'synth')
  const m = get()[mode]
  if (m.track === track && (!sl || m.slot === sl.slot)) return
  patchInstrument(mode, () => (sl ? { track, slot: sl.slot } : { track }))
}

/** one knob of the current sound's page */
export function setSoundParam(mode: SoundMode, page: SoundPage, index: number, value: number): void {
  if (index < 0 || index > 3) return
  const slot = get()[mode].slot
  patchPreset(mode, slot, (p) => {
    const q = [...p.params[page]] as Quad
    q[index] = clamp01(value)
    return { params: { ...p.params, [page]: q } }
  })
}

/** the mode's selected sequencer and whether it runs (B7: the sequencer key, shift + sequencer browser) */
export function setSequencer(mode: SoundMode, id: string | null, on: boolean): void {
  const m = get()[mode]
  if (m.sequencer !== id || m.seqOn !== on) patchInstrument(mode, () => ({ sequencer: id, seqOn: on }))
}

export function setPresetEngine(mode: SoundMode, slot: number, engine: string): void {
  patchPreset(mode, slot, () => ({ engine }))
}

/** octave ±1 (← / →), clamped to −4..4; returns the new octave */
export function shiftOctave(mode: SoundMode, by: number): number {
  const o = get().octave
  const next = Math.max(-OCTAVE_RANGE, Math.min(OCTAVE_RANGE, o[mode] + Math.round(by)))
  if (next !== o[mode]) set({ octave: { ...o, [mode]: next } })
  return next
}

export function setVelocityMode(v: VelocityMode): void {
  set({ velocity: v })
}

// ---------------------------------------------------------------- mixer

function patchMixer(f: (m: MixerModel) => Partial<MixerModel>): void {
  const m = get().mixer
  set({ mixer: { ...m, ...f(m) } })
}

export function setLevel(track: TrackIndex, v: number): void {
  if (!isTrack(track)) return
  patchMixer((m) => {
    const level = [...m.level] as Quad
    level[track] = clamp01(v)
    return { level }
  })
}

export function setPan(track: TrackIndex, v: number): void {
  if (!isTrack(track)) return
  patchMixer((m) => {
    const pan = [...m.pan] as Quad
    pan[track] = clampPan(v)
    return { pan }
  })
}

export function setMuted(track: TrackIndex, muted: boolean): void {
  if (!isTrack(track)) return
  patchMixer((m) => {
    const out = [...m.muted] as MixerModel['muted']
    out[track] = !!muted
    return { muted: out }
  })
}

// ---------------------------------------------------------------- tape + tempo

function patchTape(f: (t: TapeModel) => Partial<TapeModel>): void {
  const t = get().tape
  set({ tape: { ...t, ...f(t) } })
}

export function setTapeTrack(track: TrackIndex): void {
  if (isTrack(track) && get().tape.track !== track) patchTape(() => ({ track }))
}

export function setArmed(on: boolean): void {
  if (get().tape.armed !== on) patchTape(() => ({ armed: on }))
}

export function setLoopPoint(which: 'in' | 'out', step: number): void {
  if (!Number.isFinite(step)) return
  patchTape((t) => ({ loop: { ...t.loop, [which]: Math.max(0, step) } }))
}

/** loop on/off (trick 3); returns the new state */
export function toggleLoop(): boolean {
  const on = !get().tape.loop.on
  patchTape((t) => ({ loop: { ...t.loop, on } }))
  return on
}

export function setTapeSpeed(speed: number): void {
  if (Number.isFinite(speed)) patchTape(() => ({ speed: Math.max(-2, Math.min(2, speed)) }))
}

export function noteTapeUndo(): void {
  patchTape((t) => ({ undos: t.undos + 1 }))
}

export function noteTapeRedo(): void {
  patchTape((t) => ({ redos: t.redos + 1 }))
}

export function setBpm(bpm: number): void {
  if (!Number.isFinite(bpm) || bpm <= 0) return
  const tempo = get().tempo
  if (tempo.bpm !== bpm) set({ tempo: { ...tempo, bpm } })
}

// ---------------------------------------------------------------- song seeding

/** a new song on the tape: the mixer, tempo and the mapped slots' presets follow it (the slots the song's
 *  tracks use get their engine, engine knobs and effect) */
export function seedFromSong(song: Song | null, slots: readonly number[]): void {
  if (!song || !Array.isArray(song.tracks) || song.id === get().songId) return
  const level = song.tracks.map((t) => clamp01(t.volume ?? 0.8)) as Quad
  const pan = song.tracks.map((t) => clampPan(t.pan ?? 0)) as Quad
  const muted = song.tracks.map((t) => !!t.muted) as MixerModel['muted']
  const next: Partial<DeviceModel> = { songId: song.id, mixer: { ...get().mixer, level, pan, muted } }
  if (Number.isFinite(song.bpm) && song.bpm > 0) next.tempo = { ...get().tempo, bpm: song.bpm }
  set(next)
  song.tracks.forEach((t, i) => {
    if (!isTrack(i) || !t) return
    const sl = slotForTrack(i, slots)
    if (!sl) return
    patchPreset(sl.mode, sl.slot, (p) => ({
      engine: t.engine ?? p.engine,
      fx: t.fx ?? p.fx,
      lfo: t.lfo ?? p.lfo,
      params: {
        ...p.params,
        // B6: the engine knobs that sound like the song's track (its encoders read as the old track semantics)
        engine: t.encoders
          ? sl.mode === 'synth'
            ? legacyParams(t.engine, t.kind, t.encoders)
            : ([t.encoders.blue, t.encoders.green, t.encoders.white, t.encoders.orange].map(clamp01) as Quad)
          : p.params.engine,
        envelope: KIND_ENVELOPE[t.kind] ? ([...KIND_ENVELOPE[t.kind]] as Quad) : p.params.envelope,
        fx: t.fxParams ? ([...t.fxParams].map(clamp01) as Quad) : p.params.fx,
      },
      name: undefined,
    }))
  })
}

/** back to a fresh device (tests, a reset button) */
export function resetModel(): void {
  useDeviceModel.setState(initialModel())
}
