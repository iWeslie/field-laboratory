// the field's synth engines with their four named parameters (parity B6, manual pp.13–20): the voice a loaded
// preset plays. each builder reads the engine page's knobs (p = blue · ochre · gray · orange, 0..1) and its shifted
// layer (alt), wires one note and registers live hooks so a sounding note follows the knobs while they turn.
// discrete choices (wave numbers, topologies, octaves) are taken at note-on, like stepping a table.
// our own dsp, loosely after what each engine's name and manual page describe — no te material.
import type { Kit } from './dsp'
import { clamp01 } from './dsp'
import type { VoiceBuilder } from './voice'
import { getSample, sampleBuffer } from './samples'
import { liveInput } from './inputbus'

export interface EngineNote {
  /** hz */
  f: number
  /** 0..1 */
  vel: number
  when: number
  p: readonly number[]
  alt: readonly number[]
  /** the synth sampler's user sample (parity B11, audio/samples.ts); missing = our built-in sample */
  sample?: string
}

type Build = (b: VoiceBuilder, n: EngineNote) => AudioNode

const hz = (f: number): number => Math.max(20, Math.min(18000, f))
const st = (semis: number): number => Math.pow(2, semis / 12)
const at = (p: readonly number[], i: number): number => clamp01(p[i] ?? 0.5)

/** set a param outright at build time, else glide to it (live knob moves) */
function put(param: AudioParam, v: number, t: number, first: boolean, tc = 0.025): void {
  if (!Number.isFinite(v)) return
  if (first) param.value = v
  else param.setTargetAtTime(v, t, tc)
}

/** a constant source owned by the voice (offsets: filter envelopes, lfo depths) */
function constant(b: VoiceBuilder, v: number): ConstantSourceNode {
  const c = b.ctx.createConstantSource()
  c.offset.value = v
  b.srcs.push(c)
  b.nodes.push(c)
  return c
}

/** a filter envelope added on top of the (live) cutoff: jumps `amount` hz above it, settles back */
function fenv(b: VoiceBuilder, param: AudioParam, amount: number, tc: number): void {
  const c = constant(b, 0)
  c.offset.setValueAtTime(Math.max(0, amount), b.when)
  c.offset.setTargetAtTime(0, b.when + 0.002, Math.max(0.005, tc))
  c.connect(param)
}

/** a sine lfo (rate hz) into a gain whose gain is the depth; returns that gain (connect it to a param) */
function lfo(b: VoiceBuilder, rate: number): GainNode {
  const o = b.ctx.createOscillator()
  o.frequency.value = rate
  b.srcs.push(o)
  b.nodes.push(o)
  const g = b.gain(0)
  o.connect(g)
  return g
}

/** cutoff for a 0..1 knob, as a multiple of the note (keeps the timbre across the keyboard) */
const cut = (f: number, v: number, lo = 0.8, hi = 40): number => hz(f * lo * Math.pow(hi / lo, clamp01(v)))
/** absolute cutoff for a 0..1 knob, 60 hz .. 16 khz */
const cutAbs = (v: number): number => hz(60 * Math.pow(16000 / 60, clamp01(v)))

// ---------------------------------------------------------------- engines

/** fm · fm amount · frequency (modulator ratio) · topology · detune */
const RATIOS = [0.5, 1, 1.5, 2, 3, 4, 5, 7]
const fm: Build = (b, n) => {
  const u = b.detune
  const ratio = RATIOS[Math.min(7, Math.floor(at(n.p, 1) * 8))]
  const topo = Math.min(3, Math.floor(at(n.p, 2) * 4))
  const car = b.osc('sine', n.f)
  const car2 = b.osc('sine', n.f)
  const c2g = b.gain(0)
  car2.connect(c2g)
  const out = b.gain(0.8)
  car.connect(out)
  c2g.connect(out)
  const mod = b.osc('sine', n.f * ratio)
  // the index: the knob (amt) through a decaying envelope (env) into the modulation depth
  const amt = constant(b, 0)
  const env = b.gain(1)
  env.gain.setValueAtTime(1, n.when)
  env.gain.setTargetAtTime(0.32, n.when + 0.002, 0.25)
  amt.connect(env)
  const depth = b.gain(0)
  env.connect(depth.gain)
  mod.connect(depth).connect(car.frequency)
  if (topo === 1) {
    // parallel: a second modulator an octave up on the same carrier
    const d2 = b.gain(0)
    env.connect(d2.gain)
    b.osc('sine', n.f * ratio * 2)
      .connect(d2)
      .connect(car.frequency)
  } else if (topo === 2) {
    // a chain: modulator 2 drives modulator 1
    const d2 = b.gain(n.f * ratio * 1.2)
    b.osc('sine', n.f * ratio * 0.5)
      .connect(d2)
      .connect(mod.frequency)
  } else if (topo === 3) {
    // the modulator heard too (an additive pair), the detuned carrier modulated as well
    const mg = b.gain(0.25)
    mod.connect(mg).connect(out)
    depth.connect(car2.frequency)
  }
  const vel = 0.5 + n.vel * 0.7
  b.live(n.p, n.alt, (p, _a, t, first) => {
    put(amt.offset, n.f * at(p, 0) * 9 * vel, t, first)
    const d = at(p, 3) * 60
    put(car.detune, -d / 2 + u, t, first)
    put(car2.detune, d / 2 + u, t, first)
    put(c2g.gain, at(p, 3) > 0.01 ? 0.55 : 0, t, first)
  })
  return out
}

