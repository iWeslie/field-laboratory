// parity B15: the preset browser's user folders (shift + T1), copy / paste with lift / drop, naming and deleting
// with T2–T4 + the encoders (folders only when empty), deleting snapshots, the sampler's user samples in the
// engine browser, the sampler's loop on / off and finer tune reaching the voice. no audio context: the sampler
// voice is built against a small recording mock.
// run: npx tsx tests/browser.test.ts
import assert from 'node:assert/strict'
import type { ButtonId, EncoderColor } from '../src/core/types.ts'
import * as M from '../src/device/model.ts'
import * as P from '../src/device/presets/index.ts'
import {
  browserPress,
  browserState,
  browserTap,
  browserTurn,
  closeBrowser,
  openBrowser,
} from '../src/device/presets/browser.ts'
import { ROW, presetLefts, specOf } from '../src/device/presets/pure.ts'
import {
  PRESET_NAME_MAX,
  cleanName,
  deleteFolder,
  foldersFor,
  presetClip,
  resetUserPresets,
  stepChar,
  uniqueName,
  useUserPresets,
  userPresets,
} from '../src/device/presets/folders.ts'
import { addSnapshot, resetPresetUi, snapshotsFor, usePresetUi } from '../src/device/presets/store.ts'
import { addSample, clearSamples } from '../src/audio/samples.ts'
import { ENGINES, SAMPLER_DIRECTIONS, samplerCents, samplerDirection } from '../src/audio/engines.ts'

P.wirePresets({ act: () => {}, toSinks: () => {}, selectSlot: (mode, slot) => M.selectSlot(mode, slot) })
M.resetModel()
resetPresetUi()
resetUserPresets()
clearSamples()

const st = () => browserState()!
const press = (id: ButtonId, shift = false): boolean => browserPress(id, shift)
/** n detents on an encoder */
const turn = (color: EncoderColor, n: number): void => {
  browserTurn(color, n * ROW + (n > 0 ? 1e-6 : -1e-6))
}
/** blue to a left id */
const goLeft = (id: string): void => {
  const at = st().lefts.indexOf(id)
  assert.ok(at >= 0, `left ${id}`)
  turn('blue', at - st().lefts.indexOf(st().left))
  assert.equal(st().left, id)
}

// ---------------------------------------------------------------- the left list (manual p.10: alphabetical)
const lefts = presetLefts('synth')
assert.equal(lefts.length, 16) // 14 engines (amp, B17) + snapshot + user
assert.deepEqual(lefts.slice(lefts.indexOf('sampler'), lefts.indexOf('sampler') + 5), [
  'sampler',
  'snapshot',
  'string',
  'user',
  'vocoder',
])
assert.deepEqual(presetLefts('drum'), ['dbox', 'drum sampler', 'snapshot', 'user'])
assert.ok(
  presetLefts('synth', [{ id: 'x', name: 'GLASS' }]).indexOf('folder:x') ===
    presetLefts('synth', [{ id: 'x', name: 'GLASS' }]).indexOf('fm') + 1,
)

// ---------------------------------------------------------------- names (longer names [FW 1.6.7])
assert.equal(cleanName('  acid  line!  '), 'ACID LINE')
assert.equal(PRESET_NAME_MAX, 16)
assert.equal(cleanName('a very long preset name indeed').length, PRESET_NAME_MAX)
assert.equal(uniqueName('pad', ['PAD']), 'PAD 2')
assert.equal(uniqueName('pad', ['PAD', 'PAD 2']), 'PAD 3')
assert.equal(stepChar('AB', 0, 1), 'BB')
assert.equal(stepChar('AB', 3, 1), 'AB A')
assert.equal(stepChar('A', 0, -1), '')

// ---------------------------------------------------------------- shift + T1: a new user folder
openBrowser('preset', 'synth', 0)
assert.equal(st().kind, 'preset')
assert.ok(press('t1', true), 'shift + T1 is taken by the preset browser')
assert.equal(foldersFor('synth').length, 1)
const folder = `folder:${foldersFor('synth')[0].id}`
assert.equal(foldersFor('synth')[0].name, 'USER 2')
assert.equal(st().left, folder, 'the cursor lands on the new folder')
assert.equal(st().flash, 'NEW')
assert.deepEqual(st().rights, [])
press('t1', true)
assert.equal(foldersFor('synth')[1].name, 'USER 3')
assert.equal(foldersFor('drum').length, 0, 'folders belong to their mode')

