// parity B8: mixer, master and tempo pages — tap tempo, the knob scales, the metronome's click plan, po sync,
// the eq amount / toggles and the master out stage as heard, the sound path's warnings, the model's new fields.
// run: npx tsx tests/mixer.test.ts (audio is checked in the browser, see the B8/B9 report)
import assert from 'node:assert/strict'
import * as M from '../src/device/model.ts'
import * as X from '../src/device/mixer/pure.ts'
import { EQ_AMOUNT_REST, OUT_REST, driveDb, eqEffective, outGain, releaseSec } from '../src/audio/master.ts'

const near = (a: number, b: number, eps = 1e-6): void => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`)

// tap tempo: the mean interval of the run; a long gap starts a new run
assert.equal(X.tapTempo([]), null)
assert.equal(X.tapTempo([1000]), null)
assert.equal(X.tapTempo([0, 500]), 120)
assert.equal(X.tapTempo([0, 500, 1000, 1500]), 120)
assert.equal(X.tapTempo([0, 500, 5000, 5600]), 100)
let taps: number[] = []
for (const t of [0, 400, 800, 1200, 1600, 2000, 2400]) taps = X.pushTap(taps, t)
assert.equal(taps.length, X.TAP_KEEP)
assert.equal(X.tapTempo(taps), 150)
taps = X.pushTap(taps, 9000)
assert.deepEqual(taps, [9000])
// out of range taps clamp
assert.equal(X.tapTempo([0, 5]), X.BPM_MAX)

// bpm knob: whole bpm coarse, tenths fine, clamped
assert.equal(X.turnBpm(120, 0.05, false), 125)
assert.equal(X.turnBpm(120, 0.01, true), 120.1)
assert.equal(X.turnBpm(41, -1, false), X.BPM_MIN)
assert.equal(X.bpmLabel(120), '120')
assert.equal(X.bpmLabel(120.5), '120.5')
assert.equal(X.nudged(100, 1), 104)
assert.equal(X.nudged(100, -1), 96)
assert.equal(X.nudged(100, 0), 100)

// sync modes: ochre steps free → beat → midi → po, 1/16 reads as po; po splits the output
assert.equal(X.stepSync('free', 1), 'beat')
assert.equal(X.stepSync('free', 3), 'po')
assert.equal(X.stepSync('po', 1), 'po')
assert.equal(X.stepSync('sixteenth', -1), 'midi')
assert.equal(X.stepSync('free', -1), 'free')
assert.ok(X.syncKnob('free') < X.syncKnob('beat') && X.syncKnob('midi') < X.syncKnob('po'))
assert.equal(X.syncKnob('sixteenth'), X.syncKnob('po'))
assert.ok(X.splitsOutput('po') && X.splitsOutput('sixteenth') && !X.splitsOutput('beat'))

// metronome: a click per beat, the accent on the bar; po pulses per 8th, 1/16 sync per step
assert.equal(X.clickAt(0), 'bar')
assert.equal(X.clickAt(4), 'beat')
assert.equal(X.clickAt(16), 'bar')
assert.equal(X.clickAt(2), null)
assert.equal(X.clickAt(4.5), null)
assert.ok(X.pulseAt(2, 'po') && !X.pulseAt(3, 'po') && X.pulseAt(3, 'sixteenth') && !X.pulseAt(2, 'free'))
assert.equal(X.clickGain(0), 0)
assert.ok(X.clickGain(1) > X.clickGain(0.5))

// speed knob ↔ tape speed range
near(X.speedKnob(X.SPEED_MIN), 0)
near(X.speedKnob(X.SPEED_MAX), 1)
near(X.speedKnob(9), 1)

// eq amount / toggles as heard: the resting amount is the song's eq exactly, 0 = clean, off = flat
near(eqEffective(0.9, 0, { amount: EQ_AMOUNT_REST, on: true, bands: [true, true, true] }), 0.9)
near(eqEffective(0.9, 0, { amount: 0, on: true, bands: [true, true, true] }), 0.5)
near(eqEffective(0.1, 1, { amount: EQ_AMOUNT_REST, on: true, bands: [true, false, true] }), 0.5)
near(eqEffective(0.1, 2, { amount: EQ_AMOUNT_REST, on: false, bands: [true, true, true] }), 0.5)
assert.ok(eqEffective(0.9, 0, { amount: 1, on: true, bands: [true, true, true] }) > 0.9)

// master out: rest = unity, drive 0 db at rest, release 0.25 s at rest
near(outGain(OUT_REST.left), 1)
near(outGain(0), 0)
near(driveDb(OUT_REST.drive), 0)
assert.ok(driveDb(1) > 10)
near(releaseSec(OUT_REST.release), 0.25, 1e-3)
assert.ok(releaseSec(0) < releaseSec(1))

// the model's defaults match the master's rest (so a fresh device sounds like before B8)
const m = M.initialModel()
assert.equal(m.mixer.eq.amount, EQ_AMOUNT_REST)
assert.deepEqual(m.mixer.eq.bands, [true, true, true])
assert.equal(m.mixer.out.left, OUT_REST.left)
assert.equal(m.mixer.out.right, OUT_REST.right)
assert.equal(m.mixer.out.drive, OUT_REST.drive)
assert.equal(m.mixer.out.release, OUT_REST.release)
assert.equal(m.tempo.sync, 'free')
assert.equal(m.tempo.metronome.on, false)

// sound path warnings: a stage at zero (or muted) is flagged
assert.deepEqual(
  X.pathWarnings({ sound: 0.8, track: 0.8, trackMuted: false, eqSilent: false, left: 0.8, right: 0.8 }),
  [],
)
assert.deepEqual(X.pathWarnings({ sound: 0, track: 0, trackMuted: false, eqSilent: true, left: 0, right: 0 }), [
  'sound',
  'track',
  'eq',
  'master',
])
assert.deepEqual(X.pathWarnings({ sound: 0.5, track: 0.5, trackMuted: true, eqSilent: false, left: 0, right: 0.3 }), [
  'track',
])

console.log('mixer: all ok')