/** pulse · filter · amplitude (pulse width) · second pulse · modulation */
const pulse: Build = (b, n) => {
  const u = b.detune
  const duty = 0.5 - at(n.p, 1) * 0.42
  const o1 = b.osc(b.kit.pulse(duty), n.f)
  const o2 = b.osc(b.kit.pulse(Math.max(0.06, duty * 0.7)), n.f)
  const g1 = b.gain(0.55)
  const g2 = b.gain(0)
  o1.connect(g1)
  o2.connect(g2)
  const lp = b.filter('lowpass', n.f * 3, 1.4)
  g1.connect(lp)
  g2.connect(lp)
  fenv(b, lp.frequency, n.f * (2 + n.vel * 8), 0.22)
  const vib = lfo(b, 5.2)
  vib.connect(o1.detune)
  const vib2 = lfo(b, 3.1)
  vib2.connect(g1.gain)
  b.live(n.p, n.alt, (p, _a, t, first) => {
    put(lp.frequency, cut(n.f, at(p, 0), 0.9, 30), t, first)
    // the second pulse fades in and walks up to an octave + fifth above
    put(g2.gain, at(p, 2) * 0.55, t, first)
    put(o2.detune, at(p, 2) * 1900 + u, t, first)
    put(vib.gain, at(p, 3) * 45, t, first)
    put(vib2.gain, at(p, 3) * 0.25, t, first)
  })
  return lp
}

/** string · tension · decay · detune · impulse */
const string: Build = (b, n) => {
  const u = b.detune
  const tension = at(n.p, 0)
  const decay = 0.06 + Math.pow(at(n.p, 1), 2) * 2.4
  const lp = b.filter('lowpass', n.f * 2, 0.8 + tension * 6)
  // the impulse sets how hard the string is struck: how bright the note starts
  fenv(b, lp.frequency, n.f * (6 + tension * 30) * (0.5 + n.vel) * (0.25 + at(n.p, 3) * 1.5), decay)
  const s1 = b.osc('sawtooth', n.f)
  const s2 = b.osc('sawtooth', n.f)
  const g2 = b.gain(0.6)
  s1.connect(lp)
  s2.connect(g2).connect(lp)
  const tg = b.gain(0.3)
  b.osc('triangle', n.f * 2)
    .connect(tg)
    .connect(lp)
  // a taut string starts sharp and settles
  const bend = constant(b, 0)
  bend.offset.setValueAtTime(tension * 35, n.when)
  bend.offset.setTargetAtTime(0, n.when + 0.002, 0.05)
  bend.connect(s1.detune)
  bend.connect(s2.detune)
  // the string's own decay (the envelope page still shapes the amp)
  const body = b.gain(1)
  body.gain.setValueAtTime(1, n.when)
  body.gain.setTargetAtTime(0.08, n.when + 0.01, decay)
  lp.connect(body)
  // impulse: the pick, from a soft thump to a bright scrape
  const pick = b.gain(0)
  const bp = b.filter('bandpass', n.f * 4, 0.8)
  b.noise().connect(bp).connect(pick).connect(body)
  pick.gain.setValueAtTime(0, n.when)
  b.live(n.p, n.alt, (p, _a, t, first) => {
    put(s2.detune, at(p, 2) * 28 + u, t, first)
    put(bp.frequency, hz(n.f * (1 + at(p, 3) * 12)), t, first)
    if (first) {
      const imp = at(p, 3)
      pick.gain.setValueAtTime(0.25 + imp * 0.9 * n.vel, n.when)
      pick.gain.setTargetAtTime(0, n.when, 0.003 + imp * 0.05)
    }
  })
  return body
}

