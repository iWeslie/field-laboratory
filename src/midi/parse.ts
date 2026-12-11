// raw midi bytes -> a small tagged union. shared by the monitor text (describe.ts) and input handling.

export type MidiMessage =
  | { kind: 'noteOn'; channel: number; note: number; velocity: number }
  /** also note on with velocity 0 (`zeroVelocity`) */
  | { kind: 'noteOff'; channel: number; note: number; velocity: number; zeroVelocity: boolean }
  | { kind: 'polyPressure'; channel: number; note: number; value: number }
  | { kind: 'cc'; channel: number; controller: number; value: number }
  | { kind: 'program'; channel: number; program: number }
  | { kind: 'pressure'; channel: number; value: number }
  /** value -1..1 (raw 0..16383, 8192 = centre) */
  | { kind: 'bend'; channel: number; value: number; raw: number }
  | { kind: 'sysex'; bytes: number }
  | { kind: 'mtc'; value: number }
  /** song position pointer: 16th steps (midi beats) */
  | { kind: 'spp'; step: number }
  | { kind: 'songSelect'; song: number }
  | { kind: 'tuneRequest' }
  | { kind: 'clock' }
  | { kind: 'start' }
  | { kind: 'continue' }
  | { kind: 'stop' }
  | { kind: 'activeSensing' }
  | { kind: 'reset' }
  | { kind: 'unknown'; bytes: number[] }

const d7 = (b: number | undefined): number => (b ?? 0) & 0x7f

/** parse one complete midi message (no running status: web midi always delivers full messages) */
export function parseMessage(data: ArrayLike<number>): MidiMessage {
  const status = data.length > 0 ? data[0] & 0xff : 0
  if (status < 0x80) return { kind: 'unknown', bytes: Array.from(data, (b) => b & 0xff) }
  if (status >= 0xf0) return parseSystem(status, data)
  const channel = (status & 0x0f) + 1
  const a = d7(data[1])
  const b = d7(data[2])
  switch (status & 0xf0) {
    case 0x80:
      return { kind: 'noteOff', channel, note: a, velocity: b, zeroVelocity: false }
    case 0x90:
      return b === 0
        ? { kind: 'noteOff', channel, note: a, velocity: 0, zeroVelocity: true }
        : { kind: 'noteOn', channel, note: a, velocity: b }
    case 0xa0:
      return { kind: 'polyPressure', channel, note: a, value: b }
    case 0xb0:
      return { kind: 'cc', channel, controller: a, value: b }
    case 0xc0:
      return { kind: 'program', channel, program: a }
    case 0xd0:
      return { kind: 'pressure', channel, value: a }
    default: {
      const raw = a | (b << 7)
      return { kind: 'bend', channel, raw, value: raw >= 8192 ? (raw - 8192) / 8191 : (raw - 8192) / 8192 }
    }
  }
}

function parseSystem(status: number, data: ArrayLike<number>): MidiMessage {
  switch (status) {
    case 0xf0:
      return { kind: 'sysex', bytes: data.length }
    case 0xf1:
      return { kind: 'mtc', value: d7(data[1]) }
    case 0xf2:
      return { kind: 'spp', step: d7(data[1]) | (d7(data[2]) << 7) }
    case 0xf3:
      return { kind: 'songSelect', song: d7(data[1]) }
    case 0xf6:
      return { kind: 'tuneRequest' }
    case 0xf8:
      return { kind: 'clock' }
    case 0xfa:
      return { kind: 'start' }
    case 0xfb:
      return { kind: 'continue' }
    case 0xfc:
      return { kind: 'stop' }
    case 0xfe:
      return { kind: 'activeSensing' }
    case 0xff:
      return { kind: 'reset' }
    default:
      return { kind: 'unknown', bytes: Array.from(data, (b) => b & 0xff) }
  }
}

/** clock + active sensing: never logged per message */
export function isRealtimeTick(data: ArrayLike<number>): boolean {
  return data.length === 1 && (data[0] === 0xf8 || data[0] === 0xfe)
}

// ---------------------------------------------------------------- builders (channel 1..16, values clamped)

const ch = (channel: number): number => (Math.max(1, Math.min(16, Math.round(channel) || 1)) - 1) & 0x0f
export const clamp7 = (v: number): number => Math.max(0, Math.min(127, Math.round(Number.isFinite(v) ? v : 0)))

export const msg = {
  noteOn: (channel: number, note: number, velocity: number): number[] => [
    0x90 | ch(channel),
    clamp7(note),
    Math.max(1, clamp7(velocity)),
  ],
  noteOff: (channel: number, note: number): number[] => [0x80 | ch(channel), clamp7(note), 0],
  cc: (channel: number, controller: number, value: number): number[] => [
    0xb0 | ch(channel),
    clamp7(controller),
    clamp7(value),
  ],
  program: (channel: number, program: number): number[] => [0xc0 | ch(channel), clamp7(program)],
  /** value -1..1 */
  bend: (channel: number, value: number): number[] => {
    const v = Math.max(-1, Math.min(1, Number.isFinite(value) ? value : 0))
    const raw = Math.max(0, Math.min(16383, Math.round(8192 + v * (v >= 0 ? 8191 : 8192))))
    return [0xe0 | ch(channel), raw & 0x7f, (raw >> 7) & 0x7f]
  },
  spp: (step: number): number[] => {
    const s = Math.max(0, Math.min(16383, Math.round(Number.isFinite(step) ? step : 0)))
    return [0xf2, s & 0x7f, (s >> 7) & 0x7f]
  },
  clock: (): number[] => [0xf8],
  start: (): number[] => [0xfa],
  continue: (): number[] => [0xfb],
  stop: (): number[] => [0xfc],
}
