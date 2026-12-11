// parity B13, the audio half of tests/render.test.ts: node has no OfflineAudioContext, so these checks run in the
// browser. load the app (vite), then in the page: `await (await import('/dev/render-check.ts')).renderCheck()`.
// the headless chrome that runs it must be started with --mute-audio. nothing here plays out loud: every render is
// offline.
import { addBuffer } from '../src/device/tape/buffers'
import { blankSong, seedLanes } from '../src/device/tape/song'
import { useTape } from '../src/device/tape/store'
import * as T from '../src/device/tape/takes'
import { defaultPreset } from '../src/device/model'
import { getSample } from '../src/audio/samples'
import { readWavHeader } from '../src/audio/wav'
import { unzip } from '../src/audio/zip'
import {
  bounceClip,
  renderMix,
  renderTrack,
  snapshotSample,
  tapeFiles,
  type TapeMaterial,
} from '../src/device/io/export'

const rms = (d: Float32Array, a: number, b: number): number => {
  let s = 0
  const i0 = Math.max(0, Math.floor(a))
  const i1 = Math.min(d.length, Math.floor(b))
  for (let i = i0; i < i1; i++) s += d[i] * d[i]
  return i1 > i0 ? Math.sqrt(s / (i1 - i0)) : 0
}
const peak = (d: Float32Array): number => d.reduce((p, v) => Math.max(p, Math.abs(v)), 0)