/** digital · wave shaper · octave · detune & ring · digitalness */
const digital: Build = (b, n) => {
  const u = b.detune
  const oct = Math.round(at(n.p, 1) * 4) - 2
  const o1 = b.osc('triangle', n.f)
  const pre = b.gain(1)
  o1.connect(pre)
  const shaper = b.shaper(b.kit.saturation(1 + at(n.p, 0) * 19))
  pre.connect(shaper)
  const o2 = b.osc(b.kit.pulse(0.25), n.f * st(oct * 12))
  const g2 = b.gain(0.4)
  o2.connect(g2)
  // ring: the shaped voice times osc 2 (a gain driven by it)
  const ring = b.gain(0)
  const ringAmt = b.gain(0)
  o2.connect(ringAmt).connect(ring.gain)
  shaper.connect(ring)
  const mix = b.gain(0.5)
  shaper.connect(mix)
  g2.connect(mix)
  ring.connect(mix)
  // digitalness: a crushed copy crossfaded in
  const crushed = b.shaper(b.kit.crush(Math.round(7 - at(n.p, 3) * 5)))
  const dry = b.gain(1)
  const wet = b.gain(0)
  mix.connect(dry)
  mix.connect(crushed).connect(wet)
  const out = b.gain(0.9)
  dry.connect(out)
  wet.connect(out)
  b.live(n.p, n.alt, (p, _a, t, first) => {
    put(pre.gain, 0.6 + at(p, 0) * 2.5, t, first)
    const dr = at(p, 2)
    put(o2.detune, Math.min(0.5, dr) * 60 + u, t, first)
    put(ringAmt.gain, Math.max(0, dr - 0.5) * 2, t, first)
    const dg = at(p, 3)
    put(wet.gain, dg, t, first)
    put(dry.gain, 1 - dg, t, first)
  })
  return out
}

/** dimension · waveform · modulation · filter cutoff · resonance */
const dimension: Build = (b, n) => {
  const u = b.detune
  // waveform: saw (0) → square (1) in 12 table steps
  const k = Math.round(at(n.p, 0) * 12) / 12
  const wave = b.kit.wave(`dim:${k}`, (h) => (h % 2 ? 1 / h : (1 - k) / h))
  const mix = b.gain(0.34)
  const oscs = [-1, 0, 1].map(() => b.osc(wave, n.f))
  for (const o of oscs) o.connect(mix)
  const wob = lfo(b, 0.7)
  wob.connect(oscs[0].detune)
  const lp = b.filter('lowpass', 1000, 1)
  fenv(b, lp.frequency, 600 + n.vel * 2400, 0.35)
  mix.connect(lp)
  b.live(n.p, n.alt, (p, _a, t, first) => {
    const spread = 2 + at(p, 1) * 30
    oscs.forEach((o, i) => put(o.detune, (i - 1) * spread + u, t, first))
    put(wob.gain, at(p, 1) * 14, t, first)
    put(lp.frequency, cutAbs(0.15 + at(p, 2) * 0.85), t, first)
    put(lp.Q, 0.5 + Math.pow(at(p, 3), 2) * 16, t, first)
  })
  return lp
}

/** a seeded 'cpu' wave table for dna: number i of 16 */
function dnaTable(i: number): (h: number) => number {
  let s = (i + 1) * 2654435761
  const r = (): number => {
    s = (s * 1103515245 + 12345) >>> 0
    return (s >>> 8) / 16777216
  }
  // low numbers are round and dark, high numbers sparse and bright
  const tilt = 1.7 - i * 0.09
  const keep = 0.25 + (i % 4) * 0.15
  const amps = Array.from({ length: 32 }, (_, h) => (r() > keep ? (0.3 + r()) / Math.pow(h + 1, tilt) : 0))
  amps[0] = 0.8
  return (h) => amps[h - 1] ?? 0
}

