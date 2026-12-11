// parity B10: drum kits, the drum sampler's per-key editing, dbox keys, choke groups, the drum envelope and our
// synthesized recordings. run: npx tsx tests/drum.test.ts (the audio graph is checked in the browser)
import assert from 'node:assert/strict'
import {
  CHANNEL_MODES,
  DBOX_KIT_NAMES,
  KEYS,
  KIT_NAMES,
  SAMPLER_KIT_NAMES,
  SLICE_SEC,
  type DboxKey,
  type SamplerKey,
  chokedBy,
  cloneKit,
  dboxEnv,
  dboxFreq,
  dboxKit,
  dboxMode,
  dboxParam,
  dboxRatio,
  dboxWave,
  drumEnvelope,
  editDboxKey,
  editSamplerKey,
  kitEngine,
  makeKit,
  nextChannel,
  nextChoke,
  samplerKit,
  samplerKnob,
  samplerParam,
  samplerPlayback,
  validKit,
  withKey,
} from '../src/device/drum/kits.ts'
import { recordingPeaks, renderRecording } from '../src/device/drum/render.ts'
import { DRUM_KITS } from '../src/music/presets.ts'
import { fromKit, presetEntries, presetLefts } from '../src/device/presets/pure.ts'

// the browser's kits are the kits that load: both engines, every name makes a kit with 24 keys [M p.35]
assert.deepEqual(presetLefts('drum').slice(0, 2), ['dbox', 'drum sampler'])
for (const engine of ['dbox', 'drum sampler'] as const) {
  assert.deepEqual([...KIT_NAMES[engine]], DRUM_KITS[engine], `${engine} kit names match the browser`)
  for (const name of KIT_NAMES[engine]) {
    const k = makeKit(engine, name)
    assert.equal(k.engine, engine)
    assert.equal(k.name, name)
    assert.equal(k.keys.length, KEYS)
    assert.ok(validKit(k))
  }
  const entries = presetEntries('drum', engine, [])
  assert.equal(entries.length, KIT_NAMES[engine].length)
  const p = entries[2].preset()
  assert.equal(p.engine, engine)
  assert.equal(p.kit?.name, KIT_NAMES[engine][2])
}
assert.equal(kitEngine('dsynth'), 'dbox')
assert.equal(kitEngine('drum sampler'), 'drum sampler')
assert.equal(validKit({ engine: 'dbox', keys: [] }), false)
const fk = fromKit('drum sampler', 'room')
assert.equal(fk.name, 'room')
assert.equal(fk.kit?.engine, 'drum sampler')

// drum sampler: every key starts on its own part of the recording, in < out, no overlap
const sk = samplerKit('house')
assert.equal(sk.engine, 'drum sampler')
if (sk.engine === 'drum sampler') {
  sk.keys.forEach((k, i) => {
    assert.ok(k.in >= i / KEYS && k.out <= (i + 1) / KEYS && k.in < k.out, `key ${i} part`)
    assert.equal(k.play, 'end')
    assert.equal(k.channel, 'stereo')
  })
  // the hats choke each other (keys 7 / 8), nothing else
  assert.deepEqual(chokedBy(sk, 6), [7])
  assert.deepEqual(chokedBy(sk, 7), [6])
  assert.deepEqual(chokedBy(sk, 0), [])
}

// the encoders [M p.36]: tuning · in · out · play mode; shifted direction · pan · fade · gain; blue tap = fine
assert.deepEqual(
  [0, 1, 2, 3].map((i) => samplerParam(i, false, false)),
  ['tune', 'in', 'out', 'play'],
)
assert.deepEqual(
  [0, 1, 2, 3].map((i) => samplerParam(i, true, false)),
  ['reverse', 'pan', 'fade', 'gain'],
)
assert.equal(samplerParam(0, false, true), 'fine')
const k0 = sk.keys[3] as SamplerKey
let k = editSamplerKey(k0, 'tune', 0, 3)
assert.equal(k.tune, 3)
k = editSamplerKey(k, 'tune', 0, 40)
assert.equal(k.tune, 24, 'tuning clamps at two octaves')
k = editSamplerKey(k, 'fine', 0, -7)
assert.equal(k.fine, -7)
// in / out: coarse moves, the zoomed view moves twenty times finer; in never passes out
const a1 = editSamplerKey(k0, 'in', 0.1, 0)
const a2 = editSamplerKey(k0, 'in', 0.1, 0, true)
assert.ok(a1.in - k0.in > (a2.in - k0.in) * 10)
const crossed = editSamplerKey(k0, 'in', 5, 0)
assert.ok(crossed.in < crossed.out)
const out = editSamplerKey(k0, 'out', -5, 0)
assert.ok(out.out > out.in)
assert.equal(editSamplerKey(k0, 'play', 0, 1).play, 'gate')
assert.equal(editSamplerKey(k0, 'play', 0, 5).play, 'loop')
assert.equal(editSamplerKey(k0, 'reverse', 0, 1).reverse, true)
assert.equal(editSamplerKey(editSamplerKey(k0, 'reverse', 0, 1), 'reverse', 0, -1).reverse, false)
assert.equal(editSamplerKey(k0, 'pan', -1, 0).pan, -1)
assert.equal(editSamplerKey(k0, 'gain', 0, 5).gain, 5)
assert.equal(editSamplerKey(k0, 'gain', 0, -40).gain, -18)
assert.equal(samplerKnob({ ...k0, tune: 0 }, 'tune'), 0.5)
// shift taps: stereo → a → b → stereo; choke none → 1 … 4 → none
assert.deepEqual(CHANNEL_MODES.map(nextChannel), ['a', 'b', 'stereo'])
assert.equal(nextChoke(0), 1)
assert.equal(nextChoke(4), 0)

