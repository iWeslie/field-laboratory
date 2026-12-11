// one-click sound-design moves ("make it do something cool"). each macro is a short burst of device cues
// relative to the moment it fires; the transport injects them on top of whatever is playing. the recreated
// effects join in (macrofx.ts): the riser opens the live sound's effect and the master effect, stutter leans on
// the gray fx knob, wobble / reverse drag a delay or cwo along, spin turns the effect page on screen.
import type {
  DeviceAction,
  DrumVoice,
  EncoderPage,
  EncoderValues,
  PerformanceCue,
  ScreenView,
  Song,
  Track,
} from '../core/types'
import { ENCODERS } from '../core/types'
import { fxRest, masterRise, patchRise, reverseTail, spinPage, warpWith } from './macrofx'
import { MASTER_BASE } from './stage'
import { TRACK_IDS, clamp01, drumPitch, filterEncoder, stepSeconds, tName, type Idx } from './sheet'

export interface MacroDef {
  id: string
  /** lowercase te-style name, e.g. "tape stop" */
  name: string
  description: string
  /** single keyboard key shortcut, e.g. "1" */
  key: string
  /** css color (op–1 palette) */
  color: string
  /** approx length in steps */
  lengthSteps: number
}

/** the field's four encoder colours (= --op-blue, --op-green (ochre), --op-white (gray), --op-orange) */
const OP = { blue: '#3a7bff', ochre: '#d19a4a', gray: '#a8a5a0', orange: '#ff5b1f' } as const

export const MACROS: MacroDef[] = [
  {
    id: 'tape-stop',
    name: 'tape stop',
    description: 'the tape winds down to a halt for a beat.',
    key: '1',
    color: OP.orange,
    lengthSteps: 6,
  },
  {
    id: 'filter-sweep',
    name: 'filter sweep',
    description: 'closes the live sound, then opens it wide.',
    key: '2',
    color: OP.blue,
    lengthSteps: 12,
  },
  {
    id: 'stutter',
    name: 'stutter',
    description: '1/32 retriggers on the live track. gray fx up.',
    key: '3',
    color: OP.gray,
    lengthSteps: 6,
  },
  {
    id: 'riser',
    name: 'riser',
    description: 'two beats of rising fx over a snare roll. the master effect opens.',
    key: '4',
    color: OP.ochre,
    lengthSteps: 9,
  },
  {
    id: 'drop',
    name: 'drop',
    description: 'drums alone for a beat. then everything, with a crash.',
    key: '5',
    color: OP.orange,
    lengthSteps: 6,
  },
  {
    id: 'wobble',
    name: 'wobble',
    description: 'warped tape. the speed drifts, then settles. a delay, cwo or fazer drifts along.',
    key: '6',
    color: OP.ochre,
    lengthSteps: 10,
  },
  {
    id: 'reverse',
    name: 'reverse',
    description: 'one beat, backwards. a delay or cwo carries the echo.',
    key: '7',
    color: OP.blue,
    lengthSteps: 6,
  },
  { id: 'cut', name: 'cut', description: 'everything off for one beat.', key: '8', color: OP.gray, lengthSteps: 4 },
  {
    id: 'lift-drop',
    name: 'lift & drop',
    description: 'lifts the live track off the tape, drops it back a bar later.',
    key: '9',
    color: OP.blue,
    lengthSteps: 17,
  },
  {
    id: 'spin',
    name: 'spin',
    description: 'all four encoders: zero, full, home. on an fx page (and on drums) the effect spins.',
    key: '0',
    color: OP.orange,
    lengthSteps: 10,
  },
]

/** macros the field can do while it plays its own tape: mixer, master and tape-transport moves only */
export const TAPE_MACROS: ReadonlySet<string> = new Set([
  'tape-stop',
  'filter-sweep',
  'riser',
  'drop',
  'cut',
  'lift-drop',
])

/** true when the macro (by id or key) still reaches the field during tape playback */
export function macroOnTape(id: string): boolean {
  const def = MACROS.find((m) => m.id === id || m.key === id)
  return !!def && TAPE_MACROS.has(def.id)
}

/** what the caller knows about the moment (all optional: buildMacro stays pure) */
export interface MacroContext {
  /** the track the device is playing live (default T1) */
  focus?: Idx
  /** current song position in steps, to pick the note to stutter */
  atStep?: number
  /** current encoder positions on the device (default: the focused track's song values) */
  encoders?: EncoderValues
  /** current screen: master moves pull the virtual screen to the master page, this brings it back */
  view?: ScreenView
  /** the parameter page on screen (mixer → T3 = 'masterFx', T3 on a sound = 'fx'). default: from `view` */
  page?: EncoderPage
  /** the field plays its own tape: only mixer / master / tape-transport moves reach it */
  tape?: boolean
}

type Cues = PerformanceCue[]

const at = (step: number, action: DeviceAction): PerformanceCue => ({ step, action })
const say = (step: number, text: string): PerformanceCue => at(step, { type: 'narrate', text, tone: 'accent' })

