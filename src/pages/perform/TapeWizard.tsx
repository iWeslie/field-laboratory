// tape session: a te-guide style numbered walk-through reflecting useTapeSession. T1..T4 one pass each,
// then the field plays its own tape while the app mixes it live.
import { useState, type ReactElement } from 'react'
import type { Song } from '../../core/types'
import { stopAll } from '../../perform/live'
import {
  endSession,
  nextTrack,
  playTape,
  recordPass,
  redoTrack,
  startSession,
  useTapeSession,
  type TapeSessionState,
} from '../../perform/session'
import { useApp } from '../../state/store'
import { Button, Select } from '../../ui/components/kit'
import { usePlayheadSelector } from '../../ui/hooks'
import { hasNotes, useDeviceOnline, usePerformPrefs } from './show'
import { DeviceNotice, SessionIntro } from './TapeNotice'
import './session.css'

type TrackState = 'skipped' | 'waiting' | 'arm' | 'recording' | 'recorded' | 'stopped'
type Idx = 0 | 1 | 2 | 3

const STATE_LABEL: Record<TrackState, string> = {
  skipped: 'empty · skipped',
  waiting: 'waiting',
  arm: 'arm it',
  recording: 'recording',
  recorded: 'recorded ✓',
  stopped: 'stopped early',
}

const COUNT_IN = [
  { value: 0, label: 'no count-in' },
  { value: 1, label: '1 bar count-in' },
  { value: 2, label: '2 bars count-in' },
]

function trackState(st: TapeSessionState, song: Song, t: Idx): TrackState {
  if (!hasNotes(song, t)) return 'skipped'
  if (st.step === 'recording' && st.track === t) return 'recording'
  if (st.recorded[t]) return 'recorded'
  if (st.track === t && st.step === 'arm') return 'arm'
  if (st.track === t && st.step === 'review') return 'stopped'
  return 'waiting'
}

/** a pass in progress: count-in, then the bar it is on */
function PassProgress({ song }: { song: Song }): ReactElement {
  const playing = useApp((s) => s.transport.playing && s.transport.songId === song.id)
  const bar = usePlayheadSelector((step) => Math.floor(step / 16) + 1)
  return (
    <p className="prs-pass fs-15 tnum">
      <i className="prs-rec" aria-hidden />
      {playing ? `bar ${Math.min(bar, song.bars)} / ${song.bars}` : 'count-in…'}
    </p>
  )
}

