import assert from 'node:assert/strict'
import { createInputLayer, type Gesture, HOLD_MS, LONG_HOLD_MS } from '../src/device/input.ts'

let t = 0
const timers: { at: number; f: () => void; id: number }[] = []
let nid = 0
const clock = {
  now: () => t,
  setTimeout: (f: () => void, ms: number) => {
    const id = ++nid
    timers.push({ at: t + ms, f, id })
    return id
  },
  clearTimeout: (id: unknown) => {
    const i = timers.findIndex((x) => x.id === id)
    if (i >= 0) timers.splice(i, 1)
  },
}
const advance = (ms: number) => {
  const end = t + ms
  for (;;) {
    timers.sort((a, b) => a.at - b.at)
    const next = timers[0]
    if (!next || next.at > end) break
    timers.shift()
    t = next.at
    next.f()
  }
  t = end
}
let log: Gesture[] = []
const L = createInputLayer((g) => log.push(g), { clock, encoderValue: () => 0.5 })
const kinds = () => log.map((g) => g.kind + ('id' in g ? ':' + g.id : '') + ('color' in g ? ':' + g.color : ''))

// 1. shift click latches, next press consumes it
L.button('shift', true)
advance(80)
L.button('shift', false)
assert.equal(L.shiftLatched(), true, 'click latches shift')
log = []
L.button('t1', true)
const p = log.find((g) => g.kind === 'press')!
assert.equal(p.kind === 'press' && p.shift, true, 'latched shift applies to next press')
advance(50)
L.button('t1', false)
assert.equal(L.shiftLatched(), false, 'release consumes latch')
assert.ok(
  log.some((g) => g.kind === 'visual' && g.id === 'shift' && !g.down),
  'shift visual released',
)

// 2. shift held long is not a latch
L.button('shift', true)
advance(500)
L.button('shift', false)
assert.equal(L.shiftLatched(), false)
// keyboard shift never latches
L.button('shift', true, 'keyboard', 'Shift')
advance(50)
L.button('shift', false, 'keyboard', 'Shift')
assert.equal(L.shiftLatched(), false)
// shift held + turn → not a latch, turn has shift
L.button('shift', true)
log = []
L.encoderTurn('blue', 0.6)
advance(50)
L.button('shift', false)
const tr = log.find((g) => g.kind === 'turn')!
assert.ok(tr.kind === 'turn' && tr.shift && Math.abs(tr.delta - 0.1) < 1e-9)
assert.equal(L.shiftLatched(), false, 'shift used for a turn does not latch')

// 3. hold timers + tap
log = []
L.button('k1', true)
advance(HOLD_MS + 1)
advance(LONG_HOLD_MS)
L.button('k1', false)
assert.deepEqual(
  log.filter((g) => g.kind === 'hold').map((g) => g.kind === 'hold' && g.ms),
  [HOLD_MS, LONG_HOLD_MS],
)
const rel = log.find((g) => g.kind === 'release')!
assert.ok(rel.kind === 'release' && !rel.tap && rel.ms > LONG_HOLD_MS)

// 4. double tap
log = []
L.button('t3', true)
advance(60)
L.button('t3', false)
advance(100)
L.button('t3', true)
advance(60)
L.button('t3', false)
const presses = log.filter((g) => g.kind === 'press')
assert.deepEqual(
  presses.map((g) => g.kind === 'press' && g.double),
  [false, true],
)

// 5. chord: tape held + left
log = []
L.button('tape', true)
L.button('left', true)
const lp = log.filter((g) => g.kind === 'press').pop()!
assert.ok(lp.kind === 'press' && lp.held.includes('tape'))
L.button('left', false)
L.button('tape', false)
const tapeRel = log.filter((g) => g.kind === 'release' && g.id === 'tape').pop()!
assert.ok(tapeRel.kind === 'release' && !tapeRel.tap, 'a chord root is no tap')

// 6. right-click latch holds until toggled
log = []
L.toggleLatch('stop')
assert.ok(L.isDown('stop'))
L.button('right', true)
L.button('right', false)
assert.ok(log.some((g) => g.kind === 'press' && g.id === 'right' && g.held.includes('stop')))
L.toggleLatch('stop')
assert.ok(!L.isDown('stop'))

// 7. encoder tap vs turn
log = []
L.encoderDown('green', 0.4)
advance(100)
L.encoderUp('green')
assert.deepEqual(kinds(), ['encoderTap:green'])
log = []
L.encoderDown('green', 0.4)
L.encoderTurn('green', 0.45, true)
L.encoderTurn('green', 0.5, true)
L.encoderUp('green')
assert.deepEqual(kinds(), ['turn:green', 'turn:green'])
assert.ok(log.every((g) => g.kind === 'turn' && Math.abs(g.delta - 0.05) < 1e-9))
log = []
L.encoderDown('green', 0.4)
advance(600)
L.encoderUp('green')
assert.deepEqual(kinds(), [], 'a long press without turning is no tap')
// shift + tap
L.button('shift', true)
advance(10)
log = []
L.encoderDown('orange', 0.5)
L.encoderUp('orange')
L.button('shift', false)
const et = log.find((g) => g.kind === 'encoderTap')!
assert.ok(et.kind === 'encoderTap' && et.shift)

// 8. multi-source reference counting
log = []
L.button('play', true, 'pointer', 1)
L.button('play', true, 'keyboard', 'Space')
L.button('play', false, 'pointer', 1)
assert.ok(L.isDown('play'))
L.button('play', false, 'keyboard', 'Space')
assert.ok(!L.isDown('play'))
assert.equal(log.filter((g) => g.kind === 'press').length, 1)

// 9. releaseAll
L.toggleLatch('tape')
L.button('shift', true)
advance(10)
L.button('shift', false)
assert.ok(L.shiftLatched())
L.releaseAll()
assert.deepEqual(L.held(), [])
assert.ok(!L.shiftLatched())
console.log('input layer: all ok')