/** cues with `step` relative to the trigger moment (0 = now) */
export function buildMacro(id: string, song: Song, ctx: MacroContext = {}): PerformanceCue[] {
  const def = MACROS.find((m) => m.id === id || m.key === id)
  if (!def || !Array.isArray(song.tracks) || song.tracks.length < 4) return []
  if (ctx.tape && !TAPE_MACROS.has(def.id)) return []
  const focus: Idx = ctx.focus ?? 0
  const track = song.tracks[focus]
  const cues = (BUILDERS[def.id]?.({ song, focus, track, ctx }) ?? [])
    .filter((c) => Number.isFinite(c.step) && c.step >= 0)
    .sort((a, b) => a.step - b.step)
  const view = ctx.view
  const pulls = (a: DeviceAction): boolean =>
    a.type === 'master' || (a.type === 'encoder' && (a.page === 'masterFx' || a.page === 'eq'))
  if (view && view !== 'master' && cues.some((c) => pulls(c.action))) {
    cues.push(at(cues[cues.length - 1].step + 0.25, { type: 'screen', view }))
  }
  return cues
}

interface In {
  song: Song
  focus: Idx
  track: Track
  ctx: MacroContext
}

const BUILDERS: Record<string, (i: In) => Cues> = {
  'tape-stop': () => [say(0, 'tape stop.'), at(0, { type: 'tape', trick: 'tapeStop', amount: 4 })],

  'filter-sweep': ({ song, track, ctx }) => {
    // drums have no filter on the engine page, and on tape there is no live sound: sweep the master high shelf
    if (track.kind === 'drums' || ctx.tape) {
      const out: Cues = [say(0, 'filter sweep.')]
      for (let s = 0; s <= 10; s++) {
        const v = s <= 2 ? 0.5 - 0.45 * (s / 2) : 0.05 + (MASTER_BASE.eqHigh - 0.05) * ((s - 2) / 8)
        out.push(at(s, { type: 'master', param: 'eqHigh', value: round(v) }))
      }
      return out
    }
    const enc = filterEncoder(track)
    const home = clamp01(ctx.encoders?.[enc] ?? track.encoders?.[enc] ?? 0.5)
    const sec = stepSeconds(song)
    return [
      say(0, 'filter sweep.'),
      at(0, { type: 'encoder', encoder: enc, value: 0.08, duration: 0.12, page: 'engine' }),
      at(1, { type: 'encoder', encoder: enc, value: 0.95, duration: round(8 * sec), page: 'engine' }),
      at(9, { type: 'encoder', encoder: enc, value: round(home), duration: round(3 * sec), page: 'engine' }),
    ]
  },

  stutter: ({ song, focus, track, ctx }) => {
    const { pitch, drum } = stutterNote(song, focus, track, ctx.atStep ?? 0)
    // gray fx up (feedback / z / rounds… of the sound's own effect), back where its effect rests
    const gray = fxRest(song, focus)[2]
    const out: Cues = [
      say(0, 'stutter.'),
      at(0, {
        type: 'encoder',
        encoder: 'white',
        value: round(Math.max(0.8, Math.min(1, gray + 0.1))),
        duration: 0.1,
        page: 'fx',
      }),
    ]
    for (let k = 0; k < 8; k++) {
      const s = k * 0.5
      out.push(at(s, { type: 'noteOn', track: focus, pitch, velocity: Math.min(127, 70 + k * 7), drum }))
      out.push(at(s + 0.3, { type: 'noteOff', track: focus, pitch, drum }))
    }
    out.push(at(4.5, { type: 'encoder', encoder: 'white', value: round(gray), duration: 0.2, page: 'fx' }))
    return out
  },

  riser: ({ song, focus, ctx }) => {
    const snare = drumPitch(song, 'snare')
    // on tape only the master section reaches the field: no live patch fx, no notes routed
    const live = !ctx.tape
    const out: Cues = [say(0, 'riser.')]
    // the live sound's effect opens up (its wash knob), home on the downbeat
    if (live) out.push(...patchRise(song, focus, 8, 8.5))
    // the master: fx1 climbs, and the master effect opens with it
    out.push(...masterRise(song, 8, 8.5))
    for (let s = 0; s <= 8; s++)
      out.push(at(s, { type: 'master', param: 'fx1', value: round(MASTER_BASE.fx1 + 0.65 * (s / 8)) }))
    const roll = live ? [0, 1, 2, 3, 4, 4.5, 5, 5.5, 6, 6.25, 6.5, 6.75, 7, 7.25, 7.5, 7.75] : []
    roll.forEach((s, k) => {
      out.push(
        at(s, {
          type: 'noteOn',
          track: 0,
          pitch: snare,
          velocity: Math.round(50 + (70 * k) / (roll.length - 1)),
          drum: 'snare',
        }),
      )
      out.push(at(s + 0.15, { type: 'noteOff', track: 0, pitch: snare, drum: 'snare' }))
    })
    out.push(at(8.5, { type: 'master', param: 'fx1', value: MASTER_BASE.fx1 }))
    return out
  },

  drop: ({ song, ctx }) => {
    const crash = drumPitch(song, 'crash')
    const others = TRACK_IDS.filter((t) => t !== 0 && !song.tracks[t].muted)
    const out: Cues = [
      say(0, 'drums only.'),
      ...others.map((t) => at(0, { type: 'mute', track: t, muted: true })),
      ...others.map((t) => at(4, { type: 'mute', track: t, muted: false })),
      say(4, 'drop.'),
    ]
    // the crash is a live note: on tape nothing would play it
    if (!ctx.tape) {
      out.push(at(4, { type: 'noteOn', track: 0, pitch: crash, velocity: 120, drum: 'crash' }))
      out.push(at(6, { type: 'noteOff', track: 0, pitch: crash, drum: 'crash' }))
    }
    return out
  },

  wobble: ({ song, focus }) => {
    const curve: [number, number][] = [
      [0, 0.94],
      [1.25, 1.04],
      [2.5, 0.9],
      [3.75, 1.03],
      [5, 0.95],
      [6.25, 1.01],
      [7.5, 0.98],
      [9, 1],
    ]
    // a delay's clock, a cwo's shift or a fazer's rate drifts along with the tape
    return [
      say(0, 'wobble.'),
      ...curve.map(([s, rate]) => at(s, { type: 'tape', trick: 'speed', amount: rate })),
      ...warpWith(song, focus, curve),
    ]
  },

  reverse: ({ song, focus }) => [
    say(0, 'reverse.'),
    at(0, { type: 'tape', trick: 'reverse', amount: 4 }),
    ...reverseTail(song, focus, 4),
  ],

  cut: ({ song }) => {
    const live = TRACK_IDS.filter((t) => !song.tracks[t].muted)
    return [
      say(0, 'cut.'),
      ...live.map((t) => at(0, { type: 'mute', track: t, muted: true })),
      ...live.map((t) => at(4, { type: 'mute', track: t, muted: false })),
    ]
  },

  'lift-drop': ({ song, focus }) => {
    const t = song.tracks[focus].muted ? (TRACK_IDS.find((x) => !song.tracks[x].muted) ?? focus) : focus
    return [
      say(0, `lift ${tName(t)}.`),
      at(0, { type: 'button', button: 'lift', down: true }),
      at(0, { type: 'mute', track: t, muted: true }),
      at(0.5, { type: 'button', button: 'lift', down: false }),
      say(16, 'drop.'),
      at(16, { type: 'button', button: 'drop', down: true }),
      at(16, { type: 'mute', track: t, muted: false }),
      at(16.5, { type: 'button', button: 'drop', down: false }),
    ]
  },

  spin: ({ song, focus, track, ctx }) => {
    const sec = stepSeconds(song)
    // on an effect page (T3 on the sound, or mixer → T3) the effect's own four knobs spin and land where the
    // effect rests. a drum kit's engine page is the active key's pitch / loop in / loop out / play mode: drums
    // always spin their fx (the page choreo-live's drum moves use)
    const fx = spinPage(song, focus, ctx.page ?? (ctx.view === 'fx' ? 'fx' : undefined), track.kind === 'drums')
    const page: EncoderPage = fx?.page ?? 'engine'
    const out: Cues = [say(0, fx?.page === 'masterFx' ? 'spin the master.' : 'spin.')]
    ENCODERS.forEach((enc, k) => {
      const home = fx ? fx.home[k] : clamp01(ctx.encoders?.[enc] ?? track.encoders?.[enc] ?? 0.5)
      const o = k * 0.25
      out.push(at(o, { type: 'encoder', encoder: enc, value: 0, duration: 0.12, page }))
      out.push(at(1 + o, { type: 'encoder', encoder: enc, value: 1, duration: round(4 * sec), page }))
      out.push(at(6 + o, { type: 'encoder', encoder: enc, value: round(home), duration: round(3 * sec), page }))
    })
    return out
  },
}

const round = (v: number): number => Math.round(v * 1000) / 1000

/** the note to retrigger: the live track's latest note at the playhead (a snare on drums), else a safe default */
function stutterNote(song: Song, focus: Idx, track: Track, step: number): { pitch: number; drum?: DrumVoice } {
  const notes = (track.notes ?? []).filter((n) => Number.isFinite(n.step) && Number.isFinite(n.pitch))
  let best: (typeof notes)[number] | undefined
  for (const n of notes) if (n.step <= step + 0.01 && (!best || n.step >= best.step)) best = n
  if (track.kind === 'drums' || focus === 0) {
    if (best?.drum && best.drum !== 'crash' && best.drum !== 'ride') return { pitch: best.pitch, drum: best.drum }
    return { pitch: drumPitch(song, 'snare'), drum: 'snare' }
  }
  if (best) return { pitch: best.pitch }
  if (notes.length) return { pitch: notes[0].pitch }
  return { pitch: 60 }
}
