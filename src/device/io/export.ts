// bounce and export (parity B13): song takes (notes on the tape) become audio through the offline render
// (audio/render.ts), so everything that wants audio from the tape gets it.
//   · a tape's four tracks as files [M p.55: "your tapes are saved as they were recorded, as four audio tracks"]:
//     song takes rendered with the sound they play with, recorded takes as they are, each track before its fader
//   · stems: each track through its mixer channel (level, mute, pan), plus the mix through the master
//   · a lifted clip with song takes, dropped on the sampler, is rendered to audio first (the sampler gets audio)
//   · snapshots are audio files [M p.62]: a saved snapshot gets its sound as audio (IndexedDB, like user samples);
//     a sampler / drum sampler snapshot plays its stored audio back as its sample
// the mtp page (shift + output, T4) is where they leave the device: blue picks the file (tapes 1–8, mixdown a / b,
// snapshots), ochre what of a tape (tracks / stems), tap blue or ochre = copy to the computer (one zip or wav
// download), tap orange = eject (back to com). our gestures: in a browser the computer is the download folder.
import { audio } from '../../audio/engine'
import type { DrumKitSpec } from '../../audio/drumkit'
import { samplerBuffer } from '../../audio/engines'
import type { FxSlotState } from '../../audio/fxhub'
import {
  type RenderPlan,
  type RenderSetup,
  type RenderTap,
  RENDER_RATE,
  emptySetup,
  offlineAvailable,
  renderPlan,
} from '../../audio/render'
import { addSample, getSample, USER_PREFIX, type UserSample } from '../../audio/samples'
import type { SoundSpec } from '../../audio/sound'
import { type TrackState, defaultTrackState } from '../../audio/track'
import { toInt16, wavFromInt16 } from '../../audio/wav'
import { zipBytes, type ZipEntry } from '../../audio/zip'
import type { FxParams, Song } from '../../core/types'
import { resolveFxParams } from '../../fx/registry'
import { useApp } from '../../state/store'
import * as M from '../model'
import { specOfKit } from '../drum/audio'
import { renderRecording } from '../drum/render'
import { liveTrack, trackKind } from '../presets/live'
import { specOf } from '../presets/pure'
import { type Snapshot, usePresetUi } from '../presets/store'
import { getBuffer } from '../tape/buffers'
import { contentEnd, holdsNotes, planSpan } from '../tape/bounce'
import { useTape } from '../tape/store'
import type { Lane, Lanes, Take } from '../tape/takes'
import type { MtpView } from '../screens/mtp'
import * as Mix from './mixdown'
import { STYLE_SHAPE, TAPES, tapeSteps, type TapeStyleId } from './pure'
import { SAMPLE_MAX_SEC } from './sampling'
import { tapeSlots } from './tapes'

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0)

// ---------------------------------------------------------------- what a tape is made of

export interface TapeMaterial {
  index: number
  name: string
  song: Song | null
  lanes: Lanes
  bpm: number
  style: TapeStyleId
  mixer: { level: M.Quad; pan: M.Quad; muted: M.MixerModel['muted']; eq: M.MixerModel['eq'] }
}

/** tape i as it stands: the loaded one from the tape model, the others from the tape browser's memory */
export function tapeMaterial(i: number): TapeMaterial | null {
  if (i < 0 || i >= TAPES) return null
  const m = M.useDeviceModel.getState()
  const slot = tapeSlots()[i]
  if (!slot) return null
  if (i === m.tape.tape) {
    const t = useTape.getState()
    return {
      index: i,
      name: slot.name,
      song: t.source,
      lanes: t.lanes,
      bpm: m.tempo.bpm || t.source?.bpm || 120,
      style: slot.style,
      mixer: { level: m.mixer.level, pan: m.mixer.pan, muted: m.mixer.muted, eq: m.mixer.eq },
    }
  }
  const s = slot.saved
  if (!s) return null
  const mx = slot.mixer ?? { level: m.mixer.level, pan: m.mixer.pan, muted: m.mixer.muted, eq: m.mixer.eq }
  return {
    index: i,
    name: slot.name,
    song: s.source,
    lanes: s.lanes,
    bpm: s.source?.bpm || m.tempo.bpm || 120,
    style: slot.style,
    mixer: mx,
  }
}

