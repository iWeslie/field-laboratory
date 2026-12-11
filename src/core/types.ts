// core data model shared by every module.
// time unit everywhere: "step" = one 16th note. floats are allowed (swing, triplets, rolls).

export type PitchClass = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11

export type ScaleId =
  | 'major'
  | 'minor'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'harmonicMinor'
  | 'pentatonicMajor'
  | 'pentatonicMinor'
  | 'blues'

export type StyleId =
  'lofi' | 'boombap' | 'synthwave' | 'house' | 'techno' | 'ambient' | 'citypop' | 'dnb' | 'chiptune' | 'glitch'

/** the four op–1 encoders, always in this physical order.
 *  ids are historical (original op–1 naming). on the OP–1 field they are blue · ochre · gray · orange:
 *  'green' = the ochre encoder, 'white' = the gray encoder. always DISPLAY them as blue/ochre/gray/orange. */
export type EncoderColor = 'blue' | 'green' | 'white' | 'orange'
export const ENCODER_LABEL: Record<EncoderColor, string> = {
  blue: 'blue',
  green: 'ochre',
  white: 'gray',
  orange: 'orange',
}
export const ENCODERS: EncoderColor[] = ['blue', 'green', 'white', 'orange']

/** op–1 field synth engine names (display + preview voice selection) */
export type SynthEngineId =
  | 'amp' // B17: the input through a combo amp [M p.12, FW 1.6.0]
  | 'dimension'
  | 'dna'
  | 'digital'
  | 'drwave'
  | 'fm'
  | 'phase'
  | 'pulse'
  | 'string'
  | 'cluster'
  | 'vocoder'
  | 'voltage'
  | 'sampler'

/** op–1 field drum engines */
export type DrumEngineId = 'drum sampler' | 'dbox' | 'dsynth'

/** op–1 field effect names */
export type FxId =
  'cwo' | 'delay' | 'fazer' | 'grid' | 'mother' | 'nitro' | 'phone' | 'punch' | 'spring' | 'terminal' | 'none'

/** the four parameters of an effect page, 0..1, in encoder order blue · ochre · gray · orange */
export type FxParams = [number, number, number, number]

/** op–1 field lfo names */
/** field lfos are element, midi, random, tremolo, value, velocity (bend/crank are original op–1 only) */
export type LfoId = 'bend' | 'crank' | 'element' | 'midi' | 'random' | 'tremolo' | 'value' | 'velocity'

/** abstract drum voices; mapped to op–1 drum keys / midi notes by midi/op1map.ts */
export type DrumVoice =
  | 'kick'
  | 'kick2'
  | 'snare'
  | 'snare2'
  | 'rim'
  | 'clap'
  | 'hatClosed'
  | 'hatOpen'
  | 'tomLow'
  | 'tomHigh'
  | 'shaker'
  | 'ride'
  | 'crash'
  | 'perc'
  | 'fx'

export type TrackKind = 'drums' | 'bass' | 'chords' | 'lead' | 'pad' | 'arp'

export interface NoteEvent {
  /** absolute start in steps from song start (float ok) */
  step: number
  /** length in steps (float ok) */
  length: number
  /** midi pitch for melodic tracks; for drum tracks see `drum` */
  pitch: number
  /** 1..127 */
  velocity: number
  /** set for drum tracks only */
  drum?: DrumVoice
}

/** values of the 4 encoders for a track's instrument page, 0..1 */
export type EncoderValues = Record<EncoderColor, number>

export interface Track {
  id: string
  /** op–1 tape track index 0..3 (T1..T4) */
  index: 0 | 1 | 2 | 3
  name: string
  kind: TrackKind
  /** engine shown on the virtual op–1 and used to pick the browser preview voice */
  engine: SynthEngineId | DrumEngineId
  fx: FxId
  /** the effect page's four params (T3 in synth/drum mode). missing = the effect's defaults (src/fx/registry) */
  fxParams?: FxParams
  lfo: LfoId
  /** 1..16 */
  midiChannel: number
  /** 0..1 */
  volume: number
  /** -1..1 */
  pan: number
  muted: boolean
  /** octave shift applied when sending to device (-2..2) */
  octave: number
  encoders: EncoderValues
  notes: NoteEvent[]
}

