// the OP–1 field 'fazer' effect (the hidden phaser, fw 1.6+): 8-stage allpass phaser + its alien scene.
import type { FxDef } from '../../types'
import { two } from '../../ui'
import { createFazer } from './dsp'
import { drawFazer } from './screen'

export const fazer: FxDef = {
  id: 'fazer',
  name: 'fazer',
  tagline: 'do you believe.',
  description:
    'the phaser the field hid until you played five notes from a film about visitors. eight allpass stages ' +
    'swept by a sine lfo, the right side a quarter turn ahead. frequency parks the notches, depth swings them ' +
    'up to four octaves, feedback makes them sing. it really kicks in when you turn up the speed.',
  family: 'modulation',
  params: [
    { key: 'frequency', label: 'frequency', default: 0.5, format: (v) => two(v) },
    { key: 'feedback', label: 'feedback', default: 0.45, format: (v) => two(v) },
    { key: 'speed', label: 'speed', default: 0.35, format: (v) => two(v) },
    { key: 'depth', label: 'depth', default: 0.6, format: (v) => two(v) },
  ],
  presets: [
    { name: 'swirl', params: [0.5, 0.45, 0.35, 0.6] },
    { name: 'jet', params: [0.62, 0.86, 0.12, 0.9] },
    { name: 'warble', params: [0.42, 0.5, 0.86, 0.45] },
    { name: 'parked', params: [0.56, 0.72, 0, 0] },
    { name: 'encounter', params: [0.3, 0.92, 0.55, 0.78] },
  ],
  showcase: [
    {
      name: 'speed up',
      narrate: 'fazer. turn up the rate. it really kicks in.',
      beats: 12,
      moves: [
        { index: 2, atBeat: 0, to: 0.92, beats: 6 },
        { index: 3, atBeat: 2, to: 0.85, beats: 4 },
        { index: 2, atBeat: 8, to: 0.35, beats: 3 },
        { index: 3, atBeat: 9, to: 0.6, beats: 3 },
      ],
    },
    {
      name: 'resonate',
      narrate: 'fazer. feedback up, the notches sing.',
      beats: 8,
      moves: [
        { index: 1, atBeat: 0, to: 0.95, beats: 3 },
        { index: 0, atBeat: 1, to: 0.75, beats: 3 },
        { index: 0, atBeat: 5, to: 0.5, beats: 2 },
        { index: 1, atBeat: 6, to: 0.45, beats: 2 },
      ],
    },
    {
      name: 'hand sweep',
      narrate: 'fazer. park the lfo. sweep the notches by hand.',
      beats: 8,
      moves: [
        { index: 3, atBeat: 0, to: 0, beats: 1 },
        { index: 1, atBeat: 0, to: 0.8, beats: 1 },
        { index: 0, atBeat: 1, to: 0.95, beats: 3 },
        { index: 0, atBeat: 4, to: 0.1, beats: 3 },
        { index: 0, atBeat: 7, to: 0.5, beats: 1 },
        { index: 3, atBeat: 7, to: 0.6, beats: 1 },
        { index: 1, atBeat: 7, to: 0.45, beats: 1 },
      ],
    },
  ],
  worklets: [new URL('./fazer.worklet.js', import.meta.url).href],
  create: (c, params) => createFazer(c, params),
  draw(g, s) {
    drawFazer(fazer, g, s)
  },
}
