// song ↔ tape (parity B3). a generated song arrives on the tape as one take per run of bars with notes on each track
// (song layers). once the tape is edited, the transport plays a song *derived* from the lanes: every song layer's
// notes, moved to where its take now sits, clipped to the take, scaled by the layer's level. recorded (audio)
// layers are played by the tape player next to it (player.ts).
import type { NoteEvent, Song, Track } from '../../core/types'
import { EPS, end, newId, type Lane, type Lanes, type TrackIndex } from './takes'

const STEPS_PER_BAR = 16

/** the takes a song arrives with: per track, runs of bars that have notes sounding in them */
export function seedLanes(song: Song | null): Lanes {
  const lanes: Lanes = [[], [], [], []]
  if (!song || !Array.isArray(song.tracks)) return lanes
  const bars = Number.isFinite(song.bars) && song.bars > 0 ? Math.floor(song.bars) : 0
  for (let t = 0; t < 4; t++) {
    const notes = song.tracks[t]?.notes ?? []
    const used = new Uint8Array(bars)
    for (const n of notes) {
      if (!n || !Number.isFinite(n.step)) continue
      const a = Math.max(0, Math.floor(n.step / STEPS_PER_BAR))
      const b = Math.min(bars - 1, Math.floor((n.step + Math.max(0, (n.length || 0) - EPS)) / STEPS_PER_BAR))
      for (let k = a; k <= b; k++) used[k] = 1
    }
    const lane: Lane = []
    for (let b = 0; b < bars; b++) {
      if (!used[b]) continue
      const last = lane[lane.length - 1]
      if (last && end(last) === b * STEPS_PER_BAR) last.len += STEPS_PER_BAR
      else
        lane.push({
          id: newId(),
          start: b * STEPS_PER_BAR,
          len: STEPS_PER_BAR,
          layers: [{ kind: 'song', track: t as TrackIndex, from: b * STEPS_PER_BAR, gain: 1 }],
        })
    }
    lanes[t] = lane
  }
  return lanes
}

/** notes of a source track, sorted by step (cached per song object) */
const sortedNotes = new WeakMap<Song, NoteEvent[][]>()
function notesOf(song: Song, track: number): NoteEvent[] {
  let all = sortedNotes.get(song)
  if (!all) {
    all = [0, 1, 2, 3].map((t) =>
      [...(song.tracks?.[t]?.notes ?? [])].filter((n) => n && Number.isFinite(n.step)).sort((a, b) => a.step - b.step),
    )
    sortedNotes.set(song, all)
  }
  return all[track] ?? []
}

/** the notes lane `lane` plays from `song`'s material */
export function laneNotes(song: Song, lane: Lane): NoteEvent[] {
  const out: NoteEvent[] = []
  for (const t of lane) {
    const e = end(t)
    for (const l of t.layers) {
      if (l.kind !== 'song') continue
      const src = notesOf(song, l.track)
      const a = l.from
      const b = l.from + t.len
      for (const n of src) {
        if (n.step < a - EPS) continue
        if (n.step >= b - EPS) break
        const step = t.start + (n.step - a)
        const length = Math.max(0.05, Math.min(n.length || 0.25, e - step))
        const velocity = Math.max(1, Math.min(127, Math.round((n.velocity || 100) * l.gain)))
        out.push(
          n.drum
            ? { step, length, pitch: n.pitch, velocity, drum: n.drum }
            : { step, length, pitch: n.pitch, velocity },
        )
      }
    }
  }
  return out.sort((x, y) => x.step - y.step)
}

const derivedSet = new WeakSet<Song>()

export function isDerived(song: Song | null): boolean {
  return !!song && derivedSet.has(song)
}

/** the song the transport plays for an edited tape: same id (a hot swap keeps playing), the lanes' notes, long
 *  enough for the last take */
export function deriveSong(source: Song, lanes: Lanes, lastStep: number): Song {
  const bars = Math.max(Math.floor(source.bars) || 1, Math.ceil((lastStep - EPS) / STEPS_PER_BAR))
  const tracks = source.tracks.map((tr, i) => ({ ...tr, notes: laneNotes(source, lanes[i] ?? []) })) as Song['tracks']
  const song: Song = { ...source, bars, tracks }
  derivedSet.add(song)
  return song
}

const BLANK_KINDS = ['drums', 'bass', 'chords', 'lead'] as const
const BLANK_ENGINES = ['dbox', 'dimension', 'string', 'fm'] as const

/** a blank tape (no song in the library): 4 empty tracks, so the tape still rolls and records */
export function blankSong(bpm: number): Song {
  const tracks = BLANK_KINDS.map((kind, i): Track => ({
    id: `tape-blank-${i}`,
    index: i as TrackIndex,
    name: `track ${i + 1}`,
    kind,
    engine: BLANK_ENGINES[i] as Track['engine'],
    fx: 'none',
    lfo: 'random' as Track['lfo'],
    midiChannel: 1,
    volume: 0.8,
    pan: 0,
    muted: false,
    octave: 0,
    encoders: { blue: 0.5, green: 0.5, white: 0.3, orange: 0.5 },
    notes: [],
  })) as Song['tracks']
  return {
    id: 'tape:blank',
    title: 'blank tape',
    styleId: 'lofi' as Song['styleId'],
    seed: 0,
    bpm: Number.isFinite(bpm) && bpm > 0 ? bpm : 120,
    swing: 0,
    key: 0 as Song['key'],
    scale: 'major' as Song['scale'],
    bars: 64,
    beatsPerBar: 4,
    sections: [],
    chords: [],
    tracks,
    automation: [],
    cover: {} as Song['cover'],
    tags: [],
    description: '',
    favorite: false,
    createdAt: 0,
    updatedAt: 0,
  }
}