export type SectionName = 'intro' | 'verse' | 'build' | 'drop' | 'break' | 'chorus' | 'bridge' | 'outro'

export interface Section {
  name: SectionName
  /** inclusive start bar (0-based) */
  startBar: number
  /** exclusive end bar */
  endBar: number
  /** 0..1, drives arrangement density + visuals */
  energy: number
  /** which track indexes play in this section */
  activeTracks: number[]
}

/** what an automation lane controls */
export type AutomationTarget =
  | { kind: 'encoder'; encoder: EncoderColor }
  | { kind: 'volume' }
  | { kind: 'filter' }
  | { kind: 'fx' }
  | { kind: 'tapeSpeed' }

export interface AutomationPoint {
  step: number
  /** 0..1 */
  value: number
  /** curve to next point */
  curve?: 'linear' | 'hold' | 'exp'
}

export interface AutomationLane {
  id: string
  /** track index 0..3, or -1 for master */
  trackIndex: number
  target: AutomationTarget
  points: AutomationPoint[]
}

export interface Chord {
  /** start step */
  step: number
  length: number
  /** roman-ish label e.g. "i7", "IVmaj7" */
  symbol: string
  /** display name e.g. "Am7" */
  name: string
  /** midi pitches (voiced) */
  pitches: number[]
}

/** parameters for the generative cover art (rendered by ui/components/Cover) */
export interface CoverSpec {
  /** 0..n, picks a layout family */
  variant: number
  /** palette indices into the op–1 color set */
  colors: string[]
  seed: number
}

export interface Song {
  id: string
  title: string
  styleId: StyleId
  seed: number
  bpm: number
  /** 0 = straight, 0.5 = heavy shuffle */
  swing: number
  key: PitchClass
  scale: ScaleId
  bars: number
  /** always 4/4 */
  beatsPerBar: 4
  sections: Section[]
  chords: Chord[]
  tracks: [Track, Track, Track, Track]
  automation: AutomationLane[]
  /** master effect (mixer → T3), applied after the master eq. missing = none */
  masterFx?: { id: FxId; params: FxParams }
  cover: CoverSpec
  tags: string[]
  /** free-form notes the generator writes (e.g. "dusty kit, jazz 9ths, tape wobble") */
  description: string
  favorite: boolean
  createdAt: number
  updatedAt: number
}

/** options the compose page passes to the generator */
export interface GenerateOptions {
  styleId: StyleId
  seed?: number
  bpm?: number
  key?: PitchClass
  scale?: ScaleId
  /** total bars, default from style */
  bars?: number
  /** 0..1 overall density / intensity */
  energy?: number
  /** 0..1 how adventurous harmony + rhythm get */
  complexity?: number
  /** 0..1 swing override */
  swing?: number
}

export interface StylePreset {
  id: StyleId
  /** lowercase display name, te-style: "lo-fi tape" */
  name: string
  /** short japanese/english tagline */
  tagline: string
  bpmRange: [number, number]
  defaultBars: number
  swing: number
  scales: ScaleId[]
  /** engines per track T1..T4 */
  engines: [DrumEngineId, SynthEngineId, SynthEngineId, SynthEngineId]
  kinds: [TrackKind, TrackKind, TrackKind, TrackKind]
  fx: [FxId, FxId, FxId, FxId]
  /** accent color for tiles (one of the op–1 colors) */
  color: string
  description: string
}

// ---------------------------------------------------------------------------
// virtual device

export type DeviceMode = 'synth' | 'drum' | 'tape' | 'mixer'

/** every physical control on the op–1 field, see device/layout.ts */
export type ButtonId =
  | 'help'
  | 'metronome'
  | 'mic'
  | 'com'
  | 'synth'
  | 'drum'
  | 'tape'
  | 'mixer'
  | 't1'
  | 't2'
  | 't3'
  | 't4'
  | 'k1'
  | 'k2'
  | 'k3'
  | 'k4'
  | 'k5'
  | 'k6'
  | 'k7'
  | 'k8'
  | 'sequencer'
  | 'lift'
  | 'drop'
  | 'split'
  | 'record'
  | 'play'
  | 'stop'
  | 'left'
  | 'right'
  | 'shift'
  | 'shot'

