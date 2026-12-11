// the OP–1 field 'spring' effect: the "mathematic reverb" — two dispersive coil springs, one per side.
import type { FxDef } from '../../types'
import { two } from '../../ui'
import { createSpring } from './dsp'
import { drawSpring } from './screen'

export const spring: FxDef = {
  id: 'spring',
  name: 'spring',
  tagline: 'two coils, a little math, a lot of boing.',
  description:
    'a mathematic spring reverb: one dispersive coil per side, so every echo arrives as a chirp. ' +
    'tone goes from dark to bright and wide, turns makes the coil longer and the chirps denser, damping shortens ' +
    'the ring. mix works like a send — the dry stays put, the springs are added on top and break up when pushed.',
  family: 'reverb',
  params: [
    { key: 'tone', label: 'tone', default: 0.5, format: (v) => two(v) },
    { key: 'turns', label: 'turns', default: 0.45, format: (v) => two(v) },
    { key: 'damping', label: 'damping', default: 0.38, format: (v) => two(v) },
    { key: 'mix', label: 'mix', default: 0.3, format: (v) => two(v) },
  ],
  presets: [
    { name: 'surf', params: [0.62, 0.46, 0.26, 0.46] },
    { name: 'drip', params: [0.3, 0.86, 0.12, 0.56] },
    { name: 'birds', params: [0.74, 0.3, 1, 0.5] },
    { name: 'widener', params: [0.88, 0.18, 0.62, 0.16] },
    { name: 'boing', params: [0.24, 1, 0, 0.72] },
  ],
  showcase: [
    {
      name: 'coil up',
      narrate: 'spring. more turns — a longer coil, denser chirps.',
      moves: [
        { index: 1, atBeat: 0, to: 1, beats: 4 },
        { index: 2, atBeat: 0, to: 0.1, beats: 4 },
        { index: 1, atBeat: 6, to: 0.45, beats: 2 },
        { index: 2, atBeat: 6, to: 0.38, beats: 2 },
      ],
      beats: 8,
    },
    {
      name: 'splash',
      narrate: 'spring. mix to the edge — it breaks up.',
      moves: [
        { index: 3, atBeat: 0, to: 1, beats: 1 },
        { index: 0, atBeat: 0, to: 0.3, beats: 1 },
        { index: 3, atBeat: 3, to: 0.3, beats: 1 },
        { index: 0, atBeat: 3, to: 0.5, beats: 1 },
      ],
      beats: 4,
    },
    {
      name: 'brighten',
      narrate: 'spring. tone from dark to white, the image widens.',
      moves: [
        { index: 0, atBeat: 0, to: 0.05, beats: 2 },
        { index: 0, atBeat: 2, to: 0.95, beats: 4 },
        { index: 0, atBeat: 8, to: 0.5, beats: 2 },
      ],
      beats: 10,
    },
  ],
  worklets: [new URL('./spring.worklet.js', import.meta.url).href],
  create: (c, params) => createSpring(c, params),
  draw: (g, s) => drawSpring(g, s, spring),
}
