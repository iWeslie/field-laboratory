// the contract between the transport (audio/transport.ts) and anything that consumes the timeline:
// the browser preview synth, the midi output to the op–1 field, and the visual bridge.
// all times are in the performance.now() millisecond domain so web midi can timestamp sends.
import type { AutomationTarget, DeviceAction, DrumVoice, Song, TrackKind } from './types'

export interface ScheduledNote {
  track: 0 | 1 | 2 | 3
  kind: TrackKind
  pitch: number
  /** 1..127, already scaled by settings.velocityScale */
  velocity: number
  drum?: DrumVoice
  /** milliseconds the note is held */
  durationMs: number
}

export interface TransportSink {
  /** unique id, e.g. "midi", "preview", "visual" */
  id: string
  /** transport starts playing `song` at `step`; `perfMs` is when that step is heard */
  start?(song: Song, step: number, perfMs: number): void
  /** transport stops (or pauses) at perfMs */
  stop?(perfMs: number): void
  /** fired for every 16th step boundary; stepMs = duration of one 16th at current tempo (swing excluded) */
  step?(step: number, perfMs: number, stepMs: number): void
  /** a note to play */
  note?(n: ScheduledNote, perfMs: number): void
  /** a performance cue (device choreography) */
  cue?(action: DeviceAction, perfMs: number): void
  /** an automation value change; value 0..1 */
  automation?(trackIndex: number, target: AutomationTarget, value: number, perfMs: number): void
  /** tempo changed while playing */
  tempo?(bpm: number, perfMs: number): void
}