/** screens the virtual op–1 display can show */
export type ScreenView =
  'boot' | 'synth' | 'drum' | 'tape' | 'mixer' | 'fx' | 'lfo' | 'sequencer' | 'tempo' | 'master' | 'envelope' | 'idle'

export type TapeTrick = 'lift' | 'drop' | 'split' | 'reverse' | 'loop' | 'speed' | 'tapeStop'

/** one atomic thing the performer does to the device. visual + (optionally) midi. */
export type DeviceAction =
  | { type: 'mode'; mode: DeviceMode }
  | { type: 'track'; track: 0 | 1 | 2 | 3 }
  | { type: 'button'; button: ButtonId; down: boolean }
  | {
      type: 'encoder'
      encoder: EncoderColor
      /** absolute target 0..1 */
      value: number
      /** seconds to sweep */
      duration?: number
      /** which parameter page the twist lands on (midi: engine 46–49, envelope 50–53, fx 54–57, lfo 58–61,
       *  masterFx 70–73, eq 90–92). default: derived from the current screen view. */
      page?: EncoderPage
      /** the sound the twist lands on in the preview (local input names the focused track; cues leave it out and
       *  land on the last 'focus' cue's track). the device itself only ever plays one sound */
      track?: 0 | 1 | 2 | 3
      /** turned with shift held (the encoder's second layer on the device) */
      shift?: boolean
    }
  /** an encoder pressed down like a button (a tap without turning). shift = shift held (e.g. mixer: centre pan) */
  | { type: 'encoderPress'; encoder: EncoderColor; shift?: boolean }
  | { type: 'noteOn'; track: 0 | 1 | 2 | 3; pitch: number; velocity: number; drum?: DrumVoice }
  | { type: 'noteOff'; track: 0 | 1 | 2 | 3; pitch: number; drum?: DrumVoice }
  | { type: 'transport'; state: 'play' | 'stop' | 'record' }
  | { type: 'tape'; trick: TapeTrick; amount?: number }
  | { type: 'screen'; view: ScreenView }
  | { type: 'engine'; track: 0 | 1 | 2 | 3; engine: SynthEngineId | DrumEngineId }
  | { type: 'fx'; track: 0 | 1 | 2 | 3; fx: FxId }
  /** swap the master effect (mixer → T3 master fx) */
  | { type: 'masterFx'; fx: FxId }
  | { type: 'volume'; track: 0 | 1 | 2 | 3; value: number }
  | { type: 'narrate'; text: string; tone?: 'info' | 'accent' | 'warn' }
  /** the device's single live instrument switches to this track's sound (midi: program change to its slot) */
  | { type: 'focus'; track: 0 | 1 | 2 | 3 }
  /** mixer mute (midi: cc 9 on the track's mixer channel) */
  | { type: 'mute'; track: 0 | 1 | 2 | 3; muted: boolean }
  /** mixer pan -1..1 (midi: cc 10) */
  | { type: 'pan'; track: 0 | 1 | 2 | 3; value: number }
  /** master section params 0..1 (midi: master fx 70–73, eq 90–92) */
  | { type: 'master'; param: MasterParam; value: number }
  /** tape head jumps (midi: cc 84 start / 85 end, or spp) */
  | { type: 'jump'; to: 'start' | 'end' | 'step'; step?: number }

export type EncoderPage = 'engine' | 'envelope' | 'fx' | 'lfo' | 'masterFx' | 'eq'

export type MasterParam = 'fx1' | 'fx2' | 'fx3' | 'fx4' | 'eqLow' | 'eqMid' | 'eqHigh'

export interface PerformanceCue {
  /** when, in steps from song start */
  step: number
  action: DeviceAction
}

