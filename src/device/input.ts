// the device input layer (parity B1): one gesture state machine for every way the virtual OP–1 field is played —
// the svg drawing (OP1Field.tsx), the 3d device (device3d/interact.ts) and the computer keyboard. surfaces report
// raw presses, releases and knob values; this module turns them into device gestures (dispatch.ts acts on them):
//   - shift: held (pointer, touch or the computer's Shift key) or latched. a quick click on the on-screen shift
//     latches it for the next control (like sticky keys); that control's release lets it go. click shift again
//     to drop a latch.
//   - any button can be latched down with a right-click (a mouse has one pointer: right-click tape, then click ←
//     makes tape + ←). right-click it again to let it go.
//   - hold time: `hold` gestures at 200 ms and 2 s while a button stays down; `release` carries the held time and
//     whether it was a tap. a second tap within 300 ms is a double tap.
//   - chords: every gesture lists the other buttons held at that moment.
//   - encoders: a knob pressed and let go without turning is a tap (shift + tap too); turns carry the change since
//     the last value (the field's encoders are endless) and the shift state.
// no audio or store imports: the module is pure and testable in node (see the B1 notes in docs/parity.md).
import type { ButtonId, EncoderColor } from '../core/types'

/** a press shorter than this is a tap (also the shift latch click) */
export const TAP_MS = 300
/** hold thresholds: the help / mode bubble and solo are 200 ms, preset save 2 s [M pp.7,10] */
export const HOLD_MS = 200
export const LONG_HOLD_MS = 2000
/** a second tap of the same control within this is a double tap */
export const DOUBLE_TAP_MS = 300
/** a wheel turn with shift latched gives the latch back once the wheel rests this long */
const WHEEL_REST_MS = 450

export type Source = 'pointer' | 'touch' | 'keyboard' | 'latch' | 'midi'

interface Mods {
  /** shift held or latched */
  shift: boolean
  /** the other buttons down at that moment (chords) */
  held: ButtonId[]
}

export type Gesture =
  /** a button's drawn state changed (held, latched or let go): the screen and the cap follow */
  | { kind: 'visual'; id: ButtonId; down: boolean }
  | ({ kind: 'press'; id: ButtonId; double: boolean; src: Source } & Mods)
  | ({ kind: 'release'; id: ButtonId; ms: number; tap: boolean; src: Source } & Mods)
  /** still held after `ms` (fires once at HOLD_MS and once at LONG_HOLD_MS) */
  | ({ kind: 'hold'; id: ButtonId; ms: number } & Mods)
  | ({ kind: 'key'; index: number; down: boolean } & Mods)
  /** value = the knob's new raw value, delta = the change since the last one (endless encoder semantics) */
  | ({ kind: 'turn'; color: EncoderColor; value: number; delta: number; dragging: boolean } & Mods)
  | ({ kind: 'encoderTap'; color: EncoderColor } & Mods)

export interface InputClock {
  now(): number
  setTimeout(f: () => void, ms: number): unknown
  clearTimeout(id: unknown): void
}

const realClock: InputClock = {
  now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  setTimeout: (f, ms) => setTimeout(f, ms),
  clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
}

interface Hold {
  at: number
  sources: Set<string>
  src: Source
  /** another control was used while this one was down (so its release is no tap) */
  usedOther: boolean
  /** shift was active when it went down */
  shift: boolean
  timers: unknown[]
}

interface EncHold {
  at: number
  turned: boolean
  lastRaw: number
  shift: boolean
}

export interface InputLayer {
  /** a button goes down / up. `src` + `id` identify the finger / key holding it (reference counted) */
  button(id: ButtonId, down: boolean, src?: Source, pointer?: string | number): void
  /** right-click latch: hold the button down until toggled again */
  toggleLatch(id: ButtonId): void
  key(index: number, down: boolean): void
  /** a knob is grabbed at `value` (pointer down) */
  encoderDown(color: EncoderColor, value: number): void
  /** the knob's new raw value (drag, wheel, arrow keys) */
  encoderTurn(color: EncoderColor, value: number, dragging?: boolean): void
  /** the knob is let go: no turn in between and quick = a tap */
  encoderUp(color: EncoderColor): void
  /** let go of everything (window blur, a surface unmounting) */
  releaseAll(): void
  shiftActive(): boolean
  shiftLatched(): boolean
  /** buttons down right now (held or latched) */
  held(): ButtonId[]
  isDown(id: ButtonId): boolean
}