// ---------------------------------------------------------------- lift / drop: copy a factory preset into the folder
goLeft('fm')
turn('green', 1)
const factoryName = st().right!
const loaded = M.currentPreset('synth')
assert.equal(loaded.engine, 'fm')
assert.ok(press('lift'))
assert.equal(presetClip()!.name.toUpperCase(), factoryName)
// drop on a factory engine: refused
assert.ok(press('drop'))
assert.equal(st().flash, 'USER ONLY')
goLeft(folder)
assert.ok(press('drop'))
assert.equal(st().flash, 'PASTE')
assert.deepEqual(st().rights, [factoryName])
assert.equal(userPresets('synth', folder)![0].preset.engine, 'fm')
// paste again: the copy gets a number
press('drop')
assert.deepEqual(st().rights, [factoryName, `${factoryName} 2`.slice(0, PRESET_NAME_MAX)])
// and into the USER folder: a user preset copied between folders
turn('green', -1)
press('lift')
goLeft('user')
press('drop')
assert.equal(userPresets('synth', 'user')!.length, 1)
// browsing a user folder loads its preset (the keys play it)
assert.equal(M.currentPreset('synth').name, factoryName)
// persisted: the folders + presets are in the persisted store
assert.equal(useUserPresets.persist.getOptions().name, 'field-lab-user-presets')

// ---------------------------------------------------------------- T2: name the preset (blue cursor, ochre letter)
goLeft(folder)
assert.equal(st().right, factoryName)
assert.ok(press('t2'))
assert.equal(st().rename!.target, 'preset')
turn('green', 1) // first letter one step on
const renamedFirst = st().rename!.name[0]
assert.notEqual(renamedFirst, factoryName[0])
turn('blue', 1)
assert.equal(st().rename!.pos, 1)
assert.ok(press('t2'), 'the same T finishes the name')
assert.equal(st().rename, null)
assert.equal(userPresets('synth', folder)![0].name[0], renamedFirst)
assert.equal(M.currentPreset('synth').name, userPresets('synth', folder)![0].name, 'the slot follows the new name')
// a factory preset can't be named
goLeft('fm')
press('t2')
assert.equal(st().rename, null)
assert.equal(st().flash, 'LOCKED')
// a tap finishes a name too
goLeft(folder)
press('t2')
assert.ok(st().rename)
browserTap('blue')
assert.equal(st().rename, null)
assert.equal(st().kind, 'preset', 'the browser stays up')

// ---------------------------------------------------------------- T3: name the folder
press('t3')
assert.equal(st().rename!.target, 'folder')
turn('blue', 6) // past "USER 2": a seventh letter
turn('green', 1) // a space → A
press('t3')
assert.equal(foldersFor('synth').find((f) => `folder:${f.id}` === folder)!.name, 'USER 2A')
assert.equal(st().left, folder)
// USER can't be renamed
goLeft('user')
press('t3')
assert.equal(st().rename, null)

// ---------------------------------------------------------------- T4: delete presets, then the empty folder
assert.equal(deleteFolder('synth', folder), 'not empty', 'a folder with presets stays')
goLeft(folder)
assert.equal(st().rights.length, 2)
press('t4')
assert.ok(st().armed, 'the first T4 arms')
assert.equal(st().rights.length, 2)
press('t4')
assert.equal(st().rights.length, 1)
press('t4')
press('t4')
assert.equal(st().rights.length, 0)
assert.ok(foldersFor('synth').some((f) => `folder:${f.id}` === folder))
press('t4')
assert.ok(st().armed)
press('t4')
assert.ok(!foldersFor('synth').some((f) => `folder:${f.id}` === folder), 'the empty folder is gone')
assert.ok(!st().lefts.includes(folder))
// a turn between the two presses disarms
goLeft('user')
press('t4')
assert.ok(st().armed)
turn('blue', 1)
assert.ok(!st().armed)
closeBrowser()

// ---------------------------------------------------------------- snapshots: named, deleted [FW 1.2.5]
addSnapshot('synth', M.currentPreset('synth'), 1, new Date(2026, 9, 16, 14, 32))
addSnapshot('synth', M.currentPreset('synth'), 1, new Date(2026, 9, 16, 14, 33))
openBrowser('preset', 'synth', 0)
goLeft('snapshot')
assert.deepEqual(st().rights, ['1016 1432', '1016 1433'])
press('t2')
turn('green', 1) // 1 → 2
press('t2')
assert.equal(snapshotsFor('synth')[0].name, '2016 1432')
press('t4')
press('t4')
assert.deepEqual(
  snapshotsFor('synth').map((s) => s.name),
  ['1016 1433'],
)
assert.equal(usePresetUi.getState().snapshots.length, 1)
// anything else closes the browser as before
assert.equal(press('synth'), false)
assert.equal(browserState(), null)

