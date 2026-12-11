// the mixer / master / tempo pages heard (parity B8): the model's eq amount + toggles and master out reach the
// preview's master (audio/master.ts), the metronome clicks on the transport's beats (a transport sink, so a
// click lands on the same clock time as the notes of that step) and po sync splits the output into sync pulses
// (left) and the mix (right). the clicks join after the master's analyser: heard, not recorded on the tape.
import { audioClock, modPort, type ModPort } from '../../audio/engine'
import type { Master } from '../../audio/master'
import { transport } from '../../audio/transport'
import type { TransportSink } from '../../core/sink'
import * as M from '../model'
import { applySpeed } from '../tape/player'
import { clickAt, clickGain, pulseAt, splitsOutput } from './pure'

let applied: Master | null = null

const model = (): M.DeviceModel => M.useDeviceModel.getState()

/** the master's shape from the model (eq amount / toggles, out stage, po sync). cheap; idempotent */
export function applyMaster(port: ModPort | null = modPort()): void {
  if (!port) return
  const { mixer, tempo } = model()
  const t = port.ctx.currentTime
  port.master.setEqShape({ amount: mixer.eq.amount, on: mixer.eq.on, bands: mixer.eq.bands ?? [true, true, true] }, t)
  port.master.setOut(
    { left: mixer.out.left ?? 0.8, right: mixer.out.right ?? 0.8, drive: mixer.out.drive, release: mixer.out.release },
    t,
  )
  port.master.setPoSync(splitsOutput(tempo.sync), t)
  applied = port.master
}

/** a rebuilt context (new master) gets the shape again */
function ensureApplied(): ModPort | null {
  const port = modPort()
  if (port && port.master !== applied) applyMaster(port)
  return port
}

// ---------------------------------------------------------------- metronome + po sync pulses

/** perfMs → context time (the preview's own mapping; never in the past) */
function ctxTime(port: ModPort, perfMs: number): number {
  const exact = audioClock.toContext(perfMs)
  const t = exact ?? port.ctx.currentTime + (perfMs - performance.now()) / 1000
  return Number.isFinite(t) && t > port.ctx.currentTime ? t : port.ctx.currentTime
}

let noise: AudioBuffer | null = null

function noiseBuf(ctx: AudioContext): AudioBuffer {
  if (noise && noise.sampleRate === ctx.sampleRate) return noise
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate)
  const d = b.getChannelData(0)
  let s = 0x2468ace
  for (let i = 0; i < d.length; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    d[i] = (s / 0x3fffffff - 1) * Math.exp(-i / (ctx.sampleRate * 0.006))
  }
  noise = b
  return b
}

/** one metronome click (four sounds of our own: click · wood · beep · cow), accent on the bar */
export function playClick(port: ModPort, at: number, accent: boolean, sound: number, level: number): void {
  const ctx = port.ctx
  const out = ctx.createGain()
  out.gain.value = clickGain(level) * (accent ? 1 : 0.7)
  out.connect(port.master.click)
  const stopAt = at + 0.12
  const s = ((Math.round(sound) % 4) + 4) % 4
  if (s === 0) {
    const n = ctx.createBufferSource()
    n.buffer = noiseBuf(ctx)
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = accent ? 2600 : 1800
    n.connect(hp).connect(out)
    n.start(at)
    n.stop(stopAt)
    n.onended = () => out.disconnect()
    return
  }
  const env = ctx.createGain()
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(1, at + 0.002)
  env.gain.setTargetAtTime(0, at + 0.004, s === 1 ? 0.012 : s === 2 ? 0.03 : 0.05)
  env.connect(out)
  const freqs =
    s === 1 ? [accent ? 1250 : 950] : s === 2 ? [accent ? 1760 : 1320] : [accent ? 800 : 560, accent ? 1200 : 845]
  const oscs = freqs.map((f) => {
    const o = ctx.createOscillator()
    o.type = s === 1 ? 'triangle' : s === 2 ? 'sine' : 'square'
    o.frequency.value = f
    if (s === 3) {
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = f * 1.2
      bp.Q.value = 3
      o.connect(bp).connect(env)
    } else o.connect(env)
    o.start(at)
    o.stop(stopAt + 0.15)
    return o
  })
  oscs[0].onended = () => out.disconnect()
}

/** a po sync pulse: a short full-scale spike on the left output [M p.53] */
function playPulse(port: ModPort, at: number): void {
  const ctx = port.ctx
  const src = ctx.createConstantSource()
  src.offset.value = 0.9
  src.connect(port.master.poPulse)
  src.start(at)
  src.stop(at + 0.004)
  src.onended = () => src.disconnect()
}

/** the transport's step clock: clicks on beats while the metronome is on, pulses in po sync */
const sink: TransportSink = {
  id: 'device-metronome',
  step: (step, perfMs) => {
    const { tempo } = model()
    const click = tempo.metronome.on && tempo.metronome.level > 0.001 ? clickAt(step) : null
    const pulse = pulseAt(step, tempo.sync)
    if (!click && !pulse) return
    const port = ensureApplied()
    if (!port || port.ctx.state !== 'running') return
    const at = ctxTime(port, perfMs)
    if (click) playClick(port, at, click === 'bar', tempo.metronome.sound, tempo.metronome.level)
    if (pulse) playPulse(port, at)
  },
  start: () => {
    ensureApplied()
    // the tape plays at the device's tempo × tape speed (a song load reset the transport to the song's bpm)
    queueMicrotask(() => {
      try {
        const m = model()
        if (Math.abs(transport.tempo - m.tempo.bpm * m.tape.speed) > 0.01) applySpeed()
      } catch {
        /* not ready */
      }
    })
  },
}

let wired = false

/** once (wireDevice): the sink, and the master follows the model */
export function wireMixerAudio(): void {
  if (wired) return
  wired = true
  transport.addSink(sink)
  M.useDeviceModel.subscribe((s, prev) => {
    if (s.mixer.eq !== prev.mixer.eq || s.mixer.out !== prev.mixer.out || s.tempo.sync !== prev.tempo.sync)
      applyMaster()
  })
}

/** a click right now (an orange tap turning the metronome on, the sound picker) */
export function auditionClick(): void {
  const port = ensureApplied()
  if (!port || port.ctx.state !== 'running') return
  const m = model().tempo.metronome
  playClick(port, port.ctx.currentTime + 0.01, true, m.sound, Math.max(0.3, m.level))
}
