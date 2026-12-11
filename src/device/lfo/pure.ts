// the field's six lfos as numbers (parity B9, manual pp.29–34), node-testable: what each one outputs at a moment
// and where that lands (a destination module — engine · envelope · fx · main — and one of its four parameters).
// knob layout per lfo (params.lfo = the T4 page's four knobs, alt.lfo = its shifted / tapped layer):
//   random   B speed (tempo synced) · O amount · G destination · R parameter
//   element  B source (g-force, mic, envelope, sum) · O amount · G destination · R parameter
//   midi     B O G R = the destinations of cc 1–4 · shift + B O G R = their parameters (alt.lfo)
//   tremolo  B speed (free) · O pitch amount ± · G volume amount ± · R envelope (fade in after the note)
//            shift + B fine speed (alt[1]) · shift + R shape: sine / saw / exp / square / blip (alt[0])
//   value    B speed (tempo synced, restarts on a note) · O amount · G destination · R parameter
//            tap B shape: square / ramp / saw / sine (alt[0]) · shift + B fine speed (alt[1])
//   velocity B destination amount · O volume amount · G destination · R parameter
// amounts are bipolar where the manual says so (tremolo: a negative amount inverts the shape [M p.32]).
import type { Quad } from '../model'

export type LfoKind = 'element' | 'midi' | 'random' | 'tremolo' | 'value' | 'velocity'
export const LFO_KINDS: readonly LfoKind[] = ['element', 'midi', 'random', 'tremolo', 'value', 'velocity']

export type Dest = 'engine' | 'envelope' | 'fx' | 'main'
export const DESTS: readonly Dest[] = ['engine', 'envelope', 'fx', 'main']
export const MAIN_PARAMS = ['VOLUME', 'PITCH', 'PAN', 'TONE'] as const
export const ENV_PARAMS = ['ATTACK', 'DECAY', 'SUSTAIN', 'RELEASE'] as const
/** the engine page's four knobs per engine (names after the manual's engine pages, pp.13–20) */
export const ENGINE_PARAMS: Record<string, readonly [string, string, string, string]> = {
  amp: ['VOLUME', 'COMPRESSOR', 'TONE', 'OVERDRIVE'], // B17
  cluster: ['WAVE', 'WAVE ENV', 'SPREAD', 'UNITOR'],
  digital: ['SHAPER', 'OCTAVE', 'DETUNE', 'DIGITAL'],
  dimension: ['WAVEFORM', 'MOD', 'CUTOFF', 'RESONANCE'],
  dna: ['FILTER', 'WAVE', 'MODIFIER', 'NOISE'],
  drwave: ['WAVE', 'FILTER', 'PHASE', 'CHORUS'],
  dsynth: ['WAVEFORM', 'ENVELOPE', 'CROSS MOD', 'FREQ'],
  fm: ['FM AMOUNT', 'FREQUENCY', 'TOPOLOGY', 'DETUNE'],
  phase: ['SHIFT', 'DISTORTION', 'FILTER', 'TILT'],
  pulse: ['FILTER', 'WIDTH', 'PULSE 2', 'MOD'],
  sampler: ['START', 'LOOP IN', 'LOOP OUT', 'END'],
  string: ['TENSION', 'DECAY', 'DETUNE', 'IMPULSE'],
  vocoder: ['WAVEFORM', 'FORMANT', 'BANDS', 'MIX'],
  voltage: ['MOD', 'GROUND', 'FILTER', 'DETUNE'],
}
export const ELEMENT_SOURCES = ['G', 'MIC', 'ENV', 'SUM'] as const
export type ElementSource = (typeof ELEMENT_SOURCES)[number]
export const TREMOLO_SHAPES = ['sine', 'saw', 'exp', 'square', 'blip'] as const
export const VALUE_SHAPES = ['square', 'ramp', 'saw', 'sine'] as const
export type Shape = (typeof TREMOLO_SHAPES)[number] | (typeof VALUE_SHAPES)[number]
/** tempo-synced lengths in beats, one per speed digit 0–9 the page prints */
export const SYNC_BEATS = [16, 8, 4, 2, 1, 1 / 2, 1 / 3, 1 / 4, 1 / 6, 1 / 8] as const
export const DEFAULT_ALT: Quad = [0, 0.5, 0.5, 0.5]

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
const clamp = (v: number, lo: number, hi: number): number => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0)
const idx4 = (v: number): number => Math.min(3, Math.floor(clamp01(v) * 4))

export const destOf = (v: number): Dest => DESTS[idx4(v)]
export const paramOf = (v: number): number => idx4(v)
export const bipolar = (v: number): number => clamp((clamp01(v) - 0.5) * 2, -1, 1)
export const isLfoKind = (s: unknown): s is LfoKind =>
  typeof s === 'string' && (LFO_KINDS as readonly string[]).includes(s)

export function elementSource(v: number): ElementSource {
  // g-force owns the lower half of the knob (the page draws the same split)
  return ELEMENT_SOURCES[clamp01(v) < 0.5 ? 0 : Math.min(3, 1 + Math.floor((clamp01(v) - 0.5) * 6))]
}

