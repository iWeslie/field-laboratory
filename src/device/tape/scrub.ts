// parity B16: the lifted tape head [FW 1.2.5 "lift tape head with blue encoder in tape screen"]. a tap on blue in the
// tape screen lifts the head off the transport (inferred: the manual is silent): the tape stops being driven and
// blue moves it by hand, heard as a scrub — the recorded takes under the head play as short overlapping grains at the
// hand's speed (backwards: reversed), the tape's notes sound as the head crosses them, pitched by how fast the hand
// moves (the preview's tape detune, which only bends the tape's own notes). tap blue again (or ▶ / ■ / ●) and the
// head goes back down where it was left; a tape that was playing plays on from there.
import { audio, tapePort } from '../../audio/engine'
import type { ScheduledNote } from '../../core/sink'
import { transport } from '../../audio/transport'
import { useDeviceModel } from '../model'
import { audioBufferFor, getBuffer } from './buffers'
import * as P from './player'
import { currentRun, setRun } from './runtime'
import { useTape } from './store'
import { takeAt } from './takes'
import { GRAIN_SEC, grainOf, handHead, handVelocity, scrubNotes, scrubRatio } from './extras'

const TICK_MS = 25
/** a note the scrub crosses sounds this long at most (s) */
const NOTE_MAX_SEC = 0.22

interface Lifted {
  wasPlaying: boolean
  last: number
  lastAt: number
  v: number
  timer: ReturnType<typeof setInterval> | null
}

let lifted: Lifted | null = null

function playing(): boolean {
  try {
    return transport.playing
  } catch {
    return false
  }
}

/** is the head lifted (the screen draws it up, blue moves the tape by hand) */
export function headLifted(): boolean {
  return !!lifted
}

/** steps per second at the tape's tempo (bpm × speed) */
function playRate(): number {
  let bpm = 0
  try {
    bpm = transport.tempo
  } catch {
    bpm = 0
  }
  if (!(bpm > 0)) bpm = (useDeviceModel.getState().tempo.bpm || 120) * (useDeviceModel.getState().tape.speed || 1)
  return (bpm * 4) / 60
}

/** tap blue: lift the head where it is (a playing tape stops being driven) */
export function liftHead(): void {
  if (lifted) return
  const h = P.head()
  if (P.running()) P.stopRun()
  const wasPlaying = playing()
  if (wasPlaying) {
    try {
      transport.stop()
    } catch {
      /* not ready */
    }
  }
  setRun({ mode: 'scrub', head: h, speed: 0 })
  lifted = { wasPlaying, last: h, lastAt: performance.now(), v: 0, timer: null }
  void audio.ensure().catch(() => undefined)
  const s = transport.song ?? P.ensureTapeSong()
  if (s) audio.prepareAudition(s)
  lifted.timer = setInterval(tick, TICK_MS)
}

/** the head back down; returns whether the tape was playing when it was lifted (the caller plays on) */
export function lowerHead(): boolean {
  const l = lifted
  if (!l) return false
  if (l.timer) clearInterval(l.timer)
  lifted = null
  const h = currentRun()?.head ?? l.last
  setRun(null)
  // the tape's own pitch back to its speed
  P.applySpeed()
  try {
    if (transport.song) transport.seek(h)
  } catch {
    /* not ready */
  }
  return l.wasPlaying
}

/** blue turned while lifted: the tape moves by hand */
export function scrubBy(steps: number): void {
  const run = currentRun()
  if (!lifted || !run || run.mode !== 'scrub') return
  run.head = handHead(run.head, steps, P.tapeLength())
}

function tick(): void {
  const l = lifted
  const run = currentRun()
  if (!l || !run) return
  const now = performance.now()
  const dt = Math.min(0.1, (now - l.lastAt) / 1000)
  l.lastAt = now
  const from = l.last
  const to = run.head
  l.last = to
  l.v = handVelocity(l.v, to - from, dt)
  const rate = playRate()
  const ratio = scrubRatio(l.v, rate)
  run.speed = ratio
  // the screen's transport follows the head (timecode, lanes)
  try {
    if (transport.song && !playing()) transport.seek(to)
  } catch {
    /* not ready */
  }
  if (Math.abs(to - from) < 1e-6 && l.v === 0) return
  const ctx = audio.ctx
  if (!ctx || ctx.state !== 'running') return
  // the tape's notes, pitched by the hand's speed
  audio.setTapeSpeed(Math.max(0.25, Math.min(3, Math.abs(ratio) || 0.25)), 30)
  const song = transport.song
  if (song) {
    const muted = useDeviceModel.getState().mixer.muted
    song.tracks.forEach((track, tr) => {
      if (!track || track.muted || muted[tr]) return
      for (const n of scrubNotes(track.notes, from, to)) {
        const durationMs =
          Math.min(NOTE_MAX_SEC, Math.max(0.03, (n.length || 0.25) / Math.max(1, Math.abs(l.v)))) * 1000
        const note: ScheduledNote = {
          track: tr as 0 | 1 | 2 | 3,
          kind: track.kind,
          pitch: n.pitch,
          velocity: n.velocity || 100,
          drum: n.drum,
          durationMs,
        }
        try {
          audio.sink.note?.(note, now)
        } catch {
          /* the preview isn't ready */
        }
      }
    })
  }
  // recorded takes: one grain per layer under the head
  const port = tapePort()
  if (!port) return
  const lanes = useTape.getState().lanes
  const t0 = ctx.currentTime + 0.005
  for (let tr = 0; tr < 4; tr++) {
    const i = takeAt(lanes[tr], to)
    if (i < 0) continue
    const take = lanes[tr][i]
    for (const layer of take.layers) {
      if (layer.kind !== 'audio') continue
      const b = getBuffer(layer.buf)
      const dest = port.tapeIn(tr)
      if (!b || !dest) continue
      const ab = audioBufferFor(ctx, layer.buf, l.v < 0)
      if (!ab) continue
      const g = grainOf(take, layer.from, to, b.stepSec, ab.duration, l.v)
      if (!g) continue
      const src = ctx.createBufferSource()
      src.buffer = ab
      src.playbackRate.value = g.rate
      const gain = ctx.createGain()
      const peak = layer.gain * 0.6
      gain.gain.setValueAtTime(0, t0)
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.012)
      gain.gain.setValueAtTime(peak, t0 + GRAIN_SEC - 0.015)
      gain.gain.linearRampToValueAtTime(0, t0 + GRAIN_SEC)
      src.connect(gain).connect(dest)
      src.start(t0, Math.max(0, Math.min(ab.duration - 0.001, g.offset)))
      src.stop(t0 + GRAIN_SEC + 0.005)
      src.onended = () => {
        try {
          gain.disconnect()
        } catch {
          /* gone */
        }
      }
    }
  }
}
