// capturing a node sample by sample (parity B11: sampling, mixdown): an AudioWorklet hands stereo blocks to the main
// thread. the tape recorder (device/tape/recorder.ts) has its own copy that places blocks on the tape; this one just
// streams them to a callback.

const PROCESSOR = 'fl-capture'
const BLOCK = 2048

const WORKLET = `
class Capture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.on = true
    this.n = 0
    this.l = new Float32Array(${BLOCK})
    this.r = new Float32Array(${BLOCK})
    this.port.onmessage = (e) => { if (e.data === 'stop') { this.flush(); this.on = false; this.port.postMessage('end') } }
  }
  flush() {
    if (this.n > 0) this.port.postMessage({ l: this.l.slice(0, this.n), r: this.r.slice(0, this.n) })
    this.n = 0
  }
  process(inputs) {
    if (!this.on) return false
    const ch = inputs[0] || []
    const l = ch[0]
    const r = ch[1] || ch[0]
    const len = l ? l.length : 128
    for (let i = 0; i < len; i++) {
      this.l[this.n] = l ? l[i] : 0
      this.r[this.n] = r ? r[i] : 0
      if (++this.n === ${BLOCK}) this.flush()
    }
    return true
  }
}
registerProcessor('${PROCESSOR}', Capture)
`

const loaded = new WeakMap<BaseAudioContext, Promise<boolean>>()

function load(ctx: AudioContext): Promise<boolean> {
  let p = loaded.get(ctx)
  if (!p) {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))
    p = ctx.audioWorklet.addModule(url).then(
      () => true,
      (err) => {
        console.error('[capture] worklet failed', err)
        return false
      },
    )
    loaded.set(ctx, p)
  }
  return p
}

export interface Capture {
  /** seconds captured so far */
  seconds(): number
  /** stop; resolves once the last block arrived */
  stop(): Promise<void>
}

/** stream `node` to `onBlock` until stop() (or `maxSec`, then `onFull`) */
export function capture(
  ctx: AudioContext,
  node: AudioNode,
  onBlock: (l: Float32Array, r: Float32Array) => void,
  maxSec = Infinity,
  onFull?: () => void,
): Capture {
  let frames = 0
  let stopped = false
  let worklet: AudioWorkletNode | null = null
  let ended: (() => void) | null = null
  const sink = ctx.createGain()
  sink.gain.value = 0
  const max = maxSec * ctx.sampleRate
  void load(ctx).then((ok) => {
    if (!ok || stopped) return
    const w = new AudioWorkletNode(ctx, PROCESSOR, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      channelCount: 2,
      channelCountMode: 'explicit',
    })
    w.port.onmessage = (e: MessageEvent<{ l: Float32Array; r: Float32Array } | 'end'>) => {
      if (e.data === 'end') {
        ended?.()
        return
      }
      if (frames >= max) return
      let { l, r } = e.data
      if (frames + l.length > max) {
        const keep = Math.max(0, Math.floor(max - frames))
        l = l.subarray(0, keep)
        r = r.subarray(0, keep)
      }
      frames += l.length
      onBlock(l, r)
      if (frames >= max) onFull?.()
    }
    node.connect(w)
    w.connect(sink).connect(ctx.destination)
    worklet = w
  })
  return {
    seconds: () => frames / ctx.sampleRate,
    async stop(): Promise<void> {
      if (stopped) return
      stopped = true
      const w = worklet
      if (w) {
        const done = new Promise<void>((res) => (ended = res))
        w.port.postMessage('stop')
        await Promise.race([done, new Promise((res) => setTimeout(res, 300))])
        try {
          node.disconnect(w)
        } catch {
          /* gone */
        }
        w.disconnect()
      }
      sink.disconnect()
    },
  }
}

/** blocks → one channel */
export function joinBlocks(parts: Float32Array[]): Float32Array<ArrayBuffer> {
  let n = 0
  for (const p of parts) n += p.length
  const out = new Float32Array(n)
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}
