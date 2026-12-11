// midi sync on the virtual device (parity B14) [M p.52, FW 1.3.2, 1.4.2, 1.6.9, 1.7.0]:
//   clock in      24 ppqn, its tempo followed (clock.ts smooths the jitter). in midi sync the song bpm becomes the
//                 clock's — the bpm "for all sequencers, tempo-synced lfos and the tape" — so the tape's speed
//                 follows the external clock, and a beat-by-beat phase trim keeps the tape on the clock's beats.
//   start         midi sync: the tape plays from the spp origin (tape start / loop in); an armed recording starts
//                 in any mode [FW 1.4.2]
//   continue      midi sync: the tape plays on from the clock's position
//   stop          midi sync: the tape stops
//   song position midi sync, stopped: the head moves there (from the spp origin)
//   sequencers    while the tape is stopped they run on the clock's grid (seq/runtime.ts's external clock)
//   link          the tempo page's link: orange while midi sync receives a clock, ochre while a clock goes out
//   out           com → sys → midi's OUT filters (clock / notes / other) and spp origin act on every message the
//                 app sends (midi.ts's out gate)
// com → sys → midi → CLOCK filters all of it on the way in (transport is grouped with clock since [FW 1.6.9]).
import { bus } from '../../core/bus'
import { audioClock } from '../../audio/engine'
import { transport } from '../../audio/transport'
import { setOutGate } from '../../midi/midi'
import { input } from '../input'
import * as M from '../model'
import { setSongBpm } from '../mixer'
import { setTempoLinkSource, type LinkTraffic } from '../screens/tempo'
import { setExternalClock } from '../seq/runtime'
import { seekTo } from '../tape/player'
import { ClockFollower, PPQN, PULSES_PER_STEP, filterOut, followBpm, phaseTrim, sppSteps, sppToTape } from './clock'
import { passes } from './pure'
import { io } from './store'

export interface SyncHost {
  play(): void
  stop(): void
}

let host: SyncHost = { play: () => {}, stop: () => {} }

const clock = new ClockFollower()
const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0)
/** the last clock pulse that went out (ms), for the link */
let clockOutAt = -Infinity
/** the last phase jump (ms): one per beat at most */
let jumpedAt = -Infinity
/** what the sync did, for tests and the monitor */
const stats = { starts: 0, stops: 0, continues: 0, positions: 0, trims: 0, jumps: 0, follows: 0 }

const midiSync = (): boolean => M.useDeviceModel.getState().tempo.sync === 'midi'

function loopIn(): number | null {
  const l = M.useDeviceModel.getState().tape.loop
  return l.in !== null && Number.isFinite(l.in) ? l.in : null
}

/** the clock's step → the tape's (spp origin), wrapped into the tape loop while it loops */
function onTape(ext: number): number {
  const s = sppToTape(ext, io().sys.spp, loopIn())
  const l = M.useDeviceModel.getState().tape.loop
  if (l.on && l.in !== null && l.out !== null && l.out > l.in && s >= l.out) return l.in + ((s - l.in) % (l.out - l.in))
  return s
}

function tap(id: 'play' | 'stop'): void {
  input.button(id, true, 'midi', 'midi-sync')
  input.button(id, false, 'midi', 'midi-sync')
}

function seek(step: number): void {
  try {
    seekTo(step)
  } catch {
    /* no tape yet */
  }
}

// ---------------------------------------------------------------- transport messages

function onStart(): void {
  stats.starts++
  const armed = M.useDeviceModel.getState().tape.armed
  if (!midiSync()) {
    // an armed tape starts recording on midi start, whatever the sync mode [FW 1.4.2]
    if (armed) tap('play')
    return
  }
  // start resets to the spp origin
  seek(onTape(0))
  if (armed) tap('play')
  else host.play()
}

function onContinue(): void {
  stats.continues++
  if (!midiSync()) return
  if (!transport.playing) seek(onTape(clock.origin))
  host.play()
}

function onStop(): void {
  stats.stops++
  if (midiSync()) host.stop()
}

function onPosition(): void {
  stats.positions++
  if (midiSync() && !transport.playing) seek(onTape(clock.origin))
}

// ---------------------------------------------------------------- the clock's tempo and phase