/** the tape's length in steps: its last take, never past 6 minutes */
export function materialSteps(mat: TapeMaterial): number {
  return Math.min(tapeSteps(mat.bpm), contentEnd(mat.lanes))
}

// ---------------------------------------------------------------- the setup a render plays with

const fxState = (id: string | undefined, params?: FxParams, bypass = false): FxSlotState => {
  const fx = (id ?? 'none') as FxSlotState['id']
  return { id: fx, params: resolveFxParams(fx, params) as FxParams, bypass }
}

/** what ▶ plays a song's takes with: the song's own track setup (engine, knobs, effect), as the preview configures
 *  itself on every start (engine.ts configureFromSong) */
export function songSetup(
  song: Song | null,
  bpm: number,
  mixer?: TapeMaterial['mixer'],
  style?: TapeStyleId,
): RenderSetup {
  const s = emptySetup(bpm)
  if (song && Array.isArray(song.tracks)) {
    s.tracks = [0, 1, 2, 3].map((i): TrackState => {
      const tr = song.tracks[i]
      const d = defaultTrackState(i)
      if (!tr) return d
      return {
        ...d,
        volume: tr.volume ?? d.volume,
        pan: tr.pan ?? d.pan,
        muted: !!tr.muted,
        engine: tr.engine,
        kind: tr.kind ?? d.kind,
        encoders: { ...d.encoders, ...tr.encoders },
        fx: tr.fx ?? 'none',
        filter: 1,
      }
    })
    s.fx = [0, 1, 2, 3].map((i) => fxState(song.tracks[i]?.fx, song.tracks[i]?.fxParams))
    s.fx.push(fxState(song.masterFx?.id, song.masterFx?.params))
  }
  if (mixer) {
    // the device's mixer (seeded from the song, then the mixer pages)
    s.tracks = s.tracks.map((t, i) => ({ ...t, volume: mixer.level[i], pan: mixer.pan[i], muted: mixer.muted[i] }))
    s.master = {
      params: { eqLow: mixer.eq.low, eqMid: mixer.eq.mid, eqHigh: mixer.eq.high },
      eq: { amount: mixer.eq.amount, on: mixer.eq.on, bands: mixer.eq.bands ?? [true, true, true] },
      style: STYLE_SHAPE[style ?? 'studio'],
    }
    const out = M.useDeviceModel.getState().mixer.out
    s.master.out = { left: out.left ?? 0.8, right: out.right ?? 0.8, drive: out.drive, release: out.release }
  }
  return s
}

function velScale(): number {
  try {
    return useApp.getState().settings.velocityScale || 1
  } catch {
    return 1
  }
}

const bufferData = (id: string) => {
  const b = getBuffer(id)
  return b ? { sampleRate: b.sampleRate, data: b.data } : undefined
}

/** the plan of a tape span (tracks given) */
export function tapePlan(
  mat: Pick<TapeMaterial, 'song' | 'lanes' | 'bpm'>,
  from: number,
  to: number,
  tracks?: number[],
): RenderPlan {
  return planSpan({
    song: mat.song,
    lanes: mat.lanes,
    from,
    to,
    bpm: mat.bpm,
    velScale: velScale(),
    tracks,
    bufferStepSec: (id) => getBuffer(id)?.stepSec,
  })
}

function sampleRate(): number {
  return audio.ctx?.sampleRate ?? RENDER_RATE
}

/** one track of a tape as audio ('tape' = the tape track itself, 'channel' = its stem) */
export async function renderTrack(
  mat: TapeMaterial,
  track: number,
  tap: 'tape' | 'channel',
  from = 0,
  to = materialSteps(mat),
): Promise<AudioBuffer> {
  const plan = tapePlan(mat, from, to, [track])
  const t: RenderTap = { kind: tap, track }
  return renderPlan({
    setup: songSetup(mat.song, mat.bpm, tap === 'channel' ? mat.mixer : undefined, mat.style),
    plan,
    tap: t,
    buffers: bufferData,
    sampleRate: sampleRate(),
  })
}