export function tremoloShape(alt: Quad): (typeof TREMOLO_SHAPES)[number] {
  return TREMOLO_SHAPES[Math.min(4, Math.floor(clamp01(alt[0]) * 5))]
}

export function valueShape(alt: Quad): (typeof VALUE_SHAPES)[number] {
  return VALUE_SHAPES[Math.min(3, Math.floor(clamp01(alt[0]) * 4))]
}

/** the alt value that selects shape i of n */
export const shapeAlt = (i: number, n: number): number => ((((i % n) + n) % n) + 0.5) / n

/** the parameter's name as the lfo page prints it */
export function paramName(dest: Dest, param: number, engine: string | null, fxLabels?: readonly string[]): string {
  const i = Math.max(0, Math.min(3, Math.round(param)))
  switch (dest) {
    case 'engine':
      return (engine && ENGINE_PARAMS[engine]?.[i]) || `PARAM ${i + 1}`
    case 'envelope':
      return ENV_PARAMS[i]
    case 'fx':
      return (fxLabels?.[i] ?? `FX ${i + 1}`).toUpperCase()
    default:
      return MAIN_PARAMS[i]
  }
}

/** one cycle of a shape at phase 0..1 → -1..1 */
export function shapeAt(shape: Shape, phase: number): number {
  const p = ((phase % 1) + 1) % 1
  switch (shape) {
    case 'sine':
      return Math.sin(p * Math.PI * 2)
    case 'saw':
      return 1 - 2 * p
    case 'ramp':
      return 2 * p - 1
    case 'square':
      return p < 0.5 ? 1 : -1
    case 'exp':
      // a fast rise, an exponential fall
      return p < 0.1 ? -1 + 20 * p : -1 + 2 * Math.exp(-(p - 0.1) * 6)
    case 'blip':
      return p < 0.08 ? 1 : -1
    default:
      return 0
  }
}

/** free speed (tremolo): 0.1 … 25.6 hz over the knob; fine (alt[1]) ±half an octave */
export function freeHz(knob: number, fine = 0.5): number {
  return 0.1 * Math.pow(2, clamp01(knob) * 8) * Math.pow(2, clamp01(fine) - 0.5)
}

/** the speed digit 0–9 the page prints for a knob */
export const speedDigit = (knob: number): number => Math.round(clamp01(knob) * 9)

/** tempo synced speed (random, value): the digit's length in beats at the bpm */
export function syncedHz(knob: number, bpm: number, fine = 0.5): number {
  const beats = SYNC_BEATS[speedDigit(knob)]
  const b = Number.isFinite(bpm) && bpm > 0 ? bpm : 120
  return (b / 60 / beats) * Math.pow(2, clamp01(fine) - 0.5)
}

/** a deterministic random value -1..1 for step n (random lfo's sample and hold) */
export function randomAt(n: number, seed = 0): number {
  let x = (Math.floor(n) * 374761393 + seed * 668265263) | 0
  x = Math.imul(x ^ (x >>> 13), 1274126177)
  x ^= x >>> 16
  return ((x >>> 0) / 4294967295) * 2 - 1
}

export interface LfoInputs {
  /** seconds (any monotonic clock) */
  t: number
  bpm: number
  /** seconds since the last note on the track (Infinity: none yet) */
  sinceNote: number
  /** that note's velocity 0..1 */
  velocity: number
  /** -1..1 (device tilt) */
  gforce: number
  /** 0..1 input level */
  mic: number
  /** 0..1 the track's own level (its envelope) */
  env: number
  /** cc 1–4 last values 0..127 (null: none received) */
  cc: readonly (number | null)[]
}

/** what the lfo does to a sound right now */
export interface Mod {
  /** knob offsets per module (added to the preset's knob, then clamped) */
  add: Record<'engine' | 'envelope' | 'fx', Quad>
  /** absolute knob values (midi cc) that replace the preset's knob */
  set: Record<'engine' | 'envelope' | 'fx', (number | null)[]>
  /** main: track gain multiplier, pitch in cents, pan offset, tone (1 = open) */
  gain: number
  cents: number
  pan: number
  tone: number
  /** the lfo's own output for the screen (-1..1) */
  out: number
}

export function emptyMod(): Mod {
  return {
    add: { engine: [0, 0, 0, 0], envelope: [0, 0, 0, 0], fx: [0, 0, 0, 0] },
    set: { engine: [null, null, null, null], envelope: [null, null, null, null], fx: [null, null, null, null] },
    gain: 1,
    cents: 0,
    pan: 0,
    tone: 1,
    out: 0,
  }
}

