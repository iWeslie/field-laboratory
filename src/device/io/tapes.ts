// eight tapes and the tape browser (parity B12, manual p.42): the field holds up to eight tapes in memory, each with
// its own style, name, takes and mixer [FW 1.2.5]. shift + tape opens the browser: blue = the tape style of the
// selected tape, ochre = which tape; taps: blue rename (then blue moves the cursor, ochre picks the letter, blue tap
// done), ochre load, gray new (shift: clone the loaded tape [FW 1.5.6]), orange erase. switching saves the loaded
// tape (takes, undo, clipboard stays shared, loop, speed, mixer, style) and brings the other one back. tapes live for
// the session (recorded audio stays in memory, like the rest of the tape model).
import type { DeviceAction, Song } from '../../core/types'
import { modPort } from '../../audio/engine'
import type { Master } from '../../audio/master'
import { transport } from '../../audio/transport'
import * as M from '../model'
import { applyLoop, syncTape } from '../tape/player'
import { setSpeed } from '../tape/gestures'
import { blankSong } from '../tape/song'
import { setTapeLimit, useTape, type TapeState } from '../tape/store'
import { emptyLanes, lastEnd, type Lanes } from '../tape/takes'
import { NAME_CHARS, NAME_MAX, STYLE_SHAPE, TAPE_STYLES, TAPES, tapeSteps, type TapeStyleId } from './pure'

type Quad = M.Quad

export interface TapeSlot {
  name: string
  style: TapeStyleId
  /** the tape's content while another one is loaded (null = blank / never used) */
  saved: Pick<TapeState, 'songId' | 'source' | 'lanes' | 'dirty' | 'undo' | 'redo'> | null
  mixer: { level: Quad; pan: Quad; muted: M.MixerModel['muted']; eq: M.MixerModel['eq'] } | null
  loop: M.TapeModel['loop']
  speed: number
}

interface Browser {
  open: boolean
  cursor: number
  rename: { pos: number } | null
  /** taps' moments (ms) for the screen */
  flashAt: number
  flash: string
}

const fresh = (i: number): TapeSlot => ({
  name: `TAPE ${i + 1}`,
  style: 'studio',
  saved: null,
  mixer: null,
  loop: { in: null, out: null, on: false },
  speed: 1,
})

const slots: TapeSlot[] = Array.from({ length: TAPES }, (_, i) => fresh(i))
const ui: Browser = { open: false, cursor: 0, rename: null, flashAt: -1e9, flash: '' }

export interface TapesHost {
  act(a: DeviceAction): void
  toSinks(a: DeviceAction): void
  stop(): void
}

let host: TapesHost = { act: () => {}, toSinks: () => {}, stop: () => {} }

const current = (): number => M.useDeviceModel.getState().tape.tape
const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0)

export function tapeSlots(): readonly TapeSlot[] {
  return slots
}

export function browserUi(): Readonly<Browser> {
  return ui
}

export function currentStyle(): TapeStyleId {
  return slots[current()]?.style ?? 'studio'
}

// ---------------------------------------------------------------- the tape's sound

let styled: { master: Master; style: TapeStyleId } | null = null

/** the loaded tape's style onto the master (a rebuilt context gets it again) */
export function applyStyle(force = false): void {
  const port = modPort()
  if (!port) return
  const style = currentStyle()
  if (!force && styled && styled.master === port.master && styled.style === style) return
  port.master.setTapeStyle(STYLE_SHAPE[style], port.ctx.currentTime)
  styled = { master: port.master, style }
}

/** the 6-minute tape follows the tempo */
export function applyLimit(): void {
  setTapeLimit(tapeSteps(M.useDeviceModel.getState().tempo.bpm))
}

// ---------------------------------------------------------------- switching

function snapshot(): Pick<TapeSlot, 'saved' | 'mixer' | 'loop' | 'speed'> {
  const t = useTape.getState()
  const m = M.useDeviceModel.getState()
  return {
    saved: { songId: t.songId, source: t.source, lanes: t.lanes, dirty: t.dirty, undo: t.undo, redo: t.redo },
    mixer: {
      level: [...m.mixer.level] as Quad,
      pan: [...m.mixer.pan] as Quad,
      muted: [...m.mixer.muted] as M.MixerModel['muted'],
      eq: { ...m.mixer.eq },
    },
    loop: { ...m.tape.loop },
    speed: m.tape.speed,
  }
}

