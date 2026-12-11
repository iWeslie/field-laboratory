// parity B11 + B12: input / output / com / help and polish — velocity curves and strikes, the system settings list,
// the loop bpm, the 6-minute tape, tape styles + the eight tapes, the master compressor's cc scales, wav files, the
// simulated fm radio, sampling's threshold and the sampled drum kit, user samples, midi received by the virtual
// device, the quick help. no microphone anywhere: sampling is fed by arrays.
// run: npx tsx tests/io.test.ts
import assert from 'node:assert/strict'
import * as X from '../src/device/io/pure.ts'
import { COMP_REST, STYLE_REST } from '../src/audio/master.ts'
import { readWavHeader, toInt16, wavFromInt16 } from '../src/audio/wav.ts'
import { FM_MAX, FM_MIN, PROGRAM_SEC, STATIONS, nextStation, radioMix, stationProgram } from '../src/audio/inputbus.ts'
import { addSample, clearSamples, getSample, USER_PREFIX } from '../src/audio/samples.ts'
import { renderRecording } from '../src/device/drum/render.ts'
import { samplerPlayback } from '../src/device/drum/kits.ts'
import * as S from '../src/device/tape/store.ts'
import * as T from '../src/device/tape/takes.ts'
import { quickHelp, GUIDE } from '../src/device/io/help.ts'

