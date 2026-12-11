// parity B14: midi in, clock sync, velocity, midi out options. fake midi messages through a fake web midi port:
// a jittery clock (tempo followed, tape and sequencers on it), start / stop / continue / song position, notes with
// velocity (the live sound, the sequencers, the full midi range), the sys page's OUT filters and spp origin, ctrl
// mode, the sequencers' velocities, and the order of what goes out when hold ● + a key starts the tape.
// run: npx tsx tests/midisync.test.ts
import assert from 'node:assert/strict'
import * as C from '../src/device/io/clock.ts'

const near = (a: number, b: number, eps: number, msg = ''): void =>
  assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} ≈ ${b} ±${eps}`)

/** a seeded jitter (ms) */
function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

// ---------------------------------------------------------------- the clock follower (pure)
{
  const f = new C.ClockFollower()
  const r = rng(7)
  const per = 60000 / (120 * 24)
  let t = 1000
  // two beats of a 120 bpm clock, ±2 ms of usb jitter on every pulse
  for (let i = 0; i < 48; i++) f.pulse(t + i * per + (r() - 0.5) * 4)
  near(f.bpm!, 120, 0.6, '120 bpm through jitter')
  t += 48 * per
  // the tempo moves to 140: followed within two beats
  const per2 = 60000 / (140 * 24)
  for (let i = 0; i < 48; i++) f.pulse(t + i * per2 + (r() - 0.5) * 4)
  near(f.bpm!, 140, 0.8, 'then 140')
  // a dropped pulse doesn't throw the estimate
  t += 48 * per2
  const before = f.bpm!
  f.pulse(t + per2 * 2)
  for (let i = 3; i < 12; i++) f.pulse(t + i * per2)
  near(f.bpm!, before, 3, 'a dropped pulse')
  // the clock goes away: no longer active, the tempo stays
  assert.ok(f.active(t + 12 * per2 + 10))
  assert.ok(!f.active(t + 12 * per2 + C.CLOCK_LOST_MS + 1))
  assert.ok(f.bpm !== null)
}
{
  // start: the first pulse is the origin, then 1/6 step a pulse; stop holds; song position + continue resume there
  const f = new C.ClockFollower()
  const per = 60000 / (120 * 24)
  for (let i = 0; i < 24; i++) f.pulse(i * per)
  f.start()
  assert.equal(f.position(24 * per), 0, 'nothing before the first pulse')
  let t = 24 * per
  for (let i = 0; i < 13; i++) f.pulse((t += per))
  near(f.position(t), 2, 1e-9, '13 pulses = 2 steps')
  near(f.position(t + per / 2), 2 + 1 / 12, 0.01, 'between pulses')
  f.stop(t)
  assert.equal(f.running, false)
  near(f.position(t + 500), 2, 1e-9, 'stop holds')
  f.songPosition(C.sppSteps(0x20, 0x01))
  assert.equal(f.origin, 160)
  f.resume()
  f.pulse((t += per))
  near(f.position(t), 160, 1e-9, 'continue from the song position')
  f.pulse((t += per))
  near(f.position(t), 160 + 1 / 6, 1e-9)
}
// following and trimming
assert.equal(C.followBpm(120, 120.1), null, 'a tenth of jitter is not followed')
assert.equal(C.followBpm(120, 121.04), 121)
assert.equal(C.followBpm(120, null), null)
assert.equal(C.phaseTrim(0), 1)
assert.ok(C.phaseTrim(0.5)! > 1 && C.phaseTrim(-0.5)! < 1, 'behind = faster, ahead = slower')
assert.ok(C.phaseTrim(1)! <= 1.04)
assert.equal(C.phaseTrim(3), null, 'too far: jump')
// spp origin [FW 1.7.0]
assert.equal(C.sppToTape(8, 'TAPE', 64), 8)
assert.equal(C.sppToTape(8, 'LOOP', 64), 72)
assert.equal(C.sppToTape(8, 'LOOP', null), 8)
// OUT filters
const F = (
  clock: 'OFF' | 'IN' | 'OUT' | 'BOTH',
  notes: 'OFF' | 'IN' | 'OUT' | 'BOTH',
  other: 'OFF' | 'IN' | 'OUT' | 'BOTH',
  spp: 'TAPE' | 'LOOP' = 'TAPE',
): C.OutFilters => ({ clock, notes, other, spp })
assert.deepEqual(C.filterOut([0xf8], F('BOTH', 'BOTH', 'BOTH'), null), [0xf8])
assert.equal(C.filterOut([0xf8], F('IN', 'BOTH', 'BOTH'), null), null)
assert.equal(C.filterOut([0xfa], F('OFF', 'BOTH', 'BOTH'), null), null, 'transport is clock [FW 1.6.9]')
assert.deepEqual(C.filterOut([0xfa], F('OUT', 'OFF', 'OFF'), null), [0xfa])
assert.equal(C.filterOut([0x90, 60, 100], F('BOTH', 'IN', 'BOTH'), null), null)
assert.deepEqual(C.filterOut([0x80, 60, 0], F('BOTH', 'OFF', 'BOTH'), null), [0x80, 60, 0], 'a note off always goes')
assert.deepEqual(C.filterOut([0x90, 60, 0], F('BOTH', 'OFF', 'BOTH'), null), [0x90, 60, 0])
assert.equal(C.filterOut([0xb0, 46, 1], F('BOTH', 'BOTH', 'IN'), null), null)
assert.equal(C.filterOut([0xc0, 3], F('BOTH', 'BOTH', 'OFF'), null), null)
assert.deepEqual(
  C.filterOut([0xb0, 123, 0], F('BOTH', 'BOTH', 'OFF'), null),
  [0xb0, 123, 0],
  'all notes off always goes',
)
assert.deepEqual(
  C.filterOut([0xf2, 48, 0], F('BOTH', 'BOTH', 'BOTH', 'LOOP'), 16),
  [0xf2, 32, 0],
  'spp from the loop in',
)
assert.deepEqual(C.filterOut([0xf2, 8, 0], F('BOTH', 'BOTH', 'BOTH', 'LOOP'), 16), [0xf2, 0, 0])
// ctrl mode's bytes
assert.equal(C.ctrlNote(0, 0), 53)
assert.equal(C.ctrlNote(7, 1), 72)
assert.equal(C.relativeValue(1), 1)
assert.equal(C.relativeValue(-1), 127)
assert.equal(C.relativeValue(-20), 121)

// ---------------------------------------------------------------- the sequencers' velocities (engines)
{
  const { FingerEngine, fingerDefaults } = await import('../src/device/seq/finger.ts')
  const { HoldEngine, holdDefaults } = await import('../src/device/seq/hold.ts')
  const { ArpEngine, arpDefaults } = await import('../src/device/seq/arpeggio.ts')
  const ctx = (now: number) => ({ now, next: Math.ceil(now), stepSec: 0.125, tape: false, drum: false })
  // finger [FW 1.3.2]: written notes keep the velocity they were played with
  const fe = new FingerEngine(fingerDefaults(false))
  fe.keyDown(12, 90, ctx(0)) // pattern 1 (the first white key of the upper octave)
  fe.keyDown(0, 30, ctx(0))
  fe.keyDown(4, 120, ctx(2))
  fe.drain()
  const fo: { at: number; key: number; vel: number; len: number }[] = []
  fe.collect(0, 16, ctx(0), fo)
  assert.deepEqual(
    fo.map((n) => [n.at, n.key, n.vel]),
    [
      [0, 0, 30],
      [2, 4, 120],
    ],
    'finger notes at their own velocity',
  )
  // hold [FW 1.2.5]: each chord key at its own velocity, kept on the re-strikes
  const he = new HoldEngine(holdDefaults())
  he.keyDown(0, 20, ctx(0))
  he.keyDown(4, 110, ctx(0))
  const hn = he.drain().on.map((n) => [n.key, n.vel])
  assert.deepEqual(hn, [
    [0, 20],
    [4, 110],
  ])
  const ho: { at: number; key: number; vel: number; len: number }[] = []
  he.collect(1, 70, ctx(1), ho)
  assert.ok(ho.length >= 2 && ho.every((n) => n.vel === (n.key === 0 ? 20 : 110)), 'hold re-strikes keep each velocity')
  // arpeggio [FW 1.2.5, 1.2.7]: every held note at its velocity, over the whole midi range (keys far off the board)
  const ae = new ArpEngine(arpDefaults())
  ae.keyDown(-40, 10, ctx(0))
  ae.keyDown(60, 127, ctx(0))
  const ao: { at: number; key: number; vel: number; len: number }[] = []
  ae.collect(0, 8, ctx(0), ao)
  assert.deepEqual(
    ao.map((n) => [n.key, n.vel]),
    [
      [-40, 10],
      [60, 127],
      [-40, 10],
      [60, 127],
    ],
  )
}

// ---------------------------------------------------------------- a fake web midi port
interface Sent {
  data: number[]
  ts: number | undefined
  at: number
}
const sent: Sent[] = []
const output = {
  id: 'out-1',
  name: 'OP-1 Field',
  manufacturer: 'teenage engineering',
  state: 'connected',
  connection: 'open',
  type: 'output',
  send(data: number[], ts?: number) {
    sent.push({ data: Array.from(data), ts, at: performance.now() })
  },
}
const inputPort: {
  id: string
  name: string
  manufacturer: string
  state: string
  connection: string
  type: string
  onmidimessage: ((e: { data: Uint8Array; timeStamp: number }) => void) | null
} = {
  id: 'in-1',
  name: 'OP-1 Field',
  manufacturer: 'teenage engineering',
  state: 'connected',
  connection: 'open',
  type: 'input',
  onmidimessage: null,
}
const access = {
  inputs: new Map([['in-1', inputPort]]),
  outputs: new Map([['out-1', output]]),
  onstatechange: null as unknown,
}
Object.defineProperty(globalThis, 'navigator', { value: { requestMIDIAccess: async () => access }, configurable: true })

/** a message arriving at the input port at `t` */
function arrive(data: number[], t = performance.now()): void {
  inputPort.onmidimessage?.({ data: Uint8Array.from(data), timeStamp: t })
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const { midi } = await import('../src/midi/midi.ts')
const { transport } = await import('../src/audio/transport.ts')
const { audio } = await import('../src/audio/engine.ts')
const { wireDevice } = await import('../src/device/dispatch.ts')
const { input } = await import('../src/device/input.ts')
const M = await import('../src/device/model.ts')
const { useDevice } = await import('../src/device/state.ts')
const { useApp } = await import('../src/state/store.ts')
const { io, patchSys, useIo, patchCtrl } = await import('../src/device/io/store.ts')
const Sync = await import('../src/device/io/sync.ts')
const Mi = await import('../src/device/io/midiin.ts')
const { setStrike } = await import('../src/device/io/velocity.ts')
const { setTempoLinkSource } = await import('../src/device/screens/tempo.ts')
void setTempoLinkSource

assert.equal(await midi.init({ prompt: true }), 'ready')
assert.equal(useApp.getState().midi.activeOutputId, 'out-1')
transport.addSink(midi.sink)
wireDevice()

// the preview's cues (the live sound) and every cue the transport hands out (the sequencers)
const previewed: { type: string; pitch?: number; velocity?: number; drum?: string }[] = []
const sink = audio.sink as { cue?: (a: never, p: number) => void }
sink.cue = (a: { type: string; pitch?: number; velocity?: number; drum?: string }) => void previewed.push(a)
const cued: { type: string; pitch?: number; velocity?: number }[] = []
const realCue = transport.cue.bind(transport)
transport.cue = (a, p) => {
  cued.push(a as never)
  realCue(a, p)
}

// ---------------------------------------------------------------- notes in: the live sound, at their own velocity
M.resetModel()
useDevice.setState({ focus: 1 }) // a synth track
previewed.length = 0
arrive([0x90, 30, 45])
arrive([0x90, 100, 120])
arrive([0x90, 64, 0]) // velocity 0 = note off of nothing
assert.deepEqual(
  previewed.filter((a) => a.type === 'noteOn').map((a) => [a.pitch, a.velocity]),
  [
    [30, 45],
    [100, 120],
  ],
  'notes far below / above the keyboard play at their pitch and velocity',
)
arrive([0x80, 30, 0])
arrive([0x90, 100, 0])
assert.equal(previewed.filter((a) => a.type === 'noteOff').length, 2)
assert.equal(Mi.notesIn().length, 0)
// the octave doesn't move an incoming note
M.shiftOctave('synth', 2)
previewed.length = 0
arrive([0x90, 60, 80])
arrive([0x80, 60, 0])
assert.equal(previewed.find((a) => a.type === 'noteOn')?.pitch, 60)
M.shiftOctave('synth', -2)
// another channel, or NOTES filtered to OUT: not played
previewed.length = 0
arrive([0x93, 60, 80])
patchSys({ notes: 'OUT' })
arrive([0x90, 61, 80])
assert.equal(previewed.length, 0, 'filtered')
patchSys({ notes: 'BOTH' })
// sustain (cc 64) holds a midi note's off
arrive([0xb0, 64, 127])
arrive([0x90, 62, 70])
arrive([0x80, 62, 0])
assert.equal(previewed.filter((a) => a.type === 'noteOff').length, 0, 'sustained')
arrive([0xb0, 64, 0])
assert.equal(previewed.filter((a) => a.type === 'noteOff').length, 1)
// drum notes wrap onto the kit's keys
useDevice.setState({ focus: 0 })
previewed.length = 0
arrive([0x90, 53, 100])
arrive([0x90, 53 + 24 + 2, 90])
const drums = previewed.filter((a) => a.type === 'noteOn')
assert.equal(drums[0].drum, 'kick')
assert.equal(drums[1].drum, 'snare')
arrive([0xb0, 123, 0])
assert.equal(Mi.notesIn().length, 0, 'all notes off')

// ---------------------------------------------------------------- notes in feed the sequencer (arpeggio), velocity to midi out
useDevice.setState({ focus: 1 })
useApp.getState().setRouting({ mode: 'focus', track: 1 }) // the connected field plays track 2's sound
M.setSequencer('synth', 'arpeggio', true)
previewed.length = 0
cued.length = 0
sent.length = 0
arrive([0x90, 30, 40])
arrive([0x90, 100, 120])
assert.equal(previewed.length, 0, 'the sequencer took them: no direct sound')
assert.deepEqual(
  Mi.notesIn().map((n) => n.seq),
  [true, true],
)
await sleep(800)
arrive([0x80, 30, 0])
arrive([0x80, 100, 0])
const arp = cued.filter((a) => a.type === 'noteOn')
assert.ok(arp.length >= 3, `the arpeggio ran (${arp.length})`)
assert.ok(
  arp.every((a) => (a.pitch === 30 && a.velocity === 40) || (a.pitch === 100 && a.velocity === 120)),
  'each at its pitch and velocity',
)
// and they reached the midi out with that velocity
await sleep(80)
const outOn = sent.filter((s) => (s.data[0] & 0xf0) === 0x90 && s.data[2] > 0)
assert.ok(outOn.length >= 2, `notes out: ${JSON.stringify(sent.map((x) => x.data))}`)
assert.ok(
  outOn.length >= 2 &&
    outOn.every((s) => (s.data[1] === 30 && s.data[2] === 40) || (s.data[1] === 100 && s.data[2] === 120)),
  'sequencer velocity to midi out',
)
M.setSequencer('synth', 'arpeggio', false)
await sleep(60)

// local keys: the sequencer gets the key's velocity (velocity on)
M.setVelocityMode('hard')
M.setSequencer('synth', 'hold', true)
cued.length = 0
setStrike(0.3)
input.key(2, true)
setStrike(1)
input.key(4, true)
await sleep(30)
const hv = cued.filter((a) => a.type === 'noteOn').map((a) => a.velocity)
assert.ok(hv.length >= 2 && hv[0]! < 60 && hv[1] === 127, `key velocity into the hold sequencer (${hv})`)
input.key(2, false)
input.key(4, false)
M.setSequencer('synth', 'hold', false)
M.setVelocityMode('off')
await sleep(60)

// ---------------------------------------------------------------- the clock: tempo followed in midi sync, the link
Sync.resetSync()
M.useDeviceModel.setState({ tempo: { ...M.useDeviceModel.getState().tempo, sync: 'midi', bpm: 120 } })
{
  const r = rng(11)
  const per = 60000 / (100 * 24)
  // (arrival stamps more than a second off are taken as 'now' by midi.ts: keep them within it)
  const t0 = performance.now() - 30 * per
  for (let i = 0; i < 60; i++) arrive([0xf8], t0 + i * per + (r() - 0.5) * 4)
  near(M.useDeviceModel.getState().tempo.bpm, 100, 0.4, 'the song bpm follows the clock')
  assert.equal(Sync.syncState().link, 'received', 'link: orange')
}
// not in midi sync: the tempo is the device's own
M.useDeviceModel.setState({ tempo: { ...M.useDeviceModel.getState().tempo, sync: 'free', bpm: 120 } })
{
  const per = 60000 / (90 * 24)
  const t0 = performance.now() - 60 * per - 5
  for (let i = 0; i < 60; i++) arrive([0xf8], t0 + i * per)
  assert.equal(M.useDeviceModel.getState().tempo.bpm, 120)
  assert.equal(Sync.syncState().link, null)
}
// CLOCK filtered to OUT: nothing received
patchSys({ clock: 'OUT' })
Sync.resetSync()
arrive([0xf8])
assert.equal(Sync.syncState().total, 0)
patchSys({ clock: 'BOTH' })

// ---------------------------------------------------------------- start / stop / continue / song position (midi sync)
M.useDeviceModel.setState({ tempo: { ...M.useDeviceModel.getState().tempo, sync: 'midi', bpm: 120 } })
Sync.resetSync()
arrive([0xfa])
await sleep(40)
assert.ok(transport.playing, 'midi start plays the tape')
assert.equal(Sync.syncState().starts, 1)
{
  // a clock under it: the sequencers' external grid and the tape follow
  // in real time, as a clock would come
  const per = 60000 / (120 * 24)
  const t0 = performance.now()
  for (let i = 0; i < 72; i++) {
    while (performance.now() < t0 + i * per) await sleep(1)
    arrive([0xf8])
  }
  const st = Sync.syncState()
  assert.ok(st.running)
  near(st.position, 71 / 6, 0.6, 'the clock position')
  assert.ok(st.trims + st.jumps >= 2, `the tape kept on the clock (${st.trims} trims, ${st.jumps} jumps)`)
  assert.ok(transport.playing)
  // the tape is within a step of the clock
  near(transport.position(), st.position, 1.5, 'tape on the clock')
}
await sleep(300) // (our own stop / start from a jump is still in the echo guard's window)
arrive([0xfc])
await sleep(20)
assert.ok(!transport.playing, 'midi stop stops it')
// song position while stopped moves the head; continue plays from there
arrive([0xf2, 32, 0])
await sleep(10)
near(transport.position(), 32, 0.01, 'spp: the head')
patchSys({ spp: 'LOOP' })
M.setLoopPoint('in', 16)
arrive([0xf2, 8, 0])
await sleep(10)
near(transport.position(), 24, 0.01, 'spp from the loop in')
await sleep(300)
arrive([0xfb])
await sleep(40)
assert.ok(transport.playing, 'continue')
near(transport.position(), 24, 1, 'from the song position')
await sleep(300)
arrive([0xfc])
await sleep(20)
assert.ok(!transport.playing)
patchSys({ spp: 'TAPE' })
await sleep(300)
// not in midi sync: start / stop leave the tape alone
M.useDeviceModel.setState({ tempo: { ...M.useDeviceModel.getState().tempo, sync: 'free' } })
arrive([0xfa])
await sleep(40)
assert.ok(!transport.playing, 'free: midi start does nothing')

// ---------------------------------------------------------------- the sequencer on the clock's grid (tape not running)
{
  const { setPlayGuard } = await import('../src/device/dispatch.ts')
  const { seqStats } = await import('../src/device/seq/runtime.ts')
  setPlayGuard(() => true) // a tape session owns the transport: the tape doesn't start
  M.useDeviceModel.setState({ tempo: { ...M.useDeviceModel.getState().tempo, sync: 'midi' } })
  M.setSequencer('synth', 'arpeggio', true)
  Sync.resetSync()
  const times: number[] = []
  transport.cue = (a, p) => {
    if (a.type === 'noteOn') times.push(p ?? performance.now())
    realCue(a, p)
  }
  arrive([0xfa])
  await sleep(10)
  assert.ok(!transport.playing)
  const per = 60000 / (150 * 24)
  const t0 = performance.now() + 2
  let i = 0
  const pump = async (n: number): Promise<void> => {
    for (const end = i + n; i < end; i++) {
      while (performance.now() < t0 + i * per) await sleep(1)
      arrive([0xf8])
    }
  }
  await pump(24)
  arrive([0x90, 60, 100])
  await pump(72)
  assert.equal(seqStats().base, 'ext', 'the sequencer runs on the external clock')
  arrive([0x80, 60, 0])
  // arpeggio 1/8 = 3 pulses... every note on the clock's 8ths: t0 + k · 12 pulses
  assert.ok(times.length >= 4, `notes (${times.length})`)
  // (a timer that fires late in node can push one note off its slot: all but one must sit on the grid)
  const off = times.map((t) => (t - t0) / (12 * per)).filter((k) => Math.abs(k - Math.round(k)) > 0.12)
  assert.ok(off.length <= 1, `on the 8th grid: ${off.map((k) => k.toFixed(2))}`)
  M.setSequencer('synth', 'arpeggio', false)
  transport.cue = (a, p) => {
    cued.push(a as never)
    realCue(a, p)
  }
  setPlayGuard(() => false)
  await sleep(300)
  arrive([0xfc])
  M.useDeviceModel.setState({ tempo: { ...M.useDeviceModel.getState().tempo, sync: 'free' } })
  await sleep(300)
}

// ---------------------------------------------------------------- what goes out: OUT filters, spp origin, the link
sent.length = 0
patchSys({ clock: 'IN', notes: 'IN', other: 'IN' })
midi.clock()
midi.start()
midi.noteOn(1, 60, 100)
midi.noteOff(1, 60)
midi.cc(1, 46, 3)
midi.cc(1, 123, 0)
assert.deepEqual(
  sent.map((s) => s.data),
  [
    [0x80, 60, 0],
    [0xb0, 123, 0],
  ],
  'OUT filters',
)
patchSys({ clock: 'BOTH', notes: 'BOTH', other: 'BOTH', spp: 'LOOP' })
sent.length = 0
midi.songPosition(48)
assert.deepEqual(sent[0].data, [0xf2, 32, 0], 'spp origin: loop in')
patchSys({ spp: 'TAPE' })
sent.length = 0
midi.songPosition(48)
assert.deepEqual(sent[0].data, [0xf2, 48, 0])
midi.clock()
assert.equal(Sync.syncState().link, 'sent', 'link: ochre while clock goes out')

// ---------------------------------------------------------------- ctrl mode: no sound, keys / encoders / buttons as midi
useIo.setState({ screen: 'ctrl' })
patchCtrl({ channel: 3, absolute: false, octave: 1 })
previewed.length = 0
cued.length = 0
sent.length = 0
input.key(0, true)
input.key(0, false)
assert.equal(previewed.length + cued.length, 0, 'ctrl mode: the device is silent')
assert.deepEqual(sent[0].data, [0x92, 65, 96], 'a key: a note on the page channel, an octave up')
assert.deepEqual(sent[1].data, [0x82, 65, 0])
sent.length = 0
input.button('play', true, 'pointer', 1)
input.button('play', false, 'pointer', 1)
assert.deepEqual(
  sent.map((s) => s.data),
  [
    [0xb2, 39, 127],
    [0xb2, 39, 0],
  ],
  'a button: its cc',
)
assert.ok(!transport.playing, 'play did not play')
sent.length = 0
input.encoderDown('blue', 0.5)
input.encoderTurn('blue', 0.6, true)
input.encoderTurn('blue', 0.55, true)
assert.deepEqual(
  sent.map((s) => s.data[2]),
  [6, 126],
  'relative: clockwise 1..7, counter-clockwise 127..121',
)
input.encoderUp('blue')
patchCtrl({ absolute: true })
sent.length = 0
input.encoderDown('green', 0.5)
input.encoderTurn('green', 0.75, true)
assert.equal(sent.at(-1)!.data[1], 2)
assert.equal(sent.at(-1)!.data[2], 95, 'absolute')
input.encoderUp('green')
// shift + an encoder sets the page; T2 goes back to com
sent.length = 0
input.button('shift', true, 'pointer', 2)
input.encoderDown('blue', 0.5)
input.encoderTurn('blue', 0.62, true)
input.encoderUp('blue')
input.button('shift', false, 'pointer', 2)
assert.equal(io().ctrl.channel, 5)
assert.equal(sent.length, 0)
// a key held while leaving still ends its note
input.key(3, true)
input.button('t2', true, 'pointer', 3)
input.button('t2', false, 'pointer', 3)
assert.equal(io().screen, 'com')
input.key(3, false)
assert.deepEqual(
  sent.filter((s) => (s.data[0] & 0xf0) === 0x80).map((s) => s.data[1]),
  [56 + 12],
)
useIo.setState({ screen: null })

// ---------------------------------------------------------------- hold ● + a key: midi start goes out when the tape starts [FW 1.6.9]
transport.stop()
M.useDeviceModel.setState({ tempo: { ...M.useDeviceModel.getState().tempo, sync: 'free' } })
transport.seek(0)
await sleep(20)
sent.length = 0
input.button('record', true, 'pointer', 4)
input.key(0, true)
await sleep(250)
input.key(0, false)
input.button('record', false, 'pointer', 4)
assert.ok(transport.playing, 'hold ● + a key starts the tape')
const rt = sent.filter((s) => s.data[0] >= 0xf2)
const starts = rt.filter((s) => s.data[0] === 0xfa)
assert.equal(starts.length, 1, 'one midi start')
assert.ok(!rt.some((s) => s.data[0] === 0xfb), 'from the top: start, not continue')
const clocks = rt.filter((s) => s.data[0] === 0xf8)
assert.ok(clocks.length >= 6, 'the clock runs')
const tsOf = (s: Sent) => s.ts ?? s.at
assert.ok(
  clocks.every((c) => tsOf(c) > tsOf(starts[0])),
  'every clock pulse after the start',
)
assert.equal(rt.indexOf(starts[0]), 0, 'the start is the first realtime message')
near(tsOf(clocks[0]) - tsOf(starts[0]), 1, 0.5, 'the first pulse 1 ms after the start (the downbeat)')
// the tempo (cc 80) went before the start
const tempoIdx = sent.findIndex((s) => (s.data[0] & 0xf0) === 0xb0 && s.data[1] === 80)
assert.ok(tempoIdx >= 0 && tsOf(sent[tempoIdx]) < tsOf(starts[0]), 'tempo before start')
transport.stop()

console.log('midisync: all ok')
process.exit(0)