/** dna · filter · wave number · wave modifier · noise */
const dna: Build = (b, n) => {
  const w = Math.min(15, Math.floor(at(n.p, 1) * 16))
  const o1 = b.osc(b.kit.wave(`dna:${w}`, dnaTable(w), 32), n.f)
  const o2 = b.osc(b.kit.wave(`dna:${(w + 5) % 16}`, dnaTable((w + 5) % 16), 32), n.f)
  const g1 = b.gain(0.6)
  const g2 = b.gain(0)
  o1.connect(g1)
  o2.connect(g2)
  const ng = b.gain(0)
  const bp = b.filter('bandpass', n.f * 2, 4)
  b.noise().connect(bp).connect(ng)
  const lp = b.filter('lowpass', 1000, 1.1)
  g1.connect(lp)
  g2.connect(lp)
  ng.connect(lp)
  fenv(b, lp.frequency, n.f * 4 + 800, 0.3)
  b.live(n.p, n.alt, (p, _a, t, first) => {
    put(lp.frequency, cut(n.f, at(p, 0), 1, 40), t, first)
    put(g1.gain, 0.6 * (1 - at(p, 2)), t, first)
    put(g2.gain, 0.6 * at(p, 2), t, first)
    put(ng.gain, Math.pow(at(p, 3), 1.5) * 3, t, first)
  })
  return lp
}

/** dr wave tables (wave type & length): sine-ish → square-ish → saw → formant → hollow → glassy → buzz → pulse */
const DR_TABLES: ((h: number) => number)[] = [
  (h) => (h === 1 ? 1 : h === 2 ? 0.3 : h === 3 ? 0.12 : 0),
  (h) => (h % 2 ? 1 / (h * h) : 0),
  (h) => 1 / h,
  (h) => Math.exp(-((h - 6) ** 2) / 8) + 0.3 / h,
  (h) => (h % 2 ? 1 / h : 0),
  (h) => (h <= 16 ? (h % 3 === 0 ? 0.8 : 0.25) / Math.sqrt(h) : 0),
  (h) => 1 / Math.sqrt(h),
  (h) => Math.abs(Math.sin(h * 0.9)) / h,
]
/** dr wave · wave type & length · filter · phase · chorus */
const drwave: Build = (b, n) => {
  const u = b.detune
  const i = Math.min(DR_TABLES.length - 1, Math.floor(at(n.p, 0) * DR_TABLES.length))
  const wave = b.kit.wave(`dr:${i}`, DR_TABLES[i])
  const o = b.osc(wave, n.f)
  const sum = b.gain(0.7)
  o.connect(sum)
  // phase: the same wave, delayed by part of a period and subtracted (a moving comb)
  const dl = b.ctx.createDelay(0.06)
  b.nodes.push(dl)
  const inv = b.gain(-0.6)
  o.connect(dl).connect(inv).connect(sum)
  // chorus: a detuned copy
  const ch = b.osc(wave, n.f)
  const cg = b.gain(0)
  ch.connect(cg).connect(sum)
  const lp = b.filter('lowpass', 1000, 1.2)
  fenv(b, lp.frequency, n.f * (2 + n.vel * 6), 0.3)
  sum.connect(lp)
  b.live(n.p, n.alt, (p, _a, t, first) => {
    put(lp.frequency, cut(n.f, at(p, 1), 1, 40), t, first)
    put(dl.delayTime, Math.min(0.05, (0.02 + at(p, 2) * 0.48) / n.f), t, first)
    put(inv.gain, -0.6 * Math.min(1, at(p, 2) * 4), t, first)
    put(ch.detune, 4 + at(p, 3) * 22 + u, t, first)
    put(cg.gain, at(p, 3) * 0.7, t, first)
  })
  return lp
}

/** phase · phase shift · distortion · phase filter · phase tilt */
const phase: Build = (b, n) => {
  // phase shift: a saw minus its own copy shifted by part of a period = a pulse of that width
  const s = b.osc('sawtooth', n.f)
  const dl = b.ctx.createDelay(0.06)
  b.nodes.push(dl)
  const inv = b.gain(-1)
  const sum = b.gain(0.6)
  s.connect(sum)
  s.connect(dl).connect(inv).connect(sum)
  const body = b.gain(0.4)
  b.osc('sine', n.f).connect(body)
  const pre = b.gain(1)
  sum.connect(pre)
  body.connect(pre)
  const sh = b.shaper(b.kit.saturation(1 + at(n.p, 1) * 19))
  pre.connect(sh)
  const lp = b.filter('lowpass', 1000, 4)
  sh.connect(lp)
  // tilt: how far the filter zaps up on each note
  fenv(b, lp.frequency, n.f * (2 + at(n.p, 3) * 30) * (0.4 + n.vel), 0.06 + at(n.p, 3) * 0.2)
  const out = b.gain(0.7)
  lp.connect(out)
  b.live(n.p, n.alt, (p, _a, t, first) => {
    put(dl.delayTime, Math.min(0.05, (0.03 + at(p, 0) * 0.45) / n.f), t, first)
    put(pre.gain, 0.5 + at(p, 1) * 2, t, first)
    put(out.gain, 0.7 / (1 + at(p, 1) * 0.8), t, first)
    put(lp.frequency, cut(n.f, at(p, 2), 0.8, 24), t, first)
  })
  return out
}