/** the whole tape through the mixer and the master (the mix) */
export async function renderMix(mat: TapeMaterial, from = 0, to = materialSteps(mat)): Promise<AudioBuffer> {
  const plan = tapePlan(mat, from, to)
  return renderPlan({
    setup: songSetup(mat.song, mat.bpm, mat.mixer, mat.style),
    plan,
    tap: { kind: 'master' },
    buffers: bufferData,
    sampleRate: sampleRate(),
  })
}

// ---------------------------------------------------------------- files

export function wavOf(b: AudioBuffer): Blob {
  const l = b.getChannelData(0)
  const r = b.numberOfChannels > 1 ? b.getChannelData(1) : l
  return wavFromInt16([toInt16(l)], [toInt16(r)], b.sampleRate)
}

function wavOfSample(s: UserSample): Blob {
  return wavFromInt16([toInt16(s.left)], [toInt16(s.right)], s.sampleRate)
}

async function bytes(b: Blob): Promise<Uint8Array> {
  return new Uint8Array(await b.arrayBuffer())
}

/** hand a file to the computer (the browser's download) */
export function download(blob: Blob, name: string): boolean {
  if (typeof document === 'undefined') return false
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
  return true
}

const fileName = (s: string): string =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9 _-]+/g, '')
    .replace(/\s+/g, '-') || 'tape'

/** a tape's four track files (or its stems + the mix) as zip entries; progress gets 0..1 */
export async function tapeFiles(
  i: number,
  stems: boolean,
  progress: (f: number) => void = () => {},
): Promise<ZipEntry[] | null> {
  const mat = tapeMaterial(i)
  if (!mat || materialSteps(mat) <= 0) return null
  const dir = fileName(mat.name)
  const out: ZipEntry[] = []
  const n = stems ? 5 : 4
  for (let t = 0; t < 4; t++) {
    progress(t / n)
    const b = await renderTrack(mat, t, stems ? 'channel' : 'tape')
    out.push({ name: `${dir}/${stems ? 'stem' : 'track'}_${t + 1}.wav`, data: await bytes(wavOf(b)) })
  }
  if (stems) {
    progress(4 / n)
    out.push({ name: `${dir}/mix.wav`, data: await bytes(wavOf(await renderMix(mat))) })
  }
  progress(1)
  return out
}

// ---------------------------------------------------------------- the lifted clip → the sampler

/** the clipboard's first lifted track and its takes */
function clipTakes(): { track: number; takes: Take[]; len: number } | null {
  const clip = useTape.getState().clip
  if (!clip) return null
  const track = clip.tracks.findIndex((t) => !!t && t.length > 0)
  if (track < 0) return null
  return { track, takes: clip.tracks[track] as Take[], len: clip.len }
}

/** does the clipboard hold song takes (notes that need rendering)? */
export function clipHoldsNotes(): boolean {
  return holdsNotes(clipTakes()?.takes)
}

/** the lifted clip as audio (song takes rendered with the sound they play with, recorded takes as they are), as a
 *  user sample (the sampler's / drum sampler's) */
export async function bounceClip(): Promise<UserSample | null> {
  const c = clipTakes()
  if (!c || !offlineAvailable()) return null
  const m = M.useDeviceModel.getState()
  const src = useTape.getState().source
  const lanes = [[], [], [], []] as unknown as Lanes
  lanes[c.track] = c.takes as Lane
  const bpm = m.tempo.bpm || src?.bpm || 120
  const to = Math.min(c.len, (SAMPLE_MAX_SEC * bpm * 4) / 60)
  const b = await renderTrack(
    {
      index: m.tape.tape,
      name: '',
      song: src,
      lanes,
      bpm,
      style: 'studio',
      mixer: { level: m.mixer.level, pan: m.mixer.pan, muted: m.mixer.muted, eq: m.mixer.eq },
    },
    c.track,
    'tape',
    0,
    to,
  )
  const l = b.getChannelData(0).slice()
  const r = b.numberOfChannels > 1 ? b.getChannelData(1).slice() : l
  return addSample({ name: 'TAPE CLIP', sampleRate: b.sampleRate, left: l, right: r, root: 60 })
}

