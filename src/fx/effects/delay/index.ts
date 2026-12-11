// the OP–1 field 'delay' effect: a bucket-brigade style delay (variable clock, fixed-size line) + the rings screen.
// blue range (62.5 … 1000 ms) · ochre speed (clock: % of range, low = dark/crushed) · gray feedback · orange level (send).
import type { FxDef } from '../../types'
import { two } from '../../ui'
import { createDelay } from './dsp'
import { drawDelay, rangeLabel } from './screen'

export const delay: FxDef = {
  id: 'delay',
  name: 'delay',
  tagline: 'a solid state delay with a variable clock.',
  description:
    'a fixed-size bucket line clocked at a variable rate. range sets the line length in doublings, speed sets the ' +
    'clock: full speed is short and clean, slow is long, dark and crushed — and turning it while it plays bends the ' +
    'pitch like tape. level is the send into the line; the dry signal always passes. it never self-oscillates.',
  family: 'delay',
  params: [
    { key: 'range', label: 'range', default: 0.5, format: (v) => `${rangeLabel(v)} ms` },
    { key: 'speed', label: 'speed', default: 0.48, format: (v) => two(v) },
    { key: 'feedback', label: 'feedback', default: 0.48, format: (v) => two(v) },
    { key: 'level', label: 'level', default: 0.5, format: (v) => two(v) },
  ],
  presets: [
    { name: 'slap', params: [0.5, 0.42, 0.18, 0.55] },
    { name: 'clean eighths', params: [0.9, 0.667, 0.45, 0.5] },
    { name: 'tape loop', params: [0.9, 0, 0.9, 0.6] },
    { name: 'crushed', params: [0.1, 0, 0.55, 0.7] },
    { name: 'long chain', params: [0.7, 0.33, 0.93, 0.45] },
  ],
  showcase: [
    {
      name: 'tape bend',
      narrate: 'delay. speed down, the tape bends.',
      beats: 8,
      moves: [
        { index: 2, atBeat: 0, to: 0.7, beats: 1 },
        { index: 1, atBeat: 1, to: 0.08, beats: 2 },
        { index: 1, atBeat: 5, to: 0.48, beats: 2 },
        { index: 2, atBeat: 7, to: 0.48, beats: 1 },
      ],
    },
    {
      name: 'feedback swell',
      narrate: 'delay. feedback to the edge.',
      beats: 8,
      moves: [
        { index: 3, atBeat: 0, to: 0.7, beats: 1 },
        { index: 2, atBeat: 0, to: 0.97, beats: 4 },
        { index: 2, atBeat: 6, to: 0.48, beats: 2 },
        { index: 3, atBeat: 6, to: 0.5, beats: 2 },
      ],
    },
    {
      name: 'range jump',
      narrate: 'delay. range doubles. the echo stretches.',
      beats: 8,
      moves: [
        { index: 0, atBeat: 0, to: 0.7, beats: 0.25 },
        { index: 0, atBeat: 2, to: 0.9, beats: 0.25 },
        { index: 0, atBeat: 6, to: 0.5, beats: 0.25 },
      ],
    },
  ],
  worklets: [new URL('./delay.worklet.js', import.meta.url).href],
  create: (c, params) => createDelay(c, params),
  draw: (g, s) => drawDelay(delay, g, s),
}
