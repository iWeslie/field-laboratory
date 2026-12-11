// the OP–1 field 'grid' effect: a raster delay ("three dimensional feedback plate") + its isometric room.
import type { FxDef } from '../../types'
import { two } from '../../ui'
import { createGrid } from './dsp'
import { drawGrid } from './screen'

export const grid: FxDef = {
  id: 'grid',
  name: 'grid',
  tagline: 'a room made of delay lines.',
  description:
    'a grid based echo te calls a three dimensional feedback plate. x size sets the length of each row of the ' +
    'raster and bends pitch as it stretches; y size stacks rows and cuts the loop short without a pitch change. ' +
    'every row seam dents the input, so small rooms turn to grit. past 90 on z feedback it sings by itself.',
  family: 'delay',
  params: [
    { key: 'x', label: 'x size', default: 0.48, format: (v) => two(v) },
    { key: 'y', label: 'y size', default: 0.48, format: (v) => two(v) },
    { key: 'z', label: 'z feedback', default: 0.48, format: (v) => two(v) },
    { key: 'mix', label: 'mix', default: 0.3, format: (v) => two(v) },
  ],
  presets: [
    { name: 'slapback', params: [0.62, 0.4, 0.3, 0.3] },
    { name: 'plate', params: [0.34, 1, 0.76, 0.36] },
    { name: 'grit', params: [0.04, 0.12, 0.42, 0.62] },
    { name: 'hall of rows', params: [0.9, 1, 0.7, 0.32] },
    { name: 'singing', params: [0.52, 0.3, 1, 0.42] },
  ],
  showcase: [
    {
      name: 'stretch',
      narrate: 'grid. stretch the room, the echo bends.',
      beats: 8,
      moves: [
        { index: 0, atBeat: 0, to: 0.82, beats: 3 },
        { index: 0, atBeat: 4, to: 0.3, beats: 2 },
        { index: 0, atBeat: 6.5, to: 0.48, beats: 1.5 },
      ],
    },
    {
      name: 'cut rows',
      narrate: 'grid. y cuts the loop. no pitch change.',
      beats: 8,
      moves: [
        { index: 1, atBeat: 0, to: 1, beats: 1 },
        { index: 1, atBeat: 3, to: 0.06, beats: 0.5 },
        { index: 1, atBeat: 6, to: 0.48, beats: 1 },
      ],
    },
    {
      name: 'self-oscillate',
      narrate: 'grid. z past unity. the plate sings.',
      beats: 12,
      moves: [
        { index: 3, atBeat: 0, to: 0.5, beats: 2 },
        { index: 2, atBeat: 0, to: 1, beats: 4 },
        { index: 0, atBeat: 5, to: 0.3, beats: 3 },
        { index: 2, atBeat: 9, to: 0.45, beats: 2 },
        { index: 3, atBeat: 10, to: 0.3, beats: 2 },
      ],
    },
  ],
  worklets: [new URL('./grid.worklet.js', import.meta.url).href],
  create: (c, params) => createGrid(c, params),
  draw(g, s) {
    drawGrid(grid, g, s)
  },
}
