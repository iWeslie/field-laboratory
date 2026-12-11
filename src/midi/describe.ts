// human readable text for the midi monitor. lowercase, " · " separated, op–1 field cc names.
import { ENCODER_LABEL, type EncoderColor } from '../core/types'
import { BUTTON_FOR_CC, ENCODER_FOR_CTRL_CC, ccToTempo, programLabel } from './op1map'
import { parseMessage } from './parse'

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

/** 60 -> "C4" (middle c = C4) */
export function noteName(note: number): string {
  const n = Math.max(0, Math.min(127, Math.round(note)))
  return `${NOTE_NAMES[n % 12]}${Math.floor(n / 12) - 1}`
}

const ENVELOPE = ['a', 'd', 's', 'r']
const EQ = ['low', 'mid', 'high']

/** what a cc means to the OP–1 field when we send it (fw 1.7+) */
export function fieldCCName(controller: number, value: number, channel: number): string | null {
  const c = controller
  if (c === 7 && channel <= 4) return `volume T${channel}`
  if (c === 9 && channel <= 4) return `mute T${channel} · ${value >= 64 ? 'on' : 'off'}`
  if (c === 10 && channel <= 4) return `pan T${channel}`
  if (c >= 46 && c <= 49) return `engine ${c - 45}`
  if (c >= 50 && c <= 53) return `envelope ${ENVELOPE[c - 50]}`
  if (c >= 54 && c <= 57) return `fx ${c - 53}`
  if (c >= 58 && c <= 61) return `lfo ${c - 57}`
  if (c >= 70 && c <= 73) return `master fx ${c - 69}`
  if (c >= 74 && c <= 77) return `compressor ${c - 73}`
  if (c >= 90 && c <= 92) return `eq ${EQ[c - 90]}`
  switch (c) {
    case 1:
      return 'mod wheel'
    case 62:
      return 'randomize patch'
    case 63:
      return 'reset patch'
    case 64:
      return `sustain ${value >= 64 ? 'down' : 'up'}`
    case 78:
      return 'tape rec level'
    case 79:
      return `octave ${value >= 64 ? 'up' : 'down'}`
    case 80:
      return `tempo ${ccToTempo(value)} bpm`
    case 81:
      return 'metronome level'
    case 82:
      return 'previous bar'
    case 83:
      return 'next bar'
    case 84:
      return 'jump to start'
    case 85:
      return 'jump to end'
    case 86:
      return 'loop in'
    case 87:
      return 'loop out'
    case 88:
      return 'loop toggle'
    case 93:
      return `mode ${value >= 64 ? 'drum' : 'synth'}`
    case 102:
      return channel <= 8 ? `select slot ${channel}` : 'slot select'
    case 104:
      return 'tape stop'
    case 105:
      return 'tape play'
    case 120:
      return 'all sound off'
    case 121:
      return 'reset controllers'
    case 123:
      return 'all notes off'
    default:
      return null
  }
}

/** what a cc means when the field sends it in CTRL mode */
export function ctrlCCName(controller: number, value: number): string | null {
  const enc: EncoderColor | undefined = ENCODER_FOR_CTRL_CC.get(controller)
  if (enc) {
    const turn = value >= 1 && value <= 7 ? ' · cw' : value >= 121 ? ' · ccw' : ''
    return `${ENCODER_LABEL[enc]} encoder${turn}`
  }
  const button = BUTTON_FOR_CC.get(controller)
  if (button) return `${buttonName(button)} · ${value >= 64 ? 'down' : 'up'}`
  if (controller === 123) return 'all notes off'
  return null
}

function buttonName(id: string): string {
  if (/^t[1-4]$/.test(id)) return id.toUpperCase()
  if (/^k[1-8]$/.test(id)) return `sound ${id.slice(1)}`
  return id
}

/** [0x90, 60, 100] -> "note on · ch1 · C4 · vel 100". dir picks cc names: what the field receives ('out')
 *  or what it sends in CTRL mode ('in'). */
export function describeMessage(data: number[] | Uint8Array, dir: 'in' | 'out' = 'out'): string {
  if (!data || data.length === 0) return 'empty'
  const m = parseMessage(data)
  switch (m.kind) {
    case 'noteOn':
      return `note on · ch${m.channel} · ${noteName(m.note)} · vel ${m.velocity}`
    case 'noteOff':
      return m.zeroVelocity
        ? `note off · ch${m.channel} · ${noteName(m.note)} · vel 0`
        : `note off · ch${m.channel} · ${noteName(m.note)}`
    case 'polyPressure':
      return `poly pressure · ch${m.channel} · ${noteName(m.note)} · ${m.value}`
    case 'cc': {
      const name = dir === 'in' ? ctrlCCName(m.controller, m.value) : fieldCCName(m.controller, m.value, m.channel)
      return `cc ${m.controller} · ch${m.channel} · ${m.value}${name ? ` (${name})` : ''}`
    }
    case 'program': {
      const label = programLabel(m.program)
      return `program · ch${m.channel} · ${m.program}${label ? ` (${label})` : ''}`
    }
    case 'pressure':
      return `pressure · ch${m.channel} · ${m.value}`
    case 'bend':
      return `pitch bend · ch${m.channel} · ${m.value >= 0 ? '+' : '−'}${Math.abs(m.value).toFixed(2)}`
    case 'sysex':
      return describeSysex(data)
    case 'mtc':
      return `mtc quarter frame · ${m.value}`
    case 'spp':
      return `spp · step ${m.step}`
    case 'songSelect':
      return `song select · ${m.song}`
    case 'tuneRequest':
      return 'tune request'
    case 'clock':
      return 'clock'
    case 'start':
      return 'start'
    case 'continue':
      return 'continue'
    case 'stop':
      return 'stop'
    case 'activeSensing':
      return 'active sensing'
    case 'reset':
      return 'system reset'
    default:
      return `data · ${hex(m.bytes)}`
  }
}

function describeSysex(data: ArrayLike<number>): string {
  const b = Array.from(data, (x) => x & 0xff)
  if (b.length === 6 && b[1] === 0x7e && b[3] === 0x06 && b[4] === 0x01) return 'sysex · identity request'
  if (b.length >= 8 && b[1] === 0x7e && b[3] === 0x06 && b[4] === 0x02) {
    const te = b[5] === 0x00 && b[6] === 0x20 && b[7] === 0x76
    return `sysex · identity reply${te ? ' · teenage engineering' : ''}`
  }
  return `sysex · ${b.length} bytes`
}

/** "90 3c 64" */
export function hex(data: ArrayLike<number>): string {
  return Array.from(data, (x) => (x & 0xff).toString(16).padStart(2, '0')).join(' ')
}
