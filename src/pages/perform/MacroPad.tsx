// ten one-shot macro pads. click fires; keys 1–0 are wired globally in boot.ts, the pads only light up for them.
import { useCallback, useEffect, useState, type CSSProperties, type ReactElement } from 'react'
import type { Song } from '../../core/types'
import { triggerMacro } from '../../perform/live'
import { MACROS, macroOnTape, type MacroDef } from '../../perform/macros'
import { useTapeSession } from '../../perform/session'
import { useApp } from '../../state/store'
import { Kbd } from '../../ui/components/kit'
import { useDeviceOnline } from './show'
import './macros.css'

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || typeof el.tagName !== 'string') return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

interface PadProps {
  m: MacroDef
  hit: number
  enabled: boolean
  /** tooltip while the pad is off */
  offTitle: string
  /** one 16th in ms, for the run-length bar */
  stepMs: number
  onFire: (id: string) => void
}

function Pad({ m, hit, enabled, offTitle, stepMs, onFire }: PadProps): ReactElement {
  const style = {
    '--mcp-c': m.color,
    '--mcp-run': `${Math.round(Math.max(1, m.lengthSteps) * stepMs)}ms`,
  } as CSSProperties
  return (
    <button
      type="button"
      className={'mcp-pad' + (enabled ? '' : ' is-off')}
      style={style}
      disabled={!enabled}
      onClick={() => onFire(m.id)}
      title={enabled ? m.description : offTitle}
      aria-keyshortcuts={m.key}
    >
      {hit > 0 && <span key={hit} className="mcp-hit" aria-hidden />}
      <span className="mcp-top">
        <i className="mcp-dot" aria-hidden />
        <Kbd>{m.key}</Kbd>
      </span>
      <span className="mcp-name fs-20 thin">{m.name}</span>
      <span className="mcp-desc fs-10">{m.description}</span>
      {hit > 0 && <span key={'run' + hit} className="mcp-run" aria-hidden />}
    </button>
  )
}

export function MacroPad({ song }: { song: Song }): ReactElement {
  const playing = useApp((s) => s.transport.playing && s.transport.songId === song.id)
  const recording = useTapeSession((s) => s.step === 'recording')
  const enabled = playing && !recording
  // the field plays its own tape: no notes reach it, only mix / tape-transport moves (see TAPE_MACROS)
  const online = useDeviceOnline()
  const tapeLive = useApp((s) => s.routing.mode === 'tape') && online
  const padOn = useCallback((id: string) => enabled && (!tapeLive || macroOnTape(id)), [enabled, tapeLive])
  const [hits, setHits] = useState<Record<string, number>>({})
  const stepMs = (60 / Math.max(1, song.bpm) / 4) * 1000

  const flash = useCallback((id: string) => {
    setHits((h) => ({ ...h, [id]: (h[id] ?? 0) + 1 }))
  }, [])

  const fire = useCallback(
    (id: string) => {
      flash(id)
      triggerMacro(id)
    },
    [flash],
  )

  // the global shortcut fires the macro (boot.ts); mirror it on the pad
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      const m = MACROS.find((x) => x.key === e.key)
      if (m && padOn(m.id)) flash(m.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled, flash, padOn])

  return (
    <div className={'mcp' + (enabled ? ' is-live' : '')}>
      <div className="mcp-grid">
        {MACROS.map((m) => (
          <Pad
            key={m.id}
            m={m}
            hit={hits[m.id] ?? 0}
            enabled={padOn(m.id)}
            offTitle={enabled ? 'the field plays its tape. no midi for this one.' : 'start the show first.'}
            stepMs={stepMs}
            onFire={fire}
          />
        ))}
      </div>
      <p className="mcp-note fs-15">
        {recording
          ? 'macros rest while a pass records: they would land on the tape.'
          : !enabled
            ? 'macros work while the song plays.'
            : tapeLive
              ? 'the field plays its tape: only the mix moves work. click a pad or press its key.'
              : 'click a pad or press its key.'}
      </p>
    </div>
  )
}