function restoreMixer(mx: NonNullable<TapeSlot['mixer']>): void {
  for (let i = 0; i < 4; i++) {
    const t = i as M.TrackIndex
    M.setLevel(t, mx.level[i])
    M.setPan(t, mx.pan[i])
    M.setMuted(t, mx.muted[i])
    host.act({ type: 'volume', track: t, value: mx.level[i] })
    host.act({ type: 'pan', track: t, value: mx.pan[i] })
    host.act({ type: 'mute', track: t, muted: mx.muted[i] })
  }
  M.useDeviceModel.setState({ mixer: { ...M.useDeviceModel.getState().mixer, eq: { ...mx.eq } } })
}

function loadSong(song: Song): void {
  try {
    if (transport.playing) transport.stop()
    transport.load(song)
  } catch {
    /* not ready */
  }
}

/** load tape i (the loaded one is kept as it is) */
export function loadTape(i: number): void {
  if (i < 0 || i >= TAPES) return
  const from = current()
  if (i === from) return
  host.stop()
  Object.assign(slots[from], snapshot())
  const to = slots[i]
  const t = useTape.getState()
  if (to.saved && to.saved.source) {
    useTape.setState({ ...to.saved, rev: t.rev + 1, rec: null, edit: null })
    loadSong(to.saved.source)
  } else {
    const song = blankSong(M.useDeviceModel.getState().tempo.bpm)
    song.id = `tape-${i + 1}-${Date.now().toString(36)}`
    song.title = to.name.toLowerCase()
    useTape.setState({
      songId: song.id,
      source: song,
      lanes: emptyLanes(),
      dirty: false,
      undo: [],
      redo: [],
      rev: t.rev + 1,
      rec: null,
      edit: null,
    })
    loadSong(song)
  }
  try {
    syncTape()
  } catch {
    /* no transport */
  }
  M.useDeviceModel.setState({ tape: { ...M.useDeviceModel.getState().tape, tape: i, loop: { ...to.loop } } })
  if (to.mixer) restoreMixer(to.mixer)
  try {
    applyLoop()
    setSpeed(to.speed)
  } catch {
    /* no transport */
  }
  applyStyle(true)
  flash('LOAD')
}

/** gray tap: a new (blank) tape in the first empty slot after the loaded one; shift: a copy of the loaded tape */
export function newTape(clone = false): number | null {
  const from = current()
  const free = [...Array(TAPES).keys()].map((k) => (from + 1 + k) % TAPES).find((k) => k !== from && !slots[k].saved)
  if (free === undefined) return null
  if (clone) {
    const snap = snapshot()
    slots[free] = {
      ...fresh(free),
      ...snap,
      style: slots[from].style,
      name: `${slots[from].name}`.slice(0, NAME_MAX - 2) + ' C',
    }
    // a clone is its own tape: same takes, its own song id so the transport sees a new tape
    if (slots[free].saved?.source) {
      const src = slots[free].saved!.source!
      const copy = { ...src, id: `${src.id}-c${Date.now().toString(36)}` }
      slots[free].saved = { ...slots[free].saved!, source: copy, songId: copy.id, undo: [], redo: [] }
    }
  } else slots[free] = { ...fresh(free), style: slots[from].style }
  ui.cursor = free
  loadTape(free)
  flash(clone ? 'CLONE' : 'NEW')
  return free
}

/** orange tap: erase the selected tape (the loaded one: its takes are gone, one undo stage) */
export function eraseTape(i = ui.cursor): void {
  if (i === current()) {
    const t = useTape.getState()
    const lanes: Lanes = emptyLanes()
    useTape.setState({
      lanes,
      dirty: true,
      rev: t.rev + 1,
      undo: [...t.undo, { lanes: t.lanes, kind: 'lift' as const }].slice(-7),
      redo: [],
    })
    try {
      syncTape()
    } catch {
      /* no transport */
    }
  } else slots[i] = { ...fresh(i), name: slots[i].name }
  flash('ERASE')
}

export function setStyle(i: number, style: TapeStyleId): void {
  slots[i].style = style
  if (i === current()) applyStyle(true)
  slotsChanged()
}