// ---------------------------------------------------------------- snapshots as audio [M p.62]

/** seconds a synth snapshot's note is held, and the longest render */
const SNAP_HOLD = 1.5
const SNAP_MAX = 4
/** a drum snapshot plays its 24 keys in turn */
const DRUM_KEY_SEC = 0.5
const SNAP_NOTE = 60

const pending = new Set<string>()
const key = (s: Snapshot): string => `${s.mode}:${s.name}`

/** a snapshot's sound as audio: the sampler's sample / the drum sampler's recording as they are, any other engine
 *  played (one held c4 for a synth, the 24 keys in turn for a dbox kit) */
export async function snapshotSample(s: Snapshot): Promise<UserSample | null> {
  const p = s.preset
  const name = `SNAP ${s.name}`.slice(0, 16)
  if (s.mode === 'synth' && p.engine === 'sampler') {
    const user = getSample(p.sample)
    if (user) return user
    if (!offlineAvailable()) return null
    const buf = samplerBuffer(new OfflineAudioContext(1, 1, RENDER_RATE))
    const d = buf.getChannelData(0).slice()
    return addSample({ name, sampleRate: buf.sampleRate, left: d, right: d, root: SNAP_NOTE })
  }
  if (s.mode === 'drum' && p.engine === 'drum sampler') {
    const spec = specOfKit(p)
    if (spec.kit.engine === 'drum sampler') {
      const src = spec.kit.source
      if (src.startsWith(USER_PREFIX)) {
        const u = getSample(src)
        if (u) return u
      }
      const rec = renderRecording(src)
      return addSample({
        name,
        sampleRate: rec.sampleRate,
        left: rec.left.slice(),
        right: rec.right.slice(),
        root: SNAP_NOTE,
      })
    }
  }
  if (!offlineAvailable()) return null
  const b = await renderSnapshot(s)
  if (!b) return null
  const l = b.getChannelData(0).slice()
  const r = b.numberOfChannels > 1 ? b.getChannelData(1).slice() : l
  return addSample({ name, sampleRate: b.sampleRate, left: l, right: r, root: SNAP_NOTE })
}

/** the snapshot's sound played on its track (effect included) */
async function renderSnapshot(s: Snapshot): Promise<AudioBuffer | null> {
  const p = s.preset
  const t = liveTrack(s.mode)
  const bpm = M.useDeviceModel.getState().tempo.bpm || 120
  const setup = emptySetup(bpm)
  const live = liveState(t)
  const kind = s.mode === 'drum' ? 'drums' : trackKind(t) === 'drums' ? 'lead' : trackKind(t)
  setup.tracks[t] = {
    ...defaultTrackState(t),
    ...(live ?? {}),
    kind,
    engine: p.engine ?? live?.engine,
    volume: 0.8,
    pan: 0,
    muted: false,
    filter: 1,
  }
  setup.fx[t] = fxState(p.fx ?? 'none', p.params.fx as FxParams, !p.fxOn)
  const notes: RenderPlan['notes'] = []
  let sec: number
  if (s.mode === 'drum') {
    setup.kits[t] = specOfKit(p) as DrumKitSpec
    for (let k = 0; k < 24; k++)
      notes.push({
        track: t,
        kind: 'drums',
        pitch: 53 + k,
        velocity: 100,
        at: k * DRUM_KEY_SEC,
        dur: DRUM_KEY_SEC * 0.9,
      })
    sec = 24 * DRUM_KEY_SEC
  } else {
    const spec: SoundSpec = specOf(p, live?.engine)
    setup.sounds[t] = spec
    notes.push({ track: t, kind, pitch: SNAP_NOTE, velocity: 100, at: 0.01, dur: SNAP_HOLD })
    const rel = 0.01 + 5 * Math.pow(Math.max(0, Math.min(1, spec.env[3])), 3)
    sec = Math.min(SNAP_MAX, 0.01 + SNAP_HOLD + rel * 1.4 + 0.25)
  }
  const plan: RenderPlan = { sec, stepSec: 60 / bpm / 4, notes, automation: [], audio: [] }
  return renderPlan({ setup, plan, tap: { kind: 'tape', track: t }, sampleRate: sampleRate() })
}