/** the lfo's output `out` (-1..1) through an amount (-1..1) onto one parameter */
export function land(mod: Mod, dest: Dest, param: number, out: number, amt: number): void {
  const m = out * amt
  const i = Math.max(0, Math.min(3, Math.round(param)))
  if (dest !== 'main') {
    mod.add[dest][i] += m * 0.5
    return
  }
  switch (i) {
    case 0:
      mod.gain *= Math.max(0, Math.min(1.6, 1 + m))
      return
    case 1:
      mod.cents += m * 1200
      return
    case 2:
      mod.pan = clamp(mod.pan + m, -1, 1)
      return
    default:
      mod.tone = Math.min(mod.tone, clamp01(1 - Math.abs(amt) * (1 - out) * 0.5))
  }
}

/** the random lfo holds one value per period */
function randomOut(q: Quad, inp: LfoInputs, seed: number): number {
  const hz = syncedHz(q[0], inp.bpm)
  return randomAt(inp.t * hz, seed)
}

/** evaluate an lfo: what it does at this moment */
export function evaluate(kind: LfoKind, q: Quad, alt: Quad, inp: LfoInputs, seed = 0): Mod {
  const mod = emptyMod()
  switch (kind) {
    case 'random': {
      const out = randomOut(q, inp, seed)
      land(mod, destOf(q[2]), paramOf(q[3]), out, clamp01(q[1]))
      mod.out = out
      return mod
    }
    case 'element': {
      const src = elementSource(q[0])
      const g = clamp(inp.gforce, -1, 1)
      const out =
        src === 'G'
          ? g
          : src === 'MIC'
            ? clamp01(inp.mic)
            : src === 'ENV'
              ? clamp01(inp.env)
              : clamp01((Math.abs(g) + clamp01(inp.mic) + clamp01(inp.env)) / 1.5)
      land(mod, destOf(q[2]), paramOf(q[3]), out, clamp01(q[1]))
      mod.out = out
      return mod
    }
    case 'value': {
      const hz = syncedHz(q[0], inp.bpm, alt[1])
      // restarts on every note (in time with it), free running before the first one
      const phase = Number.isFinite(inp.sinceNote) ? Math.max(0, inp.sinceNote) * hz : inp.t * hz
      const out = shapeAt(valueShape(alt), phase)
      land(mod, destOf(q[2]), paramOf(q[3]), out, clamp01(q[1]))
      mod.out = out
      return mod
    }
    case 'tremolo': {
      const hz = freeHz(q[0], alt[1])
      const out = shapeAt(tremoloShape(alt), inp.t * hz)
      // the envelope: the depth fades in over up to 3 s after a note (0 = at once)
      const fadeSec = clamp01(q[3]) * 3
      const fade = fadeSec < 0.02 || !Number.isFinite(inp.sinceNote) ? 1 : clamp01(Math.max(0, inp.sinceNote) / fadeSec)
      const pitch = bipolar(q[1]) * fade
      const vol = bipolar(q[2]) * fade
      // ± one semitone of vibrato at full pitch amount
      mod.cents += out * pitch * 100
      // volume: dips toward silence on the shape's low half; a negative amount inverts the shape
      const u = (out + 1) / 2
      mod.gain *= 1 - Math.abs(vol) * (vol >= 0 ? 1 - u : u)
      mod.out = out
      return mod
    }
    case 'velocity': {
      const v = Number.isFinite(inp.sinceNote) ? clamp01(inp.velocity) : 0
      land(mod, destOf(q[2]), paramOf(q[3]), v, clamp01(q[0]))
      // volume amount: soft notes are quieter
      if (Number.isFinite(inp.sinceNote)) mod.gain *= 1 - clamp01(q[1]) * (1 - v)
      mod.out = v * 2 - 1
      return mod
    }
    case 'midi': {
      let sum = 0
      let n = 0
      for (let i = 0; i < 4; i++) {
        const cc = inp.cc[i]
        if (cc === null || cc === undefined || !Number.isFinite(cc)) continue
        const v = clamp01(cc / 127)
        const dest = destOf(q[i])
        const param = paramOf(alt[i])
        if (dest === 'main') land(mod, dest, param, v * 2 - 1, 1)
        else mod.set[dest][param] = v
        sum += v * 2 - 1
        n++
      }
      mod.out = n ? sum / n : 0
      return mod
    }
    default:
      return mod
  }
}

/** a preset knob under a mod (the value heard) */
export function modded(base: number, add: number, set: number | null): number {
  return set !== null && set !== undefined ? clamp01(set) : clamp01(base + add)
}

/** true when the mod changes nothing */
export function idle(m: Mod): boolean {
  const z = (q: readonly number[]): boolean => q.every((v) => Math.abs(v) < 1e-4)
  const n = (q: readonly (number | null)[]): boolean => q.every((v) => v === null)
  return (
    z(m.add.engine) &&
    z(m.add.envelope) &&
    z(m.add.fx) &&
    n(m.set.engine) &&
    n(m.set.envelope) &&
    n(m.set.fx) &&
    Math.abs(m.gain - 1) < 1e-4 &&
    Math.abs(m.cents) < 0.01 &&
    Math.abs(m.pan) < 1e-4 &&
    m.tone > 0.9999
  )
}