export async function renderCheck(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {}
  const fail: string[] = []
  const ok = (cond: boolean, msg: string): void => {
    if (!cond) fail.push(msg)
  }
  const s = blankSong(120)
  s.id = 'render-check'
  s.bars = 4
  // kicks on bar 1 and bar 2; a bass note in bar 3; nothing in bar 4
  s.tracks[0].notes = [
    { step: 0, length: 1, pitch: 53, velocity: 110, drum: 'kick' },
    { step: 16, length: 1, pitch: 53, velocity: 110, drum: 'kick' },
  ]
  s.tracks[1].notes = [{ step: 32, length: 4, pitch: 40, velocity: 100 }]
  const lanes = seedLanes(s)
  const mat: TapeMaterial = {
    index: 0,
    name: 'CHECK',
    song: s,
    lanes,
    bpm: 120,
    style: 'studio',
    mixer: {
      level: [0.8, 0.8, 0.8, 0.8],
      pan: [0, 0, 0, 0],
      muted: [false, false, false, false],
      eq: { low: 0.5, mid: 0.5, high: 0.5, amount: 0.82, on: true, bands: [true, true, true] },
    },
  }
  const stepSec = 60 / 120 / 4

  // T1, the tape track: as long as the tape (its last take: 3 bars = 48 steps = 6 s), loud on the kicks, quiet between
  const t0 = await renderTrack(mat, 0, 'tape')
  const sr = t0.sampleRate
  const d0 = t0.getChannelData(0)
  out.t1 = {
    frames: t0.length,
    sec: t0.duration,
    peak: peak(d0),
    kick1: rms(d0, 0, 0.1 * sr),
    gap: rms(d0, 1.4 * sr, 1.95 * sr),
    kick2: rms(d0, 16 * stepSec * sr, (16 * stepSec + 0.1) * sr),
  }
  ok(Math.abs(t0.length - Math.round(48 * stepSec * sr)) <= 1, 't1 length = the tape (3 bars)')
  ok(peak(d0) > 0.05, 't1 not silent')
  ok(rms(d0, 0, 0.1 * sr) > 10 * rms(d0, 1.4 * sr, 1.95 * sr), 't1 kick 1 well above the gap')
  ok(
    rms(d0, 16 * stepSec * sr, (16 * stepSec + 0.1) * sr) > 10 * rms(d0, 1.4 * sr, 1.95 * sr),
    't1 kick 2 well above the gap',
  )

  // T2: the bass note from bar 3 (4 s) on, nothing before it
  const t1 = await renderTrack(mat, 1, 'tape', 0, 48)
  const d1 = t1.getChannelData(0)
  out.t2 = { sec: t1.duration, before: rms(d1, 0, 3.9 * sr), note: rms(d1, 4.05 * sr, 4.4 * sr) }
  ok(rms(d1, 0, 3.9 * sr) < 1e-4, 't2 silent before its note')
  ok(rms(d1, 4.05 * sr, 4.4 * sr) > 0.01, 't2 sounds on its note')

  // the mix through the master: both tracks
  const mix = await renderMix(mat)
  const dm = mix.getChannelData(0)
  out.mix = { sec: mix.duration, kick: rms(dm, 0, 0.1 * sr), bass: rms(dm, 4.05 * sr, 4.4 * sr) }
  ok(Math.abs(mix.duration - 48 * stepSec) < 0.01, 'mix length = the tape (3 bars)')
  ok(rms(dm, 0, 0.1 * sr) > 0.01 && rms(dm, 4.05 * sr, 4.4 * sr) > 0.005, 'the mix has both tracks')

  // a recorded take plays as it is: a 440 hz sine recorded at 120 bpm, on T4 from step 8 for 8 steps
  const rate = 48000
  const sine = new Float32Array(rate * 2)
  for (let i = 0; i < sine.length; i++) sine[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / rate)
  const b = addBuffer({ sampleRate: rate, stepSec, data: [sine, sine] })
  const rec: TapeMaterial = {
    ...mat,
    lanes: [
      [],
      [],
      [],
      [{ id: T.newId(), start: 8, len: 8, layers: [{ kind: 'audio', buf: b.id, from: 0, gain: 1 }] }],
    ],
  }
  const t3 = await renderTrack(rec, 3, 'tape', 0, 32)
  const d3 = t3.getChannelData(0)
  out.t4 = { before: rms(d3, 0, 0.95 * sr), inside: rms(d3, 1.05 * sr, 1.95 * sr), after: rms(d3, 2.05 * sr, 3.9 * sr) }
  ok(
    Math.abs(rms(d3, 1.05 * sr, 1.95 * sr) - 0.5 / Math.SQRT2) < 0.02,
    'recorded take at its level (rms of a 0.5 sine)',
  )
  ok(rms(d3, 0, 0.95 * sr) < 1e-4 && rms(d3, 2.05 * sr, 3.9 * sr) < 1e-4, 'recorded take only inside its span')

  // the tape files: a zip of four 16-bit stereo wavs
  const prev = useTape.getState()
  useTape.setState({ source: s, lanes, songId: s.id })
  const files = await tapeFiles(0, false)
  out.files = files?.map((f) => ({ name: f.name, ...readWavHeader(f.data.buffer as ArrayBuffer) }))
  ok(files?.length === 4, 'four track files')
  ok(!!files && files.every((f) => readWavHeader(f.data.buffer as ArrayBuffer).channels === 2), 'stereo wavs')
  const stems = await tapeFiles(0, true)
  out.stems = stems?.map((f) => f.name)
  ok(stems?.length === 5, 'four stems + the mix')

  // a lifted song take → the sampler gets audio
  useTape.setState({
    clip: {
      tracks: [
        [{ id: T.newId(), start: 0, len: 16, layers: [{ kind: 'song', track: 0, from: 0, gain: 1 }] }],
        null,
        null,
        null,
      ],
      len: 16,
      levels: [0.8, 0.8, 0.8, 0.8],
    },
  })
  const smp = await bounceClip()
  out.clip = smp ? { sec: smp.left.length / smp.sampleRate, peak: peak(smp.left), stored: !!getSample(smp.id) } : null
  ok(!!smp && Math.abs(smp.left.length / smp.sampleRate - 16 * stepSec) < 0.01, 'clip = 1 bar of audio')
  ok(!!smp && peak(smp.left) > 0.05, 'clip not silent')

  // snapshots as audio: a synth preset plays a note, a sampler preset is its sample
  const syn = await snapshotSample({ name: 'CHK1', mode: 'synth', preset: { ...defaultPreset('fm') } })
  out.snapSynth = syn ? { sec: syn.left.length / syn.sampleRate, peak: peak(syn.left) } : null
  ok(!!syn && peak(syn.left) > 0.02, 'synth snapshot audio not silent')
  const smpl = await snapshotSample({ name: 'CHK2', mode: 'synth', preset: { ...defaultPreset('sampler') } })
  out.snapSampler = smpl ? { sec: smpl.left.length / smpl.sampleRate, peak: peak(smpl.left), root: smpl.root } : null
  ok(!!smpl && peak(smpl.left) > 0.05, 'sampler snapshot = its sample')
  const drm = await snapshotSample({ name: 'CHK3', mode: 'drum', preset: { ...defaultPreset('dbox') } })
  out.snapDbox = drm ? { sec: drm.left.length / drm.sampleRate, peak: peak(drm.left) } : null
  ok(
    !!drm && Math.abs(drm.left.length / drm.sampleRate - 12) < 0.01 && peak(drm.left) > 0.02,
    'dbox snapshot: 24 keys, 12 s',
  )

  useTape.setState({ source: prev.source, lanes: prev.lanes, songId: prev.songId, clip: prev.clip })
  void unzip
  out.fail = fail
  return out
}
