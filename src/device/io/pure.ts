// node-testable parts of the input / output / com / help layer (parity B11 + B12): the system settings list
// (manual pp.58–60), velocity curves [FW 1.3.2], the loop bpm [FW 1.7.0], the 6-minute tape [M p.39], the tape
// styles [M p.42], the master compressor's cc scales [FW 1.1.2], the mixdown sides [M p.55].
import type { VelocityMode } from '../model'
import type { CompressorShape, TapeStyleShape } from '../../audio/master'

const clamp = (v: number, lo: number, hi: number): number => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo)

// ---------------------------------------------------------------- system settings (com → T1 sys)

export type FilterMode = 'OFF' | 'IN' | 'OUT' | 'BOTH'
export const FILTER_MODES: readonly FilterMode[] = ['OFF', 'IN', 'OUT', 'BOTH']

export interface SysSettings {
  velocity: VelocityMode
  detuneCents: number
  detuneNotes: number
  brightness: number
  country: 'WORLD' | 'USA' | 'JAPAN'
  /** input safety limiter on the input [FW 1.6.0] */
  input: boolean
  powerOff: 'INSTANT' | 'DELAYED'
  countIn: boolean
  usbMode: '2CH' | '8CH' | '10CH'
  outChannel: number
  clock: FilterMode
  notes: FilterMode
  other: FilterMode
  spp: 'TAPE' | 'LOOP'
}

export const SYS_DEFAULTS: SysSettings = {
  velocity: 'off',
  detuneCents: 0,
  detuneNotes: 0,
  brightness: 100,
  country: 'WORLD',
  input: true,
  powerOff: 'DELAYED',
  countIn: true,
  usbMode: '8CH',
  outChannel: 1,
  clock: 'BOTH',
  notes: 'BOTH',
  other: 'BOTH',
  spp: 'TAPE',
}

export interface ParamDef {
  key: keyof SysSettings
  /** the manual's two-part labels ("DETUNE", "CENTS:") are kept as one string with a double space */
  label: string
  values?: readonly (string | boolean)[]
  range?: { min: number; max: number; step: number }
}

export interface SettingDef {
  name: string
  params: readonly ParamDef[]
}

/** the left list [M p.58]; CLOCK, BATTERY and MONITOR are views, not parameter lists */
export const SETTINGS: readonly SettingDef[] = [
  {
    name: 'KEYBOARD',
    params: [
      { key: 'velocity', label: 'VELOCITY', values: ['off', 'soft', 'hard'] },
      { key: 'detuneCents', label: 'DETUNE  CENTS:', range: { min: -50, max: 50, step: 1 } },
      { key: 'detuneNotes', label: 'DETUNE  NOTES:', range: { min: 0, max: 12, step: 1 } },
    ],
  },
  {
    name: 'SYSTEM',
    params: [
      { key: 'brightness', label: 'BRIGHTNESS', range: { min: 25, max: 125, step: 5 } },
      { key: 'country', label: 'COUNTRY', values: ['WORLD', 'USA', 'JAPAN'] },
      { key: 'input', label: 'INPUT', values: [true, false] },
      { key: 'powerOff', label: 'POWER OFF', values: ['DELAYED', 'INSTANT'] },
      { key: 'countIn', label: 'COUNT IN', values: [true, false] },
      { key: 'usbMode', label: 'USB MODE', values: ['2CH', '8CH', '10CH'] },
    ],
  },
  {
    name: 'MIDI',
    params: [
      { key: 'outChannel', label: 'OUT CHANNEL', range: { min: 1, max: 16, step: 1 } },
      { key: 'clock', label: 'CLOCK', values: FILTER_MODES },
      { key: 'notes', label: 'NOTES', values: FILTER_MODES },
      { key: 'other', label: 'OTHER', values: FILTER_MODES },
      { key: 'spp', label: 'SPP ORIGIN', values: ['TAPE', 'LOOP'] },
    ],
  },
  { name: 'CLOCK', params: [] },
  { name: 'BATTERY', params: [] },
  { name: 'MONITOR', params: [] },
]

/** a value's text as the page prints it */
export function valueText(p: ParamDef, v: unknown): string {
  if (typeof v === 'boolean') return v ? 'ON' : 'OFF'
  if (typeof v === 'number') return p.key === 'detuneCents' && v > 0 ? `+${v}` : String(v)
  return String(v ?? '').toUpperCase()
}

/** step a parameter by n detents */
export function stepValue<K extends keyof SysSettings>(p: ParamDef, cur: SysSettings[K], n: number): SysSettings[K] {
  if (p.range) {
    const { min, max, step } = p.range
    return clamp((cur as number) + n * step, min, max) as SysSettings[K]
  }
  const vs = p.values ?? []
  const i = Math.max(0, vs.indexOf(cur as string | boolean))
  return vs[clamp(i + n, 0, vs.length - 1)] as SysSettings[K]
}

/** the filter lets a direction through */
export const passes = (m: FilterMode, dir: 'in' | 'out'): boolean =>
  m === 'BOTH' || (dir === 'in' ? m === 'IN' : m === 'OUT')

