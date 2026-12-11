// physical op–1 interaction -> DeviceActions. normal mode sends notes + transport; CTRL mode (COM → T2)
// also sends encoder (cc 1–4) and button cc. pure state machine so it can be tested without web midi.
import type { DeviceAction, DrumVoice, EncoderColor } from '../core/types'
import { BUTTON_FOR_CC, ENCODER_FOR_CTRL_CC } from './op1map'
import type { MidiMessage } from './parse'

/** one relative encoder tick moves the virtual encoder by this much */
export const ENCODER_TICK = 1 / 64
/** after an absolute-looking value, small / large values are still read as absolute for this long */
const ABSOLUTE_HOLD_MS = 1500

export interface InputContext {
  /** the track the device is playing for us (routing.track) */
  track: 0 | 1 | 2 | 3
  /** drum voice for an incoming note when the device is in drum mode, else undefined */
  drumFor(note: number): DrumVoice | undefined
}

export class InputTranslator {
  /** our running 0..1 estimate of each physical encoder */
  readonly encoders: Record<EncoderColor, number> = { blue: 0.5, green: 0.5, white: 0.5, orange: 0.5 }
  private absoluteAt: Record<EncoderColor, number> = {
    blue: -Infinity,
    green: -Infinity,
    white: -Infinity,
    orange: -Infinity,
  }

  /** null when the message is not a physical interaction we can show */
  translate(m: MidiMessage, now: number, ctx: InputContext): DeviceAction | null {
    switch (m.kind) {
      case 'noteOn': {
        const drum = ctx.drumFor(m.note)
        return { type: 'noteOn', track: ctx.track, pitch: m.note, velocity: m.velocity, ...(drum ? { drum } : {}) }
      }
      case 'noteOff': {
        const drum = ctx.drumFor(m.note)
        return { type: 'noteOff', track: ctx.track, pitch: m.note, ...(drum ? { drum } : {}) }
      }
      case 'cc':
        return this.cc(m.controller, m.value, now)
      case 'start':
      case 'continue':
        return { type: 'transport', state: 'play' }
      case 'stop':
        return { type: 'transport', state: 'stop' }
      default:
        return null
    }
  }

  private cc(controller: number, value: number, now: number): DeviceAction | null {
    const encoder = ENCODER_FOR_CTRL_CC.get(controller)
    if (encoder) return { type: 'encoder', encoder, value: this.turn(encoder, value, now) }
    const button = BUTTON_FOR_CC.get(controller)
    if (button) return { type: 'button', button, down: value >= 64 }
    return null
  }

  /** relative: 1..7 = cw ticks, 121..127 = ccw ticks. absolute: 0..127. absolute mode is inferred from
   *  values that relative mode never sends (0, 8..120) and sticks for a moment so 126 → 127 stays absolute. */
  private turn(encoder: EncoderColor, value: number, now: number): number {
    const relativeLooking = (value >= 1 && value <= 7) || value >= 121
    if (!relativeLooking) this.absoluteAt[encoder] = now
    const absolute = !relativeLooking || now - this.absoluteAt[encoder] < ABSOLUTE_HOLD_MS
    const next = absolute ? value / 127 : this.encoders[encoder] + (value <= 7 ? value : value - 128) * ENCODER_TICK
    this.encoders[encoder] = Math.max(0, Math.min(1, next))
    return this.encoders[encoder]
  }

  reset(): void {
    for (const k of Object.keys(this.encoders) as EncoderColor[]) {
      this.encoders[k] = 0.5
      this.absoluteAt[k] = -Infinity
    }
  }
}

/** echo guard: the field echoes what we send when its midi filters are set to "both" (a midi loop).
 *  remember recent outgoing messages and treat an identical incoming one shortly after as an echo. */
export class EchoGuard {
  private sent = new Map<string, number>()
  constructor(
    private windowMs = 250,
    private cap = 512,
  ) {}

  note(data: ArrayLike<number>, at: number): void {
    const key = keyOf(data)
    this.sent.delete(key)
    this.sent.set(key, at)
    if (this.sent.size > this.cap) {
      const oldest = this.sent.keys().next().value
      if (oldest !== undefined) this.sent.delete(oldest)
    }
  }

  isEcho(data: ArrayLike<number>, now: number): boolean {
    const at = this.sent.get(keyOf(data))
    if (at === undefined) return false
    if (Math.abs(now - at) <= this.windowMs) return true
    if (now - at > this.windowMs) this.sent.delete(keyOf(data))
    return false
  }

  clear(): void {
    this.sent.clear()
  }
}

/** note off and note on vel 0 are the same message for echo purposes */
function keyOf(data: ArrayLike<number>): string {
  const status = data.length > 0 ? data[0] & 0xff : 0
  const type = status & 0xf0
  if ((type === 0x80 || (type === 0x90 && (data[2] ?? 0) === 0)) && status < 0xf0) {
    return `off.${status & 0x0f}.${(data[1] ?? 0) & 0x7f}`
  }
  let k = ''
  for (let i = 0; i < Math.min(3, data.length); i++) k += (data[i] & 0xff).toString(16) + '.'
  return k
}