/** the preview track's live state (its knobs, the fx amount), read off the engine without changing it */
function liveState(t: number): TrackState | null {
  try {
    const e = audio as unknown as { state?: (i: number) => TrackState }
    return e.state ? { ...e.state(t) } : null
  } catch {
    return null
  }
}

/** give a snapshot its audio; a sampler / drum sampler snapshot then plays that audio as its sample */
export async function storeSnapshotAudio(s: Snapshot): Promise<string | null> {
  if (s.audio || pending.has(key(s))) return s.audio ?? null
  pending.add(key(s))
  try {
    const smp = await snapshotSample(s)
    if (!smp) return null
    const id = smp.id
    usePresetUi.setState((st) => ({
      snapshots: st.snapshots.map((x) => {
        if (x.name !== s.name || x.mode !== s.mode) return x
        let preset = x.preset
        if (x.mode === 'synth' && preset.engine === 'sampler') preset = { ...preset, sample: id }
        if (x.mode === 'drum' && preset.engine === 'drum sampler') {
          const kit = specOfKit(preset).kit
          if (kit.engine === 'drum sampler') preset = { ...preset, kit: { ...kit, source: `${USER_PREFIX}${id}` } }
        }
        return { ...x, audio: id, preset }
      }),
    }))
    return id
  } catch (err) {
    console.warn('[snapshot] could not render', s.name, err)
    return null
  } finally {
    pending.delete(key(s))
  }
}

async function snapshotFiles(progress: (f: number) => void): Promise<ZipEntry[]> {
  const list = usePresetUi.getState().snapshots
  const out: ZipEntry[] = []
  for (let i = 0; i < list.length; i++) {
    progress(i / Math.max(1, list.length))
    const s = list[i]
    const id = s.audio ?? (await storeSnapshotAudio(s))
    const smp = id ? getSample(id) : undefined
    if (smp) out.push({ name: `snapshot/${s.mode}/${fileName(s.name)}.wav`, data: await bytes(wavOfSample(smp)) })
  }
  progress(1)
  return out
}

// ---------------------------------------------------------------- the mtp page

export type MtpItem = { kind: 'tape'; index: number } | { kind: 'mixdown'; side: 0 | 1 } | { kind: 'snapshots' }

export const MTP_ITEMS: readonly MtpItem[] = [
  ...Array.from({ length: TAPES }, (_, i): MtpItem => ({ kind: 'tape', index: i })),
  { kind: 'mixdown', side: 0 },
  { kind: 'mixdown', side: 1 },
  { kind: 'snapshots' },
]

interface MtpState {
  row: number
  stems: boolean
  busy: { label: string; frac: number } | null
  /** the last result for the screen, and when */
  note: string
  noteAt: number
}

const mtp: MtpState = { row: 0, stems: false, busy: null, note: '', noteAt: -1e9 }
let acc = { blue: 0, green: 0 }

export function mtpState(): Readonly<MtpState> {
  return mtp
}

export function itemLabel(it: MtpItem): string {
  if (it.kind === 'tape') return tapeSlots()[it.index]?.name ?? `TAPE ${it.index + 1}`
  if (it.kind === 'mixdown') return `MIXDOWN ${it.side ? 'B' : 'A'}`
  return 'SNAPSHOTS'
}

