// parity B5/B6: presets, snapshots, the browser's lists, the play mode page's scales, the per-engine sound spec.
// run: npx tsx tests/presets.test.ts (audio rendering is checked in the browser: dev/engines-audit in the report)
import assert from 'node:assert/strict'
import * as M from '../src/device/model.ts'
import { ENGINES, samplerPoints } from '../src/audio/engines.ts'
import {
  KIND_ENVELOPE,
  adsrOf,
  bendSemis,
  legacyParams,
  playModeOf,
  playModeValue,
  portamentoShown,
  volumeGain,
  volumeShown,
} from '../src/audio/sound.ts'
import { SYNTH_PRESETS } from '../src/music/presets.ts'
import {
  FX_IDS,
  LFO_IDS,
  ROW,
  engineList,
  fromFactory,
  listLabel,
  presetEntries,
  presetLefts,
  randomized,
  specOf,
  stepPlayMode,
  steps,
} from '../src/device/presets/pure.ts'
import {
  addSnapshot,
  markSaved,
  markSavedOnce,
  resetPresetUi,
  savedPreset,
  snapshotName,
  snapshotsFor,
  usePresetUi,
} from '../src/device/presets/store.ts'

// every engine the synth browser lists has a voice with four named knobs, and factory presets
for (const e of engineList('synth')) {
  assert.ok(ENGINES[e], `engine voice for ${e}`)
  assert.ok((SYNTH_PRESETS[e] ?? []).length >= 4, `factory presets for ${e}`)
  for (const f of SYNTH_PRESETS[e]) {
    assert.equal(f.engine, e)
    for (const v of [...f.params, ...f.env]) assert.ok(v >= 0 && v <= 1, `${e}/${f.name} in range`)
  }
}
assert.deepEqual(
  presetLefts('synth').filter((x) => x === 'snapshot' || x === 'user'),
  ['snapshot', 'user'],
) // B15: in the list's alphabetical order (p.10)
assert.equal(presetLefts('synth').length, 16) // 14 engines (amp since fw 1.6.0) + 2 folders, as the manual's list
assert.equal(listLabel('drwave'), 'DR WAVE')
assert.equal(listLabel('drum sampler'), 'DRUM')
assert.equal(FX_IDS.length, 10)
assert.deepEqual([...LFO_IDS], ['element', 'midi', 'random', 'tremolo', 'value', 'velocity'])

// factory → device preset: the four modules + play mode
const f = SYNTH_PRESETS.dimension.find((x) => x.name === 'acid line')!
const p = fromFactory(f)
assert.equal(p.engine, 'dimension')
assert.equal(p.name, 'acid line')
assert.deepEqual(p.params.engine, f.params)
assert.deepEqual(p.params.envelope, f.env)
assert.equal(p.playMode, 'legato')
assert.equal(p.fx, 'none')
const spec = specOf(p)
assert.equal(spec.engine, 'dimension')
assert.equal(spec.playMode, 'legato')
assert.deepEqual(spec.params, f.params)

// randomize keeps engine / fx choice, changes the knobs, keeps them in range
let seed = 7
const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
const r = randomized({ ...p, fx: 'delay' }, rnd)
assert.equal(r.engine, 'dimension')
assert.equal(r.fx, 'delay')
assert.equal(r.name, undefined)
assert.notDeepEqual(r.params.engine, p.params.engine)
for (const v of [...r.params.engine, ...r.params.envelope, ...r.params.fx]) assert.ok(v >= 0 && v <= 1)

// browser entries: factory presets per engine, snapshots in the snapshot folder, kits per drum engine
assert.equal(presetEntries('synth', 'fm', []).length, SYNTH_PRESETS.fm.length)
assert.equal(presetEntries('synth', 'user', []).length, 0)
assert.ok(presetEntries('drum', 'dbox', []).length > 0)
assert.equal(presetEntries('synth', 'snapshot', [{ name: '1016 1432', preset: p }])[0].name, '1016 1432')

// one row per detent; remainders carry
const acc = { v: 0 }
assert.equal(steps(acc, ROW * 0.6), 0)
assert.equal(steps(acc, ROW * 0.6), 1)
assert.equal(steps(acc, -ROW * 2.3), -2)
assert.equal(stepPlayMode('poly', 2), 'legato')
assert.equal(stepPlayMode('legato', 5), 'unison')
assert.equal(stepPlayMode('mono', -4), 'poly')
for (const m of ['poly', 'mono', 'legato', 'unison'] as const) assert.equal(playModeOf(playModeValue(m)), m)

// the play mode page's numbers (manual p.22: PORTAMENTO 20, BEND RANGE 3 NOTE, VOLUME 10)
assert.equal(bendSemis(0.5), 3)
assert.equal(volumeShown(0.8), 10)
assert.equal(portamentoShown(0.2), 20)
assert.ok(Math.abs(volumeGain(0.8) - 1) < 1e-9)
const a = adsrOf([0.1, 0.5, 0.6, 0.5])
assert.ok(a.a < 0.01 && a.d > 0.5 && a.s === 0.6 && a.r > 0.5)

// legacy params: the song's character knob lands on each engine's own parameter
assert.notDeepEqual(
  legacyParams('fm', 'lead', { blue: 0.5, green: 0.1, white: 0.3, orange: 0.5 }),
  legacyParams('fm', 'lead', { blue: 0.5, green: 0.9, white: 0.3, orange: 0.5 }),
)
assert.deepEqual(KIND_ENVELOPE.bass.length, 4)
const sp = samplerPoints([0.5, 0.5, 0.5, 0.5])
assert.ok(sp.start < sp.loopIn && sp.loopIn < sp.loopOut && sp.loopOut < sp.end)

// snapshots: named by date, a letter when the minute is taken; saving shows the overlay
resetPresetUi()
const d = new Date(2026, 9, 16, 14, 32)
assert.equal(snapshotName(d), '1016 1432')
assert.equal(snapshotName(d, ['1016 1432']), '1016 1432a')
M.resetModel()
const snap = addSnapshot('synth', M.currentPreset('synth'), 3, d)
assert.equal(snap.name, '1016 1432')
assert.equal(snapshotsFor('synth').length, 1)
assert.equal(snapshotsFor('drum').length, 0)
assert.equal(usePresetUi.getState().saving?.slot, 3)

// revert target: the first version is kept until a new load / save
markSavedOnce('synth', 0, p)
markSavedOnce('synth', 0, r)
assert.equal(savedPreset('synth', 0)?.name, 'acid line')
markSaved('synth', 0, r)
assert.equal(savedPreset('synth', 0)?.name, undefined)

// the model keeps the new preset fields
M.setPreset('synth', 4, p)
M.updatePreset('synth', 4, () => ({ alt: { engine: [1, 0.5, 0.3, 0.5] } }))
assert.equal(M.useDeviceModel.getState().synth.presets[4].name, 'acid line')
assert.deepEqual(M.useDeviceModel.getState().synth.presets[4].alt?.engine, [1, 0.5, 0.3, 0.5])

console.log('presets: all ok')
