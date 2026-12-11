// recording onto the tape (parity B3): what the device's live sound plays — the preview track of the current synth /
// drum sound, after its effect, at the record level and pan (orange / shift + orange) — is captured sample by sample
// (an AudioWorklet) and placed on the selected tape track as a take of real audio, exactly where the transport was
// when each sample sounded. a loop wrap or a jump during the pass starts a new piece (the last pass over a stretch
// stays, like recording over tape).
import { transport } from '../../audio/transport'
import { tapePort } from '../../audio/engine'
import { addBuffer } from './buffers'
import { newId, type Take, type TrackIndex } from './takes'

const PROCESSOR = 'fl-tape-rec'
/** frames per message from the worklet (≈ 21 ms at 48 kHz) */
const BLOCK = 1024
/** a piece shorter than this is dropped */
const MIN_SEC = 0.04
/** 0.8 = unity, like the mixer's fader rest */
const UNITY = 0.8

const WORKLET = `
class TapeRec extends AudioWorkletProcessor {
  constructor() {
    super()
    this.on = true
    this.n = 0
    this.l = new Float32Array(${BLOCK})
    this.r = new Float32Array(${BLOCK})
    this.f0 = -1
    this.port.onmessage = (e) => { if (e.data === 'stop') { this.flush(); this.on = false } }
  }
  flush() {
    if (this.n > 0) this.port.postMessage({ f: this.f0, l: this.l.slice(0, this.n), r: this.r.slice(0, this.n) })
    this.n = 0
    this.f0 = -1
  }
  process(inputs) {
    if (!this.on) return false
    const ch = inputs[0] || []
    const l = ch[0]
    const r = ch[1] || ch[0]
    const len = l ? l.length : 128
    for (let i = 0; i < len; i++) {
      if (this.f0 < 0) this.f0 = currentFrame + i
      this.l[this.n] = l ? l[i] : 0
      this.r[this.n] = r ? r[i] : 0
      if (++this.n === ${BLOCK}) this.flush()
    }
    return true
  }
}
registerProcessor('${PROCESSOR}', TapeRec)
`

const loaded = new WeakMap<BaseAudioContext, Promise<boolean>>()

function loadWorklet(ctx: AudioContext): Promise<boolean> {
  let p = loaded.get(ctx)
  if (!p) {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))
    p = ctx.audioWorklet.addModule(url).then(
      () => true,
      (err) => {
        console.error('[tape] recorder worklet failed', err)
        return false
      },
    )
    loaded.set(ctx, p)
  }
  return p
}

interface Piece {
  start: number
  /** the step the next sample lands on */
  at: number
  l: Float32Array[]
  r: Float32Array[]
  frames: number
}

export interface Recording {
  readonly track: TrackIndex
  readonly source: TrackIndex
  /** where the piece being recorded began (the red block on the lane), NaN until the first sample */
  head(): number
  setLevel(level: number, pan: number): void
  /** stop capturing; the takes to place (none if nothing sounded on a running tape) */
  finish(): Promise<Take[]>
}

/** start capturing the live sound (`source` preview track) for tape track `track` */
export function startRecording(track: TrackIndex, source: TrackIndex, level: number, pan: number): Recording | null {
  const port = tapePort()
  if (!port) return null
  const ctx = port.ctx
  const from = port.post(source)
  if (!from) return null
  const gain = ctx.createGain()
  const panner = ctx.createStereoPanner()
  const sink = ctx.createGain()
  sink.gain.value = 0
  const set = (lv: number, pn: number): void => {
    const t = ctx.currentTime
    gain.gain.setTargetAtTime(Math.max(0, lv) / UNITY, t, 0.01)
    panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, pn)), t, 0.01)
  }
  gain.gain.value = Math.max(0, level) / UNITY
  panner.pan.value = Math.max(-1, Math.min(1, pan))
  from.connect(gain).connect(panner)
  const pieces: Piece[] = []
  let node: AudioWorkletNode | null = null
  let stopped = false
  let done: (() => void) | null = null
  const drained = new Promise<void>((res) => (done = res))

  const onBlock = (f: number, l: Float32Array, r: Float32Array): void => {
    const rate = ctx.sampleRate
    const step = transport.positionAt(f / rate)
    if (!Number.isFinite(step) || step < 0) return
    const stepSec = 60 / (transport.tempo * 4)
    const sec = l.length / rate
    let p = pieces[pieces.length - 1]
    // a loop wrap / a jump: a new piece from here
    if (!p || step < p.at - 0.5 || step > p.at + 2) {
      p = { start: step, at: step, l: [], r: [], frames: 0 }
      pieces.push(p)
    }
    p.l.push(l)
    p.r.push(r)
    p.frames += l.length
    p.at = step + sec / stepSec
  }

  void loadWorklet(ctx).then((ok) => {
    if (!ok || stopped) {
      done?.()
      return
    }
    node = new AudioWorkletNode(ctx, PROCESSOR, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      channelCount: 2,
      channelCountMode: 'explicit',
    })
    node.port.onmessage = (e: MessageEvent<{ f: number; l: Float32Array; r: Float32Array } | 'end'>) => {
      const d = e.data
      if (d === 'end') return
      onBlock(d.f, d.l, d.r)
    }
    panner.connect(node)
    // a node nobody listens to may not be pulled: keep it on the graph, silently
    node.connect(sink).connect(ctx.destination)
  })

  return {
    track,
    source,
    head: () => pieces[pieces.length - 1]?.start ?? NaN,
    setLevel: set,
    async finish(): Promise<Take[]> {
      if (stopped) return []
      stopped = true
      if (node) {
        node.port.postMessage('stop')
        // the last block arrives after the stop message
        await new Promise((res) => setTimeout(res, 60))
      } else {
        // the worklet was still loading
        await Promise.race([drained, new Promise((res) => setTimeout(res, 200))])
      }
      try {
        from.disconnect(gain)
      } catch {
        /* already gone */
      }
      gain.disconnect()
      panner.disconnect()
      node?.disconnect()
      sink.disconnect()
      return pieces.flatMap((p) => toTakes(p, ctx.sampleRate))
    },
  }
}

function concat(parts: Float32Array[], frames: number): Float32Array {
  const out = new Float32Array(frames)
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

function toTakes(p: Piece, sampleRate: number): Take[] {
  const len = p.at - p.start
  if (p.frames / sampleRate < MIN_SEC || len <= 0) return []
  const buf = addBuffer({
    sampleRate,
    stepSec: p.frames / sampleRate / len,
    data: [concat(p.l, p.frames), concat(p.r, p.frames)],
  })
  return [{ id: newId(), start: p.start, len, layers: [{ kind: 'audio', buf: buf.id, from: 0, gain: 1 }] }]
}
