// the OP–1 field 'nitro' effect: a dual resonant "turbo" filter with an envelope follower (docs/research/fx-b.md §1).
// the manual prints the params as frequency · filter follow · feedback · frequency; the screen labels them
// LOWS (blue, high-pass) · FREQ FOLLOW (ochre) · Q (gray, shared resonance) · HIGHS (orange, low-pass).
import type { FxDef } from '../../types'
import { two } from '../../ui'
import { createNitro, nitroHpHz, nitroLpHz } from './dsp'
import { drawNitro } from './screen'

const hz = (f: number): string => (f >= 1000 ? `${(f / 1000).toFixed(f >= 10000 ? 0 : 1)} khz` : `${Math.round(f)} hz`)
/** readouts: the cutoff, or 'open' where the filter is out of the way */
const lowsFmt = (v: number): string => (nitroHpHz(v) < 12 ? 'open' : hz(nitroHpHz(v)))
const highsFmt = (v: number): string => (nitroLpHz(v) > 20000 ? 'open' : hz(nitroLpHz(v)))

export const nitro: FxDef = {
  id: 'nitro',
  name: 'nitro',
  tagline: 'a dual resonant turbo filter.',
  description:
    'two four-pole filters in a row: lows sets the high-pass, highs the low-pass, q the resonance they share. ' +
    'freq follow lets an envelope follower push both cutoffs up to five octaves on every hit — auto-wah, bubbly, underwater. ' +
    'at full q both filters sing on their own as clean sines; with follow up, louder input means a higher pitch.',
  family: 'filter',
  params: [
    { key: 'lows', label: 'lows', default: 0.12, format: lowsFmt },
    { key: 'follow', label: 'freq follow', default: 0.4, format: (v) => two(v) },
    { key: 'q', label: 'q', default: 0.5, format: (v) => two(v) },
    { key: 'highs', label: 'highs', default: 0.62, format: highsFmt },
  ],
  presets: [
    { name: 'band', params: [0.3, 0.2, 0.45, 0.7] },
    { name: 'auto-wah', params: [0.12, 0.8, 0.75, 0.32] },
    { name: 'underwater', params: [0.05, 1, 0.62, 0.2] },
    { name: 'sine', params: [0.2, 0, 1, 0.5] },
    { name: 'scratch', params: [0.1, 1, 1, 0.3] },
  ],
  showcase: [
    {
      name: 'boost',
      narrate: 'nitro. the envelope floors it.',
      beats: 8,
      moves: [
        { index: 3, atBeat: 0, to: 0.3, beats: 1 },
        { index: 2, atBeat: 0, to: 0.72, beats: 1 },
        { index: 1, atBeat: 0, to: 0.9, beats: 4 },
        { index: 1, atBeat: 6, to: 0.3, beats: 2 },
        { index: 3, atBeat: 6, to: 0.62, beats: 2 },
        { index: 2, atBeat: 6, to: 0.45, beats: 2 },
      ],
    },
    {
      name: 'close in',
      narrate: 'nitro. lows and highs close in.',
      beats: 8,
      moves: [
        { index: 2, atBeat: 0, to: 0.65, beats: 1 },
        { index: 0, atBeat: 0, to: 0.62, beats: 4 },
        { index: 3, atBeat: 0, to: 0.46, beats: 4 },
        { index: 0, atBeat: 5, to: 0.25, beats: 3 },
        { index: 3, atBeat: 5, to: 0.62, beats: 3 },
      ],
    },
    {
      name: 'sine generator',
      narrate: 'nitro. full q — the filter sings.',
      beats: 8,
      moves: [
        { index: 1, atBeat: 0, to: 0.1, beats: 1 },
        { index: 2, atBeat: 0, to: 1, beats: 2 },
        { index: 3, atBeat: 1, to: 0.4, beats: 1 },
        { index: 3, atBeat: 2, to: 0.75, beats: 4 },
        { index: 2, atBeat: 6, to: 0.45, beats: 2 },
      ],
    },
  ],
  worklets: [new URL('./nitro.worklet.js', import.meta.url).href],
  create: (c, params) => createNitro(c, params),
  draw(g, s) {
    drawNitro(nitro, g, s)
  },
}
