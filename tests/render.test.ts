// parity B13: offline render and export — the tape as a render plan (song takes as timed notes, swing, velocity,
// automation, recorded takes as buffer stretches), the zip the tape files leave in, and (where the runtime has
// one) the render itself on an OfflineAudioContext: non-silent, as long as the span, loud where the notes are.
// node has no OfflineAudioContext, so the audio half runs in the browser (headless chrome, muted):
//   npx tsx tests/render.test.ts            (plan + zip; the audio part reports skipped)
//   dev/render-check.ts in the app's page       (the audio checks: `await (await import('/dev/render-check.ts')).renderCheck()`)
// run: npx tsx tests/render.test.ts
import assert from 'node:assert/strict'
import type { Song } from '../src/core/types.ts'
import * as T from '../src/device/tape/takes.ts'
import { blankSong, seedLanes } from '../src/device/tape/song.ts'
import { contentEnd, holdsNotes, planAutomation, planSpan } from '../src/device/tape/bounce.ts'
import { addBuffer, clearBuffers, getBuffer } from '../src/device/tape/buffers.ts'
import { crc32, unzip, zipBytes } from '../src/audio/zip.ts'
import { stepSeconds, SWING_FACTOR } from '../src/audio/timeline.ts'
import { offlineAvailable } from '../src/audio/render.ts'

