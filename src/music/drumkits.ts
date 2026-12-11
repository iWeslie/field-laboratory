// groove data per style. patterns are 16 chars (1 bar) or 32 chars (2 bars):
// X accent · x strong · o normal · g ghost · r ratchet (3 quick hits) · . rest
import type { DrumVoice, StyleId } from '../core/types'

export interface Layer {
  voice: DrumVoice
  a: string
  /** variation for the turnaround bar of each 4-bar phrase */
  b?: string
  /** minimum section density for the layer to play */
  min?: number
  /** maximum density (layers that step aside at the peak) */
  max?: number
  /** minimum complexity */
  cx?: number
  /** gate length in steps */
  len?: number
}

export type FillKind = 'snare' | 'tom' | 'rim' | 'ratchet' | 'dropout' | 'kick'

export interface Kit {
  layers: Layer[]
  fills: FillKind[]
  /** snare roll build-ups in 'build' sections */
  buildRoll: boolean
  crash: boolean
  /** velocity jitter amount (velocity units) */
  humanize: number
  /** overall dynamics scale */
  dyn: number
  /** laid-back timing per voice, in steps (always late, never early) */
  lag?: Partial<Record<DrumVoice, number>>
  /** random ratchets / stutters per bar (glitch) */
  ratchets?: number
}

const L = (voice: DrumVoice, a: string, o: Omit<Layer, 'voice' | 'a'> = {}): Layer => ({ voice, a, ...o })

