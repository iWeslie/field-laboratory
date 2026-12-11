// the device's drum kits in the preview (parity B10): a loaded kit on a track plays its 24 keys — drum sampler parts
// of our recording (in → out, tuning, direction, play mode, channel mode, pan, fade, gain) or dbox two-oscillator
// hits (pitch, waveform, envelope, cross modulation mode; osc 2 + filter) — through the drum envelope's transient
// processor (attack · gain · release · timing [M p.38]). choke groups cut the sounding keys of the same group with a
// micro fade-out [FW 1.6.2]. a track without a kit plays the song's drum voices (drums.ts) as before.
import {
  type DboxKey,
  type DrumKitData,
  type SamplerKey,
  KEYS,
  chokedBy,
  dboxCutoff,
  dboxEnv,
  dboxFreq,
  dboxMode,
  dboxRatio,
  dboxWave,
  drumEnvelope,
  samplerPlayback,
} from '../device/drum/kits'
import { type Recording, renderRecording } from '../device/drum/render'
import { type Kit, velAmp } from './dsp'
import { Voice, VoiceBuilder } from './voice'

type Quad = readonly [number, number, number, number]

/** what a track plays when the device's drum slot is on it */
export interface DrumKitSpec {
  kit: DrumKitData
  /** the drum envelope page: attack · gain · release · timing */
  env: Quad
  /** the preset's volume (0.8 = unity) */
  volume: number
}

/** the drum key a note plays: its offset from the kit's first key (F3) */
export function keyOfPitch(pitch: number): number {
  return (((Math.round(pitch) - 53) % KEYS) + KEYS) % KEYS
}

const gated = new WeakSet<Voice>()

/** a voice that waits for its key's release (gate / loop play modes): the engine keeps it to release it */
export function isGated(v: Voice): boolean {
  return gated.has(v)
}

const dbGain = (db: number): number => Math.pow(10, db / 20)
const SAMPLER_TRIM = 0.62
const DBOX_TRIM = 0.42

interface Bufs {
  fwd: AudioBuffer
  rev: AudioBuffer
  duration: number
}

/** one per track channel: the kit voices + the choke groups */
export class KitPlayer {
  private bufs = new Map<string, Bufs>()
  private ctx: BaseAudioContext | null = null
  /** sounding voices per key */
  private sounding: Voice[][] = Array.from({ length: KEYS }, () => [])

  /** the recording of a sampler kit as buffers (forward + reversed), made once per context */
  buffers(ctx: BaseAudioContext, source: string): Bufs {
    if (this.ctx !== ctx) {
      this.ctx = ctx
      this.bufs.clear()
    }
    const hit = this.bufs.get(source)
    if (hit) return hit
    const rec: Recording = renderRecording(source)
    const n = rec.left.length
    const fwd = ctx.createBuffer(2, n, rec.sampleRate)
    const rev = ctx.createBuffer(2, n, rec.sampleRate)
    fwd.copyToChannel(rec.left as Float32Array<ArrayBuffer>, 0)
    fwd.copyToChannel(rec.right as Float32Array<ArrayBuffer>, 1)
    for (let c = 0; c < 2; c++) {
      const src = c ? rec.right : rec.left
      const d = rev.getChannelData(c)
      for (let i = 0; i < n; i++) d[i] = src[n - 1 - i]
    }
    const b = { fwd, rev, duration: n / rec.sampleRate }
    this.bufs.set(source, b)
    return b
  }

  play(
    kit: Kit,
    out: AudioNode,
    spec: DrumKitSpec,
    track: number,
    key: number,
    velocity: number,
    when: number,
    dur: number,
  ): Voice | null {
    const k = Math.max(0, Math.min(KEYS - 1, Math.round(key)))
    // choke: the other keys of this key's group stop with a micro fade-out
    for (const j of chokedBy(spec.kit, k)) {
      for (const v of this.sounding[j]) if (v.covers(when)) v.kill(when)
      this.sounding[j] = []
    }
    const v =
      spec.kit.engine === 'drum sampler'
        ? this.sampler(kit, out, spec, spec.kit.keys[k], track, velocity, when, dur, spec.kit.source)
        : this.dbox(kit, out, spec, spec.kit.keys[k], track, velocity, when)
    if (!v) return null
    const list = this.sounding[k].filter((x) => !x.done && x.end > kit.ctx.currentTime)
    // a gated key retriggers itself
    if (isGated(v)) for (const x of list) if (x !== v && x.covers(when)) x.kill(when)
    list.push(v)
    this.sounding[k] = list
    return v
  }

