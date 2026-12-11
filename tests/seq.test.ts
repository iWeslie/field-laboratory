// parity B7: the seven sequencers' note engines (src/device/seq), driven the way the runtime clock drives them:
// key gestures with a clock context, then collect() over windows of steps. pure: no audio, no stores.
// run: npx tsx tests/seq.test.ts
import assert from 'node:assert/strict'
import {
  Detents,
  ROOT,
  SEQ_IDS,
  TRIGGERS,
  forTicks,
  hitsBefore,
  triggerHit,
  type Engine,
  type SeqCtx,
  type SeqNote,
} from '../src/device/seq/common.ts'
import { PatternEngine, patternDefaults } from '../src/device/seq/pattern.ts'
import { EndlessEngine, endlessDefaults } from '../src/device/seq/endless.ts'
import { ArpEngine, arpDefaults, arpOrder } from '../src/device/seq/arpeggio.ts'
import { FingerEngine, fingerDefaults, patternOfKey } from '../src/device/seq/finger.ts'
import { HoldEngine, holdDefaults, holdPeriod } from '../src/device/seq/hold.ts'
import { SketchEngine, sketchDefaults } from '../src/device/seq/sketch.ts'
import { TombolaEngine, tombolaDefaults } from '../src/device/seq/tombola.ts'
import { freshSet, resetSeqMemory, sets } from '../src/device/seq/store.ts'

const ctx = (now: number, o: Partial<SeqCtx> = {}): SeqCtx => ({
  now,
  next: Math.ceil(now - 1e-6),
  stepSec: 0.125,
  tape: false,
  drum: false,
  ...o,
})
const run = (e: Engine, from: number, to: number, o: Partial<SeqCtx> = {}): SeqNote[] => {
  const out: SeqNote[] = []
  // the runtime collects in ~1-step windows
  for (let t = from; t < to; t += 1) e.collect(t, Math.min(to, t + 1), ctx(t, o), out)
  return out.sort((a, b) => a.at - b.at)
}
const near = (a: number, b: number, msg = ''): void => assert.ok(Math.abs(a - b) < 1e-6, `${msg} ${a} ≈ ${b}`)
const DT = 0.04 // one detent

// ---------------------------------------------------------------- common

assert.deepEqual(SEQ_IDS, ['arpeggio', 'endless', 'finger', 'hold', 'pattern', 'sketch', 'tombola'])
assert.equal(TRIGGERS[0], 15) // all hits first
assert.equal(TRIGGERS.length, 15)
assert.ok(triggerHit(0b1011, 0) && !triggerHit(0b1011, 1) && triggerHit(0b1011, 2))
assert.equal(hitsBefore(4, 0b1011), 3)
assert.equal(hitsBefore(6, 0b1011), 4)
assert.equal(hitsBefore(-4, 0b1011), -3)
{
  // straight ticks, then swung off-beats (75% = half a unit late)
  const at: number[] = []
  forTicks(0, 4, 0, 1, 0.5, (_n, t) => at.push(t))
  assert.deepEqual(at, [0, 1, 2, 3])
  const sw: number[] = []
  forTicks(0, 4, 0, 1, 0.75, (_n, t) => sw.push(t))
  assert.deepEqual(sw, [0, 1.5, 2, 3.5])
  const d = new Detents()
  assert.equal(d.take('k', 0.03), 0)
  assert.equal(d.take('k', 0.03), 1)
  assert.equal(d.take('k', -0.1), -2)
}

// ---------------------------------------------------------------- pattern