export function TapeWizard({ song }: { song: Song }): ReactElement {
  const st = useTapeSession()
  const online = useDeviceOnline()
  const flair = usePerformPrefs((s) => s.flair)
  const playing = useApp((s) => s.transport.playing && s.transport.songId === song.id)
  // an armed tape recording only starts on midi start
  const sendClock = useApp((s) => s.settings.sendClock)
  const [busy, setBusy] = useState(false)

  const mine = st.songId === song.id && st.step !== 'idle'
  const otherSong = useApp((s) =>
    st.songId && st.songId !== song.id ? (s.songs.find((x) => x.id === st.songId)?.title ?? 'another song') : null,
  )
  const otherTitle = st.step !== 'idle' ? otherSong : null

  const run = (fn: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    void fn().finally(() => setBusy(false))
  }

  if (!mine) {
    const ownError = st.songId === song.id ? st.error : null
    return (
      <div className="prs">
        {!online && <DeviceNotice />}
        {otherTitle && (
          <p className="prs-other fs-15">a session for “{otherTitle.toLowerCase()}” is open. starting here ends it.</p>
        )}
        <SessionIntro />
        {ownError && <p className="prs-err fs-15">{ownError}</p>}
        <div className="prs-start">
          <Button tone="orange" size="lg" disabled={!online} onClick={() => startSession(song)}>
            start session.
          </Button>
        </div>
      </div>
    )
  }

  const tracks: Idx[] = [0, 1, 2, 3]
  const allDone = st.recorded.every(Boolean)
  const tapeStep = st.step === 'playback' || st.step === 'done'
  const recording = st.step === 'recording'
  const redoHint = st.hint && !st.hint.startsWith('on the field') ? st.hint : null

  return (
    <div className="prs">
      {!online && <DeviceNotice />}
      <ol className="prs-steps">
        {tracks.map((t) => {
          const state = trackState(st, song, t)
          const current = st.track === t && !tapeStep && state !== 'skipped'
          const kind = song.tracks[t]?.kind ?? 'track'
          return (
            <li key={t} className={'prs-step is-' + state + (current ? ' is-current' : '')}>
              <span className="prs-n tnum">{t + 1}</span>
              <div className="prs-body">
                <div className="prs-title">
                  <h3 className="fs-20 light">
                    T{t + 1} · {kind}
                  </h3>
                  <span className="prs-state fs-15">{STATE_LABEL[state]}</span>
                </div>
                {current && st.step === 'arm' && (
                  <div className="prs-do">
                    {redoHint && <p className="fs-15 prs-note">{redoHint}</p>}
                    <p className="fs-15">
                      on your OP–1 field: press tape, select T{t + 1}, shift + record to arm. then press record pass.
                    </p>
                    {!sendClock && (
                      <p className="fs-15 prs-note">
                        send clock is off. turn it on on the device page: the armed tape starts on midi start.
                      </p>
                    )}
                    <div className="prs-btns">
                      <Button
                        tone="orange"
                        block={false}
                        disabled={!online || busy || !sendClock}
                        onClick={() => run(recordPass)}
                      >
                        {busy ? 'starting…' : 'record pass.'}
                      </Button>
                    </div>
                  </div>
                )}
                {current && recording && (
                  <div className="prs-do">
                    <p className="fs-15">{st.hint ?? `recording T${t + 1}. hands off the tape until it stops.`}</p>
                    <PassProgress song={song} />
                    <div className="prs-btns">
                      <Button tone="outline" block={false} onClick={stopAll}>
                        stop.
                      </Button>
                    </div>
                  </div>
                )}
                {current && st.step === 'review' && (
                  <div className="prs-do">
                    {st.hint && <p className="fs-15">{st.hint}</p>}
                    <div className="prs-btns">
                      <Button tone={st.recorded[t] ? 'orange' : 'outline'} block={false} onClick={nextTrack}>
                        {allDone ? 'on to playback.' : 'next track.'}
                      </Button>
                      <Button tone={st.recorded[t] ? 'outline' : 'orange'} block={false} onClick={redoTrack}>
                        redo.
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </li>
          )
        })}

        <li className={'prs-step' + (tapeStep ? ' is-current' : allDone ? ' is-arm' : ' is-waiting')}>
          <span className="prs-n tnum">5</span>
          <div className="prs-body">
            <div className="prs-title">
              <h3 className="fs-20 light">play the tape</h3>
              <span className="prs-state fs-15">
                {st.step === 'done'
                  ? 'played ✓'
                  : tapeStep && playing
                    ? 'playing'
                    : allDone
                      ? 'ready'
                      : 'after four passes'}
              </span>
            </div>
            {tapeStep && (
              <div className="prs-do">
                <p className="fs-15">
                  {st.hint ??
                    'the field plays its own four tracks from the top. the app performs a live mix on it: volume rides, mutes, pans, master fx and eq sweeps, tape stops.'}
                </p>
                <div className="prs-btns">
                  {playing ? (
                    <Button tone="outline" block={false} onClick={stopAll}>
                      stop.
                    </Button>
                  ) : (
                    <Button tone="orange" block={false} disabled={busy} onClick={() => run(() => playTape({ flair }))}>
                      {busy ? 'starting…' : st.step === 'done' ? 'play it again.' : 'play the tape.'}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </li>
      </ol>

      {st.error && <p className="prs-err fs-15">{st.error}</p>}

      <div className="prs-foot">
        <span className="prs-countin">
          <Select<number>
            value={st.countInBars}
            options={COUNT_IN}
            disabled={recording}
            onChange={(v) => useTapeSession.setState({ countInBars: v })}
          />
        </span>
        <Button tone="link" block={false} className="prs-end" onClick={endSession}>
          end session.
        </Button>
      </div>
    </div>
  )
}
