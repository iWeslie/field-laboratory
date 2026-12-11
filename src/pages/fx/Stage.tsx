// the bench's "product photo": the effect's big screen (black glass, 2:1) with the four encoders under it, set in
// te's gallery well. the showcase gestures live in a hook so the info column can drive and narrate them.
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { ENCODERS } from '../../core/types'
import type { FxDef, FxGesture } from '../../fx/types'
import { Encoder } from '../../ui/components/Encoder'
import { NARROW_QUERY, useMediaQuery } from '../../ui/hooks'
import { FxScreen } from './FxScreen'
import { GesturePlayer } from './showcase'
import { targetLabel } from './bench'
import { ChevronIcon } from './store'
import type { Bench } from './useBench'

const KEYS = [
  ['q', 'a'],
  ['w', 's'],
  ['e', 'd'],
  ['r', 'f'],
] as const

export interface Showcase {
  gesture: FxGesture | null
  /** "showcase · 2/3" or "stop · swirl" */
  label: string
  available: boolean
  toggle: () => void
  /** what the bench is doing, in one line */
  narration: string
}

/** characteristic moves of an effect, played on the bench's encoders */
export function useShowcase(def: FxDef, bench: Bench, sounding: boolean, onWantSound: () => void): Showcase {
  const player = useRef<GesturePlayer | null>(null)
  if (!player.current) player.current = new GesturePlayer()
  const [gesture, setGesture] = useState<FxGesture | null>(null)
  const nextIdx = useRef(0)

  // a new effect: stop any gesture of the old one
  useEffect(() => {
    nextIdx.current = 0
    player.current?.cancel()
    return () => player.current?.cancel()
  }, [def.id])

  const toggle = () => {
    const p = player.current
    if (!p) return
    if (p.running) {
      p.cancel()
      return
    }
    const list = def.showcase
    if (!list.length) return
    const g = list[nextIdx.current % list.length]
    nextIdx.current++
    if (!sounding) onWantSound()
    setGesture(g)
    p.play(
      g,
      bench.bpm(),
      bench.get,
      (i, v) => bench.setParam(i, v),
      () => setGesture(null),
    )
  }

  const n = def.showcase.length
  const label = gesture
    ? `stop · ${gesture.name}`
    : `play a showcase move${n > 1 ? ` · ${(nextIdx.current % n) + 1}/${n}` : ''}`
  const narration = gesture
    ? gesture.narrate || gesture.name
    : bench.bypass
      ? 'bypassed. the dry signal passes.'
      : sounding
        ? `${def.name} on ${targetLabel(bench.target)}.`
        : 'silent. pick a source and press play.'

  return { gesture, label, available: n > 0, toggle, narration }
}

export interface StageProps {
  def: FxDef
  bench: Bench
  prev: FxDef
  next: FxDef
  /** every effect, for the dot pager */
  all: FxDef[]
}

/** te's gallery: chevrons left and right (previous / next effect), the screen and encoders, a dot pager */
export function Stage({ def, bench, prev, next, all }: StageProps): ReactElement {
  const narrow = useMediaQuery(NARROW_QUERY)
  return (
    <section className="fxe-gallery" aria-label={`${def.name} bench`}>
      <div className="fxe-device">
        <div className="fxe-glass">
          <FxScreen def={def} feed={bench.feed} fps={60} label={`${def.name} screen`} />
        </div>
        <div className="fxe-encs">
          {ENCODERS.map((color, i) => {
            const pd = def.params[i]
            return (
              <div key={color} className="fxe-enc">
                <Encoder
                  color={color}
                  value={bench.params[i]}
                  onChange={(v) => bench.setParam(i, v)}
                  label={pd.label}
                  display={pd.format(bench.params[i], bench.bpm())}
                  size={narrow ? 56 : 76}
                />
                <span className="fxe-keys" aria-hidden>
                  {KEYS[i][0]} {KEYS[i][1]}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      <Link
        to={`/fx/${prev.id}`}
        className="fxe-arrow fxe-arrow-prev"
        aria-label={`previous: ${prev.name}`}
        title={`${prev.name} (←)`}
      >
        <ChevronIcon dir="left" />
      </Link>
      <Link
        to={`/fx/${next.id}`}
        className="fxe-arrow fxe-arrow-next"
        aria-label={`next: ${next.name}`}
        title={`${next.name} (→)`}
      >
        <ChevronIcon dir="right" />
      </Link>
      <nav className="fxe-dots" aria-label="effects">
        {all.map((d) => (
          <Link
            key={d.id}
            to={`/fx/${d.id}`}
            className={'fxe-dot' + (d.id === def.id ? ' is-on' : '')}
            aria-label={d.name}
            aria-current={d.id === def.id ? 'page' : undefined}
          />
        ))}
      </nav>
    </section>
  )
}
