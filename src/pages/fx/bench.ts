// the effects bench's audio side: which slot the bench owns, what feeds it (song, demo loop, mic, file),
// and the midi cc mirror (patch fx 54–57 / master fx 70–73 on the device channel).
import type { FxId, FxParams, Song, StyleId } from '../../core/types'
import { audio } from '../../audio/engine'
import { transport } from '../../audio/transport'
import { connectExternalSource, setFx, setFxBypass, type FxTarget } from '../../audio/fxapi'
import { resolveFxParams } from '../../fx/registry'
import { midi } from '../../midi/midi'
import { generateSong } from '../../music'
import { useApp } from '../../state/store'

export type SourceKind = 'song' | 'demo' | 'mic' | 'file'
export type DemoPart = 'drums' | 'bass' | 'chords' | 'lead' | 'full'

export const DEMO_PARTS: { id: DemoPart; label: string; track: FxTarget }[] = [
  { id: 'drums', label: 'drums', track: 0 },
  { id: 'bass', label: 'bass', track: 1 },
  { id: 'chords', label: 'chords', track: 2 },
  { id: 'lead', label: 'lead', track: 3 },
  { id: 'full', label: 'full mix', track: 'master' },
]

export const TARGETS: { value: FxTarget; label: string }[] = [
  { value: 0, label: 'T1' },
  { value: 1, label: 'T2' },
  { value: 2, label: 'T3' },
  { value: 3, label: 'T4' },
  { value: 'master', label: 'master' },
]

export const targetLabel = (t: FxTarget): string => (t === 'master' ? 'master' : `T${t + 1}`)
/** the track an external source (mic, file) enters: the target track, or T1 for the master bus */
export const inputTrack = (t: FxTarget): 0 | 1 | 2 | 3 => (t === 'master' ? 0 : t)

// ---------------------------------------------------------------- slot ownership

const owned = new Set<FxTarget>()

/** put the bench's effect into a slot (and remember to give it back later) */
export function benchApply(target: FxTarget, id: FxId, params: FxParams, bypass: boolean): void {
  owned.add(target)
  try {
    setFx(target, id, params)
    setFxBypass(target, bypass)
  } catch (err) {
    console.warn('[fx] bench could not set the slot', err)
  }
}

/** the song the transport plays, preferring the library copy (it carries "apply to song" edits) */
function loadedSong(): Song | null {
  const t = transport.song
  if (!t) return null
  return useApp.getState().songs.find((s) => s.id === t.id) ?? t
}

/** hand a slot back to whatever the loaded song says (or nothing) */
export function benchRestore(target: FxTarget): void {
  if (!owned.delete(target)) return
  const song = loadedSong()
  try {
    setFxBypass(target, false)
    if (target === 'master') {
      const m = song?.masterFx
      setFx('master', m?.id ?? 'none', m ? resolveFxParams(m.id, m.params) : undefined)
    } else {
      const tr = song?.tracks[target]
      setFx(target, tr?.fx ?? 'none', tr ? resolveFxParams(tr.fx, tr.fxParams) : undefined)
    }
  } catch (err) {
    console.warn('[fx] bench could not restore the slot', err)
  }
}

// ---------------------------------------------------------------- demo loops

/** demo songs are not library songs: their ids say so */
export const DEMO_PREFIX = 'fx-demo-'
export const isDemo = (song: Song | null | undefined): boolean => !!song && song.id.startsWith(DEMO_PREFIX)

const demoCache = new Map<string, { song: Song; loop: [number, number] }>()

function styleSeed(style: StyleId): number {
  let h = 2166136261
  for (const c of style) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return (h >>> 0) % 1_000_000
}

/** an 8-bar loop of one part (or the full mix) in a style, cut from the hottest section of a fresh song.
 *  no fx and no automation on any track: the bench effect is the only colour. */