/** fm band per country (MHz) */
export function fmBand(country: SysSettings['country']): [number, number] {
  return country === 'JAPAN' ? [76, 95] : country === 'USA' ? [87.9, 107.9] : [87.5, 108]
}

// ---------------------------------------------------------------- velocity [FW 1.3.2]

/** the key velocity when velocity is off (what the device played before B12) */
export const FIXED_VELOCITY = 96

/** a strike 0..1 (how hard the key was hit) → midi velocity per mode. soft = gentle hands reach loud notes,
 *  hard = you have to hit it (our curves) */
export function velocityOf(mode: VelocityMode, strike: number | null): number {
  if (mode === 'off' || strike === null || !Number.isFinite(strike)) return FIXED_VELOCITY
  const s = clamp(strike, 0, 1)
  const v = mode === 'soft' ? Math.pow(s, 0.55) : Math.pow(s, 1.7)
  return Math.round(clamp(8 + v * 119, 1, 127))
}

/** a strike from a pointer: pen / touch pressure where the browser reports it, else where the key was hit (the
 *  front edge is harder, like a piano key), else how fast the pointer came in */
export function strikeOf(o: {
  pressure?: number
  pointerType?: string
  yFrac?: number | null
  speed?: number | null
}): number {
  const p = o.pressure ?? 0
  if (o.pointerType && o.pointerType !== 'mouse' && p > 0 && Math.abs(p - 0.5) > 1e-3) return clamp(p, 0, 1)
  if (o.yFrac !== null && o.yFrac !== undefined && Number.isFinite(o.yFrac)) return clamp(0.15 + 0.85 * o.yFrac, 0, 1)
  if (o.speed !== null && o.speed !== undefined && Number.isFinite(o.speed)) return clamp(0.25 + o.speed / 2.5, 0, 1)
  return 0.75
}

// ---------------------------------------------------------------- the tape

/** a tape is 6 minutes long at 100 % [M pp.39,42] */
export const TAPE_SECONDS = 360
export const TAPES = 8

/** the tape's length in steps at a tempo (100 % speed) */
export function tapeSteps(bpm: number): number {
  const b = Number.isFinite(bpm) && bpm > 0 ? bpm : 120
  return Math.floor((TAPE_SECONDS * b * 4) / 60)
}

/** hold shift in free mode: the loop's tempo, as if the loop were a whole number of bars (1, 2, 4, 8 …) whose bar
 *  length sits nearest 120 bpm [FW 1.7.0] (our reading of "loop bpm") */
export function loopBpm(loopSteps: number, bpm: number, speed: number): number | null {
  if (!(loopSteps > 0) || !(bpm > 0) || !(speed > 0)) return null
  const sec = (loopSteps * 60) / (bpm * 4) / speed
  let best = 0
  let d = Infinity
  for (const bars of [0.25, 0.5, 1, 2, 4, 8, 16, 32]) {
    const b = (bars * 4 * 60) / sec
    const x = Math.abs(Math.log2(b / 120))
    if (b >= 40 && b <= 300 && x < d) {
      d = x
      best = b
    }
  }
  return best ? Math.round(best * 10) / 10 : null
}

export type TapeStyleId = 'studio' | 'vintage' | 'porta' | 'disc'
export const TAPE_STYLES: readonly TapeStyleId[] = ['studio', 'vintage', 'porta', 'disc']
export const STYLE_NAME: Record<TapeStyleId, string> = {
  studio: 'STUDIO 4-TRACK',
  vintage: 'VINTAGE 4-TRACK',
  porta: 'PORTA 4-TRACK',
  disc: 'DISC MINI',
}

/** each style's colour on the tape (our reading of [M p.42]: 15 ips studio clean; 7½ ips vintage, more wow and a
 *  softer top; 3¾ ips cassette, flutter, saturation and a dull top; disc mini: no wow at all, a compressed top) */
export const STYLE_SHAPE: Record<TapeStyleId, TapeStyleShape> = {
  studio: { wow: 1, flutter: 1, sat: 1, top: 24000 },
  vintage: { wow: 2.6, flutter: 1.6, sat: 1.5, top: 13000 },
  porta: { wow: 3.6, flutter: 4, sat: 2.1, top: 8500 },
  disc: { wow: 0, flutter: 0, sat: 1, top: 15500 },
}

/** a tape's name: up to 12 of these */
export const NAME_CHARS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-'
export const NAME_MAX = 12

// ---------------------------------------------------------------- master compressor (cc 74–77)

/** cc 74–77 → threshold · ratio · attack · release (our scales; 64 sits near the glue compressor's rest) */
export function compressorFromCc(cc: readonly (number | null)[]): CompressorShape {
  const v = (i: number, rest: number): number =>
    cc[i] === null || cc[i] === undefined ? rest : clamp((cc[i] as number) / 127, 0, 1)
  return {
    threshold: -40 + v(0, 26 / 40) * 40,
    ratio: 1 + Math.pow(v(1, 0.34), 2) * 19,
    attack: 0.0005 + Math.pow(v(2, 0.22), 2) * 0.2,
    release: 0.02 + Math.pow(v(3, 0.48), 2) * 1,
  }
}

// ---------------------------------------------------------------- mixdown

/** each side holds 6 minutes [M p.55] */
export const SIDE_SECONDS = 360

export function clockText(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
