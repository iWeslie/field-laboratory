// ctrl mode (parity B14, com → T2 [M pp.57, 61]): the virtual device becomes a midi controller keyboard. while the
// ctrl page is up it makes no sound of its own: the musical keys send notes (the key's velocity, the page's octave),
// the encoders send cc 1–4 (relative: 1..7 clockwise, 127..121 counter-clockwise; absolute: 0..127), an encoder
// push its cc *(og: 64–67)*, and the other keys their cc (127 down, 0 up; the original OP–1's table, op1map.ts
// BUTTON_CC), all on the page's channel. shift + the encoders set channel (blue) · relative / absolute (ochre) ·
// octave (gray). T2 again goes back to com, shift + com leaves (as on every com page); shift itself only shifts
// (inferred: the manual doesn't list what each key sends on the field).
import type { ButtonId, EncoderColor } from '../../core/types'
import { midi } from '../../midi/midi'
import { BUTTON_CC, CTRL_ENCODER_CC } from '../../midi/op1map'
import { CTRL_PUSH_CC, ctrlNote, relativeValue } from './clock'
import { io } from './store'
import { keyVelocity } from './velocity'

const COLORS: readonly EncoderColor[] = ['blue', 'green', 'white', 'orange']
const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0)

/** notes this page started (index → channel + note), so a key let go later still ends its note */
const held = new Map<number, { ch: number; note: number }>()
/** buttons whose cc 127 went out */
const down = new Map<ButtonId, number>()
/** absolute mode: where each encoder stands (0..1) */
const abs: Record<EncoderColor, number> = { blue: 0.5, green: 0.5, white: 0.5, orange: 0.5 }
const lastAbs: Record<EncoderColor, number> = { blue: -1, green: -1, white: -1, orange: -1 }
/** relative mode: knob travel per detent */
const DETENT = 1 / 64
const acc: Record<EncoderColor, number> = { blue: 0, green: 0, white: 0, orange: 0 }

/** the last message (tests, the page) */
let last: { data: number[]; at: number } | null = null

function send(data: number[]): void {
  last = { data, at: now() }
  try {
    midi.send(data)
  } catch {
    /* no midi */
  }
}

const channel = (): number => Math.max(1, Math.min(16, Math.round(io().ctrl.channel)))
const cc = (ch: number, n: number, v: number): number[] => [
  0xb0 | (ch - 1),
  n & 0x7f,
  Math.max(0, Math.min(127, Math.round(v))),
]

export function ctrlOn(): boolean {
  return io().screen === 'ctrl'
}

/** a musical key in ctrl mode (and the key up of one pressed in it) */
export function ctrlKey(index: number, isDown: boolean): void {
  if (!isDown) {
    const n = held.get(index)
    if (!n) return
    held.delete(index)
    send([0x80 | (n.ch - 1), n.note, 0])
    return
  }
  if (held.has(index)) ctrlKey(index, false)
  const ch = channel()
  const note = ctrlNote(index, io().ctrl.octave)
  held.set(index, { ch, note })
  send([0x90 | (ch - 1), note, Math.max(1, Math.min(127, keyVelocity()))])
}

/** a key down in ctrl mode was let go (it may have been pressed before the page closed) */
export function ctrlHolds(index: number): boolean {
  return held.has(index)
}

/** a button: its cc. false = not one of ctrl mode's (the page handles it) */
export function ctrlButton(id: ButtonId, isDown: boolean): boolean {
  const n = BUTTON_CC[id]
  if (n === undefined || id === 'shift') return false
  if (isDown) {
    const ch = channel()
    down.set(id, ch)
    send(cc(ch, n, 127))
    return true
  }
  const ch = down.get(id)
  if (ch === undefined) return false
  down.delete(id)
  send(cc(ch, n, 0))
  return true
}

/** an encoder turn: relative ticks or the absolute position */
export function ctrlTurn(color: EncoderColor, delta: number): void {
  const ch = channel()
  const n0 = CTRL_ENCODER_CC[color]
  if (io().ctrl.absolute) {
    abs[color] = Math.max(0, Math.min(1, abs[color] + delta))
    const v = Math.round(abs[color] * 127)
    if (v === lastAbs[color]) return
    lastAbs[color] = v
    send(cc(ch, n0, v))
    return
  }
  acc[color] += delta
  const n = Math.trunc(acc[color] / DETENT)
  if (!n) return
  acc[color] -= n * DETENT
  send(cc(ch, n0, relativeValue(n)))
}

/** an encoder push: 127 then 0 */
export function ctrlTap(color: EncoderColor): void {
  const ch = channel()
  const n = CTRL_PUSH_CC[COLORS.indexOf(color)]
  send(cc(ch, n, 127))
  send(cc(ch, n, 0))
}

/** the page closed: nothing may hang */
export function ctrlLeave(): void {
  for (const i of [...held.keys()]) ctrlKey(i, false)
  for (const id of [...down.keys()]) ctrlButton(id, false)
}

/** tests */
export function ctrlLast(): number[] | null {
  return last ? [...last.data] : null
}
