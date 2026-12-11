// factory presets for the virtual OP–1 field (parity B5): our own names and numbers, a handful per engine, so the
// preset browser (shift + 1–8) has something to load. a preset is the four modules of a sound [M p.9]: engine +
// its four knobs, envelope (adsr), effect, lfo, plus the play mode page. not te's factory content.
import type { FxId, FxParams, LfoId } from '../core/types'

type Quad = [number, number, number, number]

export interface FactoryPreset {
  name: string
  engine: string
  /** engine page knobs (blue · ochre · gray · orange) */
  params: Quad
  /** envelope page: attack · decay · sustain · release */
  env: Quad
  /** the engine page's shifted layer (sampler / dsynth) */
  alt?: Quad
  fx?: FxId | null
  fxParams?: FxParams
  lfo?: LfoId | null
  playMode?: 'poly' | 'mono' | 'legato' | 'unison'
  portamento?: number
  volume?: number
}

const P = (
  name: string,
  engine: string,
  params: Quad,
  env: Quad,
  more: Partial<FactoryPreset> = {},
): FactoryPreset => ({ name, engine, params, env, ...more })

const PAD: Quad = [0.55, 0.55, 0.72, 0.66]
const KEYS: Quad = [0.08, 0.5, 0.45, 0.42]
const PLUCK: Quad = [0.04, 0.36, 0.12, 0.3]
const LEAD: Quad = [0.1, 0.44, 0.6, 0.36]
const BASS: Quad = [0.06, 0.4, 0.55, 0.22]