export interface LayerOptions {
  clock?: InputClock
  /** the stored knob value (the base of a wheel / keyboard turn) */
  encoderValue?: (color: EncoderColor) => number
}

export function createInputLayer(out: (g: Gesture) => void, opts: LayerOptions = {}): InputLayer {
  const clock = opts.clock ?? realClock
  const holds = new Map<ButtonId, Hold>()
  const lastTap = new Map<ButtonId, number>()
  const encs = new Map<EncoderColor, EncHold>()
  const lastRaw = new Map<EncoderColor, number>()
  let latched = false
  /** controls that went down while shift was latched: the latch ends when the last of them lets go */
  const consumers = new Set<string>()
  let wheelTimer: unknown = null
  /** visual state last sent per button */
  const shown = new Map<ButtonId, boolean>()

  const shiftActive = (): boolean => holds.has('shift') || latched
  const others = (id?: ButtonId): ButtonId[] => [...holds.keys()].filter((b) => b !== id)
  const mods = (id?: ButtonId): Mods => ({ shift: shiftActive(), held: others(id) })
  const emit = (g: Gesture): void => {
    try {
      out(g)
    } catch (err) {
      console.error('[input] gesture handler failed', err)
    }
  }

  const syncVisual = (id: ButtonId): void => {
    const down = id === 'shift' ? shiftActive() : holds.has(id)
    if ((shown.get(id) ?? false) === down) return
    shown.set(id, down)
    emit({ kind: 'visual', id, down })
  }

  /** something other than `except` was used: no held button's release counts as a tap any more */
  const touchOthers = (except?: ButtonId): void => {
    for (const [b, h] of holds) if (b !== except) h.usedOther = true
  }

  /** a control went down: if shift is latched, it takes the latch for its press */
  const consume = (key: string): void => {
    if (latched) consumers.add(key)
  }
  const giveBack = (key: string): void => {
    if (!consumers.delete(key) || consumers.size > 0) return
    if (latched) {
      latched = false
      syncVisual('shift')
    }
  }

  const keyOf = (src: Source, pointer?: string | number): string => `${src}:${pointer ?? ''}`

  const layer: InputLayer = {
    button(id, down, src = 'pointer', pointer) {
      const k = keyOf(src, pointer)
      const h = holds.get(id)
      if (down) {
        if (h) {
          h.sources.add(k)
          return
        }
        const at = clock.now()
        const shiftNow = shiftActive()
        const hold: Hold = { at, sources: new Set([k]), src, usedOther: false, shift: shiftNow, timers: [] }
        touchOthers(id)
        if (id !== 'shift') consume('b:' + id)
        const m = mods(id)
        holds.set(id, hold)
        syncVisual(id)
        const double = at - (lastTap.get(id) ?? -Infinity) < DOUBLE_TAP_MS
        emit({ kind: 'press', id, double, src, ...m })
        for (const ms of [HOLD_MS, LONG_HOLD_MS]) {
          hold.timers.push(
            clock.setTimeout(() => {
              if (holds.get(id) === hold) emit({ kind: 'hold', id, ms, ...mods(id) })
            }, ms),
          )
        }
        return
      }
      if (!h || !h.sources.delete(k)) return
      if (h.sources.size > 0) return
      holds.delete(id)
      for (const t of h.timers) clock.clearTimeout(t)
      const now = clock.now()
      const ms = now - h.at
      const tap = ms < TAP_MS && !h.usedOther
      if (id === 'shift') {
        // a quick click on the drawn shift latches it (or drops a latch); the computer's Shift never latches
        if (tap && src !== 'keyboard' && src !== 'latch') {
          latched = !latched
          consumers.clear()
        }
        syncVisual('shift')
        emit({ kind: 'release', id, ms, tap, src, shift: h.shift, held: others(id) })
        return
      }
      syncVisual(id)
      lastTap.set(id, tap ? now : -Infinity)
      emit({ kind: 'release', id, ms, tap, src, shift: h.shift || shiftActive(), held: others(id) })
      giveBack('b:' + id)
    },

    toggleLatch(id) {
      const h = holds.get(id)
      if (h?.sources.has(keyOf('latch'))) layer.button(id, false, 'latch')
      else layer.button(id, true, 'latch')
    },

    key(index, down) {
      if (down) {
        touchOthers()
        consume('k:' + index)
        emit({ kind: 'key', index, down: true, ...mods() })
      } else {
        emit({ kind: 'key', index, down: false, ...mods() })
        giveBack('k:' + index)
      }
    },

    encoderDown(color, value) {
      touchOthers()
      consume('e:' + color)
      encs.set(color, { at: clock.now(), turned: false, lastRaw: value, shift: shiftActive() })
    },

    encoderTurn(color, value, dragging = false) {
      if (!Number.isFinite(value)) return
      const e = encs.get(color)
      const base = e ? e.lastRaw : (lastRaw.get(color) ?? opts.encoderValue?.(color) ?? value)
      const delta = value - base
      if (e) e.lastRaw = value
      lastRaw.set(color, value)
      if (Math.abs(delta) < 1e-9) return
      touchOthers()
      if (e) e.turned = true
      else if (latched) {
        // a wheel / keyboard turn: the latch is given back once the wheel rests
        consume('w:' + color)
        if (wheelTimer !== null) clock.clearTimeout(wheelTimer)
        wheelTimer = clock.setTimeout(() => {
          wheelTimer = null
          giveBack('w:' + color)
        }, WHEEL_REST_MS)
      }
      emit({ kind: 'turn', color, value, delta, dragging: dragging || !!e, ...mods() })
      // wheel / keyboard turns re-read the stored value next time (the dispatcher may have moved it)
      if (!e) lastRaw.delete(color)
    },

    encoderUp(color) {
      const e = encs.get(color)
      if (!e) return
      encs.delete(color)
      lastRaw.delete(color)
      if (!e.turned && clock.now() - e.at < TAP_MS)
        emit({ kind: 'encoderTap', color, shift: e.shift || shiftActive(), held: others() })
      giveBack('e:' + color)
    },

    releaseAll() {
      for (const [id, h] of [...holds])
        for (const s of [...h.sources]) {
          const [src, ...rest] = s.split(':')
          layer.button(id, false, src as Source, rest.join(':'))
        }
      for (const c of [...encs.keys()]) layer.encoderUp(c)
      consumers.clear()
      if (latched) {
        latched = false
        syncVisual('shift')
      }
    },

    shiftActive,
    shiftLatched: () => latched,
    held: () => [...holds.keys()],
    isDown: (id) => holds.has(id) || (id === 'shift' && latched),
  }
  return layer
}