/** the song bpm follows the clock (each step), the tape's phase is trimmed onto it (each beat) */
function onPulse(t: number): void {
  if (!midiSync()) return
  if (clock.total % PULSES_PER_STEP === 0) {
    const b = followBpm(M.useDeviceModel.getState().tempo.bpm, clock.bpm)
    if (b !== null) {
      stats.follows++
      setSongBpm(b, false)
    }
  }
  if (clock.running && clock.count % PPQN === 1) trim(t)
}

function trim(t: number): void {
  let playing = false
  try {
    playing = transport.playing && !!transport.song
  } catch {
    playing = false
  }
  if (!playing) return
  const m = M.useDeviceModel.getState()
  // a tape running at another speed on purpose is not pulled onto the clock
  if (Math.abs(m.tape.speed - 1) > 1e-3) return
  let tapeAt = Number.NaN
  let perf = t
  try {
    const tc = audioClock.now()
    tapeAt = transport.positionAt(tc)
    perf = audioClock.toPerf(tc)
  } catch {
    return
  }
  if (!Number.isFinite(tapeAt)) return
  const extAt = onTape(clock.position(perf))
  const k = phaseTrim(extAt - tapeAt)
  if (k === null) {
    if (perf - jumpedAt < 60000 / m.tempo.bpm) return
    jumpedAt = perf
    stats.jumps++
    // the jump restarts every sink a moment ahead: land where the clock will be then
    seek(extAt + 30 / (15000 / m.tempo.bpm))
    return
  }
  stats.trims++
  try {
    transport.setBpm(m.tempo.bpm * k)
  } catch {
    /* not ready */
  }
}

// ---------------------------------------------------------------- receiving

function onRaw(e: { data: number[]; t: number }): void {
  const d = e?.data
  if (!Array.isArray(d) || !d.length) return
  const st = d[0]
  if (st !== 0xf8 && st !== 0xfa && st !== 0xfb && st !== 0xfc && st !== 0xf2) return
  if (!passes(io().sys.clock, 'in')) return
  const t = Number.isFinite(e.t) ? e.t : now()
  switch (st) {
    case 0xf8:
      clock.pulse(t)
      onPulse(t)
      return
    case 0xfa:
      clock.start()
      onStart()
      return
    case 0xfb:
      clock.resume()
      onContinue()
      return
    case 0xfc:
      clock.stop(t)
      onStop()
      return
    case 0xf2:
      if (d.length >= 3) {
        clock.songPosition(sppSteps(d[1], d[2]))
        onPosition()
      }
      return
    default:
      return
  }
}

/** the link's live traffic */
export function linkTraffic(t = now()): LinkTraffic {
  if (midiSync() && clock.active(t)) return 'received'
  if (t - clockOutAt < 400) return 'sent'
  return null
}

// ---------------------------------------------------------------- wiring

let wired = false

export function wireSync(h: SyncHost): void {
  host = h
  if (wired) return
  wired = true
  bus.on('midi:raw', onRaw)
  setTempoLinkSource(() => linkTraffic())
  setExternalClock(() => {
    const t = now()
    if (!midiSync() || !clock.running || !clock.active(t)) return null
    return { pos: clock.position(t), perfNow: t, stepMs: clock.pulseMs() * PULSES_PER_STEP }
  })
  setOutGate((data) => {
    const sys = io().sys
    const out = filterOut(data, sys, loopIn())
    if (out && out[0] === 0xf8) clockOutAt = now()
    return out
  })
}

/** tests: feed a message as if it came in at `t` */
export function receiveRaw(data: number[], t = now()): void {
  onRaw({ data, t })
}

/** tests / harness */
export function syncState(): {
  bpm: number | null
  running: boolean
  position: number
  total: number
  link: LinkTraffic
} & typeof stats {
  const t = now()
  return {
    bpm: clock.bpm,
    running: clock.running,
    position: clock.position(t),
    total: clock.total,
    link: linkTraffic(t),
    ...stats,
  }
}

/** tests */
export function resetSync(): void {
  clock.reset()
  clockOutAt = -Infinity
  jumpedAt = -Infinity
  for (const k of Object.keys(stats) as (keyof typeof stats)[]) stats[k] = 0
}
