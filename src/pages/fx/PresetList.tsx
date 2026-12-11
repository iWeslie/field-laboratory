// presets as te's secondary tiles ("accessories"): each one a #f5f5f5 card with its four encoder positions drawn
// as a little top view, the name and values over it and "load" under it. yours sit after the effect's own, then a
// card to save the current four. "apply to song" is a line in the info column.
import { useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import type { FxParams, Song } from '../../core/types'
import type { FxDef } from '../../fx/types'
import { defaultFxParams } from '../../fx/registry'
import { useApp } from '../../state/store'
import { toast } from '../../ui/components/Toast'
import { isDemo, targetLabel } from './bench'
import { deletePreset, nextPresetName, savePreset, useUserPresets } from './presets'
import { StoreCard } from './store'
import type { Bench } from './useBench'

const two = (v: number) => String(Math.round(Math.min(1, Math.max(0, v)) * 99)).padStart(2, '0')
const same = (a: FxParams, b: FxParams) => a.every((v, i) => Math.abs(v - b[i]) < 0.006)
/** physical cap colours (tokens.css --cap-*), blue · ochre · gray · orange */
const CAPS = ['var(--cap-blue)', 'var(--cap-ochre)', 'var(--cap-gray)', 'var(--cap-orange)']

/** four encoders from above, 2×2, each pointer at its value (our own drawing: ring, ticks, cap, pointer) */
export function KnobsGlyph({ params }: { params: FxParams }): ReactElement {
  const pos = [
    [30, 30],
    [70, 30],
    [30, 70],
    [70, 70],
  ]
  return (
    <svg viewBox="0 0 100 100" className="fxe-knobs" aria-hidden>
      {params.map((v, i) => {
        const [cx, cy] = pos[i]
        const a = ((-135 + 270 * Math.min(1, Math.max(0, v)) - 90) * Math.PI) / 180
        const ticks = [-135, 0, 135].map((d) => {
          const t = ((d - 90) * Math.PI) / 180
          return `M${cx + 14.5 * Math.cos(t)} ${cy + 14.5 * Math.sin(t)}L${cx + 16.5 * Math.cos(t)} ${cy + 16.5 * Math.sin(t)}`
        })
        return (
          <g key={i}>
            <circle cx={cx} cy={cy} r={13} className="fxe-knob-ring" />
            <path d={ticks.join('')} className="fxe-knob-tick" />
            <circle cx={cx} cy={cy} r={8.5} fill={CAPS[i]} />
            <path d={`M${cx} ${cy}L${cx + 8.5 * Math.cos(a)} ${cy + 8.5 * Math.sin(a)}`} className="fxe-knob-ptr" />
          </g>
        )
      })}
    </svg>
  )
}

function Card({
  name,
  params,
  active,
  onPick,
  onDelete,
}: {
  name: string
  params: FxParams
  active: boolean
  onPick: () => void
  onDelete?: () => void
}): ReactElement {
  return (
    <StoreCard
      current={active}
      onOpen={onPick}
      title={name}
      sub={<span className="tnum">{params.map(two).join(' · ')}</span>}
      media={<KnobsGlyph params={params} />}
      action={active ? 'loaded' : 'load'}
      aside={
        onDelete ? (
          <button type="button" className="fxe-del" onClick={onDelete} aria-label={`delete ${name}`} title="delete">
            ×
          </button>
        ) : undefined
      }
    />
  )
}

export function PresetCards({ def, bench }: { def: FxDef; bench: Bench }): ReactElement {
  const user = useUserPresets(def.id)
  const [name, setName] = useState('')
  const init = defaultFxParams(def.id)

  const save = () => {
    const n = name.trim() || nextPresetName(def.id)
    if (!savePreset(def.id, n, bench.params)) toast('could not save. browser storage is full or blocked.', 'error')
    else toast(`saved “${n.toLowerCase()}”.`, 'info')
    setName('')
  }

  return (
    <div className="tes-cards fxe-presets">
      <Card name="init" params={init} active={same(init, bench.params)} onPick={() => bench.setAll(init)} />
      {def.presets.map((p) => (
        <Card
          key={'f-' + p.name}
          name={p.name}
          params={p.params}
          active={same(p.params, bench.params)}
          onPick={() => bench.setAll(p.params)}
        />
      ))}
      {user.map((p) => (
        <Card
          key={'u-' + p.name}
          name={p.name}
          params={p.params}
          active={same(p.params, bench.params)}
          onPick={() => bench.setAll(p.params)}
          onDelete={() => deletePreset(def.id, p.name)}
        />
      ))}
      <form
        className="tes-card fxe-save"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <span className="tes-card-details">
          <span className="tes-card-title">yours</span>
          <span className="tes-card-sub">saved in this browser</span>
        </span>
        <span className="tes-card-img fxe-save-img">
          <KnobsGlyph params={bench.params} />
          <input
            className="fxe-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={nextPresetName(def.id)}
            maxLength={40}
            aria-label="preset name"
          />
        </span>
        <button type="submit" className="tes-card-act">
          save current
        </button>
      </form>
    </div>
  )
}

/** "apply to song": writes the effect + these four values into a song (a te blue link with its line) */
export function ApplyToSong({ def, bench, songId }: { def: FxDef; bench: Bench; songId: string | null }): ReactElement {
  const songs = useApp((s) => s.songs)
  const updateSong = useApp((s) => s.updateSong)
  const song: Song | null = songs.find((s) => s.id === songId) ?? null
  const ok = !!song && !isDemo(song)

  const apply = () => {
    if (!song || isDemo(song)) return
    const t = bench.target
    const params = [...bench.params] as FxParams
    if (t === 'master') updateSong(song.id, { masterFx: { id: def.id, params } })
    else
      updateSong(song.id, (s) => ({
        ...s,
        tracks: s.tracks.map((tr, i) => (i === t ? { ...tr, fx: def.id, fxParams: params } : tr)) as Song['tracks'],
      }))
    toast(`${def.name} → ${song.title.toLowerCase()} · ${targetLabel(t)}.`, 'info')
  }

  if (!ok) {
    return (
      <span className="fxe-apply">
        no song to apply to. <Link to="/compose">compose one</Link>
      </span>
    )
  }
  return (
    <span className="fxe-apply">
      <button type="button" className="tes-link" onClick={apply}>
        apply to “{song.title.toLowerCase()}”
      </button>{' '}
      <span className="fxe-apply-sub">
        · {targetLabel(bench.target)}
        {bench.target === 'master' ? ' (master fx)' : ''}
      </span>
    </span>
  )
}