// ---------------------------------------------------------------- user samples in the engine browser [FW 1.1.2]
const smp = addSample({
  name: 'VOICE',
  sampleRate: 48000,
  left: new Float32Array(4800),
  right: new Float32Array(4800),
  root: 60,
})
P.wirePresets({ act: () => {}, toSinks: () => {}, selectSlot: (mode, slot) => M.selectSlot(mode, slot) })
M.updatePreset('synth', M.useDeviceModel.getState().synth.slot, () => ({ engine: 'sampler', sample: undefined }))
openBrowser('engine', 'synth')
assert.equal(st().left, 'sampler')
assert.deepEqual(st().rights, ['BUILT-IN', 'VOICE'])
turn('green', 1)
assert.equal(M.currentPreset('synth').sample, smp.id, 'the picked sample is the sampler sample')
assert.equal(specOf(M.currentPreset('synth')).sample, smp.id, '… and reaches the voice spec')
turn('green', -1)
assert.equal(M.currentPreset('synth').sample, undefined)
turn('blue', 1) // STRING: no sample list
assert.deepEqual(st().rights, [])
turn('blue', -1)
assert.deepEqual(st().rights, ['BUILT-IN', 'VOICE'])
closeBrowser()

// ---------------------------------------------------------------- sampler: loop on / off (the direction's detents)
assert.deepEqual(
  [0, 1, 2, 3].map((k) => samplerDirection(SAMPLER_DIRECTIONS[k])),
  [
    { reverse: false, loop: true, step: 0 },
    { reverse: false, loop: false, step: 1 },
    { reverse: true, loop: false, step: 2 },
    { reverse: true, loop: true, step: 3 },
  ],
)
// B6 presets (0 = forward, 1 = reverse) keep looping
assert.ok(samplerDirection(0).loop && samplerDirection(1).loop && samplerDirection(1).reverse)
M.updatePreset('synth', M.useDeviceModel.getState().synth.slot, () => ({
  engine: 'sampler',
  sample: undefined,
  alt: { engine: [0, 0.5, 0.3, 0.5] },
}))
const shiftTurn = (color: EncoderColor, delta: number): void => {
  P.turn({ kind: 'turn', color, value: 0.5, delta, dragging: false, shift: true, held: [] }, 'engine', 'synth')
}
shiftTurn('blue', 0.09)
assert.deepEqual(samplerDirection(M.currentPreset('synth').alt!.engine![0]), { reverse: false, loop: false, step: 1 })
shiftTurn('blue', 0.09)
shiftTurn('blue', 0.09)
assert.deepEqual(samplerDirection(M.currentPreset('synth').alt!.engine![0]), { reverse: true, loop: true, step: 3 })
shiftTurn('blue', -0.09)
shiftTurn('blue', -0.09)
assert.equal(samplerDirection(specOf(M.currentPreset('synth')).alt[0]).loop, false, 'loop off reaches the voice spec')

// ---------------------------------------------------------------- sampler: finer tune (shift + tap ochre)
shiftTurn('green', 0.1)
const fine = M.currentPreset('synth').alt!.engine![1]
assert.ok(Math.abs(samplerCents(fine) - 20) < 1e-9, 'fine: 0.1 of travel = 20 cents')
assert.ok(P.encoderTap({ kind: 'encoderTap', color: 'green', shift: true, held: [] }, 'engine', 'synth'))
assert.equal(usePresetUi.getState().finer, true)
shiftTurn('green', 0.1)
const finer = M.currentPreset('synth').alt!.engine![1]
assert.ok(Math.abs(samplerCents(finer) - samplerCents(fine) - 1) < 1e-9, 'finer: the same turn = 1 cent')
P.encoderTap({ kind: 'encoderTap', color: 'green', shift: true, held: [] }, 'engine', 'synth')
assert.equal(usePresetUi.getState().finer, false)

