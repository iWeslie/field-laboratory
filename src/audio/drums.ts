// fully synthesized drum kit for the preview. engines tint the character:
// 'drum sampler' = neutral/acoustic-ish, 'dbox' = punchier + tighter, 'dsynth' = synthetic (metallic hats, tonal snares).
// green (ochre) tunes the kit ±3 semitones, orange scales decays.
import type { DrumEngineId, DrumVoice, EncoderValues } from '../core/types'
import { type Kit, clamp01, hold, velAmp } from './dsp'
import { Voice, VoiceBuilder } from './voice'

interface Character {
  punch: number
  decay: number
  synth: boolean
}

const CHARACTER: Record<DrumEngineId, Character> = {
  'drum sampler': { punch: 1, decay: 1, synth: false },
  dbox: { punch: 1.45, decay: 0.8, synth: false },
  dsynth: { punch: 1.1, decay: 1.1, synth: true },
}

/** relative levels so the kit is balanced */
const LEVEL: Record<DrumVoice, number> = {
  kick: 1,
  kick2: 0.95,
  snare: 0.75,
  snare2: 0.7,
  rim: 0.55,
  clap: 0.7,
  hatClosed: 0.38,
  hatOpen: 0.34,
  tomLow: 0.7,
  tomHigh: 0.65,
  shaker: 0.3,
  ride: 0.28,
  crash: 0.4,
  perc: 0.45,
  fx: 0.35,
}

/** fallback for drum notes without a voice: the field kit order from F3 (see midi/op1map DRUM_NOTES) */
const KIT_ORDER: DrumVoice[] = [
  'kick',
  'kick2',
  'snare',
  'snare2',
  'rim',
  'clap',
  'hatClosed',
  'hatOpen',
  'tomLow',
  'tomHigh',
  'shaker',
  'ride',
  'crash',
  'perc',
  'fx',
]

export function drumForPitch(pitch: number): DrumVoice {
  const i = Math.round(pitch) - 53
  if (i >= 0 && i < KIT_ORDER.length) return KIT_ORDER[i]
  return KIT_ORDER[((Math.round(pitch) % KIT_ORDER.length) + KIT_ORDER.length) % KIT_ORDER.length]
}

interface Hit {
  b: VoiceBuilder
  out: GainNode
  t: number
  vel: number
  ch: Character
  tune: number
  /** decay multiplier */
  ds: number
  dur: number
}

/** one-shot decay on a gain param; returns when it is silent */
function decay(g: AudioParam, t: number, peak: number, len: number, attack = 0.0006): number {
  g.setValueAtTime(0, t)
  g.linearRampToValueAtTime(peak, t + attack)
  g.setTargetAtTime(0, t + attack, Math.max(0.002, len / 4))
  return t + attack + len * 1.5
}

/** a gain stage that decays, fed by `src`, into the hit output */
function stage(h: Hit, src: AudioNode, peak: number, len: number, attack?: number): number {
  const g = h.b.gain(0)
  src.connect(g).connect(h.out)
  return decay(g.gain, h.t, peak, len, attack)
}

function pitchDrop(o: OscillatorNode, from: number, to: number, t: number, time: number): void {
  o.frequency.setValueAtTime(from, t)
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + time)
}

function kick(h: Hit, deep: boolean): number {
  const { b, t, ch, tune } = h
  const o = b.osc('sine', 50)
  if (deep) pitchDrop(o, 115 * tune, 42 * tune, t, 0.05)
  else pitchDrop(o, 155 * tune * ch.punch, 47 * tune, t, 0.075 / ch.punch)
  const e = stage(h, o, 1, (deep ? 1.1 : 0.42) * h.ds)
  // click transient
  const click = b.filter('highpass', 1800, 0.7)
  b.noise().connect(click)
  stage(h, click, 0.35 * ch.punch, 0.008)
  return e
}

function snare(h: Hit, tight: boolean): number {
  const { b, t, ch, tune } = h
  const body = b.osc(ch.synth ? 'square' : 'triangle', (tight ? 225 : 185) * tune)
  pitchDrop(body, (tight ? 260 : 220) * tune, (tight ? 225 : 180) * tune, t, 0.03)
  stage(h, body, ch.synth ? 0.35 : 0.6, (tight ? 0.07 : 0.11) * h.ds)
  const ring = b.osc('sine', 330 * tune)
  stage(h, ring, 0.3, 0.06 * h.ds)
  const f = tight ? b.filter('bandpass', 3200, 0.8) : b.filter('highpass', 1300, 0.7)
  b.noise().connect(f)
  return stage(h, f, ch.synth ? 0.55 : 0.8, (tight ? 0.13 : 0.2) * h.ds)
}

function rim(h: Hit): number {
  const { b, tune } = h
  const bp = b.filter('bandpass', 1800 * tune, 2)
  b.osc('triangle', 1750 * tune).connect(bp)
  b.osc('square', 520 * tune).connect(bp)
  return stage(h, bp, 1.2, 0.03 * h.ds)
}

function clap(h: Hit): number {
  const { b, t } = h
  const bp = b.filter('bandpass', 1150 * h.tune, 1.2)
  b.noise().connect(bp)
  const g = b.gain(0)
  bp.connect(g).connect(h.out)
  // three quick bursts, then the tail
  for (let i = 0; i < 3; i++) {
    const at = t + i * 0.011
    g.gain.setValueAtTime(1, at)
    g.gain.setTargetAtTime(0.05, at + 0.0005, 0.003)
  }
  const tail = t + 0.033
  g.gain.setValueAtTime(0.9, tail)
  g.gain.setTargetAtTime(0, tail, 0.045 * h.ds)
  return tail + 0.3 * h.ds
}

/** 808-ish metal: six detuned squares */
const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800]