{
  const e = new PatternEngine(patternDefaults())
  // empty: keys play the sound as usual
  assert.equal(e.keyDown(ROOT, 96, ctx(0), false), false)
  // shift + keys write at the cursor and step on
  assert.ok(e.keyDown(ROOT, 96, ctx(0), true))
  assert.ok(e.keyDown(ROOT + 4, 96, ctx(0), true))
  assert.ok(e.keyDown(ROOT + 7, 96, ctx(0), true))
  assert.equal(e.cursor, 3)
  assert.deepEqual(e.data.steps.slice(0, 3), [[ROOT], [ROOT + 4], [ROOT + 7]])
  assert.equal(e.drain().on.length, 3) // each written note is heard
  // writing the same note again at a step takes it out
  e.cursor = 1
  e.keyDown(ROOT + 4, 96, ctx(0), true)
  assert.deepEqual(e.data.steps[1], [])
  e.cursor = 1
  e.keyDown(ROOT + 4, 96, ctx(0), true)
  e.drain()
  // length 4 via the gray knob (12 detents down from 16)
  e.turn(2, false, -12 * DT, ctx(0))
  assert.equal(e.data.len, 4)
  // c plays as written, e transposes by 4
  assert.ok(e.keyDown(ROOT, 96, ctx(0), false))
  let notes = run(e, 0, 8)
  assert.deepEqual(
    notes.map((n) => [n.at, n.key]),
    [
      [0, ROOT],
      [1, ROOT + 4],
      [2, ROOT + 7],
      [4, ROOT],
      [5, ROOT + 4],
      [6, ROOT + 7],
    ],
  )
  e.keyDown(ROOT + 4, 96, ctx(8), false)
  notes = run(e, 8, 12)
  assert.deepEqual(
    notes.map((n) => n.key),
    [ROOT + 4, ROOT + 8, ROOT + 11],
  )
  // letting go stops it and silences
  e.keyUp(ROOT + 4, ctx(12))
  e.keyUp(ROOT, ctx(12))
  assert.equal(e.running(), false)
  assert.equal(e.drain().all, true)
  // hold (orange) latches: it keeps playing after the keys are up
  e.turn(3, false, DT, ctx(12))
  assert.equal(e.data.hold, true)
  e.keyDown(ROOT, 96, ctx(12), false)
  e.keyUp(ROOT, ctx(12))
  assert.ok(e.running())
  assert.equal(run(e, 12, 16).length, 3)
  // swing (ochre) moves the off-beat steps
  e.data.swing = 0.75
  const sw = run(e, 16, 20)
  near(sw[1].at, 17.5, 'swung step 2')
  // shifted: offset notes +1, move section rotates, erase clears under the cursor
  e.turn(1, true, DT, ctx(20))
  assert.deepEqual(e.data.steps.slice(0, 3), [[ROOT + 1], [ROOT + 5], [ROOT + 8]])
  e.turn(2, true, DT, ctx(20))
  assert.deepEqual(e.data.steps.slice(0, 4), [[], [ROOT + 1], [ROOT + 5], [ROOT + 8]])
  e.cursor = 1
  e.turn(0, true, DT, ctx(20))
  assert.deepEqual(e.data.steps[1], [])
  assert.equal(e.cursor, 2)
  // drum mode: no transposition
  const d = new PatternEngine(patternDefaults())
  d.keyDown(0, 96, ctx(0, { drum: true }), true)
  d.keyDown(5, 96, ctx(0, { drum: true }), false)
  assert.equal(run(d, 0, 1, { drum: true })[0].key, 0)
  // the tape playing: a fresh run locks to the bar grid (origin 0), not the key press
  const t = new PatternEngine(patternDefaults())
  t.keyDown(ROOT, 96, ctx(0), true)
  t.keyDown(ROOT, 96, ctx(37.3, { tape: true }), false)
  assert.equal(t.origin, 0)
  assert.equal(t.stepAt(48.5), 0)
  // RETRIG starts at step 1 on the next 16th
  t.data.mode = 1
  t.keyDown(ROOT + 2, 96, ctx(37.3, { tape: true }), false)
  assert.equal(t.origin, 38)
}

// ---------------------------------------------------------------- endless