const near = (a: number, b: number, eps = 1e-6): void => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`)

// ---------------------------------------------------------------- velocity [FW 1.3.2]
assert.equal(X.velocityOf('off', 0.1), X.FIXED_VELOCITY)
assert.equal(X.velocityOf('off', 1), X.FIXED_VELOCITY)
assert.equal(X.velocityOf('soft', null), X.FIXED_VELOCITY)
for (const m of ['soft', 'hard'] as const) {
  assert.ok(X.velocityOf(m, 0) >= 1 && X.velocityOf(m, 1) === 127, m)
  let prev = 0
  for (let s = 0; s <= 1.0001; s += 0.1) {
    const v = X.velocityOf(m, s)
    assert.ok(v >= prev, `${m} rises`)
    prev = v
  }
}
// soft reaches loud notes with a gentler strike than hard
assert.ok(X.velocityOf('soft', 0.4) > X.velocityOf('hard', 0.4) + 30)
// strikes: pressure from pens / touch, else the spot on the key, else the speed, else the middle
near(X.strikeOf({ pointerType: 'pen', pressure: 0.9 }), 0.9)
near(X.strikeOf({ pointerType: 'mouse', pressure: 0.5, yFrac: 1 }), 1)
assert.ok(X.strikeOf({ pointerType: 'mouse', pressure: 0.5, yFrac: 0 }) < 0.2)
assert.ok(X.strikeOf({ pointerType: 'touch', pressure: 0.5, yFrac: null, speed: 3 }) === 1)
near(X.strikeOf({}), 0.75)

// ---------------------------------------------------------------- system settings [M pp.58–60]
assert.deepEqual(
  X.SETTINGS.map((s) => s.name),
  ['KEYBOARD', 'SYSTEM', 'MIDI', 'CLOCK', 'BATTERY', 'MONITOR'],
)
assert.deepEqual(
  X.SETTINGS[1].params.map((p) => p.label),
  ['BRIGHTNESS', 'COUNTRY', 'INPUT', 'POWER OFF', 'COUNT IN', 'USB MODE'],
)
const vel = X.SETTINGS[0].params[0]
assert.equal(X.stepValue(vel, 'off', 1), 'soft')
assert.equal(X.stepValue(vel, 'soft', 5), 'hard')
assert.equal(X.stepValue(vel, 'soft', -5), 'off')
assert.equal(X.valueText(vel, 'off'), 'OFF')
const bright = X.SETTINGS[1].params[0]
assert.equal(X.stepValue(bright, 100, 1), 105)
assert.equal(X.stepValue(bright, 125, 3), 125)
assert.equal(X.stepValue(bright, 25, -1), 25)
const countIn = X.SETTINGS[1].params[4]
assert.equal(X.valueText(countIn, true), 'ON')
assert.equal(X.stepValue(countIn, true, 1), false)
const cents = X.SETTINGS[0].params[1]
assert.equal(X.valueText(cents, 3), '+3')
assert.equal(X.valueText(cents, -1), '-1')
assert.ok(X.passes('BOTH', 'in') && X.passes('IN', 'in') && !X.passes('OUT', 'in') && !X.passes('OFF', 'out'))
assert.deepEqual(X.fmBand('JAPAN'), [76, 95])
assert.deepEqual(X.fmBand('WORLD'), [FM_MIN, FM_MAX])

// ---------------------------------------------------------------- the tape: 6 minutes, loop bpm, styles
assert.equal(X.tapeSteps(120), 2880) // 6 min × 2 beats / s × 4 steps
assert.equal(X.tapeSteps(60), 1440)
// a one-bar loop at 120 reads 120; at half tape speed the loop plays at 60 → reads as half a bar at 120
assert.equal(X.loopBpm(16, 120, 1), 120)
assert.equal(X.loopBpm(32, 120, 1), 120)
assert.equal(X.loopBpm(16, 100, 1), 100)
assert.equal(X.loopBpm(16, 120, 0.5), 120)
assert.equal(X.loopBpm(12, 120, 1), 160)
assert.equal(X.loopBpm(0, 120, 1), null)
assert.deepEqual(X.STYLE_SHAPE.studio, STYLE_REST)
for (const s of X.TAPE_STYLES) assert.ok(X.STYLE_NAME[s] && X.STYLE_SHAPE[s].top > 1000)
assert.equal(X.STYLE_SHAPE.disc.wow, 0)
assert.ok(X.STYLE_SHAPE.porta.wow > X.STYLE_SHAPE.vintage.wow && X.STYLE_SHAPE.vintage.wow > X.STYLE_SHAPE.studio.wow)

// nothing lands past the end of the tape
S.resetTape()
S.setTapeLimit(64)
const take = (start: number, len: number): T.Take => ({
  id: T.newId(),
  start,
  len,
  layers: [{ kind: 'audio', buf: 'x', from: 0, gain: 1 }],
})
S.recordTakes(0, [take(48, 32)])
const lane = S.useTape.getState().lanes[0]
assert.equal(lane.length, 1)
near(T.end(lane[0]), 64)
near(S.tapeEnd(), 64)
const trimmed = S.trimLanes([[take(0, 10), take(60, 10)], [], [], []] as T.Lanes, 64)
assert.equal(trimmed[0].length, 2)
near(T.end(trimmed[0][1]), 64)
S.setTapeLimit(Infinity)
S.resetTape()

// ---------------------------------------------------------------- master compressor (cc 74–77)
const rest = X.compressorFromCc([null, null, null, null])
near(rest.threshold, COMP_REST.threshold, 1e-9)
near(rest.ratio, COMP_REST.ratio, 0.3)
near(rest.attack, COMP_REST.attack, 0.001)
near(rest.release, COMP_REST.release, 0.01)
const hard = X.compressorFromCc([0, 127, 0, 127])
assert.equal(hard.threshold, -40)
assert.equal(hard.ratio, 20)
assert.ok(hard.attack < 0.001 && hard.release > 1)

// ---------------------------------------------------------------- mixdown: wav files, the clock
const l = toInt16(new Float32Array([0, 0.5, -1, 2]))
assert.deepEqual([...l], [0, 16384, -32768, 32767])
const blob = wavFromInt16([l, l], [l, l], 48000)
const head = readWavHeader(await blob.arrayBuffer())
assert.deepEqual(head, { channels: 2, sampleRate: 48000, bits: 16, frames: 8 })
assert.equal(blob.size, 44 + 8 * 4)
assert.equal(X.clockText(225), '3:45')
assert.equal(X.clockText(0), '0:00')
assert.equal(X.SIDE_SECONDS, 360)

// ---------------------------------------------------------------- the fm radio (ours)
const st = STATIONS[2]
assert.equal(radioMix(st.mhz).station, 2)
near(radioMix(st.mhz).signal, 1)
assert.equal(radioMix(st.mhz + 0.5).signal, 0)
assert.ok(radioMix(st.mhz + 0.05).signal > 0.3 && radioMix(st.mhz + 0.05).signal < 1)
assert.equal(nextStation(90), STATIONS[1].mhz)
assert.equal(nextStation(107), STATIONS[0].mhz)
for (const s of STATIONS) {
  const p = stationProgram(s.kind, 8000, 1)
  assert.equal(p.length, PROGRAM_SEC * 8000)
  let peak = 0
  for (const v of p) peak = Math.max(peak, Math.abs(v))
  assert.ok(peak > 0.05 && peak <= 1.2, `${s.kind} sounds (${peak})`)
  assert.ok(p[0] === 0)
}

// ---------------------------------------------------------------- user samples, the sampled drum kit
clearSamples()
const n = 24 * 1000
const left = new Float32Array(n)
for (let i = 0; i < n; i++) left[i] = Math.sin(i / 10) * 0.5
const u = addSample({ name: 'TEST', sampleRate: 24000, left, right: left, root: 60 })
assert.equal(getSample(u.id), u)
assert.equal(getSample(`${USER_PREFIX}${u.id}`), u)
const rec = renderRecording(`${USER_PREFIX}${u.id}`)
assert.equal(rec.left, left)
assert.equal(rec.sampleRate, 24000)
// an unknown user source falls back to a kit recording of ours
assert.ok(renderRecording(`${USER_PREFIX}nope`).left.length > 0)

// the sampled kit spreads the recording over the 24 keys (dynamic import: sampling.ts pulls in the audio engine)
const smp = await import('../src/device/io/sampling.ts')
const kit = smp.userKit(u)
assert.equal(kit.engine, 'drum sampler')
assert.equal(kit.keys.length, 24)
if (kit.engine === 'drum sampler') {
  assert.equal(kit.source, `${USER_PREFIX}${u.id}`)
  const dur = n / 24000
  const a = samplerPlayback(kit.keys[0], dur)
  const b = samplerPlayback(kit.keys[23], dur)
  assert.ok(a.offset < 0.01 && b.offset > dur * 0.9)
  assert.ok(kit.keys.every((k) => k.choke === 0))
}
// the threshold: where the input first passes it (−60..0 dB as the meter draws it), a few samples early
const quiet = new Float32Array(1000)
quiet[700] = 0.5
assert.equal(smp.thresholdStart(quiet, quiet, 0), 0)
assert.equal(smp.thresholdStart(quiet, quiet, 0.85), 636)
assert.equal(smp.thresholdStart(quiet, quiet, 1), -1)

// ---------------------------------------------------------------- help
const h = quickHelp('engine', { engine: 'fm' })
assert.deepEqual(h.knobs, ['FM AMOUNT', 'FREQUENCY', 'TOPOLOGY', 'DETUNE'])
assert.equal(quickHelp('tape').knobs[0], 'SCRUB (SLIDE)')
assert.equal(quickHelp('engine', { io: 'input' }).title, 'INPUT')
assert.equal(GUIDE.length, 4)
for (const sec of GUIDE)
  for (const page of sec.pages)
    assert.ok(page.length <= 6 && page.every((s) => s.length <= 36 && !/[●▶■←→]/.test(s)), sec.name)

// ---------------------------------------------------------------- midi received by the virtual device
const M = await import('../src/device/model.ts')
const mi = await import('../src/device/io/midiin.ts')
const { useTape } = S
M.resetModel()
// sustain: note offs wait, then go when it lifts
let offs = 0
mi.receive([0xb0, 64, 127])
assert.ok(mi.sustainOn())
assert.ok(mi.deferOff(3, () => offs++))
assert.equal(offs, 0)
mi.receive([0xb0, 64, 0])
assert.equal(offs, 1)
assert.ok(!mi.deferOff(3, () => offs++))
// octave (cc 79), record level (cc 78)
mi.receive([0xb0, 79, 127])
assert.equal(M.useDeviceModel.getState().octave.synth, 4)
mi.receive([0xb0, 79, 0])
assert.equal(M.useDeviceModel.getState().octave.synth, -4)
mi.receive([0xb0, 78, 0])
assert.equal(useTape.getState().recLevel, 0)
// engine / envelope knobs land on the live sound's preset (synth by default on track 2)
M.resetModel()
mi.receive([0xb0, 50, 127])
const sl = M.useDeviceModel.getState()
const touched = ['synth', 'drum'].some((m) => M.currentPreset(m as 'synth' | 'drum').params.envelope[0] === 1)
assert.ok(touched, 'cc 50 sets an attack')
// another channel is ignored (apart from cc 102)
M.resetModel()
mi.receive([0xb5, 79, 127])
assert.equal(M.useDeviceModel.getState().octave.synth, 0)
void sl
// the mixer: cc 7 / 9 / 10 on channels 1–4 are the tape tracks' level / mute / pan
M.resetModel()
mi.receive([0xb1, 7, 0])
assert.equal(M.useDeviceModel.getState().mixer.level[1], 0)
mi.receive([0xb3, 9, 127])
assert.equal(M.useDeviceModel.getState().mixer.muted[3], true)
mi.receive([0xb0, 10, 127])
assert.equal(M.useDeviceModel.getState().mixer.pan[0], 1)

console.log('io: all ok')