function hat(h: Hit, open: boolean): { end: number; gain: GainNode } {
  const { b, ch, tune } = h
  const hp = b.filter('highpass', 7000 * tune, 0.8)
  if (ch.synth) {
    const m = b.gain(0.3)
    for (const f of METAL) b.osc('square', f * tune * 1.4).connect(m)
    m.connect(hp)
  } else {
    b.noise().connect(hp)
  }
  const g = b.gain(0)
  hp.connect(g).connect(h.out)
  const end = decay(g.gain, h.t, ch.synth ? 0.9 : 1, ((open ? 0.34 : 0.045) * h.ds) / (open ? 1 : ch.punch))
  return { end, gain: g }
}

function tom(h: Hit, high: boolean): number {
  const { b, t, ch, tune } = h
  const f = (high ? 150 : 95) * tune
  const o = b.osc(ch.synth ? 'triangle' : 'sine', f)
  pitchDrop(o, f * 1.6, f, t, 0.08)
  return stage(h, o, 1, (high ? 0.24 : 0.34) * h.ds)
}

function shaker(h: Hit): number {
  const bp = h.b.filter('bandpass', 6500 * h.tune, 1.5)
  h.b.noise().connect(bp)
  return stage(h, bp, 1.4, 0.06 * h.ds, 0.012)
}

function ride(h: Hit): number {
  const { b, tune } = h
  const car = b.osc('square', 1047 * tune)
  const mod = b.osc('square', 1047 * tune * 1.48)
  const depth = b.gain(1600 * tune)
  mod.connect(depth).connect(car.frequency)
  const hp = b.filter('highpass', 3500, 0.7)
  car.connect(hp)
  return stage(h, hp, 0.5, 1.2 * h.ds, 0.001)
}

function crash(h: Hit): number {
  const hp = h.b.filter('highpass', 2500 * h.tune, 0.6)
  h.b.noise().connect(hp)
  return stage(h, hp, 0.9, 1.6 * h.ds, 0.002)
}

function perc(h: Hit): number {
  const { b, tune } = h
  const bp = b.filter('bandpass', 800 * tune, 2.5)
  b.osc('square', 540 * tune).connect(bp)
  b.osc('square', 800 * tune).connect(bp)
  return stage(h, bp, 1.1, 0.2 * h.ds)
}

/** noise riser: band-pass sweeping up over the note */
function fxSweep(h: Hit): number {
  const { b, t } = h
  const len = Math.max(0.35, Math.min(8, h.dur))
  const bp = b.filter('bandpass', 400, 5)
  bp.frequency.setValueAtTime(400, t)
  bp.frequency.exponentialRampToValueAtTime(8000, t + len)
  b.noise().connect(bp)
  const g = b.gain(0)
  bp.connect(g).connect(h.out)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(1.6, t + len * 0.92)
  g.gain.setTargetAtTime(0, t + len * 0.92, 0.03)
  return t + len + 0.2
}

export interface DrumRequest {
  track: number
  engine: string | undefined
  voice: DrumVoice
  velocity: number
  when: number
  /** seconds (only the fx sweep uses it) */
  dur: number
  enc: EncoderValues
}

/** drum one-shots + the open-hat choke group, one instance per engine */
export class DrumKit {
  private openHat = new Map<number, { gain: GainNode; start: number; end: number }>()

  play(kit: Kit, out: AudioNode, r: DrumRequest): Voice {
    const engine = (r.engine && r.engine in CHARACTER ? r.engine : 'drum sampler') as DrumEngineId
    const ch = CHARACTER[engine]
    const b = new VoiceBuilder(kit, r.when)
    const amp = kit.ctx.createGain()
    // kit trim, staged against the synth envelope peaks (synths.ts KIND_ENV)
    amp.gain.value = velAmp(r.velocity) * LEVEL[r.voice] * 0.6
    const h: Hit = {
      b,
      out: amp,
      t: r.when,
      vel: clamp01(r.velocity / 127),
      ch,
      tune: Math.pow(2, (clamp01(r.enc.green) - 0.5) * 0.6),
      ds: ch.decay * Math.pow(2, (clamp01(r.enc.orange) - 0.5) * 1.5),
      dur: r.dur,
    }
    let end: number
    switch (r.voice) {
      case 'kick':
        end = kick(h, false)
        break
      case 'kick2':
        end = kick(h, true)
        break
      case 'snare':
        end = snare(h, false)
        break
      case 'snare2':
        end = snare(h, true)
        break
      case 'rim':
        end = rim(h)
        break
      case 'clap':
        end = clap(h)
        break
      case 'hatClosed': {
        this.choke(r.track, r.when)
        end = hat(h, false).end
        break
      }
      case 'hatOpen': {
        this.choke(r.track, r.when)
        const o = hat(h, true)
        this.openHat.set(r.track, { gain: o.gain, start: r.when, end: o.end })
        end = o.end
        break
      }
      case 'tomLow':
        end = tom(h, false)
        break
      case 'tomHigh':
        end = tom(h, true)
        break
      case 'shaker':
        end = shaker(h)
        break
      case 'ride':
        end = ride(h)
        break
      case 'crash':
        end = crash(h)
        break
      case 'perc':
        end = perc(h)
        break
      default:
        end = fxSweep(h)
    }
    amp.connect(out)
    return new Voice(b, amp, end, r.track, false)
  }

  /** a new hat cuts the ringing open hat (classic choke group) */
  private choke(track: number, t: number): void {
    const o = this.openHat.get(track)
    if (!o || o.start >= t) return
    this.openHat.delete(track)
    if (o.end <= t) return
    try {
      hold(o.gain.gain, t)
      o.gain.gain.setTargetAtTime(0, t, 0.006)
    } catch {
      /* voice already cleaned up */
    }
  }
}
