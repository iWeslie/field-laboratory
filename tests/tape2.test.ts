// parity B16: the tape's extras — the lifted head (hand moves, scrub notes, grains), lifts keeping mute / pan, the
// loop moved by shift + arrows, lift / drop on M1 / M2, memos with the mixer, and the save's round trip.
// run: npx tsx tests/tape2.test.ts
import assert from 'node:assert/strict'
import * as T from '../src/device/tape/takes.ts'
import * as S from '../src/device/tape/store.ts'
import * as X from '../src/device/tape/extras.ts'
import { addBuffer, clearBuffers, getBuffer, restoreBuffer } from '../src/device/tape/buffers.ts'
import {
  BUF_PREFIX,
  STATE_KEY,
  SAVE_VERSION,
  maxTakeId,
  memoryKv,
  readSave,
  referencedBuffers,
  writeSave,
  type Saved,
} from '../src/device/tape/persist.ts'
import { initialModel } from '../src/device/model.ts'

const near = (a: number, b: number, msg?: string): void => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ''} ${a} ≈ ${b}`)
const songTake = (start: number, len: number, track: T.TrackIndex = 0, from = start): T.Take => ({
  id: T.newId(),
  start,
  len,
  layers: [{ kind: 'song', track, from, gain: 1 }],
})
const audioTake = (start: number, len: number, buf: string): T.Take => ({
  id: T.newId(),
  start,
  len,
  layers: [{ kind: 'audio', buf, from: 0, gain: 1 }],
})
const levels: S.Quad = [0.8, 0.8, 0.8, 0.8]

// ---------------------------------------------------------------- the lifted head

{
  // the hand moves the head, never off the tape
  near(X.handHead(10, 4, 64), 14)
  near(X.handHead(2, -8, 64), 0)
  assert.ok(X.handHead(60, 10, 64) < 64)
  near(X.handHead(5, Number.NaN, 64), 5)
  // one full turn of blue = HAND_STEPS steps
  near(X.handHead(0, 1 * X.HAND_STEPS, 1000), 64)

  // notes the head crosses: forward = starts, backward = ends
  const notes = [
    { step: 0, length: 1 },
    { step: 4, length: 2 },
    { step: 8, length: 4 },
  ]
  assert.deepEqual(
    X.scrubNotes(notes, 0, 5).map((n) => n.step),
    [4],
    'forward: the start under the head (not the one at the start position)',
  )
  assert.deepEqual(
    X.scrubNotes(notes, 3, 9).map((n) => n.step),
    [4, 8],
  )
  assert.deepEqual(
    X.scrubNotes(notes, 13, 5.5).map((n) => n.step),
    [4, 8],
    'backward: the ends (6, 12)',
  )
  assert.deepEqual(X.scrubNotes(notes, 5, 5), [], 'no move, no notes')

  // the hand's speed: follows a turn, settles to 0
  let v = 0
  v = X.handVelocity(v, 2, 0.025)
  assert.ok(v > 40, `fast turn → fast hand (${v})`)
  for (let i = 0; i < 40; i++) v = X.handVelocity(v, 0, 0.025)
  assert.equal(v, 0, 'still hand settles')
  near(X.scrubRatio(16, 8), 2)
  near(X.scrubRatio(-8, 8), -1)
  assert.equal(X.scrubRatio(5, 0), 0)

  // grains read the recording under the head at the hand's rate, reversed when going back
  const take = { start: 16 }
  const g = X.grainOf(take, 0, 20, 0.125, 4, 8)!
  near(g.offset, 0.5)
  near(g.rate, 1, 'eight steps a second at 1/8 s a step = real time')
  assert.equal(g.reversed, false)
  const r = X.grainOf(take, 0, 20, 0.125, 4, -16)!
  near(r.offset, 3.5, 'reversed buffer: read from its end')
  near(r.rate, 2)
  assert.equal(r.reversed, true)
  near(X.grainOf(take, 0, 20, 0.125, 4, 1000)!.rate, X.SCRUB_RATE_MAX)
  assert.equal(X.grainOf(take, 0, 20, 0.125, 4, 0), null, 'a still hand plays no grain')
  assert.equal(X.grainOf(take, 0, 60, 0.125, 4, 8), null, 'past the recording')
}

// ---------------------------------------------------------------- lifting several tracks keeps mute / pan

{
  S.resetTape()
  S.useTape.setState({
    lanes: [[songTake(0, 16, 0)], [songTake(0, 16, 1)], [songTake(0, 16, 2)], [songTake(0, 16, 3)]],
  })
  const mix: S.LiftMix = { levels: [0.8, 0.4, 0.8, 0.8], pans: [0, -1, 0.5, 0], muted: [false, false, true, false] }
  assert.ok(S.liftAll(0, 4, [0, 16], mix))
  const clip = S.useTape.getState().clip!
  assert.deepEqual(clip.pans, [0, -1, 0.5, 0])
  assert.deepEqual(clip.muted, [false, false, true, false])
  // the clip's mix (a drop into the sampler): levels, pans, the muted track left out
  const m = X.clipMix(clip)
  near(m[0]!.left, 1)
  near(m[0]!.right, 1)
  near(m[1]!.left, 0.5, 'level 0.4 = half')
  near(m[1]!.right, 0, 'panned hard left')
  assert.equal(m[2], null, 'muted when lifted: out')
  // merge drop leaves the muted track out too
  S.mergeDrop(0, 32)
  const merged = S.useTape.getState().lanes[0].find((t) => t.start === 32)!
  assert.deepEqual(merged.layers.map((l) => (l.kind === 'song' ? l.track : -1)).sort(), [0, 1, 3])
  // a lift with plain levels (as before) still works and carries no pan / mute
  S.useTape.setState({ lanes: [[songTake(0, 16, 0)], [], [], []] })
  assert.ok(S.lift(0, 2, null, levels))
  assert.equal(S.useTape.getState().clip!.pans, undefined)
}

// ---------------------------------------------------------------- shift + ← / → while looping moves the loop

{
  assert.deepEqual(X.movedLoop({ in: 16, out: 48 }, 1), { in: 48, out: 80 })
  assert.deepEqual(X.movedLoop({ in: 16, out: 48 }, -1), { in: 0, out: 32 }, 'never before the start')
  assert.equal(X.movedLoop({ in: 0, out: 32 }, -1), null, 'at the start: nowhere to go')
  assert.deepEqual(X.movedLoop({ in: 64, out: 96 }, 1, 100), { in: 68, out: 100 }, 'stops at the tape end')
  assert.equal(X.movedLoop({ in: null, out: 16 }, 1), null)
  assert.equal(X.movedLoop({ in: 16, out: 16 }, 1), null)
}

// ---------------------------------------------------------------- lift / drop on M1 / M2

{
  S.resetTape()
  S.useTape.setState({ lanes: [[songTake(0, 16, 0)], [songTake(0, 8, 1, 100)], [], []] })
  // hold M1 + lift: M1's clipboard, the main one untouched
  assert.ok(S.lift(0, 2, null, levels, 0))
  assert.equal(S.useTape.getState().clip, null)
  assert.equal(S.useTape.getState().memoClip[0]!.len, 16)
  // hold M2 + lift track 2's take
  assert.ok(S.lift(1, 2, null, levels, 1))
  assert.equal(S.useTape.getState().memoClip[1]!.len, 8)
  // plain lift → the main clipboard
  S.useTape.setState({ lanes: [[songTake(64, 4, 0)], [], [], []] })
  assert.ok(S.lift(0, 65, null, levels))
  assert.equal(S.useTape.getState().clip!.len, 4)
  // hold M1 + drop: M1's take; hold M2 + drop: M2's; plain drop: the main one
  assert.equal(S.drop(2, 0, 0), 16)
  assert.equal(S.drop(3, 0, 1), 8)
  assert.equal(S.drop(3, 40), 4)
  const lanes = S.useTape.getState().lanes
  assert.equal(lanes[2][0].len, 16)
  assert.equal((lanes[3][0].layers[0] as T.SongLayer).from, 100, 'M2 held track 2 material')
  assert.equal(lanes[3][1].start, 40)
  // merge drop from a memo
  assert.equal(S.mergeDrop(0, 100, 1), 8)
  assert.equal(S.drop(0, 0, 1) > 0, true, 'a memo clipboard drops again and again')
}

// ---------------------------------------------------------------- memos with the mixer

{
  const mx = (v: number, p: number): S.MixerMemo => ({
    level: [v, v, v, v],
    pan: [p, p, p, p],
    eq: { low: v, mid: v, high: v, amount: v },
    out: { left: v, right: v, drive: v, release: v },
    fx: [v, v, v, v],
  })
  const a: S.Memo = { speed: 1, recLevel: 0.8, recPan: 0, mixer: mx(0.2, -1) }
  const b: S.Memo = { speed: 2, recLevel: 0.4, recPan: 1, mixer: mx(0.6, 1) }
  const m = X.blendMemo(a, b)
  near(m.speed, 1.5)
  near(m.recLevel, 0.6)
  near(m.recPan, 0.5)
  near(m.mixer!.level[2], 0.4)
  near(m.mixer!.pan[0], 0)
  near(m.mixer!.eq.amount, 0.4)
  near(m.mixer!.out.release, 0.4)
  near(m.mixer!.fx[3], 0.4)
  // only one with a mixer: that one stands
  assert.deepEqual(X.blendMemo(a, { speed: 1, recLevel: 0.8, recPan: 0 }).mixer, a.mixer)
  assert.equal(X.blendMemo({ speed: 1, recLevel: 1, recPan: 0 }, { speed: 1, recLevel: 1, recPan: 0 }).mixer, undefined)
  // the store keeps them
  S.setMemo(0, a)
  assert.deepEqual(S.useTape.getState().memo[0], a)
}

// ---------------------------------------------------------------- the save: a round trip

await (async () => {
  clearBuffers()
  S.resetTape()
  const rec = addBuffer({
    sampleRate: 8000,
    stepSec: 0.125,
    data: [new Float32Array([0.1, 0.2, 0.3, 0.4]), new Float32Array([0.5, 0.6, 0.7, 0.8])],
  })
  const gone = addBuffer({ sampleRate: 8000, stepSec: 0.125, data: [new Float32Array([1])] })
  const clipRec = addBuffer({ sampleRate: 8000, stepSec: 0.125, data: [new Float32Array([0.9])] })
  const slotRec = addBuffer({ sampleRate: 8000, stepSec: 0.125, data: [new Float32Array([0.7])] })
  S.useTape.setState({
    songId: 's1',
    source: null,
    lanes: [[audioTake(0, 16, rec.id)], [songTake(0, 8, 1)], [], []],
    dirty: true,
  })
  S.useTape.setState({
    clip: {
      tracks: [[audioTake(0, 4, clipRec.id)], null, null, null],
      len: 4,
      levels,
      pans: [0, 0.5, 0, 0],
      muted: [false, true, false, false],
    },
  })
  assert.ok(S.lift(1, 1, null, levels, 1))
  S.setMemo(1, { speed: 0.5, recLevel: 0.3, recPan: -0.2 })
  const t = S.useTape.getState()
  const model = initialModel()
  model.mixer.level = [0.1, 0.2, 0.3, 0.4]
  model.mixer.muted = [false, true, false, false]
  model.tape.loop = { in: 16, out: 32, on: true }
  model.tape.speed = 1.5
  const saved: Saved = {
    v: SAVE_VERSION,
    at: 1,
    tape: {
      songId: t.songId,
      source: t.source,
      lanes: t.lanes,
      dirty: t.dirty,
      clip: t.clip,
      memoClip: t.memoClip,
      undo: t.undo,
      redo: t.redo,
      recLevel: t.recLevel,
      recPan: t.recPan,
      memo: t.memo,
    },
    head: 12.5,
    model: {
      songId: 's1',
      mixer: model.mixer,
      tape: { tape: 2, track: 1, loop: model.tape.loop, speed: model.tape.speed, grid: 8 },
    },
    slots: [
      {
        name: 'MY TAPE',
        style: 'vintage',
        saved: {
          songId: 'other',
          source: null,
          lanes: [[audioTake(0, 8, slotRec.id)], [], [], []],
          dirty: true,
          undo: [],
          redo: [],
        },
        mixer: null,
        loop: { in: null, out: null, on: false },
        speed: 1,
      },
    ],
  }
  // every recording something refers to (lanes, the clipboard, the other tape) — not the dropped one
  const need = referencedBuffers(saved)
  assert.deepEqual([...need].sort(), [rec.id, clipRec.id, slotRec.id].sort())
  assert.ok(maxTakeId(saved) >= t.lanes[0][0].id)

  const kv = memoryKv()
  kv.map.set(BUF_PREFIX + gone.id, { id: gone.id }) // a leftover from an older save
  const written = new Set<string>()
  await writeSave(kv, saved, getBuffer, written)
  assert.ok(kv.map.has(STATE_KEY))
  assert.ok(kv.map.has(BUF_PREFIX + rec.id))
  assert.ok(!kv.map.has(BUF_PREFIX + gone.id), 'what nothing refers to is dropped')
  assert.equal(written.size, 3)
  // a second write doesn't write the recordings again
  let sets = 0
  const counting = { ...kv, set: async (k: string, v: unknown) => ((sets += 1), kv.set(k, v)) }
  await writeSave(counting, saved, getBuffer, written)
  assert.equal(sets, 1, 'only the state record')

  // power off: memory is gone. power on: everything back as it was
  clearBuffers()
  const back = await readSave(kv)
  assert.ok(back)
  assert.deepEqual(back!.saved.tape.lanes, saved.tape.lanes)
  assert.deepEqual(back!.saved.tape.clip, saved.tape.clip, 'the clipboard survives power-off [FW 1.2.5]')
  assert.deepEqual(back!.saved.tape.memoClip, saved.tape.memoClip)
  assert.deepEqual(back!.saved.tape.memo, saved.tape.memo)
  assert.deepEqual(back!.saved.model.mixer.level, [0.1, 0.2, 0.3, 0.4])
  assert.deepEqual(back!.saved.model.mixer.muted, [false, true, false, false])
  assert.deepEqual(back!.saved.model.tape.loop, { in: 16, out: 32, on: true })
  near(back!.saved.model.tape.speed, 1.5)
  near(back!.saved.head, 12.5)
  assert.equal(back!.saved.slots[0].name, 'MY TAPE')
  assert.equal(back!.saved.slots[0].style, 'vintage')
  assert.equal(back!.buffers.length, 3)
  for (const b of back!.buffers) restoreBuffer(b)
  const r = getBuffer(rec.id)!
  assert.deepEqual([...r.data[1]], [...rec.data[1]], 'the recorded audio itself')
  near(r.stepSec, 0.125)
  // new recordings never reuse a restored id
  const fresh = addBuffer({ sampleRate: 8000, stepSec: 0.125, data: [new Float32Array([0])] })
  assert.ok(![rec.id, clipRec.id, slotRec.id].includes(fresh.id))
  // new takes start past the restored ones
  T.bumpIds(maxTakeId(back!.saved) + 50)
  assert.ok(T.newId() > maxTakeId(back!.saved) + 50)

  // nothing saved / another version: nothing to restore
  assert.equal(await readSave(memoryKv()), null)
  const old = memoryKv()
  await old.set(STATE_KEY, { ...saved, v: 999 })
  assert.equal(await readSave(old), null)
})()

console.log('tape2: ok')
