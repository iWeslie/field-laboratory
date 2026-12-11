// what the performer is doing, in numbers: the tape overview (click to seek), the four encoders as they move,
// the output scope and per-track meters.
import { useRef, useState, type ReactElement } from 'react'
import { audio } from '../../audio/engine'
import {
  ENCODERS,
  ENCODER_LABEL,
  type EncoderColor,
  type EncoderValues,
  type ScreenView,
  type Song,
} from '../../core/types'
import { encoderValueAt, trackSynthetic, useDevice } from '../../device/state'
import { Arrangement } from '../../ui/components/Arrangement'
import { Encoder } from '../../ui/components/Encoder'
import { Scope } from '../../ui/components/Scope'
import { useAnimationFrame } from '../../ui/hooks'
import { seekSong } from './show'
import './automation.css'

const TRACK_COLORS = ['var(--op-blue)', 'var(--op-green)', 'var(--op-white)', 'var(--op-orange)']
const PAGE_NAME: Partial<Record<ScreenView, string>> = {
  synth: 'engine',
  drum: 'engine',
  envelope: 'envelope',
  fx: 'fx',
  lfo: 'lfo',
  master: 'master',
  mixer: 'mixer',
  tempo: 'tempo',
  tape: 'tape',
}

/** the device's encoders, following each sweep frame by frame */
function LiveEncoders(): ReactElement {
  const target = useDevice((s) => s.encoders)
  const track = useDevice((s) => s.track)
  const view = useDevice((s) => s.view)
  const [vals, setVals] = useState<EncoderValues>(() => ({ ...target }))
  const shown = useRef(vals)

  // only re-render when a knob actually moved
  useAnimationFrame(() => {
    const prev = shown.current
    let moved = false
    const next = { ...prev }
    for (const c of ENCODERS) {
      const v = encoderValueAt(c)
      if (Math.abs(v - prev[c]) > 0.002) {
        next[c] = v
        moved = true
      }
    }
    if (!moved) return
    shown.current = next
    setVals(next)
  })

  return (
    <div className="aut-enc">
      <div className="aut-cap fs-15">
        <span>encoders</span>
        <span className="aut-sub">
          T{track + 1} · {PAGE_NAME[view] ?? 'engine'}
        </span>
      </div>
      <div className="aut-knobs">
        {ENCODERS.map((c: EncoderColor) => (
          <Encoder
            key={c}
            color={c}
            value={vals[c]}
            size={58}
            label={ENCODER_LABEL[c]}
            display={<span className="tnum">{Math.round(vals[c] * 100)}</span>}
          />
        ))}
      </div>
    </div>
  )
}

/** four thin bars: the preview's rms (or the note envelope when the preview is silent), fader as a tick */
function Meters(): ReactElement {
  const bars = useRef<(HTMLSpanElement | null)[]>([])
  const peaks = useRef([0, 0, 0, 0])
  const faders = useDevice((s) => s.levels)
  const muted = useDevice((s) => s.muted)

  useAnimationFrame(() => {
    let levels: number[] = [0, 0, 0, 0]
    try {
      levels = audio.getLevels()
    } catch {
      /* engine not ready */
    }
    for (let i = 0; i < 4; i++) {
      const raw = Math.max(Number.isFinite(levels[i]) ? levels[i] : 0, trackSynthetic(i as 0 | 1 | 2 | 3) * 0.8)
      const v = Math.min(1, Math.sqrt(Math.max(0, raw)) * 1.15)
      peaks.current[i] = Math.max(v, peaks.current[i] * 0.9)
      const el = bars.current[i]
      if (el) el.style.transform = `scaleX(${peaks.current[i].toFixed(3)})`
    }
  })

  return (
    <div className="aut-meters">
      <div className="aut-cap fs-15">
        <span>levels</span>
        <span className="aut-sub">T1–T4</span>
      </div>
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className={'aut-meter' + (muted[i] ? ' is-muted' : '')}
          style={{ ['--aut-c' as string]: TRACK_COLORS[i] }}
        >
          <span className="aut-meter-n fs-15">T{i + 1}</span>
          <span className="aut-meter-rail">
            <span
              ref={(el) => {
                bars.current[i] = el
              }}
              className="aut-meter-bar"
            />
            <span
              className="aut-meter-fader"
              style={{ left: `${Math.round(Math.min(1, Math.max(0, faders[i] ?? 0)) * 100)}%` }}
            />
          </span>
          <span className="aut-meter-m fs-10">{muted[i] ? 'mute' : ''}</span>
        </div>
      ))}
    </div>
  )
}

export function AutomationPanel({ song }: { song: Song }): ReactElement {
  return (
    <div className="aut">
      <Arrangement song={song} dark onSeek={(step) => seekSong(song, step)} />
      <div className="aut-row">
        <LiveEncoders />
        <div className="aut-scope">
          <div className="aut-cap fs-15">
            <span>output</span>
            <span className="aut-sub">preview</span>
          </div>
          <Scope mode="wave" color="#f1f2f2" height={86} />
        </div>
        <Meters />
      </div>
    </div>
  )
}