// playback: offsets / lengths / rates from the points; reverse reads the mirrored recording
const dur = KEYS * SLICE_SEC
const pb = samplerPlayback({ ...k0, in: 0.25, out: 0.5, tune: 12 }, dur)
assert.ok(Math.abs(pb.offset - 3) < 1e-9 && Math.abs(pb.length - 3) < 1e-9 && Math.abs(pb.rate - 2) < 1e-9)
const rb = samplerPlayback({ ...k0, in: 0.25, out: 0.5, reverse: true }, dur)
assert.ok(Math.abs(rb.offset - 6) < 1e-9, 'reversed: starts at the mirrored out point')

// withKey replaces one key and leaves the kit it came from alone (presets hold kits by value)
const edited = withKey(sk, 5, (x) => ({ ...(x as SamplerKey), gain: 7 }))
assert.equal((edited.keys[5] as SamplerKey).gain, 7)
assert.equal((sk.keys[5] as SamplerKey).gain, 0)
const copy = cloneKit(edited)
assert.notEqual(copy.keys[5], edited.keys[5])
assert.deepEqual(copy, edited)

// dbox [M p.37]: 24 keys, each its own sound; pitch · wave · env · mode, shifted osc 2 + filter
const db = dboxKit('club')
assert.equal(db.engine, 'dbox')
assert.deepEqual(
  [0, 1, 2, 3].map((i) => dboxParam(i, false)),
  ['pitch', 'wave', 'env', 'mod'],
)
assert.deepEqual(
  [0, 1, 2, 3].map((i) => dboxParam(i, true)),
  ['pitch2', 'wave2', 'env2', 'cutoff'],
)
const sigs = new Set(db.keys.map((x) => JSON.stringify(x)))
assert.equal(sigs.size, KEYS, 'every key is a different sound')
for (const name of DBOX_KIT_NAMES) {
  const kk = dboxKit(name)
  for (const x of kk.keys as DboxKey[])
    for (const v of [x.pitch, x.wave, x.env, x.mod, x.pitch2, x.wave2, x.env2, x.cutoff])
      assert.ok(v >= 0 && v <= 1, `${name} in range`)
}
assert.notDeepEqual(dboxKit('metal').keys, dboxKit('boom').keys, 'kits differ')
const kick = db.keys[0] as DboxKey
assert.ok(dboxFreq(kick.pitch) > 40 && dboxFreq(kick.pitch) < 70, 'key 1 is a kick')
assert.equal(dboxWave(kick.wave), 'sine')
assert.ok(dboxEnv(kick.env).drop > 0.5, 'the short side drops the pitch')
assert.equal(dboxWave((db.keys[6] as DboxKey).wave), 'noise', 'the hats are noise')
assert.equal(dboxRatio(0), 1 / 8)
assert.equal(dboxRatio(0.5), 1 / 2)
assert.equal(dboxRatio(1), 1)
assert.equal(dboxEnv(0.5).decay, dboxEnv(0.75).decay)
assert.ok(dboxEnv(1).attack > 0.3, 'ATTACK end swells')
assert.equal(editDboxKey(kick, 'mod', 0, 3).mod, 3 / 7)
assert.equal(dboxMode(editDboxKey(kick, 'mod', 0, 20).mod), 7)
assert.equal(editDboxKey(kick, 'cutoff', -2, 0).cutoff, 0)

// the drum envelope's transient processor [M p.38]: gain 0.5 = unity, attack low = sharp + boosted
const e = drumEnvelope([0.5, 0.5, 0.5, 0.5])
assert.equal(e.gainDb, 0)
assert.ok(drumEnvelope([0, 0.5, 0.5, 0.5]).boost > 0 && drumEnvelope([1, 0.5, 0.5, 0.5]).attack > 0.05)
assert.ok(drumEnvelope([0.5, 0.5, 1, 0.5]).release > drumEnvelope([0.5, 0.5, 0, 0.5]).release)
assert.ok(drumEnvelope([0.5, 0.5, 0.5, 1]).hold > drumEnvelope([0.5, 0.5, 0.5, 0]).hold)

// our recordings: 24 parts, a hit at the start of each, the two takes differ, each kit sounds its own way
const sr = 22050
const rec = renderRecording('house', sr)
assert.equal(rec.left.length, Math.round(SLICE_SEC * sr) * KEYS)
const per = Math.round(SLICE_SEC * sr)
for (let i = 0; i < KEYS; i++) {
  let m = 0
  for (let j = 0; j < per * 0.25; j++) m = Math.max(m, Math.abs(rec.left[i * per + j]))
  assert.ok(m > 0.02, `part ${i} has a hit`)
  assert.ok(Number.isFinite(m) && m < 1.5)
  // the part ends in silence (no hit rings into the next key)
  assert.ok(Math.abs(rec.left[(i + 1) * per - 1]) < 1e-3, `part ${i} ends quiet`)
}
let diff = 0
for (let j = 0; j < rec.left.length; j += 97) diff += Math.abs(rec.left[j] - rec.right[j])
assert.ok(diff > 1, 'take B is a variation')
const other = renderRecording('dust', sr)
let d2 = 0
for (let j = 0; j < rec.left.length; j += 97) d2 += Math.abs(rec.left[j] - other.left[j])
assert.ok(d2 > 1, 'kits differ')
assert.equal(renderRecording('house', sr), rec, 'cached')
const pk = recordingPeaks(rec, 240)
assert.equal(pk.length, 240)
assert.equal(Math.max(...pk), 1)
for (const n of SAMPLER_KIT_NAMES) assert.ok(renderRecording(n, 8000).left.every(Number.isFinite), `${n} renders`)

console.log('drum tests ok')
