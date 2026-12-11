// /fx/:id — one effect on the bench, set as te's store product page: a #f5f5f5 band with the "photo" (the live
// screen + four encoders) on the left and the info column on the right (name, family, a stock line, the
// selectors, the black play button, the description, links). then presets and related effects as secondary
// tiles, and te's tech-spec band.
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ENCODER_LABEL, ENCODERS } from '../../core/types'
import { FX_DEFS } from '../../fx/registry'
import type { FxDef } from '../../fx/types'
import { useApp } from '../../state/store'
import { isTyping, swallowKeyup } from '../../ui/hooks'
import { DEMO_PARTS } from './bench'
import { FxGlass, taglineOf } from './FxIndex'
import { ApplyToSong, PresetCards } from './PresetList'
import { PlayButton, SourcePanel, useMidiLine } from './SourcePanel'
import { SpecBlock } from './SpecBlock'
import { Stage, useShowcase } from './Stage'
import { StockLine, StoreCard, StoreHeading } from './store'
import { useBench } from './useBench'
import { benchPrefs, useSource } from './useSource'
import './fx-editor.css'
import './fx-bench.css'

const UP = 'qwer'
const DOWN = 'asdf'

function neighbours(def: FxDef): { prev: FxDef; next: FxDef; n: number; related: FxDef[] } {
  const i = Math.max(
    0,
    FX_DEFS.findIndex((d) => d.id === def.id),
  )
  const L = FX_DEFS.length
  const related = [1, 2, 3, 4].filter((k) => k < L).map((k) => FX_DEFS[(i + k) % L])
  return { prev: FX_DEFS[(i - 1 + L) % L], next: FX_DEFS[(i + 1) % L], n: i + 1, related }
}

function firstTarget() {
  const p = benchPrefs()
  return p.kind === 'demo' ? (DEMO_PARTS.find((x) => x.id === p.part)?.track ?? 'master') : 'master'
}

export function FxEditor({ def }: { def: FxDef }): ReactElement {
  const navigate = useNavigate()
  const [startTarget] = useState(firstTarget)
  const bench = useBench(def, startTarget)
  const source = useSource(bench)
  const showcase = useShowcase(def, bench, source.sounding, () => void source.start())
  const midi = useMidiLine(bench)
  const { prev, next, related } = neighbours(def)
  const live = useRef({ bench, source, prev, next })
  live.current = { bench, source, prev, next }

  // keyboard: q w e r up · a s d f down (shift = fine) · ← → effects · b = a/b
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      const { bench: b, prev: p, next: x } = live.current
      const k = e.key.toLowerCase()
      const up = UP.indexOf(k)
      const down = DOWN.indexOf(k)
      if (k.length === 1 && (up >= 0 || down >= 0)) {
        const i = up >= 0 ? up : down
        const step = (e.shiftKey ? 1 : 3) / 99
        b.setParam(i, b.get()[i] + (up >= 0 ? step : -step))
        e.preventDefault()
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        navigate(`/fx/${(e.key === 'ArrowLeft' ? p : x).id}`)
      } else if (k === 'b' && !e.repeat) {
        b.setBypass(!b.bypass)
      }
    }
    // space plays / stops the bench's own source (before the global toggle)
    const onSpace = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== ' ') return
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      e.preventDefault()
      e.stopPropagation()
      swallowKeyup(e.target)
      if (!e.repeat) live.current.source.toggle()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keydown', onSpace, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keydown', onSpace, true)
    }
  }, [navigate])

  const bpm = bench.bpm()
  // apply to song: the song on the bench, else the library's current song
  const applySong = source.kind === 'song' ? source.songId : null
  const currentSongId = useApp((s) => s.currentSongId)

  return (
    <div className="page tes fxe">
      <section className="fxe-band">
        <Stage def={def} bench={bench} prev={prev} next={next} all={FX_DEFS} />
        <div className="fxe-info">
          <div className="fxe-actions">
            <div className="fxe-title">
              <h1>{def.name}</h1>
              <p>{def.family}</p>
            </div>
            <div className="fxe-stock" aria-live="polite">
              <StockLine on={source.sounding} tone={bench.bypass ? 'red' : 'green'}>
                {showcase.narration}
              </StockLine>
              <span className="fxe-bpm tnum">{Math.round(bpm)} bpm</span>
            </div>
            <SourcePanel source={source} bench={bench} />
            <PlayButton source={source} bench={bench} />
          </div>

          <div className="fxe-description">
            <p className="fxe-lede">{taglineOf(def)}</p>
            <ul className="fxe-details" aria-label="encoders">
              {ENCODERS.map((e, i) => (
                <li key={e}>
                  {ENCODER_LABEL[e]}: {def.params[i].label}
                </li>
              ))}
            </ul>
            <div className="fxe-links">
              <button type="button" className="tes-link" onClick={showcase.toggle} disabled={!showcase.available}>
                {showcase.available ? showcase.label : 'no showcase for this effect yet'}
              </button>
              <ApplyToSong def={def} bench={bench} songId={applySong ?? currentSongId} />
              <Link to="/fx">all effects</Link>
              <Link to="/guide">OP–1 field guide</Link>
            </div>
          </div>
        </div>
      </section>

      <section className="tes-secondary" aria-label="presets">
        <StoreHeading>presets</StoreHeading>
        <PresetCards def={def} bench={bench} />
      </section>

      <SpecBlock def={def} target={bench.target} bpm={bpm} midi={midi} />

      <section className="tes-secondary fxe-related" aria-label="related effects">
        <StoreHeading>related</StoreHeading>
        <div className="tes-cards">
          {related.map((d) => (
            <StoreCard
              key={d.id}
              to={`/fx/${d.id}`}
              title={d.name}
              sub={d.family}
              media={<FxGlass def={d} n={FX_DEFS.indexOf(d) + 1} />}
              action="open"
            />
          ))}
        </div>
      </section>
    </div>
  )
}