/** what a tape holds, for the browser's lanes (the loaded one live) */
export function lanesOf(i: number): Lanes | null {
  if (i === current()) return useTape.getState().lanes
  return slots[i].saved?.lanes ?? null
}

export function tapeEndOf(i: number): number {
  const l = lanesOf(i)
  return l ? lastEnd(l) : 0
}

function flash(s: string): void {
  ui.flash = s
  ui.flashAt = now()
  slotsChanged() // B16: every browser action is worth a save
}

// ---------------------------------------------------------------- B16: the 8 tapes survive a power cycle

let slotsChanged: () => void = () => {}

/** the save layer (tape/save.ts) hears of renames, styles, new / erase / load */
export function onSlotsChange(f: () => void): void {
  slotsChanged = f
}

/** the 8 tapes as they are now (the loaded one's own content lives in the tape store) */
export function exportSlots(): TapeSlot[] {
  return slots.map((x) => ({ ...x, loop: { ...x.loop } }))
}

/** the 8 tapes back from a save (names, styles, the other tapes' content, mixers) */
export function importSlots(list: readonly TapeSlot[]): void {
  for (let i = 0; i < TAPES; i++) {
    const x = list[i]
    if (!x || typeof x.name !== 'string') continue
    slots[i] = {
      ...fresh(i),
      ...x,
      style: TAPE_STYLES.includes(x.style) ? x.style : 'studio',
      loop: { ...fresh(i).loop, ...x.loop },
    }
  }
}

// ---------------------------------------------------------------- the browser's controls

export function openBrowser(): void {
  ui.open = true
  ui.cursor = current()
  ui.rename = null
}

export function closeBrowser(): void {
  ui.open = false
  ui.rename = null
}

const acc = { blue: 0, ochre: 0 }

function detents(key: 'blue' | 'ochre', delta: number, size = 0.06): number {
  acc[key] += delta
  const n = Math.trunc(acc[key] / size)
  acc[key] -= n * size
  return n
}

export function turn(color: string, delta: number): void {
  if (ui.rename) {
    const name = slots[ui.cursor].name.padEnd(NAME_MAX, ' ')
    if (color === 'blue') {
      const n = detents('blue', delta, 0.05)
      ui.rename.pos = Math.max(0, Math.min(NAME_MAX - 1, ui.rename.pos + n))
    } else if (color === 'green') {
      const n = detents('ochre', delta, 0.04)
      if (n) {
        const c = name[ui.rename.pos]
        const k = (NAME_CHARS.indexOf(c) + n + NAME_CHARS.length * 4) % NAME_CHARS.length
        slots[ui.cursor].name =
          (name.slice(0, ui.rename.pos) + NAME_CHARS[k] + name.slice(ui.rename.pos + 1)).trimEnd() || ' '
      }
    }
    return
  }
  if (color === 'blue') {
    const n = detents('blue', delta)
    if (n) {
      const s = slots[ui.cursor].style
      const k = Math.max(0, Math.min(TAPE_STYLES.length - 1, TAPE_STYLES.indexOf(s) + n))
      setStyle(ui.cursor, TAPE_STYLES[k])
    }
  } else if (color === 'green') {
    const n = detents('ochre', delta)
    if (n) ui.cursor = Math.max(0, Math.min(TAPES - 1, ui.cursor + n))
  }
}

export function tap(color: string, shift: boolean): void {
  switch (color) {
    case 'blue':
      ui.rename = ui.rename ? null : { pos: 0 }
      if (!ui.rename) {
        slots[ui.cursor].name = slots[ui.cursor].name.trim() || `TAPE ${ui.cursor + 1}`
        slotsChanged()
      }
      return
    case 'green':
      ui.rename = null
      loadTape(ui.cursor)
      return
    case 'white':
      ui.rename = null
      newTape(shift)
      return
    default:
      ui.rename = null
      eraseTape()
  }
}

export function wireTapes(h: TapesHost): void {
  host = h
  applyLimit()
  M.useDeviceModel.subscribe((s, prev) => {
    if (s.tempo.bpm !== prev.tempo.bpm) applyLimit()
  })
}

/** tests */
export function resetTapes(): void {
  for (let i = 0; i < TAPES; i++) slots[i] = fresh(i)
  closeBrowser()
  styled = null
}