/** cluster · wave number · wave envelope · spread · unitor */
const UNITOR = [0, 12, 7, 19, -12, 24]
const cluster: Build = (b, n) => {
  const u = b.detune
  const count = 1 + Math.round(at(n.p, 0) * 5)
  const we = at(n.p, 1)
  const mix = b.gain(0.5 / Math.sqrt(count))
  const oscs: OscillatorNode[] = []
  for (let k = 0; k < count; k++) {
    const o = b.osc(k % 3 === 2 ? 'triangle' : 'sine', n.f)
    const g = b.gain(0)
    // wave envelope: the upper waves swell in one after another
    const delay = we * k * 0.35
    g.gain.setValueAtTime(k === 0 ? 1 : 0, n.when)
    if (k > 0) g.gain.setTargetAtTime(1 / (1 + k * 0.3), n.when + delay, 0.05 + we * 0.6)
    o.connect(g).connect(mix)
    oscs.push(o)
  }
  const sg = b.gain(0.18)
  b.osc('sawtooth', n.f, -8).connect(sg).connect(mix)
  const lp = b.filter('lowpass', hz(n.f * 4 + 1200), 0.5)
  mix.connect(lp)
  b.live(n.p, n.alt, (p, _a, t, first) => {
    const spread = at(p, 2) * 40
    const u = at(p, 3)
    oscs.forEach((o, k) => {
      const side = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2)
      put(o.detune, side * spread + u * UNITOR[k % UNITOR.length] * 100 + u, t, first)
    })
  })
  return lp
}

/** voltage · modulation · ground noise · phase filter · detune */
const voltage: Build = (b, n) => {
  const u = b.detune
  const s1 = b.osc('sawtooth', n.f)
  const s2 = b.osc('sawtooth', n.f)
  const g2 = b.gain(0.6)
  const sub = b.gain(0.3)
  b.osc('square', n.f / 2).connect(sub)
  const lp = b.filter('lowpass', 1000, 3)
  s1.connect(lp)
  s2.connect(g2).connect(lp)
  sub.connect(lp)
  fenv(b, lp.frequency, n.f * (3 + n.vel * 10), 0.18)
  const vib = lfo(b, 4.6)
  vib.connect(s1.detune)
  vib.connect(s2.detune)
  // ground noise: mains hum + hiss under the voice
  const hum = b.osc('sine', 50)
  const hg = b.gain(0)
  hum.connect(hg).connect(lp)
  const ng = b.gain(0)
  b.noise().connect(ng).connect(lp)
  b.live(n.p, n.alt, (p, _a, t, first) => {
    put(vib.gain, Math.pow(at(p, 0), 1.5) * 70, t, first)
    put(hg.gain, at(p, 1) * 0.25, t, first)
    put(ng.gain, at(p, 1) * 0.12, t, first)
    put(lp.frequency, cut(n.f, at(p, 2), 0.8, 32), t, first)
    put(lp.Q, 1 + at(p, 2) * 9, t, first)
    put(s2.detune, at(p, 3) * 40 + u, t, first)
  })
  return lp
}

