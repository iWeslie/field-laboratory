// the OP–1 field 'cwo' effect: a frequency-shifting delay (sonic charge echobode lineage) + the cow screen.
// blue freq (shift amount, gauge only) · ochre delay · gray feedback (doubles as wet/dry) · orange sideband (a ↔ b).
import type { FxDef } from '../../types'
import { two } from '../../ui'
import { createCwo, freqHz } from './dsp'
import { drawCwo } from './screen'

function hz(v: number): string {
  const f = freqHz(v)
  if (f < 10) return `${f.toFixed(1)} hz`
  if (f < 1000) return `${Math.round(f)} hz`
  return `${(f / 1000).toFixed(1)} khz`
}

const side = (v: number): string => (v < 0.02 ? 'a' : v > 0.98 ? 'b' : Math.abs(v - 0.5) < 0.02 ? 'ring' : two(v))

export const cwo: FxDef = {
  id: 'cwo',
  name: 'cwo',
  tagline: 'a cow that eats frequencies.',
  description:
    'a delay with a frequency shifter inside its feedback loop, so every repeat is shifted again: barber-pole phasers, ' +
    'flanges, spiralling dub echoes and ring-mod clang. there is no anti-reflection filter, so a big down-shift folds ' +
    'back up past zero. feedback doubles as wet/dry — at 00 you only hear the shifted signal.',
  family: 'modulation',
  params: [
    { key: 'freq', label: 'freq', default: 0.3, format: hz },
    { key: 'delay', label: 'delay', default: 0.78, format: (v) => two(v) },
    { key: 'feedback', label: 'feedback', default: 0.48, format: (v) => two(v) },
    { key: 'sideband', label: 'sideband', default: 0.3, format: side },
  ],
  presets: [
    { name: 'barber pole', params: [0.22, 0.42, 0.72, 0] },
    { name: 'spiral dub', params: [0.3, 0.86, 0.66, 1] },
    { name: 'ring', params: [0.62, 0.04, 0, 0.5] },
    { name: 'tremolo flange', params: [0.1, 0.3, 0.55, 0.5] },
    { name: 'fold back', params: [0.95, 0.7, 0.7, 0] },
  ],
  showcase: [
    {
      name: 'spiral up',
      narrate: 'cwo. sideband to b, the echoes climb.',
      beats: 8,
      moves: [
        { index: 3, atBeat: 0, to: 1, beats: 1 },
        { index: 2, atBeat: 0, to: 0.78, beats: 2 },
        { index: 0, atBeat: 2, to: 0.5, beats: 4 },
        { index: 0, atBeat: 6, to: 0.3, beats: 2 },
        { index: 2, atBeat: 6, to: 0.48, beats: 2 },
      ],
    },
    {
      name: 'fold back',
      narrate: 'cwo. shift down past zero. it folds back up.',
      beats: 8,
      moves: [
        { index: 3, atBeat: 0, to: 0, beats: 1 },
        { index: 0, atBeat: 0, to: 1, beats: 5 },
        { index: 0, atBeat: 6, to: 0.3, beats: 2 },
        { index: 3, atBeat: 6, to: 0.3, beats: 2 },
      ],
    },
    {
      name: 'ring the cow',
      narrate: 'cwo. sideband to the middle. ring mod.',
      beats: 8,
      moves: [
        { index: 3, atBeat: 0, to: 0.5, beats: 1 },
        { index: 1, atBeat: 0, to: 0.05, beats: 2 },
        { index: 0, atBeat: 1, to: 0.62, beats: 3 },
        { index: 1, atBeat: 6, to: 0.78, beats: 2 },
        { index: 3, atBeat: 6, to: 0.3, beats: 2 },
        { index: 0, atBeat: 6, to: 0.3, beats: 2 },
      ],
    },
  ],
  worklets: [new URL('./cwo.worklet.js', import.meta.url).href],
  create: (c, params) => createCwo(c, params),
  draw: (g, s) => drawCwo(cwo, g, s),
}
