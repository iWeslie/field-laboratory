// parity B9: the six lfos as numbers — shapes, speeds (free and tempo synced), where each lands (destination +
// parameter), bipolar amounts, the note-synced value lfo, the tremolo's fade-in, velocity, midi cc, element sources.
// run: npx tsx tests/lfo.test.ts (what they do to the sound is checked in the browser)
import assert from 'node:assert/strict'
import * as L from '../src/device/lfo/pure.ts'
import type { Quad } from '../src/device/model.ts'

const near = (a: number, b: number, eps = 1e-6): void => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`)
const inp = (o: Partial<L.LfoInputs> = {}): L.LfoInputs => ({
  t: 0,
  bpm: 120,
  sinceNote: Infinity,
  velocity: 0.75,
  gforce: 0,
  mic: 0,
  env: 0,
  cc: [null, null, null, null],
  ...o,
})
const q = (a: number, b: number, c: number, d: number): Quad => [a, b, c, d]

// destinations / parameters by quarter of the knob, names per module
assert.equal(L.destOf(0), 'engine')
assert.equal(L.destOf(0.3), 'envelope')
assert.equal(L.destOf(0.6), 'fx')
assert.equal(L.destOf(1), 'main')
assert.equal(L.paramOf(0.99), 3)
assert.equal(L.paramName('engine', 2, 'fm'), 'TOPOLOGY')
assert.equal(L.paramName('envelope', 3, null), 'RELEASE')
assert.equal(L.paramName('main', 1, null), 'PITCH')
assert.equal(L.paramName('fx', 0, null, ['size', 'tone']), 'SIZE')
assert.equal(L.paramName('engine', 0, 'nope'), 'PARAM 1')

// shapes are -1..1 and periodic
for (const s of [...L.TREMOLO_SHAPES, ...L.VALUE_SHAPES]) {
  for (let i = 0; i <= 20; i++) {
    const v = L.shapeAt(s, i / 20)
    assert.ok(v >= -1 - 1e-9 && v <= 1 + 1e-9, `${s} in range`)
    near(L.shapeAt(s, i / 20 + 3), v, 1e-9)
  }
}
near(L.shapeAt('sine', 0.25), 1)
assert.equal(L.shapeAt('square', 0.25), 1)
assert.equal(L.shapeAt('square', 0.75), -1)
assert.ok(L.shapeAt('ramp', 0.9) > L.shapeAt('ramp', 0.1))
assert.ok(L.shapeAt('saw', 0.9) < L.shapeAt('saw', 0.1))
// shape pickers: alt[0] selects, shapeAlt is the inverse
for (let i = 0; i < 5; i++) assert.equal(L.tremoloShape([L.shapeAlt(i, 5), 0.5, 0.5, 0.5]), L.TREMOLO_SHAPES[i])
for (let i = 0; i < 4; i++) assert.equal(L.valueShape([L.shapeAlt(i, 4), 0.5, 0.5, 0.5]), L.VALUE_SHAPES[i])
assert.equal(L.valueShape([L.shapeAlt(4, 4), 0.5, 0.5, 0.5]), 'square')

// speeds: free hz rises over the knob (fine ± half an octave); synced follows the bpm and the printed digit
assert.ok(L.freeHz(1) > L.freeHz(0.5) && L.freeHz(0.5) > L.freeHz(0))
near(L.freeHz(0.5, 1) / L.freeHz(0.5, 0.5), Math.SQRT2, 1e-9)
assert.equal(L.speedDigit(0.5), 5)
near(L.syncedHz(4 / 9, 120), 2) // digit 4 = one beat at 120 bpm = 2 hz
near(L.syncedHz(4 / 9, 60), 1)

// random: a held value per period, landing on the chosen parameter scaled by the amount
const rq = q(4 / 9, 1, 0, 0.6) // one beat, full amount, engine, param 2
const a = L.evaluate('random', rq, L.DEFAULT_ALT, inp({ t: 0.1 }))
const b = L.evaluate('random', rq, L.DEFAULT_ALT, inp({ t: 0.4 }))
const c = L.evaluate('random', rq, L.DEFAULT_ALT, inp({ t: 0.6 }))
near(a.add.engine[2], b.add.engine[2])
assert.notEqual(a.add.engine[2], c.add.engine[2])
near(a.add.engine[2], a.out * 0.5)
assert.equal(a.add.engine[0], 0)
const z = L.evaluate('random', q(4 / 9, 0, 0, 0.6), L.DEFAULT_ALT, inp({ t: 0.1 }))
assert.ok(L.idle(z), 'amount 0 changes nothing')

// value: restarts on a note; square shape by default
const vq = q(4 / 9, 1, 0.3, 0) // envelope attack
const v0 = L.evaluate('value', vq, L.DEFAULT_ALT, inp({ t: 50, sinceNote: 0.1 }))
const v1 = L.evaluate('value', vq, L.DEFAULT_ALT, inp({ t: 99, sinceNote: 0.1 }))
near(v0.add.envelope[0], v1.add.envelope[0])
assert.equal(v0.out, 1)
assert.equal(L.evaluate('value', vq, L.DEFAULT_ALT, inp({ sinceNote: 0.3 })).out, -1)

// tremolo: pitch ± and volume ±, the fade-in envelope, negative amounts invert
const tq = q(0.5, 1, 1, 0) // full pitch +, full volume +, no fade
const peak = L.evaluate('tremolo', tq, [L.shapeAlt(0, 5), 0.5, 0.5, 0.5], inp({ t: 0.25 / L.freeHz(0.5) }))
near(peak.out, 1, 1e-6)
near(peak.cents, 100, 1e-3)
near(peak.gain, 1, 1e-6)
const trough = L.evaluate('tremolo', tq, [L.shapeAlt(0, 5), 0.5, 0.5, 0.5], inp({ t: 0.75 / L.freeHz(0.5) }))
near(trough.gain, 0, 1e-6)
const inv = L.evaluate('tremolo', q(0.5, 0, 0, 0), [L.shapeAlt(0, 5), 0.5, 0.5, 0.5], inp({ t: 0.25 / L.freeHz(0.5) }))
near(inv.cents, -100, 1e-3)
near(inv.gain, 0, 1e-6) // inverted: the peak is the dip
const neutral = L.evaluate('tremolo', q(0.5, 0.5, 0.5, 0), L.DEFAULT_ALT, inp({ t: 1.3 }))
assert.ok(L.idle(neutral), 'amounts at the middle = no tremolo')
const faded = L.evaluate(
  'tremolo',
  q(0.5, 1, 0.5, 1),
  [L.shapeAlt(0, 5), 0.5, 0.5, 0.5],
  inp({ t: 0.25 / L.freeHz(0.5), sinceNote: 0.3 }),
)
near(faded.cents, 10, 1e-3) // 3 s fade: 10% in after 0.3 s

// velocity: destination by velocity, soft notes quieter
const ve = L.evaluate('velocity', q(1, 1, 0.99, 0), L.DEFAULT_ALT, inp({ sinceNote: 0.1, velocity: 0.5 }))
near(ve.gain, 0.5 * Math.max(0, Math.min(1.6, 1 + 0.5)), 1e-9)
assert.ok(L.idle(L.evaluate('velocity', q(1, 1, 0, 0), L.DEFAULT_ALT, inp())), 'no note yet')

// midi: cc i → the destination B O G R picked, the parameter of the shifted layer; values set the knob outright
const mq = q(0, 0.3, 0.6, 1) // engine · envelope · fx · main
const malt: Quad = [0.1, 0.9, 0.4, 0.3] // params 0 · 3 · 1 · 1 (main: pitch)
const mm = L.evaluate('midi', mq, malt, inp({ cc: [127, 0, 64, 127] }))
assert.equal(mm.set.engine[0], 1)
assert.equal(mm.set.envelope[3], 0)
near(mm.set.fx[1]!, 64 / 127)
near(mm.cents, 1200)
assert.ok(L.idle(L.evaluate('midi', mq, malt, inp())), 'no cc yet')

// element: g-force bipolar, mic / env unipolar, sum
assert.equal(L.elementSource(0.2), 'G')
assert.equal(L.elementSource(0.55), 'MIC')
assert.equal(L.elementSource(0.75), 'ENV')
assert.equal(L.elementSource(0.95), 'SUM')
const eg = L.evaluate('element', q(0.1, 1, 0.99, 2 / 4), L.DEFAULT_ALT, inp({ gforce: -0.5 })) // main pan
near(eg.pan, -0.5)
const em = L.evaluate('element', q(0.55, 1, 0.99, 0), L.DEFAULT_ALT, inp({ mic: 0.4 })) // main volume
near(em.gain, 1.4)
const es = L.evaluate('element', q(0.95, 1, 0.99, 0), L.DEFAULT_ALT, inp({ mic: 0.75, env: 0.75, gforce: 0 }))
near(es.out, 1)

// landing on main: tone darkens on the low half only, gain never negative
const tm = L.emptyMod()
L.land(tm, 'main', 3, -1, 1)
near(tm.tone, 0)
const tg = L.emptyMod()
L.land(tg, 'main', 0, -1, 1)
assert.equal(tg.gain, 0)
assert.equal(L.modded(0.9, 0.5, null), 1)
assert.equal(L.modded(0.9, 0.5, 0.2), 0.2)

console.log('lfo: all ok')