export const KITS: Record<StyleId, Kit[]> = {
  lofi: [
    {
      layers: [
        L('kick', 'x......o..x.....', { b: 'x......o..x...o.' }),
        L('snare', '....x.......x...', { b: '....x.......x.g.' }),
        L('rim', '..........g.....', { cx: 0.4, min: 0.3 }),
        L('hatClosed', 'o.o.o.o.o.o.o.o.', { min: 0.2 }),
        L('hatOpen', '..............o.', { min: 0.6, len: 2 }),
      ],
      fills: ['rim', 'dropout', 'snare'],
      buildRoll: false,
      crash: false,
      humanize: 14,
      dyn: 0.84,
      lag: { snare: 0.08, rim: 0.06, hatClosed: 0.04 },
    },
    {
      layers: [
        L('kick', 'x.....x...x.....', { b: 'x.....x...x..x..' }),
        L('rim', '....x.......x...'),
        L('hatClosed', 'o.o.o.o.o.o.o.oo', { min: 0.15 }),
        L('shaker', '.g.g.g.g.g.g.g.g', { min: 0.55, cx: 0.3 }),
        L('perc', '...........g....', { cx: 0.5 }),
      ],
      fills: ['rim', 'dropout'],
      buildRoll: false,
      crash: false,
      humanize: 12,
      dyn: 0.8,
      lag: { rim: 0.07, hatClosed: 0.05 },
    },
  ],
  boombap: [
    {
      layers: [
        L('kick', 'x.....x..x......', { b: 'x.....x..x....x.' }),
        L('snare', '....X.......X...', { b: '....X.......X..g' }),
        L('hatClosed', 'x.o.x.o.x.o.x.o.', { min: 0.15 }),
        L('hatOpen', '..............o.', { min: 0.55, len: 2 }),
        L('snare2', '......g......g..', { cx: 0.45 }),
      ],
      fills: ['dropout', 'kick', 'snare'],
      buildRoll: false,
      crash: true,
      humanize: 12,
      dyn: 0.95,
      lag: { snare: 0.05, hatClosed: 0.03 },
    },
    {
      layers: [
        L('kick', 'x.......x.x.....x.....x...x..x..'),
        L('snare', '....X.......X.......X.......X...', { b: '....X.......X.......X.....g.X...' }),
        L('hatClosed', 'x.g.x.g.x.g.x.gg', { min: 0.2 }),
        L('rim', '...g......g.....', { cx: 0.55 }),
      ],
      fills: ['dropout', 'kick'],
      buildRoll: false,
      crash: true,
      humanize: 10,
      dyn: 0.95,
      lag: { snare: 0.04 },
    },
  ],
  synthwave: [
    {
      layers: [
        L('kick', 'x.......x.......', { b: 'x.......x.x.....', max: 0.72 }),
        L('kick', 'x...x...x...x...', { min: 0.72 }),
        L('snare', '....X.......X...', { len: 2 }),
        L('clap', '....x.......x...', { min: 0.7 }),
        L('hatClosed', 'o.o.o.o.o.o.o.o.', { min: 0.25 }),
        L('hatClosed', '.g.g.g.g.g.g.g.g', { min: 0.82 }),
      ],
      fills: ['tom', 'snare'],
      buildRoll: true,
      crash: true,
      humanize: 6,
      dyn: 1,
    },
    {
      layers: [
        L('kick', 'x...x...x...x...', { min: 0.5 }),
        L('kick', 'x.......x.......', { max: 0.5 }),
        L('snare', '....X.......X...', { len: 2 }),
        L('hatClosed', 'o.o.o.o.o.o.o.o.', { min: 0.2 }),
        L('hatOpen', '..o...o...o...o.', { min: 0.65, len: 1.5 }),
        L('tomLow', '..............o.', { cx: 0.5, min: 0.5 }),
      ],
      fills: ['tom'],
      buildRoll: true,
      crash: true,
      humanize: 6,
      dyn: 1,
    },
  ],
  house: [
    {
      layers: [
        L('kick', 'x...x...x...x...'),
        L('clap', '....x.......x...', { min: 0.35 }),
        L('hatOpen', '..x...x...x...x.', { min: 0.3, len: 1.5 }),
        L('hatClosed', '.g.g.g.g.g.g.g.g', { min: 0.55 }),
        L('shaker', 'ggogggogggogggog', { min: 0.65, cx: 0.3 }),
        L('rim', '.......o..o.....', { b: '...o......o..o..', min: 0.6, cx: 0.4 }),
      ],
      fills: ['snare', 'dropout'],
      buildRoll: true,
      crash: true,
      humanize: 8,
      dyn: 0.95,
    },
    {
      layers: [
        L('kick', 'x...x...x...x...'),
        L('clap', '....x.......x...', { min: 0.3 }),
        L('hatClosed', '..x...x...x...x.', { min: 0.25 }),
        L('hatOpen', '......o.......o.', { min: 0.6, len: 1.5 }),
        L('ride', 'x.o.x.o.x.o.x.o.', { min: 0.85 }),
        L('perc', '..o..o.....o....', { min: 0.5, cx: 0.5 }),
      ],
      fills: ['snare', 'dropout'],
      buildRoll: true,
      crash: true,
      humanize: 8,
      dyn: 0.95,
    },
  ],
  techno: [
    {
      layers: [
        L('kick', 'x...x...x...x...'),
        L('kick2', '..gg..gg..gg..gg', { min: 0.4, len: 1 }),
        L('hatClosed', 'ggxgggxgggxgggxg', { min: 0.3 }),
        L('hatOpen', '..o...o...o...o.', { min: 0.75, len: 1.5 }),
        L('clap', '....o.......o...', { min: 0.6 }),
        L('perc', '...o..o....o..o.', { min: 0.7, cx: 0.5 }),
        L('ride', '..x...x...x...x.', { min: 0.88 }),
      ],
      fills: ['snare', 'dropout', 'kick'],
      buildRoll: true,
      crash: true,
      humanize: 5,
      dyn: 1,
    },
    {
      layers: [
        L('kick', 'x...x...x...x...'),
        L('kick2', '...g...g...g...g', { min: 0.35 }),
        L('hatClosed', 'g.x.g.x.g.x.g.x.', { min: 0.25 }),
        L('rim', 'o..o..o..o..o..o', { min: 0.5, cx: 0.45 }),
        L('clap', '....x.......x...', { min: 0.7 }),
        L('hatOpen', '..o...o...o...o.', { min: 0.8, len: 1.5 }),
      ],
      fills: ['snare', 'kick'],
      buildRoll: true,
      crash: true,
      humanize: 5,
      dyn: 1,
    },
  ],
  ambient: [
    {
      layers: [
        L('shaker', '..g...g...g...g.'),
        L('rim', '............o...', { b: '........o.......', cx: 0.3 }),
        L('kick', 'o...............', { min: 0.4 }),
        L('perc', '......g.........', { cx: 0.5, min: 0.35 }),
      ],
      fills: ['dropout'],
      buildRoll: false,
      crash: false,
      humanize: 10,
      dyn: 0.6,
    },
    {
      layers: [
        L('shaker', 'g.g.g.g.g.g.g.g.', { min: 0.3 }),
        L('ride', 'o.......g.......'),
        L('kick', 'o.......o.......', { min: 0.5 }),
      ],
      fills: ['dropout'],
      buildRoll: false,
      crash: false,
      humanize: 10,
      dyn: 0.6,
    },
  ],
  citypop: [
    {
      layers: [
        L('kick', 'x.....x...x.....', { b: 'x.....x...x...x.' }),
        L('snare', '....x.......x...', { b: '....x.......x..g' }),
        L('hatClosed', 'x.o.x.o.x.o.x.o.', { min: 0.15 }),
        L('hatClosed', '.g.g.g.g.g.g.g.g', { min: 0.65 }),
        L('hatOpen', '..............o.', { min: 0.5, len: 1.5 }),
        L('snare2', '.......g......g.', { cx: 0.4 }),
      ],
      fills: ['tom', 'snare'],
      buildRoll: false,
      crash: true,
      humanize: 9,
      dyn: 0.92,
    },
    {
      layers: [
        L('kick', 'x..x..x...x.....', { b: 'x..x..x...x..x..' }),
        L('snare', '....x.......x...'),
        L('hatClosed', 'xgogxgogxgogxgog', { min: 0.35 }),
        L('hatClosed', 'x.o.x.o.x.o.x.o.', { max: 0.35 }),
        L('tomHigh', '.............g..', { cx: 0.6 }),
        L('shaker', 'g.g.g.g.g.g.g.g.', { min: 0.75 }),
      ],
      fills: ['tom'],
      buildRoll: false,
      crash: true,
      humanize: 9,
      dyn: 0.92,
    },
  ],
  dnb: [
    {
      layers: [
        L('kick', 'x.........x.....', { b: 'x.........x..x..' }),
        L('snare', '....X.......X...'),
        L('snare2', '.......g.g.....g', { cx: 0.35 }),
        L('hatClosed', 'x.o.x.o.x.o.x.o.', { min: 0.3, max: 0.9 }),
        L('hatClosed', '.g.g.g.g.g.g.g.g', { min: 0.75, max: 0.9 }),
        L('ride', 'o.x.o.x.o.x.o.x.', { min: 0.9 }),
        L('hatOpen', '..............o.', { min: 0.5, len: 1.5 }),
      ],
      fills: ['snare', 'tom'],
      buildRoll: true,
      crash: true,
      humanize: 8,
      dyn: 0.95,
    },
    {
      layers: [
        L('kick', 'x.x.......xx....', { b: 'x.x.......x.....' }),
        L('snare', '....x..g.g..x..g'),
        L('hatClosed', 'x.x.x.x.x.x.x.x.', { min: 0.3 }),
        L('ride', 'g.g.g.g.g.g.g.g.', { min: 0.85 }),
        L('perc', '...........o....', { cx: 0.5, min: 0.6 }),
      ],
      fills: ['snare', 'ratchet'],
      buildRoll: true,
      crash: true,
      humanize: 9,
      dyn: 0.95,
    },
  ],
  chiptune: [
    {
      layers: [
        L('kick', 'x.......x.x.....', { b: 'x.......x.x...x.' }),
        L('snare', '....x.......x...'),
        L('hatClosed', 'x.o.x.o.x.o.x.o.', { min: 0.2 }),
        L('hatClosed', '.g.g.g.g.g.g.g.g', { min: 0.7 }),
      ],
      fills: ['snare', 'tom'],
      buildRoll: true,
      crash: true,
      humanize: 3,
      dyn: 1,
    },
    {
      layers: [
        L('kick', 'x...x...x...x...', { min: 0.45 }),
        L('kick', 'x.......x.......', { max: 0.45 }),
        L('snare', '....x.......x...'),
        L('hatOpen', '..o...o...o...o.', { min: 0.3 }),
        L('perc', '...........o.o..', { cx: 0.4 }),
      ],
      fills: ['snare'],
      buildRoll: true,
      crash: true,
      humanize: 3,
      dyn: 1,
    },
  ],
  glitch: [
    {
      layers: [
        L('kick', 'x..x...x..x.x...', { b: 'x..x....x.x...x.' }),
        L('snare', '....x..g....x.g.'),
        L('hatClosed', 'o.o.oo.o.o.o.oo.', { min: 0.2 }),
        L('perc', '.o.....o...o....', { cx: 0.3 }),
        L('fx', '..........o.....', { cx: 0.5, min: 0.5 }),
      ],
      fills: ['ratchet', 'dropout'],
      buildRoll: false,
      crash: false,
      humanize: 16,
      dyn: 0.9,
      ratchets: 0.7,
    },
    {
      layers: [
        L('kick', 'x.....xx...x....', { b: 'x.....x.x..x..x.' }),
        L('snare', '....x.......x...', { b: '....x.....r.x...' }),
        L('hatClosed', 'o.r.o.o.r.o.o.r.', { min: 0.25 }),
        L('rim', '...g..g.....g...', { cx: 0.4 }),
        L('fx', '.......o........', { min: 0.6 }),
      ],
      fills: ['ratchet'],
      buildRoll: false,
      crash: false,
      humanize: 14,
      dyn: 0.9,
      ratchets: 0.5,
    },
  ],
}
