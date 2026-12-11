// sampling (parity B11, manual pp.21,54): with the synth sampler (or the drum sampler) as the sound, the input key
// prepares to sample — the recording screen waits on STANDBY; hold any key while sound comes in: it records (from
// where the input first passes the threshold), let go: the sample is the preset's, played from that key. the drum
// sampler spreads the recording over its 24 keys. the same sample slot also takes an audio file dropped on the page
// (the browser's stand-in for mtp / disk import, [M p.62]) and a lifted tape clip (drop on the sampler page, og).
import { clipMix } from '../tape/extras'
import { audio } from '../../audio/engine'
import { capture, joinBlocks, type Capture } from '../../audio/capture'
import { addSample, type UserSample, USER_PREFIX } from '../../audio/samples'
import { KEY_BASE_NOTE } from '../../midi/op1map'
import * as M from '../model'
import { editPreset } from '../presets/live'
import { defaultSamplerKey, KEYS, type DrumKitData } from '../drum/kits'
import { useTape } from '../tape/store'
import { getBuffer } from '../tape/buffers'
import { bus, engage } from './source'
import { io, setScreen, useIo } from './store'

/** the longest sample (seconds) */
export const SAMPLE_MAX_SEC = 20

export type SampleTarget = 'synth' | 'drum'

interface Run {
  key: number
  cap: Capture | null
  left: Float32Array[]
  right: Float32Array[]
  /** started (ms) */
  at: number
  target: SampleTarget
}

let run: Run | null = null
let lastAt = -1e9
let lastSec = 0

/** the sampler context: the live sound is the synth sampler or a drum sampler kit */
export function sampleTarget(mode: string): SampleTarget | null {
  if (mode === 'synth' && M.currentPreset('synth').engine === 'sampler') return 'synth'
  if (mode === 'drum' && M.currentPreset('drum').engine === 'drum sampler') return 'drum'
  return null
}

/** the input key in the sampler context: the recording screen, the input ready (the mic asked for here) */
export function prepare(): void {
  useIo.setState({ under: io().screen })
  setScreen('sample')
  void engage()
}

export function close(): void {
  if (io().screen === 'sample') setScreen(null)
}

export function recording(): { on: boolean; sec: number; key: number | null; doneAt: number; doneSec: number } {
  return { on: !!run, sec: run?.cap?.seconds() ?? 0, key: run?.key ?? null, doneAt: lastAt, doneSec: lastSec }
}

/** hold a key: record */
export function keyDown(index: number, target: SampleTarget): void {
  if (run) return
  const b = bus()
  const ctx = audio.ctx
  const r: Run = { key: index, cap: null, left: [], right: [], at: performance.now(), target }
  run = r
  if (!b || !ctx) return
  r.cap = capture(
    ctx,
    b.out,
    (l, rr) => {
      r.left.push(l)
      r.right.push(rr)
    },
    SAMPLE_MAX_SEC,
  )
}

/** let go: the sample is the preset's */
export async function keyUp(index: number): Promise<UserSample | null> {
  const r = run
  if (!r || r.key !== index) return null
  run = null
  await r.cap?.stop()
  lastAt = performance.now()
  const ctx = audio.ctx
  const left = joinBlocks(r.left)
  const right = joinBlocks(r.right)
  lastSec = ctx ? left.length / ctx.sampleRate : 0
  close()
  if (!ctx || !left.length) return null
  const from = thresholdStart(left, right, io().input.threshold)
  if (from < 0) return null
  const pitch = KEY_BASE_NOTE + index + 12 * M.useDeviceModel.getState().octave.synth
  const s = addSample({
    name: stamp(),
    sampleRate: ctx.sampleRate,
    left: left.slice(from),
    right: right.slice(from),
    root: pitch,
  })
  assign(s, r.target)
  return s
}

/** where the recording passes the threshold (0..1 of full scale, as the input meter draws it: −60..0 dB); −1 =
 *  never */
export function thresholdStart(l: Float32Array, r: Float32Array, threshold: number): number {
  if (threshold <= 0.001) return 0
  const lin = Math.pow(10, (Math.min(1, threshold) * 60 - 60) / 20)
  for (let i = 0; i < l.length; i++) if (Math.abs(l[i]) >= lin || Math.abs(r[i]) >= lin) return Math.max(0, i - 64)
  return -1
}