/** vocoder · waveform · formant · bands · mix (a carrier through vowel bands, modulated by the input when one is live) */
const VOWELS: [number, number, number][] = [
  [800, 1150, 2900],
  [400, 1600, 2700],
  [450, 800, 2830],
  [300, 2300, 3000],
  [325, 700, 2530],
]
function vowelAt(v: number): [number, number, number] {
  const x = clamp01(v) * (VOWELS.length - 1)
  const i = Math.min(VOWELS.length - 2, Math.floor(x))
  const u = x - i
  const a = VOWELS[i]
  const c = VOWELS[i + 1]
  return [a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u, a[2] + (c[2] - a[2]) * u]
}
const vocoder: Build = (b, n) => {
  const saw = b.gain(0.5)
  b.osc('sawtooth', n.f).connect(saw)
  b.osc('sawtooth', n.f, 9).connect(saw)
  const pul = b.gain(0)
  b.osc(b.kit.pulse(0.2), n.f).connect(pul)
  const nz = b.gain(0)
  b.noise().connect(nz)
  const car = b.gain(1)
  saw.connect(car)
  pul.connect(car)
  nz.connect(car)
  const bands = 2 + Math.round(at(n.p, 2) * 4)
  const wet = b.gain(2.2)
  const filters: BiquadFilterNode[] = []
  // the modulator (B11): the selected input (mic / line, radio, out-to-in) drives each band's level through an
  // envelope follower, so the carrier speaks with the input [M p.19]. without an input the bands sit at fixed levels
  const bus = liveInput()
  const mod = bus && bus.ctx === b.ctx ? b.gain(1) : null
  if (mod && bus) {
    bus.out.connect(mod)
    b.undo.push(() => {
      try {
        bus.out.disconnect(mod)
      } catch {
        /* gone */
      }
    })
  }
  const rect = mod ? b.ctx.createWaveShaper() : null
  if (rect) {
    const c = new Float32Array(257)
    for (let i = 0; i < c.length; i++) c[i] = Math.abs(i / 128 - 1)
    rect.curve = c
    b.nodes.push(rect)
  }
  for (let k = 0; k < bands; k++) {
    const f = b.filter('bandpass', 500, 6 + bands * 1.5)
    const level = k < 3 ? 1 / (k + 1) : 0.3
    const g = b.gain(mod ? 0 : level)
    car.connect(f).connect(g).connect(wet)
    filters.push(f)
    if (mod && rect) {
      const mf = b.filter('bandpass', 500, 6 + bands * 1.5)
      const r = b.ctx.createWaveShaper()
      r.curve = rect.curve
      b.nodes.push(r)
      const smooth = b.filter('lowpass', 30, 0.5)
      const depth = b.gain(level * 36)
      mod.connect(mf).connect(r).connect(smooth).connect(depth).connect(g.gain)
      filters.push(mf)
    }
  }
  const dry = b.gain(0)
  car.connect(dry)
  const out = b.gain(1)
  wet.connect(out)
  dry.connect(out)
  b.live(n.p, n.alt, (p, _a, t, first) => {
    const w = at(p, 0)
    put(saw.gain, 0.5 * Math.max(0, 1 - w * 2), t, first)
    put(pul.gain, 0.6 * (1 - Math.abs(w * 2 - 1)), t, first)
    put(nz.gain, 0.5 * Math.max(0, w * 2 - 1), t, first)
    const fm = vowelAt(at(p, 1))
    // carrier and modulator filters come in pairs when an input drives the bands
    const per = mod ? 2 : 1
    filters.forEach((f, j) => {
      const k = Math.floor(j / per)
      put(f.frequency, hz(k < 3 ? fm[k] : fm[2] * (1 + (k - 2) * 0.35)), t, first)
    })
    put(wet.gain, 2.2 * at(p, 3) + 0.2, t, first)
    put(dry.gain, 0.35 * (1 - at(p, 3)), t, first)
  })
  return out
}

// ---------------------------------------------------------------- sampler (a built-in sample of our own)

/** the sample's root (c4) */
const SAMPLE_ROOT_HZ = 261.63
const SAMPLE_SEC = 2.4
const samples = new WeakMap<BaseAudioContext, { fwd: AudioBuffer; rev: AudioBuffer }>()

/** our own sample: a breathy tine tone, bright attack settling into a slow-beating sustain (so loops sing) */
export function samplerBuffer(ctx: BaseAudioContext, reverse = false): AudioBuffer {
  let hit = samples.get(ctx)
  if (!hit) {
    const sr = ctx.sampleRate
    const len = Math.floor(sr * SAMPLE_SEC)
    const fwd = ctx.createBuffer(1, len, sr)
    const d = fwd.getChannelData(0)
    const partials = [
      [1, 1, 0.9],
      [2, 0.45, 0.45],
      [3, 0.22, 0.3],
      [4.02, 0.16, 0.18],
      [7.1, 0.12, 0.05],
    ]
    let seed = 12345
    for (let i = 0; i < len; i++) {
      const t = i / sr
      let v = 0
      for (const [h, a, dec] of partials) {
        // the timbre keeps moving through the sample (so where it loops matters): each partial swells in turn
        const env = a * (0.35 + 0.65 * Math.exp(-t / dec)) * (1 + 0.85 * Math.sin(2 * Math.PI * 0.33 * t + h * 1.3))
        v += env * Math.sin(2 * Math.PI * SAMPLE_ROOT_HZ * h * t * (1 + 0.0008 * Math.sin(2 * Math.PI * 0.7 * t)))
      }
      seed = (seed * 1103515245 + 12345) >>> 0
      const noise = ((seed >>> 8) / 8388608 - 1) * 0.12 * Math.exp(-t / 0.03)
      const attack = Math.min(1, t / 0.004)
      const tail = Math.min(1, (SAMPLE_SEC - t) / 0.05)
      d[i] = (v * 0.42 + noise) * attack * tail
    }
    const rev = ctx.createBuffer(1, len, sr)
    const r = rev.getChannelData(0)
    for (let i = 0; i < len; i++) r[i] = d[len - 1 - i]
    hit = { fwd, rev }
    samples.set(ctx, hit)
  }
  return reverse ? hit.rev : hit.fwd
}

