// contract for the OP–1 field effects recreated in the browser: one FxDef per effect in src/fx/effects/<id>/.
// an effect = web-audio dsp (FxInstance) + its screen illustration (draw) + metadata for pages and the show.
import type { FxId, FxParams } from '../core/types'

export type RealFxId = Exclude<FxId, 'none'>

export interface FxParamDef {
  /** short machine key, e.g. 'sideband' */
  key: string
  /** lowercase label exactly as the field prints it, e.g. 'sideband' */
  label: string
  /** 0..1 default */
  default: number
  /** te-style readout for a 0..1 value, e.g. '320 ms', '42%', 'gsm 3'. bpm given for tempo-synced params */
  format: (v: number, bpm: number) => string
}

/** live numbers an effect exposes for its screen (delay taps, gain reduction, lfo phase, spring excursion…) */
export type FxProbe = Record<string, number | number[] | Float32Array>

export interface FxContext {
  ctx: BaseAudioContext
  /** current song tempo, for synced params */
  bpm: number
  /** true when the instance sits on the master bus (mixer → T3), false for a track/patch effect */
  master: boolean
}

export interface FxInstance {
  /** signal in (mono or stereo) */
  input: AudioNode
  /** processed signal out (stereo), already mixed dry/wet the way the field does it for this effect */
  output: AudioNode
  /** apply params at audio time `at`; rampSec smooths zipper noise (default ~0.03) */
  set(params: FxParams, at: number, rampSec?: number): void
  setTempo?(bpm: number, at: number): void
  /** cheap read of live data for the screen; called once per animation frame */
  probe?(): FxProbe | null
  /** disconnect + stop everything; the instance is never used again */
  dispose(): void
}

/** per-frame input for an effect's screen illustration (logical canvas 320×160, black already cleared) */
export interface FxScreenState {
  /** seconds since the screen started (monotonic) */
  t: number
  /** seconds since the previous frame */
  dt: number
  params: FxParams
  /** 0..1 recency of each encoder's last move (1 = this frame, decays to 0 over ~1.5 s) */
  touched: [number, number, number, number]
  /** smoothed input level 0..1 of the signal entering the effect (0 when silent / no audio) */
  level: number
  /** FxInstance.probe() of the live instance, null when none is running */
  probe: FxProbe | null
  bpm: number
  playing: boolean
  /** drawn as the master fx page (mixer → T3) rather than a patch fx (T3 in synth/drum mode) */
  master: boolean
  /** per-screen scratch memory the effect may use to keep animation state (particles, phases, trails) */
  mem: Record<string, unknown>
}

/** a characteristic gesture for the show and the effects page "showcase" button */
export interface FxGesture {
  /** lowercase, e.g. 'self-oscillate' */
  name: string
  /** narration line for the show, lowercase + terse, e.g. 'delay. feedback to the edge.' */
  narrate: string
  /** encoder moves relative to the gesture start; values 0..1 */
  moves: { index: 0 | 1 | 2 | 3; atBeat: number; to: number; beats: number }[]
  /** total length in beats */
  beats: number
}

export interface FxDef {
  id: RealFxId
  /** display name as printed on the field, lowercase: 'cwo', 'mother'… */
  name: string
  /** one terse lowercase line, te tone: 'a cow that eats frequencies.' */
  tagline: string
  /** longer plain description for the effects page (2–4 sentences, lowercase) */
  description: string
  /** what kind of processor, for filtering/labels: 'delay' | 'reverb' | 'modulation' | 'filter' | 'dynamics' | 'lo-fi' */
  family: 'delay' | 'reverb' | 'modulation' | 'filter' | 'dynamics' | 'lo-fi'
  /** blue · ochre · gray · orange */
  params: [FxParamDef, FxParamDef, FxParamDef, FxParamDef]
  /** a few named starting points */
  presets: { name: string; params: FxParams }[]
  showcase: FxGesture[]
  /** plain-js AudioWorklet module url(s) this effect needs, e.g. new URL('./phone.worklet.js', import.meta.url).href.
   *  loaded once per AudioContext by src/fx/runtime.ts before any create() call. processors must be uniquely named
   *  'fl-<id>-<something>'. */
  worklets?: string[]
  /** build the dsp. may throw if a worklet is missing — the runtime then falls back to a passthrough */
  create(c: FxContext, params: FxParams): FxInstance
  /** draw the screen illustration for one frame. must stay within ~1 ms. y 146–160 is reserved for the host's
   *  encoder bars — draw content in 0..146. */
  draw(g: CanvasRenderingContext2D, s: FxScreenState): void
}