function stamp(): string {
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}`
}

/** a drum kit that plays the recording spread over the 24 keys */
export function userKit(sample: UserSample): DrumKitData {
  return {
    engine: 'drum sampler',
    name: 'SAMPLED',
    source: `${USER_PREFIX}${sample.id}`,
    keys: Array.from({ length: KEYS }, (_, k) => ({ ...defaultSamplerKey(k), choke: 0 })),
  }
}

/** the sample becomes the current sampler preset's (heard at once) */
export function assign(s: UserSample, target: SampleTarget): void {
  if (target === 'synth') {
    editPreset('synth', (p) => ({ sample: s.id, name: undefined, params: { ...p.params, engine: [0, 0.5, 0.6, 1] } }))
  } else {
    editPreset('drum', () => ({ kit: userKit(s), name: undefined }))
  }
}

// ---------------------------------------------------------------- a dropped file, a lifted tape clip

/** an audio file dropped on the page (wav / mp3 / flac / ogg as the browser decodes them) */
export async function importFile(file: File, target: SampleTarget): Promise<UserSample | null> {
  let ctx: AudioContext
  try {
    ctx = await audio.ensure()
  } catch {
    return null
  }
  try {
    const ab = await ctx.decodeAudioData(await file.arrayBuffer())
    const max = Math.min(ab.length, Math.round(SAMPLE_MAX_SEC * ab.sampleRate))
    const left = ab.getChannelData(0).slice(0, max)
    const right = (ab.numberOfChannels > 1 ? ab.getChannelData(1) : ab.getChannelData(0)).slice(0, max)
    const s = addSample({
      name: file.name
        .replace(/\.[^.]+$/, '')
        .slice(0, 12)
        .toUpperCase(),
      sampleRate: ab.sampleRate,
      left,
      right,
      root: 60,
    })
    assign(s, target)
    return s
  } catch (err) {
    console.warn('[sampler] could not read', file.name, err)
    return null
  }
}

/** the clipboard's recorded audio as one sample; null when it holds notes only. B16: every lifted track is in it,
 *  at the level, pan and mute it had when lifted (lifting several tracks keeps mute & pan [FW 1.2.5]) */
export function clipSample(): UserSample | null {
  const clip = useTape.getState().clip
  if (!clip) return null
  const mix = clipMix(clip)
  let rate = 0
  let stepSec = 0
  clip.tracks.forEach((takes, i) => {
    if (!takes || !mix[i]) return
    for (const t of takes)
      for (const l of t.layers)
        if (l.kind === 'audio' && !rate) {
          const b = getBuffer(l.buf)
          if (b) {
            rate = b.sampleRate
            stepSec = b.stepSec
          }
        }
  })
  if (!rate || !stepSec) return null
  const frames = Math.min(Math.round(clip.len * stepSec * rate), SAMPLE_MAX_SEC * rate)
  const left = new Float32Array(frames)
  const right = new Float32Array(frames)
  clip.tracks.forEach((takes, i) => {
    const m = mix[i]
    if (!takes || !m) return
    for (const t of takes) {
      for (const l of t.layers) {
        if (l.kind !== 'audio') continue
        const b = getBuffer(l.buf)
        if (!b) continue
        const src0 = Math.round(l.from * b.stepSec * b.sampleRate)
        const dst0 = Math.round(t.start * stepSec * rate)
        const n = Math.round(t.len * b.stepSec * b.sampleRate)
        const gl = l.gain * m.left
        const gr = l.gain * m.right
        for (let k = 0; k < n && dst0 + k < frames; k++) {
          const j = src0 + k
          if (j < 0 || j >= b.data[0].length) continue
          left[dst0 + k] += b.data[0][j] * gl
          right[dst0 + k] += (b.data[1] ?? b.data[0])[j] * gr
        }
      }
    }
  })
  return addSample({ name: 'TAPE CLIP', sampleRate: rate, left, right, root: 60 })
}

let dropWired = false

/** files dropped anywhere on the page land in the sampler while it is the sound */
export function wireDrop(mode: () => string): void {
  if (dropWired || typeof window === 'undefined') return
  dropWired = true
  const audioFile = (e: DragEvent): File | null => {
    const f = e.dataTransfer?.files?.[0]
    return f && (f.type.startsWith('audio/') || /\.(wav|aiff?|mp3|flac|ogg|m4a)$/i.test(f.name)) ? f : null
  }
  window.addEventListener('dragover', (e) => {
    if (!sampleTarget(mode())) return
    if ([...(e.dataTransfer?.items ?? [])].some((i) => i.kind === 'file')) e.preventDefault()
  })
  window.addEventListener('drop', (e) => {
    const target = sampleTarget(mode())
    const f = audioFile(e)
    if (!target || !f) return
    e.preventDefault()
    void importFile(f, target)
  })
}