const near = (a: number, b: number, eps = 1e-6, msg = ''): void =>
  assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} ≈ ${b}`)
const songTake = (start: number, len: number, track: T.TrackIndex = 0, from = start, gain = 1): T.Take => ({
  id: T.newId(),
  start,
  len,
  layers: [{ kind: 'song', track, from, gain }],
})

function song(): Song {
  const s = blankSong(120)
  s.id = 'render-song'
  s.bars = 8
  s.tracks[0].notes = [
    { step: 0, length: 1, pitch: 53, velocity: 100, drum: 'kick' },
    { step: 5, length: 1, pitch: 55, velocity: 100, drum: 'snare' },
    { step: 16, length: 1, pitch: 53, velocity: 100, drum: 'kick' },
  ]
  s.tracks[2].notes = [{ step: 32, length: 8, pitch: 60, velocity: 80 }]
  return s
}

const sec = stepSeconds(120) // 0.125 s per 16th

// ---------------------------------------------------------------- song takes → timed notes

{
  const s = song()
  const lanes = seedLanes(s)
  const plan = planSpan({ song: s, lanes, from: 0, to: 64, bpm: 120 })
  near(plan.stepSec, sec)
  near(plan.sec, 64 * sec)
  assert.deepEqual(
    plan.notes.map((n) => [n.track, n.pitch]),
    [
      [0, 53],
      [0, 55],
      [0, 53],
      [2, 60],
    ],
  )
  near(plan.notes[0].at, 0)
  near(plan.notes[2].at, 16 * sec)
  near(plan.notes[3].at, 32 * sec)
  near(plan.notes[3].dur, 8 * sec)
  assert.equal(plan.notes[0].drum, 'kick')
  assert.equal(plan.notes[3].kind, 'chords')
  assert.equal(plan.audio.length, 0)
  // one track only
  const t2 = planSpan({ song: s, lanes, from: 0, to: 64, bpm: 120, tracks: [2] })
  assert.deepEqual(
    t2.notes.map((n) => n.track),
    [2],
  )
  // a span: times from its start, notes before it left out
  const mid = planSpan({ song: s, lanes, from: 16, to: 48, bpm: 120 })
  assert.deepEqual(
    mid.notes.map((n) => n.pitch),
    [53, 60],
  )
  near(mid.notes[0].at, 0)
  near(mid.notes[1].at, 16 * sec)
  near(mid.sec, 32 * sec)
  // swing pushes odd 16ths late, as the transport does
  s.swing = 0.5
  const sw = planSpan({ song: s, lanes, from: 0, to: 64, bpm: 120 })
  near(sw.notes[1].at, 5 * sec + 0.5 * sec * SWING_FACTOR)
  near(sw.notes[0].at, 0)
  // the transport's velocity scale
  const vs = planSpan({ song: song(), lanes, from: 0, to: 64, bpm: 120, velScale: 0.5 })
  assert.equal(vs.notes[0].velocity, 50)
  // tempo: the tape's own
  near(planSpan({ song: s, lanes, from: 0, to: 64, bpm: 60 }).notes[2].at, 16 * stepSeconds(60))
}

// ---------------------------------------------------------------- edited tape: moved / merged takes

{
  const s = song()
  // track 0's first bar moved to bar 3, at half level (a merge drop's level)
  const lanes: T.Lanes = [[songTake(48, 16, 0, 0, 0.5)], [], [], []]
  const plan = planSpan({ song: s, lanes, from: 0, to: 64, bpm: 120 })
  assert.deepEqual(
    plan.notes.map((n) => n.pitch),
    [53, 55],
  )
  near(plan.notes[0].at, 48 * sec)
  assert.equal(plan.notes[0].velocity, 50)
  // a lane playing another track's material (lifted from T3, dropped on T2) plays on T2
  const across: T.Lanes = [[], [songTake(0, 16, 2, 32)], [], []]
  const p2 = planSpan({ song: s, lanes: across, from: 0, to: 16, bpm: 120 })
  assert.deepEqual(
    p2.notes.map((n) => [n.track, n.pitch, n.kind]),
    [[1, 60, 'bass']],
  )
  // the clipboard: takes from 0
  assert.ok(holdsNotes([songTake(0, 4)]))
  assert.ok(!holdsNotes([{ id: 1, start: 0, len: 4, layers: [{ kind: 'audio', buf: 'x', from: 0, gain: 1 }] }]))
  assert.ok(!holdsNotes(null))
  assert.equal(contentEnd(lanes), 64)
  assert.equal(contentEnd([[], [], [], []]), 0)
}

// ---------------------------------------------------------------- recorded takes → buffer stretches

{
  clearBuffers()
  // recorded at 100 bpm (0.15 s per step), 64 steps long
  const sr = 1000
  const b = addBuffer({ sampleRate: sr, stepSec: 0.15, data: [new Float32Array(sr * 0.15 * 64)] })
  const take: T.Take = { id: T.newId(), start: 8, len: 16, layers: [{ kind: 'audio', buf: b.id, from: 4, gain: 0.7 }] }
  const lanes: T.Lanes = [[], [], [], [take]]
  const plan = planSpan({ song: null, lanes, from: 0, to: 32, bpm: 120, bufferStepSec: (id) => getBuffer(id)?.stepSec })
  assert.equal(plan.audio.length, 1)
  const a = plan.audio[0]
  assert.equal(a.track, 3)
  near(a.at, 8 * sec)
  near(a.offset, 4 * 0.15)
  near(a.dur, 16 * sec)
  near(a.rate, 0.15 / sec)
  near(a.gain, 0.7)
  // a span starting inside the take reads on from there
  const cut = planSpan({ song: null, lanes, from: 12, to: 20, bpm: 120, bufferStepSec: (id) => getBuffer(id)?.stepSec })
  near(cut.audio[0].at, 0)
  near(cut.audio[0].offset, (4 + 4) * 0.15)
  near(cut.audio[0].dur, 8 * sec)
  // a gone buffer plays nothing
  assert.equal(
    planSpan({ song: null, lanes, from: 0, to: 32, bpm: 120, bufferStepSec: () => undefined }).audio.length,
    0,
  )
  clearBuffers()
}

// ---------------------------------------------------------------- automation (every half step, when it moves)

{
  const lanes = [
    {
      id: 'f',
      trackIndex: 2,
      target: { kind: 'filter' as const },
      points: [
        { step: 0, value: 0 },
        { step: 4, value: 1 },
      ],
    },
    { id: 'v', trackIndex: 1, target: { kind: 'volume' as const }, points: [{ step: 0, value: 0.5 }] },
    { id: 'm', trackIndex: -1, target: { kind: 'volume' as const }, points: [{ step: 0, value: 1 }] },
  ]
  const a = planAutomation(lanes, [2], 0, 8, sec)
  const f = a.filter((x) => x.track === 2)
  // 0, 0.5 … 4 rising (9 values), then flat: no more
  assert.equal(f.length, 9)
  near(f[0].value, 0)
  near(f[8].value, 1)
  near(f[8].at, 4 * sec)
  assert.ok(!a.some((x) => x.track === 1), 'other tracks left out')
  assert.ok(
    a.some((x) => x.track === -1),
    'the master lane comes along',
  )
  // a span from the middle starts with the lane's value there
  const m = planAutomation(lanes, [2], 2, 8, sec).filter((x) => x.track === 2)
  near(m[0].value, 0.5)
  near(m[0].at, 0)
}

// ---------------------------------------------------------------- the zip

{
  near(crc32(new TextEncoder().encode('123456789')), 0xcbf43926, 0)
  const files = [
    { name: 'tape-1/track_1.wav', data: new Uint8Array([1, 2, 3]) },
    { name: 'tape-1/track_2.wav', data: new Uint8Array(1000).map((_, i) => i & 255) },
  ]
  const z = zipBytes(files)
  const v = new DataView(z.buffer)
  assert.equal(v.getUint32(0, true), 0x04034b50)
  assert.equal(v.getUint32(z.length - 22, true), 0x06054b50, 'end of central directory')
  assert.equal(v.getUint16(z.length - 22 + 10, true), 2)
  const back = unzip(z)
  assert.deepEqual(
    back.map((e) => e.name),
    files.map((e) => e.name),
  )
  assert.deepEqual([...back[1].data], [...files[1].data])
  // the central directory points at the local headers
  const cdOff = v.getUint32(z.length - 22 + 16, true)
  assert.equal(v.getUint32(cdOff, true), 0x02014b50)
  assert.equal(v.getUint32(cdOff + 16, true), crc32(files[0].data))
}

// ---------------------------------------------------------------- the render itself (browser only)

if (!offlineAvailable())
  console.log('render: no OfflineAudioContext under node: audio checked in headless chrome (dev/render-check.ts)')

console.log('render: all ok')
