// output → mixdown (parity B11, manual p.55): two sides, a and b, of up to 6 minutes each, recorded from the master
// (after the master effect, eq and out stage — what you hear, so the master effect is printed only here [M p.23]).
// T4 / tap orange records (you can go anywhere on the device while it runs), T2 / tap ochre stops, T3 / tap gray
// turns the record over (side a / b), T1 / tap blue plays the side back. the browser's stand-in for taking the
// files off over usb: shift + T1 (or shift + tap blue) saves the side as a 16-bit wav.
import { audio, modPort } from '../../audio/engine'
import { capture, type Capture } from '../../audio/capture'
import { toInt16, wavFromInt16 } from '../../audio/wav'
import { SIDE_SECONDS } from './pure'

export type Side = 0 | 1

interface Take {
  left: Int16Array[]
  right: Int16Array[]
  frames: number
  sampleRate: number
}

interface State {
  side: Side
  sides: [Take | null, Take | null]
  rec: { cap: Capture; side: Side; take: Take } | null
  play: { src: AudioBufferSourceNode; at: number; side: Side } | null
  /** blue: 0 = mixdown, 1 = fm transmit */
  output: 0 | 1
}

const st: State = { side: 0, sides: [null, null], rec: null, play: null, output: 0 }

export function mixdownView(): {
  side: Side
  seconds: number
  recording: boolean
  playing: boolean
  has: boolean
  output: 0 | 1
  spin: boolean
} {
  const ctx = audio.ctx
  let seconds = 0
  if (st.rec) seconds = st.rec.cap.seconds()
  else if (st.play && ctx) seconds = Math.min(framesOf(st.side) / sr(st.side), ctx.currentTime - st.play.at)
  else seconds = framesOf(st.side) / sr(st.side)
  return {
    side: st.side,
    seconds,
    recording: !!st.rec,
    playing: !!st.play,
    has: !!st.sides[st.side],
    output: st.output,
    spin: !!st.rec || !!st.play,
  }
}

const framesOf = (s: Side): number => st.sides[s]?.frames ?? 0
const sr = (s: Side): number => st.sides[s]?.sampleRate || 48000

export function isRecording(): boolean {
  return !!st.rec
}

export function selectOutput(v: 0 | 1): void {
  st.output = v
}

/** T4: record the master onto the side (over what was there) */
export async function record(): Promise<void> {
  if (st.rec) return
  stopPlay()
  let ctx: AudioContext
  try {
    ctx = await audio.ensure()
  } catch {
    return
  }
  const port = modPort()
  if (!port) return
  const take: Take = { left: [], right: [], frames: 0, sampleRate: ctx.sampleRate }
  const side = st.side
  const cap = capture(
    ctx,
    port.master.analyser,
    (l, r) => {
      take.left.push(toInt16(l))
      take.right.push(toInt16(r))
      take.frames += l.length
    },
    SIDE_SECONDS,
    () => void stop(),
  )
  st.rec = { cap, side, take }
}

/** T2: stop recording / playing */
export async function stop(): Promise<void> {
  stopPlay()
  const r = st.rec
  if (!r) return
  st.rec = null
  await r.cap.stop()
  st.sides[r.side] = r.take.frames ? r.take : st.sides[r.side]
}

/** T3: the other side */
export function flip(): void {
  if (st.rec) return
  stopPlay()
  st.side = st.side === 0 ? 1 : 0
}

function stopPlay(): void {
  const p = st.play
  if (!p) return
  st.play = null
  try {
    p.src.stop()
    p.src.disconnect()
  } catch {
    /* ended */
  }
}

/** T1: hear the side (straight to the speakers, not through the master again) */
export function play(): void {
  if (st.rec) return
  stopPlay()
  const ctx = audio.ctx
  const t = st.sides[st.side]
  if (!ctx || !t || !t.frames) return
  const b = ctx.createBuffer(2, t.frames, t.sampleRate)
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c)
    let o = 0
    for (const chunk of c ? t.right : t.left) {
      for (let i = 0; i < chunk.length; i++) d[o + i] = chunk[i] / 32768
      o += chunk.length
    }
  }
  const src = ctx.createBufferSource()
  src.buffer = b
  src.connect(ctx.destination)
  const side = st.side
  src.onended = () => {
    if (st.play?.src === src) st.play = null
  }
  src.start()
  st.play = { src, at: ctx.currentTime, side }
}

/** B13: seconds on a side (0 = empty), cheap (the mtp page reads it every frame) */
export function sideSeconds(side: Side): number {
  return framesOf(side) / sr(side)
}

/** the side as a wav file (null when empty) */
export function sideWav(side: Side = st.side): Blob | null {
  const t = st.sides[side]
  if (!t || !t.frames) return null
  return wavFromInt16(t.left, t.right, t.sampleRate)
}

/** shift + T1: save the side (a download) */
export function save(): boolean {
  const blob = sideWav()
  if (!blob || typeof document === 'undefined') return false
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `op1-field-mixdown-side-${st.side === 0 ? 'a' : 'b'}.wav`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return true
}