// ---------------------------------------------------------------- the one layer of the page

const handlers = new Set<(g: Gesture) => void>()
let encoderValueOf: ((c: EncoderColor) => number) | null = null

/** the page's one input layer (every surface and the keyboard feed it; dispatch.ts listens) */
export const input: InputLayer = createInputLayer(
  (g) => {
    for (const h of handlers) h(g)
  },
  { encoderValue: (c) => encoderValueOf?.(c) ?? 0.5 },
)

/** listen to gestures (dispatch.ts registers the device's behaviour; later batches may add more) */
export function onGesture(h: (g: Gesture) => void): () => void {
  handlers.add(h)
  return () => handlers.delete(h)
}

/** where wheel / keyboard turns start from (the device store's knob value) */
export function setEncoderValueSource(f: (c: EncoderColor) => number): void {
  encoderValueOf = f
}

// ---------------------------------------------------------------- computer keyboard (optional qwerty map)
// the computer's Shift is the device's shift whenever a playable device is on the page. the rest of the map only
// works once the device was clicked (it "has the keyboard"), so page shortcuts keep working elsewhere; a click
// outside the device or esc gives the keyboard back.

/** e.code → musical key index 0..23 (F … E, like a piano on the home row: a s d f g h j k l ; ' white, w e r
 *  y u o p [ black) */
export const QWERTY_KEYS: Readonly<Record<string, number>> = {
  KeyA: 0,
  KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyR: 5,
  KeyF: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyK: 12,
  KeyO: 13,
  KeyL: 14,
  KeyP: 15,
  Semicolon: 16,
  BracketLeft: 17,
  Quote: 18,
}

/** e.code → device button */
export const QWERTY_BUTTONS: Readonly<Record<string, ButtonId>> = {
  KeyZ: 'synth',
  KeyX: 'drum',
  KeyC: 'tape',
  KeyV: 'mixer',
  KeyB: 't1',
  KeyN: 't2',
  KeyM: 't3',
  Comma: 't4',
  Digit1: 'k1',
  Digit2: 'k2',
  Digit3: 'k3',
  Digit4: 'k4',
  Digit5: 'k5',
  Digit6: 'k6',
  Digit7: 'k7',
  Digit8: 'k8',
  Digit9: 'lift',
  Digit0: 'drop',
  Minus: 'split',
  Enter: 'record',
  Backspace: 'stop',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Period: 'metronome',
  Slash: 'sequencer',
}