{
  const e = new EndlessEngine(endlessDefaults())
  assert.equal(e.keyDown(3, 96, ctx(0), false), false)
  // shift + keys add steps; keys pressed together make a chord step
  e.keyDown(3, 96, ctx(0), true)
  e.keyUp(3, ctx(0))
  e.keyDown(5, 96, ctx(0), true)
  e.keyDown(8, 96, ctx(0), true)
  e.keyUp(5, ctx(0))
  e.keyUp(8, ctx(0))
  e.keyDown(10, 96, ctx(0), true)
  e.keyUp(10, ctx(0))
  assert.deepEqual(e.data.steps, [[3], [5, 8], [10]])
  e.drain()
  // 1/8 notes (2 steps each), transposed from the first note
  e.keyDown(5, 96, ctx(0), false)
  const n = run(e, 0, 12)
  assert.deepEqual(
    n.map((x) => [x.at, x.key]),
    [
      [0, 5],
      [2, 7],
      [2, 10],
      [4, 12],
      [6, 5],
      [8, 7],
      [8, 10],
      [10, 12],
    ],
  )
  // trigger pattern ●–●● rests on the second slot
  e.data.trig = TRIGGERS.indexOf(0b1011)
  const tr = run(e, 12, 20)
  assert.deepEqual(
    tr.map((x) => x.at),
    [12, 12, 14, 16],
  ) // slot 2 of 4 (n = 9) rests
  e.data.trig = 0
  // direction backward
  e.data.dir = 1
  e.keyUp(5, ctx(20))
  e.keyDown(3, 96, ctx(20), false)
  assert.deepEqual(
    run(e, 20, 26).map((x) => x.key),
    [10, 5, 8, 3],
  )
  e.data.dir = 0
  e.keyUp(3, ctx(26))
  // shift + ← takes the last step off, ● clears
  e.back(ctx(26))
  assert.equal(e.data.steps.length, 2)
  // up to 999 steps
  for (let i = 0; i < 1200; i++) {
    e.keyDown(0, 96, ctx(0), true)
    e.keyUp(0, ctx(0))
  }
  assert.equal(e.data.steps.length, 999)
  e.clear()
  assert.equal(e.data.steps.length, 0)
  // manual mode: each key press plays the next step now
  e.keyDown(0, 96, ctx(0), true)
  e.keyUp(0, ctx(0))
  e.keyDown(4, 96, ctx(0), true)
  e.keyUp(4, ctx(0))
  e.drain()
  e.turn(0, true, DT, ctx(0))
  assert.equal(e.data.manual, true)
  e.keyDown(0, 96, ctx(1), false)
  e.keyUp(0, ctx(1))
  e.keyDown(2, 96, ctx(2), false)
  const m = e.drain().on
  assert.deepEqual(
    m.map((x) => x.key),
    [0, 6],
  )
  assert.equal(run(e, 2, 10).length, 0)
}

// ---------------------------------------------------------------- arpeggio

{
  assert.deepEqual(arpOrder([7, 3, 5], 0), [3, 5, 7])
  assert.deepEqual(arpOrder([7, 3, 5], 1), [7, 5, 3])
  assert.deepEqual(arpOrder([7, 3, 5, 9], 2), [3, 5, 7, 9, 7, 5])
  assert.deepEqual(arpOrder([7, 3, 5], 5), [7, 3, 5])
  const e = new ArpEngine(arpDefaults())
  e.keyDown(7, 96, ctx(0), false)
  e.keyDown(3, 96, ctx(0), false)
  e.keyDown(5, 96, ctx(0), false)
  // 1/8 by default: up, every 2 steps, gate 12/16
  const n = run(e, 0, 12)
  assert.deepEqual(
    n.map((x) => [x.at, x.key]),
    [
      [0, 3],
      [2, 5],
      [4, 7],
      [6, 3],
      [8, 5],
      [10, 7],
    ],
  )
  near(n[0].len, 1.5)
  // note value 1/16 (blue)
  e.turn(0, false, DT, ctx(12))
  assert.equal(e.unit(), 1)
  // type down (shift + ochre)
  e.turn(1, true, DT, ctx(12))
  assert.equal(e.data.type, 1)
  // ALL: a new key restarts the run at the next 16th
  e.keyDown(9, 96, ctx(12.4), false)
  assert.equal(e.origin, 13)
  assert.deepEqual(
    run(e, 13, 17).map((x) => x.key),
    [9, 7, 5, 3],
  )
  // releasing everything stops (hold off); with hold the chord stays
  for (const k of [7, 3, 5, 9]) e.keyUp(k, ctx(17))
  assert.equal(e.running(), false)
  e.turn(3, false, DT, ctx(17))
  e.keyDown(2, 96, ctx(17), false)
  e.keyDown(4, 96, ctx(17), false)
  e.keyUp(2, ctx(17))
  e.keyUp(4, ctx(17))
  assert.ok(e.running())
  assert.equal(run(e, 17, 21).length, 4)
  // pause (shift + gray, left): some triggers rest
  e.data.pause = -10
  assert.equal(run(e, 21, 40).length, 0)
  e.data.pause = 0
}