/** start · loop in · loop out · end as fractions of the sample (the sampler screen draws the same) */
export function samplerPoints(p: readonly number[]): { start: number; loopIn: number; loopOut: number; end: number } {
  const start = 0.03 + at(p, 0) * 0.3
  const end = 0.66 + at(p, 3) * 0.32
  const loopIn = start + (end - start) * at(p, 1) * 0.6
  const loopOut = loopIn + (end - loopIn) * (0.3 + at(p, 2) * 0.7)
  return { start, loopIn, loopOut, end }
}

/** B15: the direction knob's four detents (shift + blue): ▶ loop · ▶ once · ◀ once · ◀ loop. the region loop is
 *  part of the direction setting [M p.20: "loop a section if enabled"]; 0 and 1 (the B6 forward / reverse) loop */
export const SAMPLER_DIRECTIONS = [0, 1 / 3, 2 / 3, 1] as const
export function samplerDirection(a0: number): { reverse: boolean; loop: boolean; step: number } {
  const step = Math.max(0, Math.min(3, Math.round(clamp01(Number.isFinite(a0) ? a0 : 0) * 3)))
  return { reverse: step >= 2, loop: step === 0 || step === 3, step }
}

/** B15: fine tune in cents (the shifted ochre: ±100; shift + tap ochre = finer steps, the same parameter) */
export function samplerCents(a1: number): number {
  return (clamp01(Number.isFinite(a1) ? a1 : 0.5) - 0.5) * 200
}

/** sampler · start · loop in · loop out · end; shifted: direction (+ loop on / off) · fine tune · loop fade · gain */
const sampler: Build = (b, n) => {
  const u = b.detune
  const dir = samplerDirection(at(n.alt, 0))
  const reverse = dir.reverse
  // a sample the device recorded / was given (B11) plays from its own root key, else our built-in sample
  const user = n.sample ? getSample(n.sample) : undefined
  const ub = user ? sampleBuffer(b.ctx, user.id, reverse) : null
  const buf = ub ?? samplerBuffer(b.ctx, reverse)
  const rootHz = ub && user ? 440 * Math.pow(2, (user.root - 69) / 12) : SAMPLE_ROOT_HZ
  const D = buf.duration
  const src = b.buffer(buf, n.f / rootHz)
  const pos = (u: number): number => (reverse ? (1 - u) * D : u * D)
  const gain = b.gain(1)
  // loop fade: a soft lowpass that closes as the fade grows (the seam blurs)
  const lp = b.filter('lowpass', 18000, 0.5)
  // B15: with the loop off the sample plays once from start to the end marker; a gate closes there
  const gate = b.gain(1)
  src.connect(lp).connect(gate).connect(gain)
  let held = true
  src.loop = dir.loop
  const pts = samplerPoints(n.p)
  const first = reverse ? pos(pts.end) : pos(pts.start)
  b.live(n.p, n.alt, (p, a, t, isFirst) => {
    const s = samplerPoints(p)
    const lo = Math.min(pos(s.loopIn), pos(s.loopOut))
    const hi = Math.max(pos(s.loopIn), pos(s.loopOut))
    src.loopStart = lo
    src.loopEnd = Math.max(lo + 0.005, hi)
    const cents = samplerCents(at(a, 1))
    put(src.detune, cents + u, t, isFirst)
    const d = samplerDirection(at(a, 0))
    if (held) src.loop = d.loop
    // the once-through length: start → end at the note's playback rate
    gate.gain.cancelScheduledValues(isFirst ? 0 : t)
    if (!d.loop) {
      const rate = (n.f / rootHz) * Math.pow(2, (cents + u) / 1200)
      const at0 = n.when + (Math.abs(s.end - s.start) * D) / Math.max(0.01, rate)
      gate.gain.setValueAtTime(1, isFirst ? n.when : t)
      if (at0 > (isFirst ? n.when : t)) gate.gain.setTargetAtTime(0, at0, 0.006)
      else gate.gain.setTargetAtTime(0, t, 0.006)
    } else gate.gain.setValueAtTime(1, isFirst ? n.when : t)
    put(gain.gain, Math.pow(10, ((at(a, 3) - 0.5) * 24) / 20), t, isFirst)
    put(lp.frequency, hz(18000 * Math.pow(0.08, at(a, 2))), t, isFirst)
  })
  b.offsets.set(src, Math.max(0, Math.min(D - 0.01, first)))
  // playing on past the loop to the end marker once the key lets go
  b.releases.push(() => {
    held = false
    src.loop = false
  })
  return gain
}

