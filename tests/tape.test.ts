// the device's tape (src/device/tape): take arithmetic, the edits (lift / drop / split / join / slide / merge /
// record over), the 7-stage undo, song seeding and the derived song the transport plays.
// run: npx tsx tests/tape.test.ts
import assert from 'node:assert/strict'
import type { Song } from '../src/core/types.ts'
import * as T from '../src/device/tape/takes.ts'
import * as S from '../src/device/tape/store.ts'
import { deriveSong, isDerived, laneNotes, seedLanes, blankSong } from '../src/device/tape/song.ts'
import { addBuffer, bufferSteps, clearBuffers } from '../src/device/tape/buffers.ts'

const near = (a: number, b: number, msg?: string): void => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ''} ${a} ≈ ${b}`)
const spans = (lane: T.Lane): [number, number][] => lane.map((t) => [t.start, T.end(t)])
const songTake = (start: number, len: number, track: T.TrackIndex = 0, from = start): T.Take => ({
  id: T.newId(),
  start,
  len,
  layers: [{ kind: 'song', track, from, gain: 1 }],
})

// ---------------------------------------------------------------- takes.ts

{
  const lane: T.Lane = [songTake(0, 32), songTake(48, 16)]
  assert.equal(T.takeAt(lane, 0), 0)
  assert.equal(T.takeAt(lane, 31.9), 0)
  assert.equal(T.takeAt(lane, 32), -1)
  assert.equal(T.takeAt(lane, 50), 1)

  // cut keeps tape positions and reads the right source
  const { lane: rest, pieces } = T.cut(lane, 8, 52)
  assert.deepEqual(spans(rest), [
    [0, 8],
    [52, 64],
  ])
  assert.deepEqual(spans(pieces), [
    [8, 32],
    [48, 52],
  ])
  near(pieces[0].layers[0].from, 8)
  near(rest[1].layers[0].from, 52)

  // place overwrites
  const placed = T.place(lane, [songTake(24, 30, 1, 100)])
  assert.deepEqual(spans(placed), [
    [0, 24],
    [24, 54],
    [54, 64],
  ])
  near(placed[2].layers[0].from, 54)

  // split, then join gives one take reading on
  const sp = T.split(lane, 10)!
  assert.deepEqual(spans(sp), [
    [0, 10],
    [10, 32],
    [48, 64],
  ])
  assert.ok(T.contiguous(sp[0], sp[1]))
  assert.equal(T.split(lane, 0.1), null, 'no split on a take edge')
  assert.equal(T.split(lane, 40), null, 'no split off a take')
  const joined = T.join(sp, 5)!
  assert.deepEqual(spans(joined), [
    [0, 32],
    [48, 64],
  ])
  // a gap lifted out of one take fills back in
  const gapped = T.cut(lane, 10, 20).lane
  assert.deepEqual(spans(T.join(gapped, 5)!), [
    [0, 32],
    [48, 64],
  ])
  // different material doesn't join
  assert.equal(T.join([songTake(0, 8, 0, 0), songTake(8, 8, 0, 100)], 2), null)

  // slide until it meets the neighbour
  const sl = T.slide(lane, 50, -40)!
  near(sl.by, -16)
  assert.deepEqual(spans(sl.lane), [
    [0, 32],
    [32, 48],
  ])
  assert.equal(T.slide(lane, 40, 4), null)

  // merge: two lanes over each other, gains applied
  const m = T.merge([
    { takes: [songTake(0, 16, 0, 0)], gain: 1 },
    { takes: [songTake(8, 16, 1, 100)], gain: 0.5 },
  ])
  assert.deepEqual(spans(m), [
    [0, 8],
    [8, 16],
    [16, 24],
  ])
  assert.equal(m[1].layers.length, 2)
  near(m[1].layers[1].gain, 0.5)
  near(m[2].layers[0].from, 108)
}

// ---------------------------------------------------------------- song seeding + the derived song

function song(): Song {
  const s = blankSong(120)
  s.id = 'test-song'
  s.bars = 8
  s.tracks[0].notes = [
    { step: 0, length: 1, pitch: 53, velocity: 100, drum: 'kick' },
    { step: 4, length: 1, pitch: 53, velocity: 100, drum: 'kick' },
    { step: 16 + 8, length: 1, pitch: 55, velocity: 100, drum: 'snare' },
  ]
  // a long pad note runs into bar 2
  s.tracks[2].notes = [{ step: 40, length: 16, pitch: 60, velocity: 90 }]
  return s
}

{
  const s = song()
  const lanes = seedLanes(s)
  assert.deepEqual(spans(lanes[0]), [[0, 32]])
  assert.deepEqual(spans(lanes[1]), [])
  assert.deepEqual(spans(lanes[2]), [[32, 64]], 'a note that rings into the next bar keeps that bar')
  // the seeded tape plays the song as it is
  assert.deepEqual(
    laneNotes(s, lanes[0]).map((n) => n.step),
    [0, 4, 24],
  )
}

// ---------------------------------------------------------------- store edits + undo

{
  S.resetTape()
  const s = song()
  S.syncSong(s)
  const st = () => S.useTape.getState()
  assert.equal(st().songId, 'test-song')
  assert.equal(st().dirty, false)
  const levels: S.Quad = [0.8, 0.8, 0.8, 0.8]

  // lift the take under the head on T1 → clipboard, gone from the tape
  assert.ok(S.lift(0, 5, null, levels))
  assert.deepEqual(spans(st().lanes[0]), [])
  assert.equal(st().clip?.len, 32)
  assert.equal(st().dirty, true)
  // drop it twice further on: repeatable, writes over
  assert.equal(S.drop(0, 64), 32)
  assert.equal(S.drop(0, 96), 32)
  assert.deepEqual(spans(st().lanes[0]), [
    [64, 96],
    [96, 128],
  ])
  const d = deriveSong(st().source!, st().lanes, T.lastEnd(st().lanes))
  assert.ok(isDerived(d))
  assert.equal(d.id, 'test-song', 'same id: the transport hot-swaps it')
  assert.equal(d.bars, 8)
  assert.deepEqual(
    d.tracks[0].notes.map((n) => n.step),
    [64, 68, 88, 96, 100, 120],
  )
  // dropping past the end makes the tape longer
  assert.equal(S.drop(0, 120), 32)
  assert.equal(deriveSong(st().source!, st().lanes, T.lastEnd(st().lanes)).bars, 10)

  // undo steps back, 7 stages at most; redo walks forward again
  assert.ok(S.undo())
  assert.deepEqual(spans(st().lanes[0]), [
    [64, 96],
    [96, 128],
  ])
  assert.ok(S.redo())
  assert.deepEqual(spans(st().lanes[0]), [
    [64, 96],
    [96, 120],
    [120, 152],
  ])
  assert.ok(S.undo())
  assert.ok(S.undo())
  assert.ok(S.undo())
  assert.ok(S.undo())
  assert.deepEqual(spans(st().lanes[0]), [[0, 32]], 'back to the song as it came')
  assert.equal(S.undo(), false)
  for (let i = 0; i < 10; i++) S.splitAt(2, 34 + i * 2)
  assert.equal(st().undo.length, S.UNDO_STAGES)

  // split + join on T3
  S.syncSong(blankSong(100)) // another song: fresh lanes, no undo
  assert.equal(st().undo.length, 0)
  S.syncSong(s)
  assert.ok(S.splitAt(2, 40))
  assert.deepEqual(spans(st().lanes[2]), [
    [32, 40],
    [40, 64],
  ])
  assert.ok(S.joinAt(2, 36))
  assert.deepEqual(spans(st().lanes[2]), [[32, 64]])

  // lift all within a region, merge drop onto one track at the clipboard levels
  assert.ok(S.liftAll(0, 0, [0, 64], [0.8, 0.8, 0.4, 0.8]))
  assert.deepEqual(st().lanes.map(spans), [[], [], [], []])
  assert.equal(S.mergeDrop(3, 0), 64)
  const t4 = st().lanes[3]
  assert.deepEqual(spans(t4), [
    [0, 32],
    [32, 64],
  ])
  const notes = laneNotes(st().source!, t4)
  assert.deepEqual(
    notes.map((n) => n.step),
    [0, 4, 24, 40],
  )
  assert.equal(notes[3].velocity, 45, 'merge drop: the pad at its lifted level (0.4 of 0.8)')

  // record over: an audio take replaces what was under it (one undo stage)
  clearBuffers()
  const buf = addBuffer({ sampleRate: 1000, stepSec: 0.125, data: [new Float32Array(1000), new Float32Array(1000)] })
  near(bufferSteps(buf), 8)
  const before = st().undo.length
  S.recordTakes(3, [{ id: T.newId(), start: 4, len: 8, layers: [{ kind: 'audio', buf: buf.id, from: 0, gain: 1 }] }])
  assert.deepEqual(spans(st().lanes[3]), [
    [0, 4],
    [4, 12],
    [12, 32],
    [32, 64],
  ])
  assert.equal(st().undo.length, Math.min(S.UNDO_STAGES, before + 1))
  assert.equal(st().lanes[3][1].layers[0].kind, 'audio')
  // the derived song has no notes where the audio take sits
  assert.deepEqual(
    laneNotes(st().source!, st().lanes[3]).map((n) => n.step),
    [0, 24, 40],
  )

  // slide: grouped into one undo stage
  assert.ok(S.lift(3, 5, null, levels))
  assert.equal(st().clip?.tracks[3]?.[0].layers[0].kind, 'audio', 'the recorded take is on the clipboard')
  const u0 = st().undo.length
  near(S.slideAt(3, 2, 2), 2)
  near(S.slideAt(3, 4, 10), 6, 'stops where the next take begins')
  assert.deepEqual(spans(st().lanes[3]), [
    [8, 12],
    [12, 32],
    [32, 64],
  ])
  assert.equal(st().undo.length, Math.min(S.UNDO_STAGES, u0 + 1))
  assert.equal(S.tapeEnd(), 64)

  // an edit of the same song keeps an edited tape; an untouched tape follows the edit
  const edited = { ...s, tracks: [...s.tracks] as Song['tracks'] }
  S.syncSong(edited)
  assert.equal(st().source, edited)
  assert.equal(spans(st().lanes[3]).length, 3, 'the edited lanes stay')
}

console.log('tape: ok')
