// the input as the device uses it (parity B11, manual p.54): the input screen's settings onto the input bus
// (audio/inputbus.ts), the microphone asked for only from a gesture that needs it (tap input with the mic / line
// source, sampling, a vocoder or element lfo once the input is on), the live monitor through the current track
// (tap input), and the level the screens / the element lfo read.
import { audio, fxHost, modPort } from '../../audio/engine'
import { type InputBus, inputBus, nextStation, setLiveInput } from '../../audio/inputbus'
import { useDevice } from '../state'
import { setExternalLevel } from '../lfo/sources'
import { fmBand } from './pure'
import { io, patchInput, useIo } from './store'

let monitorTrack: number | null = null
let engaged = false

/** the bus on the live context (null until the context exists) */
export function bus(): InputBus | null {
  return inputBus(audio.ctx)
}

/** the input screen's settings → the bus */
export function applyInput(): void {
  const b = bus()
  if (!b) return
  const s = io()
  b.apply({ source: s.input.source, mono: s.input.mono, mhz: s.input.mhz, gainDb: s.input.gainDb, safety: s.sys.input })
  // out-to-in reads the master after everything (resampling)
  const port = modPort()
  b.setResampleSource(port ? port.master.analyser : null)
  syncMonitor()
}

/** make sure the selected source can sound: the mic is asked for here (call inside the gesture). resolves true
 *  when the source is live */
export async function engage(): Promise<boolean> {
  try {
    await audio.ensure()
  } catch {
    return false
  }
  engaged = true
  applyInput()
  const b = bus()
  if (!b) return false
  if (io().input.source === 'line') return b.ensureMic()
  return io().input.source !== 'usb'
}

/** the input was engaged at least once (the vocoder / element lfo then listen to it) */
export function isEngaged(): boolean {
  return engaged
}

/** tap input: the input on / off through the current track [M p.54] */
export async function toggleInput(): Promise<void> {
  const on = !io().inputOn
  useIo.setState({ inputOn: on })
  if (on) await engage()
  syncMonitor()
}

/** the monitor follows the live sound's track; out-to-in is never monitored (it would feed back) */
export function syncMonitor(): void {
  const b = bus()
  const want = b && io().inputOn && io().input.source !== 'resample' ? useDevice.getState().focus : null
  if (want === monitorTrack) return
  try {
    if (monitorTrack !== null) fxHost.fxConnectExternal(null, monitorTrack as 0 | 1 | 2 | 3)
    if (want !== null && b) fxHost.fxConnectExternal(b.out, want as 0 | 1 | 2 | 3)
  } catch {
    /* not ready */
  }
  monitorTrack = want
}

export function level(): number {
  try {
    return bus()?.readLevel() ?? 0
  } catch {
    return 0
  }
}

/** tap ochre on the input screen with the radio: the next station [M p.54] */
export function scan(): void {
  const [lo, hi] = fmBand(io().sys.country)
  let next = nextStation(io().input.mhz)
  if (next < lo || next > hi) next = lo
  patchInput({ mhz: next })
  useIo.setState({ scanAt: typeof performance !== 'undefined' ? performance.now() : 0 })
  applyInput()
}

export function wireSource(): void {
  setLiveInput(() => (engaged ? bus() : null))
  // the element lfo's mic / sum source reads the selected input once it is engaged [M p.30]
  setExternalLevel(() => (engaged ? level() : null))
  useIo.subscribe((s, prev) => {
    if (s.input !== prev.input || s.sys.input !== prev.sys.input) applyInput()
  })
  useDevice.subscribe((s, prev) => {
    if (s.focus !== prev.focus) syncMonitor()
  })
}