// ---------------------------------------------------------------- finger

{
  assert.equal(patternOfKey(12), 0)
  assert.equal(patternOfKey(13), null)
  assert.equal(patternOfKey(23), 6)
  assert.equal(patternOfKey(5), null)
  const e = new FingerEngine(fingerDefaults(true))
  // drum: pattern 1 is a beat to start from — kick on 1 and 9
  assert.equal(e.keyDown(12, 96, ctx(0, { drum: true }), false), true)
  const n = run(e, 0, 16, { drum: true })
  assert.deepEqual(
    n.filter((x) => x.key === 0).map((x) => x.at),
    [0, 8],
  )
  // a lower key while it runs is written at the nearest step (and heard now)
  e.keyDown(9, 96, ctx(5.2, { drum: true }), false)
  assert.ok(e.data.pats[0].steps[5].includes(9))
  assert.equal(e.drain().on[0].key, 9)
  // JOIN: a second pattern key plays along as B
  e.keyDown(14, 96, ctx(6, { drum: true }), false)
  assert.deepEqual(e.active, [0, 1])
  e.keyUp(14, ctx(7))
  assert.deepEqual(e.active, [0])
  // SWAP replaces, FILL comes back on release
  e.data.mode = 1
  e.keyDown(14, 96, ctx(7), false)
  assert.deepEqual(e.active, [1])
  e.keyDown(12, 96, ctx(7), false)
  e.data.mode = 2
  e.keyDown(16, 96, ctx(8), false)
  assert.deepEqual(e.active, [2])
  e.keyUp(16, ctx(9))
  assert.deepEqual(e.active, [0])
  // nothing running: lower keys play as usual
  e.keyUp(12, ctx(9))
  e.keyUp(14, ctx(9))
  assert.equal(e.running(), false)
  assert.equal(e.keyDown(3, 96, ctx(9), false), false)
  // synth version starts empty; length up to 32
  const s = new FingerEngine(fingerDefaults(false))
  assert.ok(s.data.pats.every((p) => p.steps.every((x) => !x.length)))
  s.turn(2, false, 40 * DT, ctx(0))
  assert.equal(s.pat().len, 32)
}

// ---------------------------------------------------------------- hold

{
  const e = new HoldEngine(holdDefaults())
  // keys below the break point (12) make a chord that keeps sounding
  e.keyDown(0, 96, ctx(0.5), false)
  e.keyDown(4, 96, ctx(0.5), false)
  e.keyDown(7, 96, ctx(0.5), false)
  e.keyUp(0, ctx(1))
  e.keyUp(4, ctx(1))
  e.keyUp(7, ctx(1))
  assert.deepEqual(
    [...e.sounding].sort((a, b) => a - b),
    [0, 4, 7],
  )
  const now = e.drain()
  assert.deepEqual(
    now.on.map((x) => x.key),
    [0, 4, 7],
  )
  near(now.on[0].len, 32 - 0.5)
  // re-struck every period so it never times out
  assert.equal(holdPeriod(0.125), 16)
  assert.equal(holdPeriod(0.05), 32)
  assert.deepEqual(
    run(e, 1, 70).map((x) => x.at),
    [16, 16, 16, 32, 32, 32, 48, 48, 48, 64, 64, 64],
  )
  // a key above the break point transposes it
  e.keyDown(15, 96, ctx(70), false)
  const t = e.drain()
  assert.deepEqual(
    t.cut.sort((a, b) => a - b),
    [0, 4],
  ) // 7 is in both chords: it keeps sounding
  assert.deepEqual(
    t.on.map((x) => x.key),
    [3, 10],
  )
  // a new chord replaces the old one (poly)
  e.keyDown(2, 96, ctx(71), false)
  e.keyUp(2, ctx(71))
  assert.deepEqual(e.data.chord, [2])
  // ● clears
  e.clear(ctx(72))
  assert.equal(e.running(), false)
  // mono keeps one note
  e.turn(1, false, -DT, ctx(72))
  e.keyDown(1, 96, ctx(72), false)
  e.keyDown(3, 96, ctx(72), false)
  assert.deepEqual(e.data.chord, [3])
}