// ---------------------------------------------------------------- the voice: loop flag, end gate, detune
interface Ev {
  m: string
  v: number
  t: number
}
function param(v = 0): {
  value: number
  ev: Ev[]
  setValueAtTime(v: number, t: number): void
  setTargetAtTime(v: number, t: number, tc: number): void
  cancelScheduledValues(t: number): void
} {
  return {
    value: v,
    ev: [],
    setValueAtTime(v, t) {
      this.ev.push({ m: 'set', v, t })
    },
    setTargetAtTime(v, t) {
      this.ev.push({ m: 'target', v, t })
    },
    cancelScheduledValues(t) {
      this.ev.push({ m: 'cancel', v: 0, t })
    },
  }
}
const node = () => ({ connect: (n: unknown) => n })
function mockVoice() {
  const ctx = {
    sampleRate: 8000,
    createBuffer: (ch: number, len: number, sr: number) => {
      const data = Array.from({ length: ch }, () => new Float32Array(len))
      return { duration: len / sr, numberOfChannels: ch, getChannelData: (c: number) => data[c] }
    },
  }
  const gains: ReturnType<typeof param>[] = []
  const srcs: { loop: boolean; loopStart: number; loopEnd: number; detune: ReturnType<typeof param> }[] = []
  const lives: ((p: readonly number[], a: readonly number[], t: number, first: boolean) => void)[] = []
  const releases: (() => void)[] = []
  const b = {
    ctx,
    when: 1,
    detune: 0,
    offsets: new Map(),
    releases,
    buffer: () => {
      const s = { ...node(), loop: false, loopStart: 0, loopEnd: 0, detune: param(), playbackRate: param(1) }
      srcs.push(s)
      return s
    },
    gain: (v: number) => {
      const g = param(v)
      gains.push(g)
      return { ...node(), gain: g }
    },
    filter: () => ({ ...node(), frequency: param(1000), Q: param(1) }),
    live: (
      p: readonly number[],
      a: readonly number[],
      f: (p: readonly number[], a: readonly number[], t: number, first: boolean) => void,
    ) => {
      f(p, a, 1, true)
      lives.push(f)
    },
  }
  return { b, gains, srcs, lives, releases }
}
const P0 = [0.5, 0.5, 0.5, 0.5]
{
  // loop on (direction 0): loops while held, no end gate
  const v = mockVoice()
  ENGINES.sampler(v.b as never, { f: 261.63, vel: 1, when: 1, p: P0, alt: [0, 0.5, 0.3, 0.5] })
  assert.equal(v.srcs[0].loop, true)
  const gate = v.gains[1]
  assert.ok(!gate.ev.some((e) => e.m === 'target' && e.v === 0), 'no gate close while looping')
  // turning the direction to "once" on a held note: the loop lets go and the gate closes at the end marker
  v.lives[0](P0, [1 / 3, 0.5, 0.3, 0.5], 1.2, false)
  assert.equal(v.srcs[0].loop, false)
  assert.ok(
    gate.ev.some((e) => e.m === 'target' && e.v === 0),
    'the end gate is scheduled',
  )
  v.releases.forEach((f) => f())
  assert.equal(v.srcs[0].loop, false)
}
{
  // loop off from the start: one pass, closing at start → end of the sample at the note's rate
  const v = mockVoice()
  ENGINES.sampler(v.b as never, { f: 261.63, vel: 1, when: 1, p: P0, alt: [1 / 3, 0.5, 0.3, 0.5] })
  assert.equal(v.srcs[0].loop, false)
  const close = v.gains[1].ev.find((e) => e.m === 'target' && e.v === 0)!
  // samplerPoints(0.5…): start 0.18, end 0.82 of a 2.4 s sample at rate 1 → 1.536 s after the note
  assert.ok(Math.abs(close.t - (1 + 0.64 * 2.4)) < 0.01, `gate at ${close.t}`)
  // an octave up plays through twice as fast
  const up = mockVoice()
  ENGINES.sampler(up.b as never, { f: 523.26, vel: 1, when: 1, p: P0, alt: [1 / 3, 0.5, 0.3, 0.5] })
  const c2 = up.gains[1].ev.find((e) => e.m === 'target' && e.v === 0)!
  assert.ok(Math.abs(c2.t - (1 + 0.64 * 1.2)) < 0.01)
}
{
  // fine / finer tune reach the source's detune
  const v = mockVoice()
  ENGINES.sampler(v.b as never, { f: 261.63, vel: 1, when: 1, p: P0, alt: [0, finer, 0.3, 0.5] })
  assert.ok(Math.abs(v.srcs[0].detune.value - 21) < 1e-6, `detune ${v.srcs[0].detune.value}`)
}

console.log('browser.test: ok')
