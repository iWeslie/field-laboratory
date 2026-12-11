// parity B17: the amp engine (its chain's settings and overdrive), the tuner's pitch detection, keyboard detune, the
// battery on the leds (hold help), shift = fine on the fx pages, amp as a selectable synth engine.
// run: npx tsx tests/amp.test.ts
import assert from 'node:assert/strict'
import { ampSettings, clip, driveCurve, overdriveSample } from '../src/audio/amp.ts'
import { detectPitch, noteName, noteOf } from '../src/audio/pitch.ts'
import { DETUNE_ORDER, detuneOffset, isDetuned, keyDetuneCents, setKeyDetuneSource } from '../src/audio/keytune.ts'
import { ENGINES } from '../src/audio/engines.ts'
import { SYNTH_PRESETS } from '../src/music/presets.ts'
import { engineList } from '../src/device/presets/pure.ts'
import { ENGINE_PARAMS } from '../src/device/lfo/pure.ts'
import { quickHelp } from '../src/device/io/help.ts'
import { batteryLeds, ledOverride } from '../src/device/leds.ts'
import { useIo } from '../src/device/io/store.ts'
import { FINE, fineValue } from '../src/device/fxpages.ts'

const near = (a: number, b: number, eps: number, msg = ''): void =>
  assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} ≈ ${b} (±${eps})`)

// ---------------------------------------------------------------- the amp's chain [M p.12]
{
  const rest = ampSettings([0.5, 0.5, 0.5, 0.5])
  near(rest.volume, 1, 1e-9, 'volume at noon is unity')
  near(rest.lowDb, 0, 1e-9, 'tone flat at noon')
  near(rest.highDb, 0, 1e-9)
  assert.equal(ampSettings([0, 0.5, 0.5, 0.5]).volume, 0, 'volume 0 is silent')
  near(ampSettings([1, 0.5, 0.5, 0.5]).volume, 2, 1e-9, 'volume full is +6 dB')
  // compressor: off at 0, hard at 1, with make-up
  const c0 = ampSettings([0.5, 0, 0.5, 0.5])
  assert.equal(c0.threshold, 0)
  assert.equal(c0.ratio, 1)
  assert.equal(c0.makeupDb, 0)
  const c1 = ampSettings([0.5, 1, 0.5, 0.5])
  assert.equal(c1.threshold, -40)
  assert.equal(c1.ratio, 12)
  assert.ok(c1.makeupDb > 10 && c1.makeupDb < 40)
  // tone: dark ↔ bright tilt
  const dark = ampSettings([0.5, 0.5, 0, 0.5])
  const bright = ampSettings([0.5, 0.5, 1, 0.5])
  assert.ok(dark.lowDb > 0 && dark.highDb < 0)
  assert.ok(bright.lowDb < 0 && bright.highDb > 0)
  // overdrive: more drive in, less level after (the knob is not a volume knob)
  let prev = -Infinity
  for (let d = 0; d <= 1.0001; d += 0.1) {
    const s = ampSettings([0.5, 0.5, 0.5, d])
    assert.ok(s.driveDb > prev, 'drive rises')
    prev = s.driveDb
    // the gain through the stage at small signals never runs away (clean = unity, driven = held back)
    assert.ok(s.driveDb + s.postDb <= 30 + 1e-9, `small-signal gain ${s.driveDb + s.postDb}`)
  }
  // the clipper: bounded, monotonic, ~linear for small signals
  const curve = driveCurve(1025, 4)
  for (let i = 1; i < curve.length; i++) assert.ok(curve[i] >= curve[i - 1], 'curve rises')
  assert.ok(Math.max(...curve) <= 1.0001 && Math.min(...curve) >= -1.0001, 'curve bounded')
  near(clip(0), 0, 1e-12, 'no offset at rest')
  // harmonic distortion of a sine grows with the drive; clean at 0
  const thd = (drive: number): number => {
    const s = ampSettings([0.5, 0.5, 0.5, drive])
    const n = 4800
    const f = 10 // whole cycles in the window
    const y = new Float64Array(n)
    for (let i = 0; i < n; i++) y[i] = overdriveSample(0.5 * Math.sin((2 * Math.PI * f * i) / n), s)
    const bin = (k: number): number => {
      let re = 0
      let im = 0
      for (let i = 0; i < n; i++) {
        re += y[i] * Math.cos((2 * Math.PI * k * i) / n)
        im -= y[i] * Math.sin((2 * Math.PI * k * i) / n)
      }
      return Math.hypot(re, im)
    }
    const fund = bin(f)
    let harm = 0
    for (let h = 2; h <= 9; h++) harm += bin(f * h) ** 2
    return Math.sqrt(harm) / fund
  }
  const clean = thd(0)
  const crunch = thd(0.5)
  const fuzz = thd(1)
  assert.ok(clean < 0.05, `clean ${clean}`)
  assert.ok(crunch > clean * 3, `crunch ${crunch} > clean ${clean}`)
  assert.ok(fuzz > crunch, `fuzz ${fuzz} > crunch ${crunch}`)
  // and the output level stays in a sane band across the drive range
  for (const d of [0, 0.5, 1]) {
    const s = ampSettings([0.5, 0.5, 0.5, d])
    let peak = 0
    for (let i = 0; i < 1000; i++) peak = Math.max(peak, Math.abs(overdriveSample(0.5 * Math.sin(i / 20), s)))
    assert.ok(peak > 0.1 && peak < 1.2, `drive ${d}: peak ${peak}`)
  }
}

// ---------------------------------------------------------------- the amp as a synth engine [FW 1.6.0]
assert.ok(engineList('synth').includes('amp'), 'amp in the engine browser')
assert.ok(ENGINES.amp, 'amp has a (silent) key voice')
assert.ok((SYNTH_PRESETS.amp ?? []).length >= 4, 'amp factory presets')
for (const f of SYNTH_PRESETS.amp) assert.equal(f.engine, 'amp')
assert.deepEqual([...ENGINE_PARAMS.amp], ['VOLUME', 'COMPRESSOR', 'TONE', 'OVERDRIVE'])
assert.equal(quickHelp('envelope', { engine: 'amp', mode: 'synth' }).title, 'TUNER')
assert.equal(quickHelp('engine', { engine: 'amp', mode: 'synth' }).knobs[3], 'OVERDRIVE')

// ---------------------------------------------------------------- the tuner (T2 on the amp)
const sine = (hz: number, sr: number, n: number, harmonics: number[] = [1], amp = 0.5, noise = 0): Float32Array => {
  const out = new Float32Array(n)
  let seed = 9
  for (let i = 0; i < n; i++) {
    let v = 0
    harmonics.forEach((a, k) => (v += a * Math.sin((2 * Math.PI * hz * (k + 1) * i) / sr + k)))
    seed = (seed * 16807) % 2147483647
    out[i] = amp * v + noise * ((seed / 2147483647) * 2 - 1)
  }
  return out
}
for (const sr of [44100, 48000]) {
  for (const hz of [82.41, 110, 196, 329.63, 440, 880]) {
    const r = detectPitch(sine(hz, sr, 2048), sr, { minHz: 40, maxHz: 1500 })
    assert.ok(r, `${hz} Hz @ ${sr}`)
    const cents = 1200 * Math.log2(r!.hz / hz)
    assert.ok(Math.abs(cents) < 3, `${hz} Hz @ ${sr}: read ${r!.hz.toFixed(2)} (${cents.toFixed(2)} cents)`)
    assert.ok(r!.clarity > 0.9)
  }
}
// a plucked low e with strong overtones and a little noise: still e2, not an octave off
{
  const r = detectPitch(sine(82.41, 48000, 2048, [0.6, 1, 0.7, 0.4, 0.3], 0.3, 0.01), 48000, { minHz: 40, maxHz: 1500 })
  assert.ok(r)
  const n = noteOf(r!.hz)
  assert.equal(noteName(n.midi), 'E2')
  assert.ok(Math.abs(n.cents) < 5, `cents ${n.cents}`)
}
// a4 a little sharp reads as a4 + cents
{
  const hz = 440 * Math.pow(2, 12 / 1200)
  const r = detectPitch(sine(hz, 48000, 2048), 48000)!
  const n = noteOf(r.hz)
  assert.equal(n.midi, 69)
  near(n.cents, 12, 2, 'a4 +12 cents')
}
assert.equal(noteOf(82.41).midi, 40)
assert.equal(noteName(69), 'A4')
// silence and noise: no pitch
assert.equal(detectPitch(new Float32Array(2048), 48000), null)
assert.equal(detectPitch(sine(1, 48000, 2048, [0], 0, 0.5), 48000, { minHz: 40, maxHz: 1500 }), null)

// ---------------------------------------------------------------- keyboard detune [M p.58] (inferred)
{
  assert.equal(new Set(DETUNE_ORDER).size, 12)
  assert.equal(detuneOffset(60, 0, 12), 0, 'no cents, no detune')
  assert.equal(detuneOffset(60, 30, 0), 0, 'no notes, no detune')
  for (let n = 0; n <= 12; n++) {
    let count = 0
    for (let pc = 0; pc < 12; pc++) if (isDetuned(pc, n)) count++
    assert.equal(count, n, `${n} notes detuned`)
  }
  // the same notes in every octave
  for (let pc = 0; pc < 12; pc++) assert.equal(isDetuned(pc, 3), isDetuned(pc + 24, 3))
  // the spread: every strike lands in (0, cents], signed, and wanders
  for (const cents of [-1, 25, -50]) {
    const pitch = 60 + DETUNE_ORDER[0] // the first note to go out of tune
    let lo = Infinity
    let hi = -Infinity
    let sum = 0
    let rnd = 1
    const r = (): number => (rnd = (rnd * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 2000; i++) {
      const o = detuneOffset(pitch, cents, 3, r)
      assert.ok(o !== 0 && Math.sign(o) === Math.sign(cents) && Math.abs(o) <= Math.abs(cents) + 1e-9, `${cents}: ${o}`)
      lo = Math.min(lo, Math.abs(o))
      hi = Math.max(hi, Math.abs(o))
      sum += o
    }
    assert.ok(lo < Math.abs(cents) * 0.05 && hi > Math.abs(cents) * 0.95, `spread covers the range (${lo}..${hi})`)
    near(sum / 2000, cents / 2, Math.abs(cents) * 0.05, 'mean half way')
    // an in-tune note stays in tune
    const inTune = 60 + DETUNE_ORDER[11]
    assert.equal(detuneOffset(inTune, cents, 3, r), 0)
  }
  assert.equal(Math.abs(detuneOffset(66, 400, 12, () => 0)), 50, 'clamped to ±50 cents')
  // the hook the preview reads
  setKeyDetuneSource(() => ({ cents: 20, notes: 12 }))
  const o = keyDetuneCents(61)
  assert.ok(o > 0 && o <= 20)
  setKeyDetuneSource(null)
  assert.equal(keyDetuneCents(61), 0)
}

// ---------------------------------------------------------------- hold help: the battery on the leds [M p.5]
assert.equal(batteryLeds(100, 17), 17)
assert.equal(batteryLeds(0, 17), 0)
assert.equal(batteryLeds(1, 17), 1, 'an almost empty battery still shows one led')
assert.equal(batteryLeds(50, 17), 9)
assert.equal(batteryLeds(25, 10), 3)
assert.equal(batteryLeds(null, 17), 17, 'unknown battery: full')
useIo.setState({ battery: false })
assert.equal(ledOverride(17), null, 'not held: the audio level shows')
useIo.setState({ battery: true })
const lv = ledOverride(17)
assert.ok(lv !== null && lv > 0 && lv <= 1)
near(lv! * 17, Math.round(lv! * 17), 1e-9, 'a whole number of leds')
useIo.setState({ battery: false })

// ---------------------------------------------------------------- shift on the fx pages: fine [M p.8, OG]
near(fineValue(0.5, 0.1), 0.5 + 0.1 * FINE, 1e-12)
assert.equal(FINE, 0.1)
assert.equal(fineValue(0.99, 1), 1)
assert.equal(fineValue(0.01, -1), 0)

console.log('amp: ok')
