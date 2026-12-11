// synth engine pages (T1 in synth mode) and the drum kit page (drum mode): one illustration per field engine,
// after docs/research/screens.md §3 / §5, driven by the engine page's knobs, the notes and the audio level.
import type { Frame, ScreenMemory } from './draw'
import { drawAmp } from './engines/amp'
import { drawCluster } from './engines/cluster'
import { drawDigital } from './engines/digital'
import { drawDimension } from './engines/dimension'
import { drawDna } from './engines/dna'
import { drawDrwave } from './engines/drwave'
import { drawDsynth } from './engines/dsynth'
import { drawFm } from './engines/fm'
import { drawPhase } from './engines/phase'
import { drawPulse } from './engines/pulse'
import { drawDrumSampler, drawSampler } from './engines/sampler'
import { drawString } from './engines/string'
import { drawVocoder } from './engines/vocoder'
import { drawVoltage } from './engines/voltage'

type Ctx = CanvasRenderingContext2D
type Page = (ctx: Ctx, f: Frame, m: ScreenMemory) => void

const PAGES: Record<string, Page> = {
  amp: drawAmp,
  cluster: drawCluster,
  digital: drawDigital,
  dimension: drawDimension,
  dna: drawDna,
  drwave: drawDrwave,
  'dr wave': drawDrwave,
  dsynth: (ctx, f, m) => drawDsynth(ctx, f, m, false),
  fm: drawFm,
  phase: drawPhase,
  pulse: drawPulse,
  sampler: drawSampler,
  string: drawString,
  vocoder: drawVocoder,
  voltage: drawVoltage,
}

const TITLES: Record<string, string> = { drwave: 'DR WAVE' }

/** the engine's name as the screen labels it */
export function engineTitle(engine: string): string {
  return TITLES[engine] ?? engine.toUpperCase()
}

/** true for the field's drum engines (they draw the kit page instead) */
export function isDrumEngine(name: string): boolean {
  const n = name.toLowerCase()
  return n === 'drum sampler' || n === 'dbox' || n === 'drum'
}

export function drawEngine(ctx: Ctx, f: Frame, m: ScreenMemory, engine: string): void {
  const page = PAGES[engine.toLowerCase()] ?? drawFm
  page(ctx, f, m)
}

/** drum mode: dbox shows its synth faceplate with the hit keys on a mini keyboard; the drum sampler its slices */
export function drawDrumKit(ctx: Ctx, f: Frame, m: ScreenMemory): void {
  if (f.engine === 'drum sampler') drawDrumSampler(ctx, f, m)
  else drawDsynth(ctx, f, m, true)
}