// ---------------------------------------------------------------- sketch

{
  const e = new SketchEngine(sketchDefaults())
  // the example drawing: the circle and the vertical spoke cross the middle column (several pitches at once)
  const cols = e.columns(false)
  assert.equal(cols.length, 16)
  assert.ok(cols[8].length >= 2)
  assert.equal(cols[0].length, 0)
  e.keyDown(ROOT, 96, ctx(0), false)
  const n = run(e, 0, 16)
  assert.ok(n.length > 0)
  assert.ok(
    n.every((x) => x.at >= 5 && x.at < 11),
    'notes only where the drawing is',
  )
  e.keyUp(ROOT, ctx(16))
  // drawing: a flat line across the canvas plays one long note per sweep
  const f = new SketchEngine({ ...sketchDefaults(), strokes: [] })
  f.data.pen = [0, 0.5]
  for (let i = 0; i < 50; i++) f.turn(0, false, 0.02, ctx(0))
  assert.equal(f.data.strokes.length, 1)
  f.keyDown(ROOT + 2, 96, ctx(0), false)
  const line = run(f, 0, 32)
  assert.deepEqual(
    line.map((x) => [x.at, x.key]),
    [
      [0, ROOT + 2],
      [16, ROOT + 2],
    ],
  )
  near(line[0].len, 16 * 0.98)
  // divider ×2 (shift + ochre): two sweeps per bar
  f.turn(1, true, DT, ctx(32))
  assert.equal(f.sweep(), 8)
  // erase (shift + blue) rubs the line out where the pen passes
  f.data.pen = [0.2, 0.5]
  for (let i = 0; i < 10; i++) f.turn(0, true, 0.02, ctx(32))
  assert.ok(f.data.strokes.length >= 2)
  // move y lowers the whole drawing (and its pitch)
  const before = f.columns(false)[15][0]
  f.turn(3, false, 0.1, ctx(32))
  assert.ok(f.columns(false)[15][0] < before)
}

// ---------------------------------------------------------------- tombola

{
  const e = new TombolaEngine(tombolaDefaults())
  assert.equal(e.running(), false)
  e.keyDown(ROOT, 96)
  e.keyDown(ROOT + 4, 96)
  assert.ok(e.running())
  // dropped from the centre, they fall and hit the walls: notes with their keys, louder for harder hits
  const n = run(e, 0, 64)
  assert.ok(n.length >= 2, `wall hits ${n.length}`)
  assert.ok(n.every((x) => x.key === ROOT || x.key === ROOT + 4))
  assert.ok(n.every((x) => x.vel >= 20 && x.vel <= 127))
  assert.equal(e.balls.length, 2)
  assert.ok(e.snapAt(32) !== null)
  // open the drum all the way: the balls fall out
  e.data.shape = 1
  run(e, 64, 400)
  assert.equal(e.balls.length, 0)
  assert.equal(e.running(), false)
  // knobs: speed −10..10, g-force 0..20
  e.turn(0, false, 20 * DT, ctx(0))
  assert.equal(e.data.speed, 10)
  e.turn(0, true, 0.1, ctx(0))
  assert.equal(e.manual, true)
  e.turn(1, false, -40 * DT, ctx(0))
  assert.equal(e.data.g, 0)
}

// ---------------------------------------------------------------- memory

{
  // synth and drum keep separate sequencers
  assert.notEqual(sets.synth.pattern, sets.drum.pattern)
  sets.synth.pattern.data.steps[0] = [ROOT]
  assert.deepEqual(sets.drum.pattern.data.steps[0], [])
  // the drum finger starts with beats, the synth one empty
  assert.ok(sets.drum.finger.data.pats[0].steps[0].length > 0)
  assert.equal(sets.synth.finger.data.pats[0].steps[0].length, 0)
  // stored data of the wrong shape falls back to defaults
  const f = freshSet('synth', { pattern: { steps: 'x' } as never })
  assert.equal(f.pattern.data.steps.length, 16)
  resetSeqMemory()
  assert.deepEqual(sets.synth.pattern.data.steps[0], [])
}

console.log('seq tests ok')