/** what the selected file is: its size line for the screen */
export function itemInfo(it: MtpItem): { what: string; empty: boolean } {
  if (it.kind === 'tape') {
    const mat = tapeMaterial(it.index)
    const steps = mat ? materialSteps(mat) : 0
    if (!mat || steps <= 0) return { what: 'EMPTY', empty: true }
    const sec = (steps * 60) / (mat.bpm * 4)
    return {
      what: `${mtp.stems ? 'STEMS + MIX' : '4 TRACKS'} ${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`,
      empty: false,
    }
  }
  if (it.kind === 'mixdown') {
    const sec = Mix.sideSeconds(it.side)
    return sec > 0
      ? { what: `WAV ${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`, empty: false }
      : { what: 'EMPTY', empty: true }
  }
  const n = usePresetUi.getState().snapshots.length
  return n ? { what: `${n} FILE${n === 1 ? '' : 'S'}`, empty: false } : { what: 'EMPTY', empty: true }
}

/** the page's view (screens/mtp.ts) */
export function mtpView(): MtpView {
  const it = MTP_ITEMS[mtp.row] ?? MTP_ITEMS[0]
  const info = itemInfo(it)
  return {
    name: itemLabel(it),
    what: info.what,
    empty: info.empty,
    row: mtp.row,
    rows: MTP_ITEMS.length,
    busy: mtp.busy ? mtp.busy.frac : null,
    note: mtp.note,
    noteAge: now() - mtp.noteAt,
  }
}

export function mtpTurn(color: string, delta: number): void {
  if (color === 'blue') {
    acc.blue += delta
    const n = Math.trunc(acc.blue / 0.06)
    acc.blue -= n * 0.06
    if (n) {
      mtp.row = Math.max(0, Math.min(MTP_ITEMS.length - 1, mtp.row + n))
      mtp.note = ''
    }
  } else if (color === 'green') {
    acc.green += delta
    const n = Math.trunc(acc.green / 0.06)
    acc.green -= n * 0.06
    if (n) mtp.stems = n > 0
  }
}

function say(note: string): void {
  mtp.note = note
  mtp.noteAt = now()
}

/** copy the selected file to the computer (a download). resolves true when a file went out */
export async function mtpCopy(): Promise<boolean> {
  if (mtp.busy) return false
  const it = MTP_ITEMS[mtp.row]
  if (!it) return false
  if (it.kind === 'mixdown') {
    const w = Mix.sideWav(it.side)
    if (!w) return (say('EMPTY'), false)
    download(w, `op1-field-mixdown-side-${it.side ? 'b' : 'a'}.wav`)
    return (say('COPIED'), true)
  }
  if (!offlineAvailable()) return (say('NO OFFLINE AUDIO'), false)
  const label = it.kind === 'tape' ? itemLabel(it) : 'SNAPSHOTS'
  mtp.busy = { label, frac: 0 }
  try {
    const entries =
      it.kind === 'tape'
        ? await tapeFiles(it.index, mtp.stems, (f) => (mtp.busy = { label, frac: f }))
        : await snapshotFiles((f) => (mtp.busy = { label, frac: f }))
    if (!entries || !entries.length) return (say('EMPTY'), false)
    const zip = zipBytes(entries)
    const name =
      it.kind === 'tape' ? `op1-field-${fileName(label)}${mtp.stems ? '-stems' : ''}.zip` : 'op1-field-snapshots.zip'
    download(new Blob([zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), name)
    return (say('COPIED'), true)
  } catch (err) {
    console.warn('[mtp] export failed', err)
    return (say('FAILED'), false)
  } finally {
    mtp.busy = null
  }
}

// ---------------------------------------------------------------- wiring

let wired = false

/** new snapshots get their audio as they are saved (older ones when they are exported) */
export function wireExport(): void {
  if (wired) return
  wired = true
  const seen = new Set(usePresetUi.getState().snapshots.map(key))
  usePresetUi.subscribe((st, prev) => {
    if (st.snapshots === prev.snapshots) return
    for (const s of st.snapshots) {
      if (seen.has(key(s))) continue
      seen.add(key(s))
      if (!s.audio) void storeSnapshotAudio(s)
    }
  })
}

/** tests */
export function resetMtp(): void {
  mtp.row = 0
  mtp.stems = false
  mtp.busy = null
  acc = { blue: 0, green: 0 }
}
