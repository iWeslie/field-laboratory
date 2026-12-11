// song-derived lookups for the screen (takes per tape track, step patterns), computed once per song object.
import type { DrumVoice, Song } from '../../core/types'

export interface SongInfo {
  /** length in steps */
  len: number
  bars: number
  /** per track: merged [startStep, endStep) ranges with notes ("takes" on the tape) */
  takes: [number, number][][]
  /** per track: step → highest pitch starting in that 16th, -1 = none */
  pitch: Int16Array[]
  /** drums: step → voice group bits (1 kick · 2 snare/clap · 4 hats/cymbals · 8 other) */
  drums: Uint8Array
  /** per track: lowest / highest pitch */
  range: [number, number][]
}

const cache = new WeakMap<Song, SongInfo>()

const KICK: DrumVoice[] = ['kick', 'kick2']
const SNARE: DrumVoice[] = ['snare', 'snare2', 'clap', 'rim']
const HATS: DrumVoice[] = ['hatClosed', 'hatOpen', 'shaker', 'ride', 'crash']

function drumBit(v: DrumVoice | undefined): number {
  if (!v) return 8
  if (KICK.includes(v)) return 1
  if (SNARE.includes(v)) return 2
  if (HATS.includes(v)) return 4
  return 8
}

function build(song: Song): SongInfo {
  const bars = Number.isFinite(song.bars) && song.bars > 0 ? Math.floor(song.bars) : 1
  const len = bars * 16
  const tracks = Array.isArray(song.tracks) ? song.tracks : []
  const takes: [number, number][][] = []
  const pitch: Int16Array[] = []
  const range: [number, number][] = []
  const drums = new Uint8Array(len)

  for (let t = 0; t < 4; t++) {
    const notes = tracks[t]?.notes ?? []
    const used = new Uint8Array(bars)
    const p = new Int16Array(len).fill(-1)
    let lo = 127
    let hi = 0
    for (const n of notes) {
      if (!n || !Number.isFinite(n.step)) continue
      const s = Math.floor(n.step)
      if (s < 0 || s >= len) continue
      used[Math.floor(s / 16)] = 1
      const pv = Number.isFinite(n.pitch) ? Math.round(n.pitch) : 60
      if (pv > p[s]) p[s] = pv
      if (pv < lo) lo = pv
      if (pv > hi) hi = pv
      if (t === 0) drums[s] |= drumBit(n.drum)
    }
    const ranges: [number, number][] = []
    for (let b = 0; b < bars; b++) {
      if (!used[b]) continue
      const last = ranges[ranges.length - 1]
      if (last && last[1] === b * 16) last[1] = (b + 1) * 16
      else ranges.push([b * 16, (b + 1) * 16])
    }
    takes.push(ranges)
    pitch.push(p)
    range.push(lo <= hi ? [lo, hi] : [48, 72])
  }
  return { len, bars, takes, pitch, drums, range }
}

export function songInfo(song: Song | null): SongInfo | null {
  if (!song) return null
  let info = cache.get(song)
  if (!info) {
    try {
      info = build(song)
    } catch {
      return null
    }
    cache.set(song, info)
  }
  return info
}
