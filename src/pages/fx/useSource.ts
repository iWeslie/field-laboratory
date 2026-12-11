// what feeds the bench: the current song (looped), a generated demo loop, the microphone or an audio file.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Song, StyleId } from '../../core/types'
import { transport } from '../../audio/transport'
import { playSong, stopAll } from '../../perform/live'
import { useApp } from '../../state/store'
import { toast } from '../../ui/components/Toast'
import {
  DEMO_PARTS,
  decodeFile,
  demoLoop,
  externalRunning,
  inputTrack,
  isDemo,
  startFile,
  startMic,
  stopExternal,
  type DemoPart,
  type SourceKind,
} from './bench'
import type { Bench } from './useBench'

const PREFS_KEY = 'field-lab:fx-bench'

interface Prefs {
  kind: SourceKind
  style: StyleId
  part: DemoPart
}

function loadPrefs(): Prefs {
  const d: Prefs = { kind: 'demo', style: 'lofi', part: 'full' }
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<Prefs> | null
    if (!p) return d
    return {
      kind:
        p.kind === 'song' || p.kind === 'demo' || p.kind === 'mic' || p.kind === 'file'
          ? p.kind === 'mic' || p.kind === 'file'
            ? 'demo'
            : p.kind
          : d.kind,
      style: typeof p.style === 'string' ? (p.style as StyleId) : d.style,
      part: DEMO_PARTS.some((x) => x.id === p.part) ? (p.part as DemoPart) : d.part,
    }
  } catch {
    return d
  }
}

export const benchPrefs = loadPrefs

export interface Source {
  kind: SourceKind
  setKind: (k: SourceKind) => void
  style: StyleId
  setStyle: (s: StyleId) => void
  part: DemoPart
  setPart: (p: DemoPart) => void
  newTake: () => void
  songId: string | null
  setSongId: (id: string) => void
  file: { name: string; seconds: number } | null
  pickFile: (f: File) => Promise<void>
  /** something the bench chose is audible right now */
  sounding: boolean
  busy: boolean
  start: () => Promise<void>
  stop: () => void
  toggle: () => void
}

export function useSource(bench: Bench): Source {
  const [prefs, setPrefs] = useState(loadPrefs)
  const [take, setTake] = useState(0)
  const currentSongId = useApp((s) => s.currentSongId)
  const songs = useApp((s) => s.songs)
  const tui = useApp((s) => s.transport)
  const [songId, setSongId] = useState<string | null>(currentSongId)
  const [ext, setExt] = useState<'mic' | 'file' | null>(externalRunning())
  const [busy, setBusy] = useState(false)
  const [file, setFile] = useState<{ name: string; seconds: number; buffer: AudioBuffer } | null>(null)
  const loopedSong = useRef<string | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
    } catch {
      /* private mode */
    }
  }, [prefs])

  const song: Song | null =
    songs.find((s) => s.id === songId) ?? songs.find((s) => s.id === currentSongId) ?? songs[0] ?? null
  const demo = prefs.kind === 'demo' ? demoLoop(prefs.style, prefs.part, take) : null
  const benchSongId = prefs.kind === 'song' ? song?.id : prefs.kind === 'demo' ? demo?.song.id : null
  const sounding = ext !== null || (tui.playing && !!benchSongId && tui.songId === benchSongId)

  const live = useRef({ prefs, song, demo, file, bench, ext })
  live.current = { prefs, song, demo, file, bench, ext }

  const stopExt = useCallback(() => {
    stopExternal()
    setExt(null)
  }, [])

  const start = useCallback(async () => {
    const l = live.current
    setBusy(true)
    try {
      if (l.prefs.kind === 'song' || l.prefs.kind === 'demo') {
        stopExt()
        if (l.prefs.kind === 'song') {
          if (!l.song) {
            toast('no song yet. compose one first.', 'error')
            return
          }
          await playSong(l.song)
          transport.setLoop([0, Math.max(1, l.song.bars)])
          loopedSong.current = l.song.id
        } else if (l.demo) {
          await playSong(l.demo.song, l.demo.loop[0] * 16)
          transport.setLoop(l.demo.loop)
          loopedSong.current = l.demo.song.id
        }
        return
      }
      if (transport.playing) stopAll()
      const track = inputTrack(l.bench.target)
      if (l.prefs.kind === 'mic') {
        await startMic(track)
        setExt('mic')
        toast('mic on. use headphones.', 'info')
      } else if (l.file) {
        await startFile(l.file.buffer, track)
        setExt('file')
      } else {
        toast('drop or pick an audio file first.', 'info')
      }
    } catch (err) {
      console.error('[fx] source failed', err)
      const name = (err as { name?: string })?.name
      toast(
        name === 'NotAllowedError'
          ? 'microphone blocked. allow it next to the address bar.'
          : 'could not start the source.',
        'error',
      )
    } finally {
      setBusy(false)
    }
  }, [stopExt])

  const stop = useCallback(() => {
    if (live.current.ext) stopExt()
    else stopAll()
  }, [stopExt])

  const toggle = useCallback(() => {
    if (sounding) stop()
    else void start()
  }, [sounding, start, stop])

  // a change of what to play while playing: play the new thing
  const restart = useRef(false)
  useEffect(() => {
    if (!restart.current) return
    restart.current = false
    void start()
  }, [prefs.kind, prefs.style, prefs.part, take, songId, start])
  const change = (patch: Partial<Prefs>) => {
    // a file tab without a file: just go quiet
    const empty = patch.kind === 'file' && !file
    restart.current = sounding && !empty
    if (sounding && (ext || empty)) stop()
    setPrefs((p) => ({ ...p, ...patch }))
  }

  const pickFile = useCallback(
    async (f: File) => {
      setBusy(true)
      try {
        const buffer = await decodeFile(f)
        setFile({ name: f.name.toLowerCase(), seconds: buffer.duration, buffer })
        setPrefs((p) => ({ ...p, kind: 'file' }))
        live.current = {
          ...live.current,
          file: { name: f.name, seconds: buffer.duration, buffer },
          prefs: { ...live.current.prefs, kind: 'file' },
        }
        void start()
      } catch (err) {
        console.error('[fx] decode failed', err)
        toast('could not read that file. try wav, mp3, ogg or m4a.', 'error')
      } finally {
        setBusy(false)
      }
    },
    [start],
  )

  // leaving the bench: silence what it started, unloop what it looped
  useEffect(
    () => () => {
      stopExternal()
      try {
        if (isDemo(transport.song)) {
          stopAll()
          transport.setLoop(null)
        } else if (loopedSong.current && transport.song?.id === loopedSong.current) {
          transport.setLoop(null)
        }
      } catch {
        /* transport gone */
      }
    },
    [],
  )

  return {
    kind: prefs.kind,
    setKind: (k) => change({ kind: k }),
    style: prefs.style,
    setStyle: (s) => change({ style: s }),
    part: prefs.part,
    setPart: (p) => {
      change({ part: p })
      const t = DEMO_PARTS.find((x) => x.id === p)?.track
      if (t !== undefined) bench.setTarget(t)
    },
    newTake: () => {
      restart.current = sounding
      setTake((t) => t + 1)
    },
    songId: song?.id ?? null,
    setSongId: (id) => {
      restart.current = sounding
      setSongId(id)
    },
    file: file ? { name: file.name, seconds: file.seconds } : null,
    pickFile,
    sounding,
    busy,
    start,
    stop,
    toggle,
  }
}