export function demoLoop(style: StyleId, part: DemoPart, take = 0): { song: Song; loop: [number, number] } {
  const key = `${style}:${part}:${take}`
  const hit = demoCache.get(key)
  if (hit) return hit
  const base = generateSong({
    styleId: style,
    bars: 32,
    energy: 0.8,
    complexity: 0.55,
    seed: styleSeed(style) + take * 7919,
  })
  const want = DEMO_PARTS.find((p) => p.id === part)?.track ?? 'master'
  const plays = (i: number) => want === 'master' || want === i
  const candidates = base.sections.filter((s) =>
    want === 'master' ? s.activeTracks.length >= 3 : s.activeTracks.includes(want),
  )
  const best = (candidates.length ? candidates : base.sections).reduce(
    (a, s) => (s.energy > a.energy ? s : a),
    base.sections[0],
  )
  const start = Math.max(0, Math.min(best?.startBar ?? 0, base.bars - 8))
  const song: Song = {
    ...base,
    id: `${DEMO_PREFIX}${style}-${part}-${take}`,
    title: `demo · ${part}`,
    automation: [],
    masterFx: undefined,
    // gray on the engine page = how much of a track enters its effect: all of it, on the bench
    tracks: base.tracks.map((t, i) => ({
      ...t,
      fx: 'none' as FxId,
      fxParams: undefined,
      muted: !plays(i),
      encoders: { ...t.encoders, white: 1 },
    })) as Song['tracks'],
  }
  const out = { song, loop: [start, start + 8] as [number, number] }
  demoCache.set(key, out)
  return out
}

// ---------------------------------------------------------------- external sources

interface External {
  kind: 'mic' | 'file'
  node: AudioNode
  track: 0 | 1 | 2 | 3
  stream?: MediaStream
  src?: AudioBufferSourceNode
}

let ext: External | null = null

export const externalRunning = (): 'mic' | 'file' | null => ext?.kind ?? null

export function stopExternal(): void {
  const e = ext
  ext = null
  if (!e) return
  try {
    connectExternalSource(null, e.track)
  } catch {
    /* ignore */
  }
  e.stream?.getTracks().forEach((t) => t.stop())
  try {
    e.src?.stop()
  } catch {
    /* already stopped */
  }
  try {
    e.node.disconnect()
  } catch {
    /* ignore */
  }
}

/** move a running external source to another input track */
export function retargetExternal(track: 0 | 1 | 2 | 3): void {
  if (!ext || ext.track === track) return
  connectExternalSource(null, ext.track)
  ext.track = track
  connectExternalSource(ext.node, track)
}

export async function startMic(track: 0 | 1 | 2 | 3): Promise<void> {
  stopExternal()
  const ctx = await audio.ensure()
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('no microphone access in this browser')
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  })
  const node = ctx.createMediaStreamSource(stream)
  ext = { kind: 'mic', node, track, stream }
  connectExternalSource(node, track)
}

export async function decodeFile(file: File): Promise<AudioBuffer> {
  const ctx = await audio.ensure()
  return ctx.decodeAudioData(await file.arrayBuffer())
}

export async function startFile(buffer: AudioBuffer, track: 0 | 1 | 2 | 3): Promise<void> {
  stopExternal()
  const ctx = await audio.ensure()
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.loop = true
  const gain = ctx.createGain()
  gain.gain.value = 0.9
  src.connect(gain)
  ext = { kind: 'file', node: gain, track, src }
  connectExternalSource(gain, track)
  src.start()
}

// ---------------------------------------------------------------- midi mirror

const ccState = new Map<number, { at: number; timer: number; value: number }>()
const CC_GAP_MS = 20

export function deviceConnected(): boolean {
  try {
    const m = useApp.getState().midi
    return midi.connected && m.status === 'ready' && !!m.activeOutputId
  } catch {
    return false
  }
}

/** mirror one encoder to the field: cc 54–57 (patch fx) or 70–73 (master fx), throttled with a trailing send */
export function sendFxCC(target: FxTarget, index: number, v: number): void {
  const { settings } = useApp.getState()
  if (!settings.sendCC || !deviceConnected()) return
  const cc = (target === 'master' ? 70 : 54) + index
  const value = Math.max(0, Math.min(127, Math.round(v * 127)))
  const st = ccState.get(cc) ?? { at: 0, timer: 0, value: -1 }
  ccState.set(cc, st)
  st.value = value
  const send = () => {
    st.timer = 0
    st.at = performance.now()
    try {
      midi.cc(settings.deviceChannel, cc, st.value)
    } catch (err) {
      console.warn('[fx] midi cc failed', err)
    }
  }
  const wait = CC_GAP_MS - (performance.now() - st.at)
  if (wait <= 0) send()
  else if (!st.timer) st.timer = window.setTimeout(send, wait)
}
