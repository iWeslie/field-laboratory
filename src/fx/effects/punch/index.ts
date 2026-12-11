// the OP–1 field 'punch' effect: a hard-hitting multi-pole low-pass with resonance (docs/research/fx-b.md §3).
// blue freq · ochre punch (feedback) · gray rounds (pole count 01–24) · orange power (wet).
import type { FxDef } from '../../types'
import { two } from '../../ui'
import { createPunch } from './dsp'
import { drawPunch, roundsOf } from './screen'

/** cutoff in hz for the 0..1 freq value (same curve as the worklet) */
export const punchHz = (v: number): number => 30 * Math.pow(16000 / 30, Math.min(1, Math.max(0, v)))
const hz = (f: number): string => (f >= 1000 ? `${(f / 1000).toFixed(f >= 10000 ? 0 : 1)} khz` : `${Math.round(f)} hz`)
const r = (n: number): number => (n - 1) / 23

export const punch: FxDef = {
  id: 'punch',
  name: 'punch',
  tagline: 'hits low. hits hard.',
  description:
    'a hard hitting low-pass built from up to twenty-four one-pole rounds in a feedback loop. ' +
    'freq sets the cutoff, punch feeds the output back until the filter rings — past about 87 it sings on its own — ' +
    'rounds sets how many poles: more rounds, a steeper cut, a deeper resonance and a crunchier bite. ' +
    'power blends the filter over the dry signal; low settings give phasey eq bumps.',
  family: 'filter',
  params: [
    { key: 'freq', label: 'freq', default: 0.45, format: (v) => hz(punchHz(v)) },
    { key: 'punch', label: 'punch', default: 0.48, format: (v) => two(v) },
    { key: 'rounds', label: 'rounds', default: r(5), format: (v) => String(roundsOf(v)).padStart(2, '0') },
    { key: 'power', label: 'power', default: 0.8, format: (v) => two(v) },
  ],
  presets: [
    { name: 'jab', params: [0.45, 0.48, r(5), 0.8] },
    { name: 'resonator', params: [0.5, 0.58, r(24), 1] },
    { name: 'boom', params: [0.3, 0.84, r(12), 1] },
    { name: 'vinyl', params: [0.85, 0, r(5), 1] },
    { name: 'bumps', params: [0.55, 0.62, r(8), 0.35] },
  ],
  showcase: [
    {
      name: 'open up',
      narrate: 'punch. twenty-four rounds, the filter opens.',
      beats: 8,
      moves: [
        { index: 2, atBeat: 0, to: 1, beats: 1 },
        { index: 1, atBeat: 0, to: 0.62, beats: 1 },
        { index: 0, atBeat: 0, to: 0.18, beats: 1 },
        { index: 0, atBeat: 1, to: 0.82, beats: 7 },
      ],
    },
    {
      name: 'knockout',
      narrate: 'punch. past the bell — it rings on its own.',
      beats: 8,
      moves: [
        { index: 0, atBeat: 0, to: 0.36, beats: 1 },
        { index: 1, atBeat: 0, to: 0.95, beats: 3 },
        { index: 0, atBeat: 3, to: 0.5, beats: 2 },
        { index: 1, atBeat: 5, to: 0.45, beats: 3 },
      ],
    },
    {
      name: 'more rounds',
      narrate: 'punch. more rounds, harder hits.',
      beats: 8,
      moves: [
        { index: 3, atBeat: 0, to: 1, beats: 1 },
        { index: 1, atBeat: 0, to: 0.7, beats: 2 },
        { index: 2, atBeat: 0, to: 1, beats: 4 },
        { index: 2, atBeat: 4, to: r(5), beats: 4 },
      ],
    },
  ],
  worklets: [new URL('./punch.worklet.js', import.meta.url).href],
  create: (c, params) => createPunch(c, params),
  draw(g, s) {
    drawPunch(punch, g, s)
  },
}
