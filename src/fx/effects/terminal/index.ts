// the OP–1 field 'terminal' effect: a bit + sample-rate crusher with a morphing anti-alias model
// (docs/research/fx-b.md §5). blue khz (rate) · ochre bits · gray model · orange mix.
import type { FxDef } from '../../types'
import { two } from '../../ui'
import { bitDepth, createTerminal, modelIndex, rateHz } from './dsp'
import { rateText } from './art'
import { drawTerminal } from './screen'

/** "12.4" (khz), "690 hz" below 1 khz — the device's readout switches its label there */
const rateLabel = (hz: number): string => {
  const [unit, v] = rateText(hz)
  return unit === 'hz' ? `${v} hz` : v
}

/** encoder positions for readable presets */
const khz = (k: number): number => Math.log((k * 1000) / 100) / Math.log(200)
const bit = (b: number): number => (b - 2) / 14
const mdl = (m: number): number => (m - 1) / 4

export const terminal: FxDef = {
  id: 'terminal',
  name: 'terminal',
  tagline: 'fewer bits, older machines.',
  description:
    'a bit and sample-rate crusher with an anti-aliasing filter. khz sets the reduced sample rate, 100 hz to 20 khz; ' +
    'bits the depth, 2 to 16, fractional so it travels seamlessly. model morphs the filter before the crusher: ' +
    '1 raw, 2 soft rc, 3 clean anti-alias, 4 resonant, 5 a resonant band. mix is fully wet by the middle; ' +
    'past it the right side drifts off the left for width.',
  family: 'lo-fi',
  params: [
    { key: 'rate', label: 'khz', default: khz(12.4), format: (v) => rateLabel(rateHz(v)) },
    { key: 'bits', label: 'bits', default: bit(4.2), format: (v) => bitDepth(v).toFixed(1) },
    { key: 'model', label: 'model', default: mdl(5), format: (v) => modelIndex(v).toFixed(1) },
    { key: 'mix', label: 'mix', default: 0.3, format: (v) => two(v) },
  ],
  presets: [
    { name: 'home computer', params: [khz(8), bit(8), mdl(3), 0.5] },
    { name: 'handheld', params: [khz(5.3), bit(4), mdl(1), 0.5] },
    { name: '12 bit sampler', params: [khz(16), bit(12), mdl(2.4), 0.5] },
    { name: 'telex', params: [khz(1.8), bit(6), mdl(5), 0.45] },
    { name: 'wide ring', params: [khz(6.5), bit(10.4), mdl(4), 0.95] },
  ],
  showcase: [
    {
      name: 'through the ages',
      narrate: 'terminal. back through the bit and sample rate ages.',
      beats: 16,
      moves: [
        { index: 3, atBeat: 0, to: 0.5, beats: 1 },
        { index: 0, atBeat: 0, to: 1, beats: 0.5 },
        { index: 1, atBeat: 0, to: 1, beats: 0.5 },
        { index: 0, atBeat: 1, to: khz(0.9), beats: 12 },
        { index: 1, atBeat: 2, to: bit(2.6), beats: 11 },
        { index: 0, atBeat: 14, to: khz(12.4), beats: 1.5 },
        { index: 1, atBeat: 14, to: bit(6), beats: 1.5 },
      ],
    },
    {
      name: 'model morph',
      narrate: 'terminal. raw to resonant, one model at a time.',
      beats: 8,
      moves: [
        { index: 2, atBeat: 0, to: 0, beats: 0.5 },
        { index: 2, atBeat: 1, to: 1, beats: 6 },
        { index: 3, atBeat: 5, to: 0.85, beats: 2 },
      ],
    },
    {
      name: 'bit drop',
      narrate: 'terminal. bits down to two.',
      beats: 4,
      moves: [
        { index: 1, atBeat: 0, to: 0, beats: 1 },
        { index: 1, atBeat: 2.5, to: bit(8), beats: 1 },
      ],
    },
  ],
  worklets: [new URL('./terminal.worklet.js', import.meta.url).href],
  create: (c, params) => createTerminal(c, params),
  draw: (g, s) => drawTerminal(terminal, g, s),
}