  /** the transient processor on the voice's output amp; returns when it has died away */
  private transient(amp: GainNode, spec: DrumKitSpec, velocity: number, when: number, trim: number): number {
    const e = drumEnvelope(spec.env)
    const peak = velAmp(velocity) * dbGain(e.gainDb) * Math.pow(Math.max(0, spec.volume) / 0.8, 1.5) * trim
    const g = amp.gain
    g.setValueAtTime(0, when)
    g.linearRampToValueAtTime(peak * (1 + e.boost), when + e.attack)
    if (e.boost > 0) g.setTargetAtTime(peak, when + e.attack, 0.012)
    const rel = Math.max(when + e.attack + 0.002, when + e.hold)
    g.setTargetAtTime(0, rel, e.release / 4)
    return rel + e.release * 1.6
  }

  private sampler(
    kit: Kit,
    out: AudioNode,
    spec: DrumKitSpec,
    key: SamplerKey,
    track: number,
    velocity: number,
    when: number,
    dur: number,
    source: string,
  ): Voice | null {
    const ctx = kit.ctx
    const bufs = this.buffers(ctx, source)
    const { offset, length, rate } = samplerPlayback(key, bufs.duration)
    const b = new VoiceBuilder(kit, when)
    const src = b.buffer(key.reverse ? bufs.rev : bufs.fwd, rate)
    b.offsets.set(src, offset)
    const partSec = length / rate
    const gatedKey = key.play !== 'end'
    if (key.play === 'loop') {
      src.loop = true
      src.loopStart = offset
      src.loopEnd = offset + length
    }
    // channel mode: stereo, or the left (A) / right (B) take on its own [M p.36]
    let head: AudioNode = src
    if (key.channel !== 'stereo') {
      const split = ctx.createChannelSplitter(2)
      b.nodes.push(split)
      src.connect(split)
      const mono = b.gain(1)
      split.connect(mono, key.channel === 'a' ? 0 : 1)
      head = mono
    }
    // the key's gain and fade (attack: a fade-in over part of the sound, release: a fade-out at its end)
    const level = b.gain(0)
    const lv = dbGain(key.gain)
    const fadeSec = Math.max(0, key.fade) * partSec
    const sounding = key.play === 'end' ? partSec : key.play === 'gate' ? Math.min(partSec, dur) : dur
    if (key.fadeMode === 'attack' && fadeSec > 0.002) {
      level.gain.setValueAtTime(0, when)
      level.gain.linearRampToValueAtTime(lv, when + fadeSec)
    } else {
      level.gain.setValueAtTime(lv, when)
      if (key.fadeMode === 'release' && fadeSec > 0.002 && key.play === 'end') {
        level.gain.setValueAtTime(lv, when + Math.max(0, sounding - fadeSec))
        level.gain.linearRampToValueAtTime(0, when + sounding)
      }
    }
    const pan = ctx.createStereoPanner()
    pan.pan.value = Math.max(-1, Math.min(1, key.pan))
    b.nodes.push(pan)
    head.connect(level).connect(pan)
    const amp = ctx.createGain()
    pan.connect(amp)
    const env = this.transient(amp, spec, velocity, when, SAMPLER_TRIM)
    // a gate / loop key stops at its release (the engine releases it), or where its note ends
    const relSec = key.fadeMode === 'release' ? Math.max(0.01, fadeSec) : 0.012
    let end = Math.min(env, when + sounding + 0.004)
    if (gatedKey) {
      amp.gain.setTargetAtTime(0, when + sounding, relSec / 4)
      end = Math.min(env, when + sounding + relSec * 1.4 + 0.02)
    }
    amp.connect(out)
    const v = new Voice(b, amp, Math.max(when + 0.005, end), track, false, relSec)
    if (gatedKey) gated.add(v)
    return v
  }

