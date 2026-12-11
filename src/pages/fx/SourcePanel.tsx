// source + target as te's product selectors: what goes into the effect, which slot it sits in, a/b. then the
// play button (te's black "add to cart"), the input meter and the midi line.
import { useRef, useState, type DragEvent, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import type { StyleId } from '../../core/types'
import type { FxTarget } from '../../audio/fxapi'
import { fxInputLevel } from '../../audio/fxapi'
import { STYLES } from '../../music'
import { useApp } from '../../state/store'
import { useAnimationFrame } from '../../ui/hooks'
import { DEMO_PARTS, TARGETS, deviceConnected, targetLabel, type DemoPart, type SourceKind } from './bench'
import { LabelSelect, OptionChips } from './store'
import type { Bench } from './useBench'
import type { Source } from './useSource'
import './fx-source.css'

const KINDS: { value: SourceKind; label: string }[] = [
  { value: 'song', label: 'song' },
  { value: 'demo', label: 'demo loops' },
  { value: 'mic', label: 'mic' },
  { value: 'file', label: 'file' },
]

const fmtSec = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** the input level as a hairline under the play button */
export function Meter({ bench }: { bench: Bench }): ReactElement {
  const bar = useRef<HTMLSpanElement>(null)
  const peak = useRef(0)
  useAnimationFrame(() => {
    let v = 0
    try {
      v = fxInputLevel(bench.target)
    } catch {
      v = 0
    }
    peak.current = Math.max(v, peak.current * 0.97)
    if (bar.current) {
      bar.current.style.transform = `scaleX(${Math.min(1, Math.max(0, v)).toFixed(3)})`
      bar.current.dataset.hot = peak.current > 0.92 ? '1' : ''
    }
  })
  return (
    <span className="fxe-meter" aria-hidden>
      <span ref={bar} className="fxe-meter-bar" />
    </span>
  )
}

/** te's selectors, one per line: source, its detail, the slot, a/b */
export function SourcePanel({ source, bench }: { source: Source; bench: Bench }): ReactElement {
  const songs = useApp((s) => s.songs)
  const fileInput = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDrag(false)
    const f = e.dataTransfer.files?.[0]
    if (f) void source.pickFile(f)
  }

  return (
    <div className="fxe-selectors" aria-label="source and target">
      <div className="fxe-sel">
        <span className="fxe-sel-k">source</span>
        <OptionChips label="source" value={source.kind} options={KINDS} onChange={source.setKind} />
      </div>

      {source.kind === 'song' &&
        (songs.length ? (
          <LabelSelect
            label="song · loops the whole song"
            value={source.songId ?? ''}
            options={songs.map((s) => ({ value: s.id, label: s.title.toLowerCase() }))}
            onChange={source.setSongId}
          />
        ) : (
          <p className="fxe-note">
            no songs yet. <Link to="/compose">compose one</Link>
          </p>
        ))}
      {source.kind === 'demo' && (
        <>
          <div className="fxe-sel-row">
            <LabelSelect<StyleId>
              label="style"
              value={source.style}
              options={STYLES.map((s) => ({ value: s.id, label: s.name }))}
              onChange={source.setStyle}
            />
            <button type="button" className="tes-link fxe-take" onClick={source.newTake}>
              new take
            </button>
          </div>
          <OptionChips<DemoPart>
            label="part"
            value={source.part}
            options={DEMO_PARTS.map((p) => ({ value: p.id, label: p.label }))}
            onChange={source.setPart}
          />
        </>
      )}
      {source.kind === 'mic' && (
        <p className="fxe-note">
          your microphone enters {targetLabel(bench.target === 'master' ? 0 : bench.target)}
          {bench.target === 'master' ? ', then the master bus' : ''}. use headphones, or it feeds back.
        </p>
      )}
      {source.kind === 'file' && (
        <div
          className={'fxe-drop' + (drag ? ' is-drag' : '')}
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
        >
          <span>
            {source.file ? `${source.file.name} · ${fmtSec(source.file.seconds)} · looped` : 'drop an audio file here'}
          </span>
          <button type="button" className="tes-link" onClick={() => fileInput.current?.click()}>
            {source.file ? 'another file' : 'or pick one'}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="audio/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void source.pickFile(f)
              e.target.value = ''
            }}
          />
        </div>
      )}

      <div className="fxe-sel">
        <span className="fxe-sel-k">effect on</span>
        <OptionChips<FxTarget> label="effect on" value={bench.target} options={TARGETS} onChange={bench.setTarget} />
      </div>

      <div className="fxe-sel">
        <span className="fxe-sel-k">compare</span>
        <OptionChips<'a' | 'b'>
          label="a/b"
          value={bench.bypass ? 'b' : 'a'}
          options={[
            { value: 'a', label: 'a · fx', title: 'the effect (b toggles)' },
            { value: 'b', label: 'b · dry', title: 'the dry signal (b toggles)' },
          ]}
          onChange={(v) => bench.setBypass(v === 'b')}
        />
      </div>
    </div>
  )
}

/** the black button: play / stop the chosen source, with the input level under it */
export function PlayButton({ source, bench }: { source: Source; bench: Bench }): ReactElement {
  return (
    <div className="fxe-buy">
      <button
        type="button"
        className="btn btn-md btn-block btn-black fxe-play"
        onClick={source.toggle}
        disabled={source.busy}
        aria-pressed={source.sounding}
      >
        {source.busy ? 'starting…' : source.sounding ? 'stop' : 'play'}
      </button>
      <Meter bench={bench} />
    </div>
  )
}

/** where the encoder moves go */
export function midiLine(bench: Bench, sendCC: boolean, channel: number): string {
  const connected = deviceConnected()
  return connected
    ? sendCC
      ? `encoders → OP–1 field: cc ${bench.target === 'master' ? '70–73' : '54–57'}, channel ${channel}`
      : 'OP–1 field connected, cc sending is off'
    : 'no device: browser only'
}

export function useMidiLine(bench: Bench): string {
  const sendCC = useApp((s) => s.settings.sendCC)
  const channel = useApp((s) => s.settings.deviceChannel)
  useApp((s) => s.midi) // re-render on connect / disconnect
  return midiLine(bench, sendCC, channel)
}
