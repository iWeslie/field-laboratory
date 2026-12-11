// the amp engine on the device (parity B17, manual p.12): while the amp is the live synth sound, the input bus
// (io/source.ts: line / mic, fm radio, usb, out-to-in) plays through the amp chain (audio/amp.ts) into the live
// track's voice input — so it goes through the track's effect, fader and the master like any synth, and ● records
// it. the engine page's knobs (B volume · O compressor · G tone · R overdrive) set the chain.
//   input key (on the amp, synth mode)  the input screen: blue picks the source; input again confirms
//   T2 on the amp screen                the tuner: the input's pitch (audio/pitch.ts), drawn by screens/engines/amp.ts
// the mic is asked for only inside a gesture (the first one made while the amp is the live sound), never on load.
import { audio } from '../../audio/engine'
import { AmpChain } from '../../audio/amp'
import { detectPitch } from '../../audio/pitch'
import type { Gesture } from '../input'
import { onGesture } from '../input'
import * as M from '../model'
import { modeOfTrack } from '../presets/live'
import { useDevice } from '../state'
import * as Src from '../io/source'
import { io, setScreen } from '../io/store'
import { setTunerSource, type TunerReading } from '../screens/engines/amp'

type Press = Extract<Gesture, { kind: 'press' }>

let chain: AmpChain | null = null
let fedBy: AudioNode | null = null
let feeds: AudioNode | null = null
let analyser: AnalyserNode | null = null
let tapped: AudioNode | null = null
let buf: Float32Array<ArrayBuffer> | null = null

/** the track the amp plays on now: the live synth track when its preset's engine is the amp (else null) */
export function ampTrack(): M.TrackIndex | null {
  try {
    const t = useDevice.getState().focus as M.TrackIndex
    if (modeOfTrack(t) !== 'synth') return null
    return M.currentPreset('synth').engine === 'amp' ? t : null
  } catch {
    return null
  }
}

/** the voice input of preview track i (where synth voices go: tone → effect → fader → master) */
function trackInput(i: number): AudioNode | null {
  const e = audio as unknown as { tracks?: { input?: AudioNode }[] }
  return e.tracks?.[i]?.input ?? null
}

function unplug(from: AudioNode | null, to: AudioNode | null): void {
  if (!from || !to) return
  try {
    from.disconnect(to)
  } catch {
    /* not connected */
  }
}

function teardown(): void {
  unplug(fedBy, chain?.input ?? null)
  unplug(chain?.output ?? null, feeds)
  unplug(tapped, analyser)
  chain?.dispose()
  chain = null
  fedBy = feeds = tapped = null
  analyser = null
}

/** the amp follows the live sound, its knobs and the context */
export function syncAmp(): void {
  const ctx = audio.ctx
  if (!ctx || ctx.state === 'closed') return void (chain && teardown())
  if (chain && chain.ctx !== ctx) teardown()
  const t = ampTrack()
  const target = t !== null ? trackInput(t) : null
  if (!chain) {
    if (!target) return
    chain = new AmpChain(ctx)
    analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    buf = new Float32Array(analyser.fftSize)
  }
  const bus = target ? (Src.bus()?.out ?? null) : null
  if (fedBy !== bus) {
    unplug(fedBy, chain.input)
    unplug(tapped, analyser)
    bus?.connect(chain.input)
    // the tuner listens to the input itself, before the amp colours it
    if (bus && analyser) bus.connect(analyser)
    fedBy = tapped = bus
  }
  if (feeds !== target) {
    unplug(chain.output, feeds)
    if (target) chain.output.connect(target)
    feeds = target
  }
  chain.set(M.currentPreset('synth').params.engine, ctx.currentTime)
}

// ---------------------------------------------------------------- the tuner

let last: { at: number; r: TunerReading } = { at: -1e9, r: { hz: null, level: 0 } }

/** the input's pitch, at most every 40 ms (the screen asks every frame) */
export function tunerReading(now = typeof performance !== 'undefined' ? performance.now() : 0): TunerReading | null {
  if (!analyser || !buf || !fedBy) return null
  if (now - last.at < 40) return last.r
  analyser.getFloatTimeDomainData(buf)
  const p = detectPitch(buf, analyser.context.sampleRate, { minHz: 40, maxHz: 1500 })
  let ss = 0
  for (let i = 0; i < buf.length; i++) ss += buf[i] * buf[i]
  const rms = Math.sqrt(ss / buf.length)
  const level = Math.min(1, Math.max(0, (20 * Math.log10(Math.max(1e-5, rms)) + 60) / 60))
  last = { at: now, r: { hz: p && p.clarity > 0.6 ? p.hz : null, level } }
  return last.r
}

// ---------------------------------------------------------------- gestures

/** the input key on the amp (synth mode): the input screen to pick the source; input again confirms [M p.12] */
export function press(g: Press, mode: string): boolean {
  if (g.id !== 'mic' || g.shift || mode !== 'synth' || ampTrack() === null) return false
  if (io().screen === 'input') {
    setScreen(null)
    syncAmp()
    return true
  }
  setScreen('input')
  void Src.engage().then(syncAmp)
  return true
}

let wired = false

export function wireAmp(): void {
  if (wired) return
  wired = true
  setTunerSource(() => tunerReading())
  M.useDeviceModel.subscribe((s, prev) => {
    if (s.synth !== prev.synth) syncAmp()
  })
  useDevice.subscribe((s, prev) => {
    if (s.focus !== prev.focus) syncAmp()
  })
  // the first gesture while the amp is the live sound brings the input up (the mic is asked for here)
  onGesture(() => {
    if (ampTrack() === null) return
    if (!Src.isEngaged()) void Src.engage().then(syncAmp)
    else syncAmp()
  })
}

/** tests */
export function resetAmp(): void {
  teardown()
  last = { at: -1e9, r: { hz: null, level: 0 } }
}
