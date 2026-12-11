// live mode: the big perform button, plain playback, and how the show reaches the device.
import { useState, type ReactElement } from 'react'
import type { Song } from '../../core/types'
import { useApp } from '../../state/store'
import { Button, Slider, Toggle } from '../../ui/components/kit'
import { LabelSelect } from '../fx/store'
import {
  loopOf,
  sectionLabel,
  setDevicePref,
  setPrefs,
  setSongLoop,
  songHasNotes,
  startPlain,
  startShow,
  stopShow,
  useDeviceOnline,
  usePerformPrefs,
  type DevicePref,
} from './show'
import './live.css'

const T_NAMES = ['T1', 'T2', 'T3', 'T4']

function deviceOptions(song: Song): { value: DevicePref; label: string }[] {
  const opts: { value: DevicePref; label: string }[] = [{ value: 'auto', label: 'auto-follow the show' }]
  song.tracks.forEach((t, i) =>
    opts.push({ value: i as 0 | 1 | 2 | 3, label: `${T_NAMES[i]} · ${t?.kind ?? 'track'}` }),
  )
  opts.push({ value: 'all', label: 'every track on its own channel (multitimbral gear)' })
  return opts
}

const loopKey = (bars: [number, number] | null): string => (bars ? `${bars[0]}-${bars[1]}` : 'off')

function loopOptions(song: Song, loop: [number, number] | null): { value: string; label: string }[] {
  const opts = [
    { value: 'off', label: 'off · whole song' },
    ...song.sections.map((s) => ({ value: loopKey([s.startBar, s.endBar]), label: sectionLabel(s) })),
  ]
  if (loop && !opts.some((o) => o.value === loopKey(loop)))
    opts.push({ value: loopKey(loop), label: `bars ${loop[0] + 1}–${loop[1]}` })
  return opts
}

function parseLoop(v: string): [number, number] | null {
  const m = /^(\d+)-(\d+)$/.exec(v)
  return m ? [Number(m[1]), Number(m[2])] : null
}

/** one quiet line under the buttons: what is happening / where the sound goes */
function liveLine(
  song: Song,
  online: boolean,
  pref: DevicePref,
  performing: boolean,
  playing: boolean,
  empty: boolean,
): string {
  if (empty) return 'this song has no notes yet. compose it first.'
  const where =
    pref === 'all'
      ? 'every track goes out on its own channel (T1–T4 on the mixer channels). for multitimbral gear.'
      : pref === 'auto'
        ? 'the field plays whichever track the show is on. the browser plays the rest.'
        : `the field plays ${T_NAMES[pref]} · ${song.tracks[pref]?.kind ?? 'track'}. the browser plays the rest.`
  if (performing)
    return online ? `on stage. ${where}` : 'on stage, browser only. connect an OP–1 field for the real thing.'
  if (playing) return 'playing without the show. macros still work.'
  return online ? where : 'no OP–1 field connected. the show plays in the browser.'
}

export function LivePanel({ song }: { song: Song }): ReactElement {
  const playing = useApp((s) => s.transport.playing && s.transport.songId === song.id)
  const performing = useApp((s) => s.transport.performing && s.transport.songId === song.id)
  const previewAudio = useApp((s) => s.settings.previewAudio)
  const updateSettings = useApp((s) => s.updateSettings)
  const appLoop = useApp((s) => s.transport.loop)
  const appSongId = useApp((s) => s.transport.songId)
  const flair = usePerformPrefs((s) => s.flair)
  const tapeTricks = usePerformPrefs((s) => s.tapeTricks)
  const device = usePerformPrefs((s) => s.device)
  const pendingLoop = usePerformPrefs((s) => s.pendingLoop)
  const online = useDeviceOnline()
  const [busy, setBusy] = useState(false)

  const loop = loopOf(song, appLoop, appSongId, pendingLoop)
  const empty = !songHasNotes(song)

  const run = (fn: (s: Song) => Promise<void>) => {
    if (busy) return
    setBusy(true)
    void fn(song).finally(() => setBusy(false))
  }

  return (
    <div className="prl">
      <div className="prl-main">
        <Button
          tone="black"
          size="lg"
          className="prl-go"
          disabled={empty || (busy && !playing)}
          onClick={() => (playing ? stopShow(song) : run(startShow))}
        >
          {playing ? 'stop.' : busy ? 'starting…' : 'perform.'}
        </Button>
        <Button tone="outline" disabled={empty || playing || busy} onClick={() => run(startPlain)}>
          play without show
        </Button>
        <p className="prl-line fs-15">{liveLine(song, online, device, performing, playing, empty)}</p>
      </div>

      <div className="prl-fields">
        <div className="prl-field">
          <LabelSelect<DevicePref>
            label="device plays"
            value={device}
            options={deviceOptions(song)}
            onChange={setDevicePref}
          />
          <p className="prl-hint">
            {online ? 'program change moves the field between sounds.' : 'applies once an OP–1 field is connected.'}
          </p>
        </div>
        <div className="prl-field">
          <LabelSelect<string>
            label="loop"
            value={loopKey(loop)}
            options={loopOptions(song, loop)}
            onChange={(v) => setSongLoop(song, parseLoop(v))}
          />
          <p className="prl-hint">
            {loop ? 'the show repeats this part until you stop it.' : 'plays once, start to end.'}
          </p>
        </div>
        <div className="prl-field">
          <span className="prl-cap">flair</span>
          <Slider
            value={flair}
            onChange={(v) => setPrefs({ flair: v })}
            color="var(--ink)"
            format={(v) => String(Math.round(v * 100))}
          />
          <p className="prl-hint">
            {performing ? 'takes effect next time you press perform.' : 'how much the performer shows off.'}
          </p>
        </div>
        <div className="prl-toggles">
          <Toggle checked={tapeTricks} onChange={(v) => setPrefs({ tapeTricks: v })} label="tape tricks" />
          <Toggle checked={previewAudio} onChange={(v) => updateSettings({ previewAudio: v })} label="preview audio" />
        </div>
      </div>
    </div>
  )
}
