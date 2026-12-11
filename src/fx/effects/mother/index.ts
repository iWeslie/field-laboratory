// the OP–1 field 'mother' effect: a lush stereo fdn reverb with distance, a door-like gate, colour and mix.
import type { FxDef } from '../../types'
import { two } from '../../ui'
import { createMother } from './dsp'
import { drawMother } from './screen'

export const mother: FxDef = {
  id: 'mother',
  name: 'mother',
  tagline: 'a room, a door, and someone walking away.',
  description:
    'the field’s reverb. distance goes from a small studio to a long hall — the mother walks off as the room grows. ' +
    'gate shuts a door on the tail for gated drums, color filters the reflections from deep and dark to wide open, ' +
    'mix crossfades dry and wet. stereo, and suitably lush.',
  family: 'reverb',
  params: [
    { key: 'distance', label: 'distance', default: 0.48, format: (v) => two(v) },
    { key: 'gate', label: 'gate', default: 0.46, format: (v) => two(v) },
    { key: 'color', label: 'color', default: 0.72, format: (v) => two(v) },
    { key: 'mix', label: 'mix', default: 0.25, format: (v) => two(v) },
  ],
  presets: [
    { name: 'booth', params: [0.08, 0, 0.66, 0.28] },
    { name: 'hall', params: [0.62, 0, 0.55, 0.4] },
    { name: 'gated', params: [0.5, 0.78, 0.74, 0.46] },
    { name: 'cathedral', params: [0.96, 0, 0.36, 0.56] },
    { name: 'deep end', params: [0.84, 0, 0.06, 0.62] },
  ],
  showcase: [
    {
      name: 'walk away',
      narrate: 'mother. distance up — she walks off, the room grows.',
      moves: [
        { index: 0, atBeat: 0, to: 0.95, beats: 8 },
        { index: 3, atBeat: 0, to: 0.55, beats: 4 },
        { index: 0, atBeat: 12, to: 0.48, beats: 4 },
        { index: 3, atBeat: 12, to: 0.25, beats: 4 },
      ],
      beats: 16,
    },
    {
      name: 'shut the door',
      narrate: 'mother. gate — the door closes on the tail.',
      moves: [
        { index: 1, atBeat: 0, to: 0.82, beats: 1 },
        { index: 3, atBeat: 0, to: 0.5, beats: 1 },
        { index: 1, atBeat: 7, to: 0.46, beats: 1 },
        { index: 3, atBeat: 7, to: 0.25, beats: 1 },
      ],
      beats: 8,
    },
    {
      name: 'deep end',
      narrate: 'mother. color down — only the deep frequencies stay.',
      moves: [
        { index: 2, atBeat: 0, to: 0.04, beats: 4 },
        { index: 2, atBeat: 6, to: 0.9, beats: 2 },
        { index: 2, atBeat: 10, to: 0.72, beats: 2 },
      ],
      beats: 12,
    },
  ],
  worklets: [new URL('./mother.worklet.js', import.meta.url).href],
  create: (c, params) => createMother(c, params),
  draw: (g, s) => drawMother(g, s, mother),
}