const surfaces = new Set<Element>()
let kbdActive = false
let installed = false
/** space: play, or stop while playing (asked of the dispatcher, which knows the transport) */
let spaceButton: () => ButtonId = () => 'play'
const kbdHeld = new Map<string, { kind: 'button'; id: ButtonId } | { kind: 'key'; index: number }>()
const kbdListeners = new Set<(on: boolean) => void>()

function setKbd(on: boolean): void {
  if (kbdActive === on) return
  kbdActive = on
  if (!on) releaseKbd()
  for (const el of surfaces) el.toggleAttribute?.('data-keys', on)
  for (const f of kbdListeners) f(on)
}

function releaseKbd(): void {
  for (const [code, h] of [...kbdHeld]) {
    kbdHeld.delete(code)
    if (h.kind === 'button') input.button(h.id, false, 'keyboard', code)
    else input.key(h.index, false)
  }
}

/** a playable device on the page (its root element). returns the unregister function */
export function registerSurface(el: Element): () => void {
  surfaces.add(el)
  return () => {
    surfaces.delete(el)
    if (surfaces.size === 0) {
      setKbd(false)
      input.button('shift', false, 'keyboard', 'Shift')
    }
  }
}

/** the device has the computer keyboard (after a click on it) */
export function keyboardActive(): boolean {
  return kbdActive
}

export function onKeyboardActive(f: (on: boolean) => void): () => void {
  kbdListeners.add(f)
  return () => kbdListeners.delete(f)
}

export function setSpaceButton(f: () => ButtonId): void {
  spaceButton = f
}

function typing(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (!el || !el.tagName) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

function onKeyDown(e: KeyboardEvent): void {
  if (surfaces.size === 0 || typing(e.target)) return
  if (e.key === 'Shift') {
    input.button('shift', true, 'keyboard', 'Shift')
    return
  }
  if (!kbdActive || e.metaKey || e.ctrlKey || e.altKey) return
  if (e.key === 'Escape') {
    // esc gives the keyboard back to the page (a second esc reaches the page: stop everything)
    e.preventDefault()
    e.stopImmediatePropagation()
    setKbd(false)
    return
  }
  const code = e.code
  let hit: { kind: 'button'; id: ButtonId } | { kind: 'key'; index: number } | null = null
  if (code === 'Space') hit = { kind: 'button', id: spaceButton() }
  else if (code in QWERTY_BUTTONS) hit = { kind: 'button', id: QWERTY_BUTTONS[code] }
  else if (code in QWERTY_KEYS) hit = { kind: 'key', index: QWERTY_KEYS[code] }
  if (!hit) return
  // the device has the keyboard: page shortcuts on the same keys stay quiet (this listener runs first)
  e.preventDefault()
  e.stopImmediatePropagation()
  if (e.repeat || kbdHeld.has(code)) return
  kbdHeld.set(code, hit)
  if (hit.kind === 'button') input.button(hit.id, true, 'keyboard', code)
  else input.key(hit.index, true)
}

function onKeyUp(e: KeyboardEvent): void {
  if (e.key === 'Shift') {
    input.button('shift', false, 'keyboard', 'Shift')
    return
  }
  const h = kbdHeld.get(e.code)
  if (!h) return
  kbdHeld.delete(e.code)
  e.preventDefault()
  e.stopImmediatePropagation()
  if (h.kind === 'button') input.button(h.id, false, 'keyboard', e.code)
  else input.key(h.index, false)
}

function onPointerDown(e: PointerEvent): void {
  const t = e.target as Node | null
  let inside = false
  if (t) for (const el of surfaces) if (el.contains(t)) inside = true
  setKbd(inside)
}

/** install the keyboard + focus listeners once (boot.ts, before any page registers its own shortcuts, so the
 *  device's keys are heard first while it has the keyboard) */
export function installKeyboard(win: Window = window): void {
  if (installed) return
  installed = true
  win.addEventListener('keydown', onKeyDown, true)
  win.addEventListener('keyup', onKeyUp, true)
  win.addEventListener('pointerdown', onPointerDown, true)
  win.addEventListener('blur', () => {
    releaseKbd()
    input.releaseAll()
  })
}
