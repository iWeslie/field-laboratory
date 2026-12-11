// the OP–1 field 'phone' effect: a granular pitch shifter with glitch (docs/research/fx-b.md §2).
// blue tone (grain pitch) · ochre gsm (grain length) · gray baud (glitch) · orange telemetry (dry/wet).
import type { FxDef } from '../../types'
import { two } from '../../ui'
import { createPhone, toneSemis } from './dsp'
import { drawPhone } from './screen'

// tone positions: unison 1/3, +12 at 2/3
const UNI = 1 / 3
const OCT = 2 / 3

function semisLabel(v: number): string {
  const st = toneSemis(v)
  const r = Math.round(st * 10) / 10
  return `${r > 0 ? '+' : r < 0 ? '−' : '±'}${Math.abs(r).toFixed(1)} st`
}

export const phone: FxDef = {
  id: 'phone',
  name: 'phone',
  tagline: 'a hacked telephone line. grains, pitched.',
  description:
    'a granular pitch shifter. tone pitches the grains from an octave down to two up — unison sits just left of top, ' +
    'an octave up just right. gsm sets the grain: short and buzzy for drums, long and smooth for voices. ' +
    'baud is the glitch — packet repeats, scrambled positions, modem-like pitch hops and a gsm codec crunch, ' +
    'decided by the signal itself, so it only glitches in stereo when the input is. telemetry blends dry and wet.',
  family: 'modulation',
  params: [
    { key: 'tone', label: 'tone', default: OCT, format: (v) => semisLabel(v) },
    { key: 'gsm', label: 'gsm', default: 59 / 99, format: (v) => two(v) },
    { key: 'baud', label: 'baud', default: 12 / 99, format: (v) => two(v) },
    { key: 'telemetry', label: 'telemetry', default: 48 / 99, format: (v) => two(v) },
  ],
  presets: [
    { name: 'octave layer', params: [OCT, 0.82, 0, 0.5] },
    { name: 'chorus line', params: [UNI + 0.006, 0.72, 0, 0.5] },
    { name: 'pitching', params: [0, 1, 0, 1] },
    { name: 'dial-up', params: [0.56, 0.14, 0.86, 0.9] },
    { name: 'bad signal', params: [0.42, 0.4, 0.62, 0.72] },
  ],
  showcase: [
    {
      name: 'octave climb',
      narrate: 'phone. grains climb an octave.',
      beats: 8,
      moves: [
        { index: 0, atBeat: 0, to: UNI, beats: 0.5 },
        { index: 3, atBeat: 0, to: 0.62, beats: 1 },
        { index: 0, atBeat: 1, to: OCT, beats: 4 },
        { index: 0, atBeat: 6, to: OCT + 1 / 36, beats: 0.5 },
        { index: 0, atBeat: 7, to: OCT, beats: 0.5 },
      ],
    },
    {
      name: 'dial-up',
      narrate: 'phone. baud up — the line breaks.',
      beats: 8,
      moves: [
        { index: 1, atBeat: 0, to: 0.2, beats: 1 },
        { index: 2, atBeat: 0, to: 0.9, beats: 3 },
        { index: 3, atBeat: 1, to: 0.85, beats: 1 },
        { index: 2, atBeat: 5, to: 0.1, beats: 2 },
        { index: 1, atBeat: 6, to: 0.59, beats: 2 },
      ],
    },
    {
      name: 'grain squeeze',
      narrate: 'phone. gsm down to the buzz.',
      beats: 4,
      moves: [
        { index: 1, atBeat: 0, to: 0, beats: 2 },
        { index: 1, atBeat: 2.5, to: 0.75, beats: 1.5 },
      ],
    },
  ],
  worklets: [new URL('./phone.worklet.js', import.meta.url).href],
  create: (c, params) => createPhone(c, params),
  draw: (g, s) => drawPhone(phone, g, s),
}