export interface PerformanceScript {
  songId: string
  /** sorted by step */
  cues: PerformanceCue[]
  /** total length in steps */
  lengthSteps: number
}

/** snapshot of the virtual device, driven by the performance director / midi input */
export interface DeviceVisualState {
  mode: DeviceMode
  track: 0 | 1 | 2 | 3
  view: ScreenView
  encoders: EncoderValues
  /** currently held buttons */
  buttons: Partial<Record<ButtonId, boolean>>
  /** currently held keys, by key index 0..23 */
  keys: Partial<Record<number, number>>
  playing: boolean
  recording: boolean
  /** 0..1 tape head position within the song */
  tapePosition: number
  /** for screen graphics */
  bpm: number
  engineName: string
  fxName: string
  lastNarration: string
  /** per-track meters 0..1 */
  levels: [number, number, number, number]
  /** the track whose sound the real device currently plays (monotimbral) */
  focus: 0 | 1 | 2 | 3
  /** mixer mutes */
  muted: [boolean, boolean, boolean, boolean]
}

// ---------------------------------------------------------------------------
// midi / connection

/** how the timeline reaches the (monotimbral) OP–1 field.
 *  - 'focus': live — the device plays ONE track (routing.track) with its own sound; the browser preview plays the rest.
 *             with follow=true, 'focus' performance cues move the device between tracks (program change).
 *  - 'record': tape session pass — only routing.track's notes are sent while the user records it onto the device tape.
 *  - 'tape':  tape playback — the device plays its own 4-track tape; we send transport (clock/start/stop/spp)
 *             and mixer / master cc only, never notes.
 *  - 'all':   every track's notes on its own channel, settings.trackChannels[track] (T1→ch1 … T4→ch4 by
 *             default), for multitimbral gear. other gear gets general midi drum notes; an OP–1 keeps its kit. */
export interface MidiRouting {
  mode: 'focus' | 'record' | 'tape' | 'all'
  track: 0 | 1 | 2 | 3
  follow: boolean
}

export type MidiStatus = 'unsupported' | 'idle' | 'requesting' | 'denied' | 'ready'

export interface MidiPortInfo {
  id: string
  name: string
  manufacturer: string
  state: 'connected' | 'disconnected'
  isOp1: boolean
}

export interface MidiLogEntry {
  /** performance.now() ms */
  t: number
  dir: 'in' | 'out'
  /** raw bytes */
  data: number[]
  /** human readable e.g. "note on ch1 c4 vel 100" */
  text: string
}

export interface DeviceSettings {
  /** chosen output port id or null for auto (first op–1 found) */
  outputId: string | null
  inputId: string | null
  /** the single channel the OP–1 field listens on for notes / program change / cc (field: COM → T1 sys → midi). default 1 */
  deviceChannel: number
  /** MIXER channels: the field addresses tape tracks 1–4 for cc 7/9/10 on channels 1–4. keep [1,2,3,4].
   *  routing 'all' (multitimbral gear) also sends each track's notes on its channel here. */
  trackChannels: [number, number, number, number]
  /** program change per track for 'focus' switching: 0–7 = synth slots 1–8, 8–15 = drum slots 1–8.
   *  default [8, 0, 1, 2] = T1 drum slot 1, T2 synth slot 1, T3 synth slot 2, T4 synth slot 3 */
  slots: [number, number, number, number]
  /** send program change when the focus track changes */
  sendProgramChange: boolean
  /** send cc 80 tempo on start (useful when the field is not in midi sync mode) */
  sendTempo: boolean
  /** per-voice overrides of the drum note map (notes 53–76 = the 24 drum keys F3–E5); falls back to DRUM_NOTES */
  drumMap: Partial<Record<DrumVoice, number>>
  /** send midi clock + start/stop */
  sendClock: boolean
  /** send encoder cc automation */
  sendCC: boolean
  /** also play the browser preview synth while the device is connected */
  previewAudio: boolean
  /** transpose sent notes (semitones) */
  transpose: number
  /** global velocity scale 0..1.5 */
  velocityScale: number
  /** latency compensation for midi out (ms) */
  midiLatencyMs: number
}