/** dsynth (synth mode) · waveform · envelope · cross mod · frequency; shifted: osc 2 waveform · osc 2 envelope ·
 *  osc 2 level · filter cutoff */
const WAVES: OscillatorType[] = ['sine', 'triangle', 'sawtooth', 'square']
const dsynth: Build = (b, n) => {
  const w1 = WAVES[Math.min(3, Math.floor(at(n.p, 0) * 4))]
  const w2 = WAVES[Math.min(3, Math.floor(at(n.alt, 0) * 4))]
  const o1 = b.osc(w1, n.f)
  const o2 = b.osc(w2, n.f)
  // envelope: a pitch drop at the start (drum-synth style), deeper and longer as it turns
  const pe = constant(b, 0)
  const e = at(n.p, 1)
  pe.offset.setValueAtTime(e * 2400, n.when)
  pe.offset.setTargetAtTime(0, n.when + 0.002, 0.01 + e * 0.12)
  pe.connect(o1.detune)
  const xm = b.gain(0)
  o2.connect(xm).connect(o1.frequency)
  const g2 = b.gain(0)
  // osc 2 envelope: its level decays faster or slower
  const e2 = b.gain(1)
  e2.gain.setValueAtTime(1, n.when)
  e2.gain.setTargetAtTime(0.02, n.when + 0.002, 0.01 + Math.pow(at(n.alt, 1), 2) * 2)
  o2.connect(g2).connect(e2)
  const mix = b.gain(0.6)
  o1.connect(mix)
  e2.connect(mix)
  const lp = b.filter('lowpass', 8000, 1.5)
  mix.connect(lp)
  b.live(n.p, n.alt, (p, a, t, first) => {
    put(xm.gain, n.f * Math.pow(at(p, 2), 2) * 6, t, first)
    put(o2.frequency, n.f * Math.pow(2, (at(p, 3) - 0.5) * 4), t, first)
    put(g2.gain, at(a, 2) * 1.2, t, first)
    put(lp.frequency, cutAbs(0.3 + at(a, 3) * 0.7), t, first)
  })
  return lp
}

/** amp · volume · compressor · tone · overdrive (B17): the input is the amp's sound (audio/amp.ts, wired by device/amp);
 *  a key plays nothing — a silent source so the voice still starts, ends and cleans up */
const amp: Build = (b) => {
  const c = constant(b, 0)
  const g = b.gain(0)
  c.connect(g)
  return g
}

export const ENGINES: Record<string, Build> = {
  amp,
  fm,
  pulse,
  string,
  digital,
  dimension,
  dna,
  drwave,
  phase,
  cluster,
  voltage,
  vocoder,
  sampler,
  dsynth,
}

/** level trims so the engines sit near each other (rms of a held a3 with every knob at noon, measured offline) */
export const ENGINE_TRIM: Record<string, number> = {
  amp: 1,
  fm: 0.65,
  pulse: 1.9,
  string: 0.6,
  digital: 0.76,
  dimension: 0.92,
  dna: 1.19,
  drwave: 0.45,
  phase: 0.66,
  cluster: 1.4,
  voltage: 0.49,
  vocoder: 3.4,
  sampler: 1,
  dsynth: 0.94,
}

export function hasEngine(id: string | undefined): boolean {
  return !!id && id in ENGINES
}

/** build one engine voice (unison: `voices` stacked copies, detuned in cents, mixed into one node) */
export function buildEngine(b: VoiceBuilder, engine: string, n: EngineNote, voices = 1): AudioNode {
  const build = ENGINES[engine] ?? fm
  if (voices <= 1) return build(b, n)
  const sum = b.gain(1 / Math.sqrt(voices))
  for (let k = 0; k < voices; k++) {
    b.detune = (k - (voices - 1) / 2) * 11
    build(b, n).connect(sum)
  }
  b.detune = 0
  return sum
}

export type { Kit }