/** synth presets per engine (browser order: the engine list's) */
export const SYNTH_PRESETS: Record<string, FactoryPreset[]> = {
  // B17: the amp plays the input (volume · compressor · tone · overdrive); the envelope page is its tuner
  amp: [
    P('clean', 'amp', [0.5, 0.25, 0.55, 0.05], KEYS),
    P('crunch', 'amp', [0.45, 0.45, 0.6, 0.5], KEYS),
    P('fuzz', 'amp', [0.4, 0.7, 0.45, 0.95], KEYS),
    P('bass amp', 'amp', [0.55, 0.6, 0.2, 0.25], KEYS),
    P('spring room', 'amp', [0.5, 0.35, 0.5, 0.3], KEYS, { fx: 'spring' }),
  ],
  cluster: [
    P('cloud bank', 'cluster', [0.8, 0.5, 0.45, 0.2], PAD, { fx: 'spring', lfo: 'tremolo' }),
    P('organ hall', 'cluster', [0.6, 0.1, 0.12, 0.9], KEYS, { fx: 'mother' }),
    P('choir glass', 'cluster', [1, 0.8, 0.3, 0.55], [0.6, 0.6, 0.8, 0.7], { fx: 'mother' }),
    P('thin air', 'cluster', [0.2, 0.3, 0.6, 0], PAD),
    P('slow bloom', 'cluster', [0.9, 1, 0.25, 0.35], [0.75, 0.5, 0.8, 0.8], { fx: 'delay' }),
  ],
  digital: [
    P('chip lead', 'digital', [0.25, 0.75, 0.1, 0.7], LEAD, { playMode: 'mono', portamento: 0.2 }),
    P('ring bell', 'digital', [0.4, 0.75, 0.85, 0.2], PLUCK, { fx: 'delay' }),
    P('fold bass', 'digital', [0.8, 0.25, 0.2, 0.35], BASS, { playMode: 'mono' }),
    P('eight bit', 'digital', [0.1, 0.5, 0.05, 1], [0.02, 0.3, 0.4, 0.1]),
    P('glitch stab', 'digital', [0.6, 1, 0.7, 0.8], PLUCK, { fx: 'grid' }),
  ],
  dimension: [
    P('wide saw', 'dimension', [0.1, 0.6, 0.62, 0.2], PAD, { fx: 'mother' }),
    P('night pad', 'dimension', [0.4, 0.8, 0.45, 0.35], [0.6, 0.6, 0.75, 0.7], { fx: 'spring', lfo: 'random' }),
    P('square lead', 'dimension', [0.9, 0.2, 0.7, 0.45], LEAD, { playMode: 'mono', portamento: 0.25 }),
    P('acid line', 'dimension', [0.05, 0.1, 0.35, 0.85], [0.03, 0.32, 0.2, 0.18], {
      playMode: 'legato',
      portamento: 0.3,
    }),
    P('brass section', 'dimension', [0.2, 0.45, 0.55, 0.15], [0.22, 0.45, 0.6, 0.35], { playMode: 'unison' }),
  ],
  dna: [
    P('cpu id', 'dna', [0.6, 0.3, 0.2, 0.3], KEYS),
    P('data choir', 'dna', [0.5, 0.65, 0.7, 0.45], PAD, { fx: 'mother' }),
    P('hex bass', 'dna', [0.3, 0.1, 0.1, 0.1], BASS, { playMode: 'mono' }),
    P('static field', 'dna', [0.75, 0.9, 0.5, 0.9], PAD, { fx: 'delay' }),
    P('modem', 'dna', [0.85, 0.45, 0.95, 0.6], PLUCK, { fx: 'phone' }),
  ],
  drwave: [
    P('soft tooth', 'drwave', [0.3, 0.55, 0.2, 0.3], KEYS),
    P('formant keys', 'drwave', [0.42, 0.7, 0.5, 0.2], KEYS, { fx: 'spring' }),
    P('hollow flute', 'drwave', [0.6, 0.4, 0.1, 0.5], LEAD, { playMode: 'mono', portamento: 0.15 }),
    P('glass chorus', 'drwave', [0.75, 0.8, 0.6, 1], PAD, { fx: 'mother' }),
    P('buzz bass', 'drwave', [0.85, 0.35, 0.3, 0], BASS, { playMode: 'mono' }),
  ],
  dsynth: [
    P('tone drum', 'dsynth', [0.1, 0.55, 0.1, 0.5], [0.01, 0.3, 0.05, 0.25], { alt: [0.2, 0.3, 0.2, 0.7] }),
    P('metal tine', 'dsynth', [0.3, 0.2, 0.6, 0.85], PLUCK, { alt: [0.7, 0.4, 0.4, 0.8] }),
    P('sub thud', 'dsynth', [0, 0.8, 0.05, 0.3], BASS, { playMode: 'mono', alt: [0, 0.5, 0.1, 0.35] }),
    P('cross lead', 'dsynth', [0.6, 0.1, 0.45, 0.62], LEAD, { alt: [0.4, 0.8, 0.5, 0.75] }),
  ],
  fm: [
    P('e piano', 'fm', [0.35, 0.15, 0.05, 0.2], KEYS, { fx: 'spring' }),
    P('bell tower', 'fm', [0.55, 0.69, 0.4, 0.4], [0.02, 0.62, 0.15, 0.6], { fx: 'mother' }),
    P('fm bass', 'fm', [0.45, 0.15, 0.6, 0], BASS, { playMode: 'mono' }),
    P('topology', 'fm', [0.7, 0.45, 0.95, 0.5], PLUCK, { fx: 'delay' }),
    P('wood block', 'fm', [0.25, 0.81, 0.3, 0], [0.01, 0.22, 0, 0.12]),
    P('lantern', 'fm', [0.2, 0.32, 0.1, 0.6], PAD, { lfo: 'tremolo' }),
  ],
  phase: [
    P('zap', 'phase', [0.2, 0.3, 0.4, 0.9], PLUCK),
    P('casio bass', 'phase', [0.45, 0.2, 0.45, 0.4], BASS, { playMode: 'mono' }),
    P('resonant pad', 'phase', [0.7, 0.1, 0.55, 0.2], PAD, { fx: 'fazer' }),
    P('grit lead', 'phase', [0.55, 0.85, 0.65, 0.55], LEAD, { playMode: 'legato', portamento: 0.2 }),
  ],
  pulse: [
    P('square one', 'pulse', [0.55, 0, 0, 0], KEYS),
    P('thin reed', 'pulse', [0.45, 0.85, 0.2, 0.25], LEAD, { playMode: 'mono', portamento: 0.15 }),
    P('pwm strings', 'pulse', [0.5, 0.4, 0.7, 0.5], PAD, { fx: 'mother' }),
    P('octave bass', 'pulse', [0.3, 0.2, 0.62, 0], BASS, { playMode: 'mono' }),
    P('wobble', 'pulse', [0.4, 0.6, 0.35, 1], LEAD),
  ],
  sampler: [
    P('tine', 'sampler', [0, 0.4, 0.6, 1], KEYS, { alt: [0, 0.5, 0.2, 0.5] }),
    P('tine loop', 'sampler', [0.1, 0.7, 0.2, 0.8], PAD, { alt: [0, 0.5, 0.6, 0.5] }),
    P('backwards', 'sampler', [0.2, 0.3, 0.5, 0.9], PAD, { alt: [0.9, 0.5, 0.4, 0.55], fx: 'mother' }),
    P('short clip', 'sampler', [0, 0.1, 0.1, 0.2], PLUCK, { alt: [0, 0.6, 0, 0.6] }),
  ],
  string: [
    P('nylon', 'string', [0.3, 0.45, 0.15, 0.4], PLUCK, { fx: 'spring' }),
    P('steel', 'string', [0.75, 0.55, 0.3, 0.75], PLUCK),
    P('harp', 'string', [0.5, 0.7, 0.1, 0.2], [0.01, 0.5, 0.2, 0.55], { fx: 'mother' }),
    P('muted bass', 'string', [0.2, 0.2, 0.05, 0.6], BASS, { playMode: 'mono' }),
    P('twelve', 'string', [0.6, 0.6, 0.9, 0.5], PLUCK, { fx: 'delay' }),
  ],
  vocoder: [
    P('aah', 'vocoder', [0.1, 0, 0.5, 0.9], PAD),
    P('ooh', 'vocoder', [0.1, 1, 0.5, 0.9], PAD, { fx: 'mother' }),
    P('robot', 'vocoder', [0.5, 0.5, 1, 1], LEAD, { playMode: 'mono' }),
    P('whisper', 'vocoder', [1, 0.3, 0.7, 0.8], PAD),
  ],
  voltage: [
    P('mono bass', 'voltage', [0.05, 0.05, 0.4, 0.2], BASS, { playMode: 'mono' }),
    P('analog lead', 'voltage', [0.3, 0.1, 0.6, 0.45], LEAD, { playMode: 'legato', portamento: 0.3 }),
    P('hum', 'voltage', [0.1, 0.8, 0.3, 0.1], PAD),
    P('drift', 'voltage', [0.55, 0.2, 0.5, 0.7], PAD, { fx: 'spring' }),
    P('unison saw', 'voltage', [0.2, 0.05, 0.7, 0.35], LEAD, { playMode: 'unison' }),
  ],
}

/** drum kits per drum engine (the kit browser's right list); the kit's sounds are the preview kit */
export const DRUM_KITS: Record<string, string[]> = {
  dbox: ['boom', 'club', 'electro', 'metal', 'snap', 'tin', 'zinc'],
  'drum sampler': ['dust', 'garage', 'house', 'paper', 'room', 'tape kit', 'wood'],
}

export function presetsFor(engine: string): FactoryPreset[] {
  return SYNTH_PRESETS[engine] ?? []
}

/** a factory preset for an engine (the first one), or null */
export function firstPreset(engine: string): FactoryPreset | null {
  return presetsFor(engine)[0] ?? null
}
