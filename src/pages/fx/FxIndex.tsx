// /fx — the ten effects as te's store: the category row, then a grid of #f5f5f5 wells, each holding that effect's
// own screen, idling like a product shot. below it, te's tech-spec band explains the bench.
import { useMemo, type ReactElement } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { FX_DEFS } from '../../fx/registry'
import type { FxDef } from '../../fx/types'
import { FxScreen } from './FxScreen'
import { SpecCell, SpecList, SpecRows, StoreNav, StoreTile } from './store'
import './fx-index.css'

export type Family = FxDef['family']
type FamilyFilter = 'all' | Family

export const FAMILIES: { id: FamilyFilter; label: string }[] = [
  { id: 'all', label: 'all effects' },
  { id: 'delay', label: 'delay' },
  { id: 'reverb', label: 'reverb' },
  { id: 'modulation', label: 'modulation' },
  { id: 'filter', label: 'filter' },
  { id: 'dynamics', label: 'dynamics' },
  { id: 'lo-fi', label: 'lo-fi' },
]

const isFamily = (v: string | null): v is FamilyFilter => !!v && FAMILIES.some((f) => f.id === v)
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** a tagline even while an effect is still a stub */
export function taglineOf(def: FxDef): string {
  return def.tagline?.trim() || `${def.params.map((p) => p.label).join(' · ')}`
}

/** the black glass, sized like a product photo in its well */
export function FxGlass({ def, n, fps = 30 }: { def: FxDef; n: number; fps?: number }): ReactElement {
  return (
    <span className="fxi-glass">
      <FxScreen def={def} fps={fps} phase={n * 1.37} t0={4} label={`${def.name} screen, idle`} />
    </span>
  )
}

export function FxIndex(): ReactElement {
  const navigate = useNavigate()
  const [search, setSearch] = useSearchParams()
  const raw = search.get('family')
  const family: FamilyFilter = isFamily(raw) ? raw : 'all'
  const shown = useMemo(() => (family === 'all' ? FX_DEFS : FX_DEFS.filter((d) => d.family === family)), [family])

  const pick = (id: FamilyFilter) => {
    const next = new URLSearchParams(search)
    if (id === 'all') next.delete('family')
    else next.set('family', id)
    setSearch(next, { replace: true })
  }

  return (
    <div className="page tes fxi">
      <h1 className="sr-only">effects</h1>
      <StoreNav
        kicker="effects"
        items={FAMILIES}
        value={family}
        onChange={pick}
        count={<span className="tnum">{plural(shown.length, 'effect')}</span>}
      />

      {shown.length === 0 ? (
        <p className="fxi-none">no {family} effects here. yet.</p>
      ) : (
        <div className="tes-grid">
          {shown.map((def, i) => {
            const n = FX_DEFS.indexOf(def) + 1
            return (
              <StoreTile
                key={def.id}
                span={i < 2 ? 6 : 3}
                className="fxi-tile"
                to={`/fx/${def.id}`}
                media={<FxGlass def={def} n={n} />}
                name={def.name}
                meta={taglineOf(def)}
                addLabel={`open ${def.name}`}
                onAdd={() => navigate(`/fx/${def.id}`)}
              />
            )
          })}
        </div>
      )}

      <SpecRows className="fxi-specs">
        <SpecCell title={<>effects bench</>} />
        <SpecCell>
          <SpecList
            lead="what it is"
            items={[
              'the ten effects of the OP–1 field',
              'real-time dsp in the browser',
              'each with its own screen',
              'four encoders: blue, ochre, gray, orange',
              'presets, and your own',
            ]}
          />
        </SpecCell>
        <SpecCell>
          <SpecList
            lead="what goes in"
            items={[
              'the current song',
              'demo loops in ten styles',
              'your microphone',
              'an audio file',
              'on T1–T4 or the master bus',
            ]}
          />
        </SpecCell>
        <SpecCell>
          <p>with an OP–1 field connected the encoders go out as cc 54–57, or 70–73 for master fx.</p>
          <p>
            how the field does it: <Link to="/guide">read the guide</Link>
          </p>
        </SpecCell>
      </SpecRows>
    </div>
  )
}