  private dbox(
    kit: Kit,
    out: AudioNode,
    spec: DrumKitSpec,
    key: DboxKey,
    track: number,
    velocity: number,
    when: number,
  ): Voice | null {
    const b = new VoiceBuilder(kit, when)
    const mode = dboxMode(key.mod)
    const f1 = dboxFreq(key.pitch)
    const f2 = f1 * dboxRatio(key.pitch2)
    const sum = b.gain(1)
    const lp = b.filter('lowpass', dboxCutoff(key.cutoff), 0.8)
    sum.connect(lp)

    /** one oscillator (or noise through a band-pass at its pitch) with its pitch drop and amp envelope */
    const osc = (
      f: number,
      waveV: number,
      envV: number,
      forceNoise = false,
    ): { raw: AudioNode; out: GainNode; freq: AudioParam | null; end: number } => {
      const e = dboxEnv(envV)
      const wave = forceNoise ? 'noise' : dboxWave(waveV)
      let raw: AudioNode
      let pitch: AudioParam
      let freq: AudioParam | null = null
      const top = Math.min(18000, f * Math.pow(2, e.drop))
      if (wave === 'noise') {
        const bp = b.filter('bandpass', f, 1.1)
        b.noise().connect(bp)
        raw = bp
        pitch = bp.frequency
      } else {
        const o = b.osc(wave, f)
        raw = o
        pitch = o.frequency
        freq = o.frequency
      }
      if (e.drop > 0.01) {
        pitch.setValueAtTime(top, when)
        pitch.setTargetAtTime(Math.min(18000, f), when, 0.006 + e.decay * 0.08)
      }
      const g = b.gain(0)
      g.gain.setValueAtTime(0, when)
      g.gain.linearRampToValueAtTime(wave === 'noise' ? 1.6 : 1, when + e.attack)
      g.gain.setTargetAtTime(0, when + e.attack, e.decay / 4)
      raw.connect(g)
      return { raw, out: g, freq, end: when + e.attack + e.decay * 1.6 }
    }

    const o1 = osc(f1, key.wave, key.env)
    const o2 = osc(f2, key.wave2, key.env2, mode === 5)
    const fm = (depth: number): void => {
      if (!o1.freq) return
      const d = b.gain(depth)
      o2.raw.connect(d).connect(o1.freq)
    }
    const ring = (into: AudioNode): void => {
      const r = b.gain(0)
      o1.out.connect(r)
      o2.out.connect(r.gain)
      r.connect(into)
    }
    switch (mode) {
      case 1: // ring
        ring(sum)
        break
      case 2: // fm
        fm(f1 * 1.5)
        o1.out.connect(sum)
        o2.out.connect(b.gain(0.25)).connect(sum)
        break
      case 3: // deep fm
        fm(f1 * 6)
        o1.out.connect(sum)
        break
      case 4: {
        // am
        const am = b.gain(0.5)
        o2.raw.connect(b.gain(0.5)).connect(am.gain)
        o1.out.connect(am).connect(sum)
        o2.out.connect(b.gain(0.3)).connect(sum)
        break
      }
      case 6: // ring + fm
        fm(f1 * 2)
        ring(sum)
        o1.out.connect(b.gain(0.4)).connect(sum)
        break
      case 7: {
        // metal: inharmonic squares under osc 1's envelope, with osc 2 on top
        const m = b.gain(0.22)
        for (const r of [1, 1.47, 1.71, 2.09, 2.53, 3.12]) b.osc('square', f1 * r).connect(m)
        const hp = b.filter('highpass', Math.min(12000, f1 * 0.9), 0.7)
        const g = b.gain(0)
        const e = dboxEnv(key.env)
        g.gain.setValueAtTime(0, when)
        g.gain.linearRampToValueAtTime(1, when + e.attack)
        g.gain.setTargetAtTime(0, when + e.attack, e.decay / 4)
        m.connect(hp).connect(g).connect(sum)
        o2.out.connect(b.gain(0.5)).connect(sum)
        break
      }
      default: // 0 mix, 5 noise (osc 2 is noise)
        o1.out.connect(sum)
        o2.out.connect(b.gain(mode === 5 ? 0.8 : 0.6)).connect(sum)
    }
    const amp = kit.ctx.createGain()
    lp.connect(amp)
    const env = this.transient(amp, spec, velocity, when, DBOX_TRIM)
    amp.connect(out)
    const end = Math.min(env, Math.max(o1.end, o2.end))
    return new Voice(b, amp, Math.max(when + 0.01, end), track, false, 0.02)
  }
}

/** the kit spec per track (the preview engine keeps one) */
export class DrumKitBank {
  private specs: (DrumKitSpec | null)[] = [null, null, null, null]
  readonly players = [new KitPlayer(), new KitPlayer(), new KitPlayer(), new KitPlayer()]

  set(track: number, spec: DrumKitSpec | null, ctx: BaseAudioContext | null): void {
    if (track < 0 || track > 3) return
    this.specs[track] = spec
    // the recording is made now, not on the first hit
    if (spec && ctx && spec.kit.engine === 'drum sampler') this.players[track].buffers(ctx, spec.kit.source)
  }

  get(track: number): DrumKitSpec | null {
    return this.specs[track] ?? null
  }

  clearAll(): void {
    this.specs = [null, null, null, null]
  }
}
