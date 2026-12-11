// the device model (src/device/model.ts): slots ↔ tracks, focus bookkeeping, octave, mixer, tape, song seeding.
// run: npx tsx tests/model.test.ts
import assert from 'node:assert/strict'
import * as M from '../src/device/model.ts'
import { KIND_ENVELOPE, legacyParams } from '../src/audio/sound.ts'

const SLOTS = [8, 0, 1, 2] // T1 drum slot 1, T2 synth 1, T3 synth 2, T4 synth 3 (the app's defaults)

M.resetModel()
assert.equal(M.trackForSlot('drum', 0, SLOTS), 0)
assert.equal(M.trackForSlot('synth', 0, SLOTS), 1)
assert.equal(M.trackForSlot('synth', 2, SLOTS), 3)
assert.equal(M.trackForSlot('synth', 5, SLOTS), null)
assert.deepEqual(M.slotForTrack(0, SLOTS), { mode: 'drum', slot: 0 })
assert.deepEqual(M.slotForTrack(3, SLOTS), { mode: 'synth', slot: 2 })

// a fresh device: synth plays T2, drum plays T1 (the mode keys pick the instrument)
assert.equal(M.instrumentTrack('synth', SLOTS), 1)
assert.equal(M.instrumentTrack('drum', SLOTS), 0)
M.selectSlot('synth', 1)
assert.equal(M.instrumentTrack('synth', SLOTS), 2)
// an unmapped slot keeps the mode's last track
M.noteFocus(3, SLOTS)
assert.equal(M.useDeviceModel.getState().synth.slot, 2)
M.selectSlot('synth', 6)
assert.equal(M.instrumentTrack('synth', SLOTS), 3)

// octave clamps to ±4
for (let i = 0; i < 9; i++) M.shiftOctave('synth', 1)
assert.equal(M.useDeviceModel.getState().octave.synth, M.OCTAVE_RANGE)

// sound params live in the selected slot's preset
M.selectSlot('synth', 0)
M.setSoundParam('synth', 'engine', 1, 0.9)
assert.equal(M.currentPreset('synth').params.engine[1], 0.9)
M.selectSlot('synth', 1)
assert.equal(M.currentPreset('synth').params.engine[1], 0.5)

// mixer + tape
M.setLevel(2, 1.4)
M.setPan(1, -3)
M.setMuted(3, true)
const mx = M.useDeviceModel.getState().mixer
assert.deepEqual([mx.level[2], mx.pan[1], mx.muted[3]], [1, -1, true])
M.setArmed(true)
assert.equal(M.useDeviceModel.getState().tape.armed, true)
assert.equal(M.toggleLoop(), true)
M.setLoopPoint('in', 32)
assert.deepEqual(M.useDeviceModel.getState().tape.loop, { in: 32, out: null, on: true })

// a song seeds the mixer, tempo and the presets of the slots its tracks use
const enc = { blue: 0.1, green: 0.2, white: 0.3, orange: 0.4 }
const track = (i: number, engine: string) => ({
  id: 't' + i,
  index: i,
  name: '',
  kind: i === 0 ? 'drums' : 'lead',
  engine,
  fx: 'delay',
  lfo: 'random',
  midiChannel: 1,
  volume: 0.5 + i / 10,
  pan: 0.25,
  muted: false,
  octave: 0,
  encoders: enc,
  notes: [],
})
const song = {
  id: 'song-a',
  bpm: 98,
  tracks: [track(0, 'dbox'), track(1, 'fm'), track(2, 'string'), track(3, 'pulse')],
} as unknown as Parameters<typeof M.seedFromSong>[0]
M.seedFromSong(song, SLOTS)
const st = M.useDeviceModel.getState()
assert.equal(st.tempo.bpm, 98)
assert.deepEqual(st.mixer.level, [0.5, 0.6, 0.7, 0.8])
assert.equal(st.synth.presets[0].engine, 'fm')
assert.equal(st.drum.presets[0].engine, 'dbox')
// B6: synth slots get the engine knobs that sound like the song's track; drum slots keep the encoders
assert.deepEqual(st.synth.presets[2].params.engine, legacyParams('pulse', 'lead', enc))
assert.deepEqual(st.drum.presets[0].params.engine, [0.1, 0.2, 0.3, 0.4])
assert.deepEqual(st.synth.presets[2].params.envelope, KIND_ENVELOPE.lead)
console.log('device model: all ok')
