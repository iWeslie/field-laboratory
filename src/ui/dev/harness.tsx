// ui-kit bench: the global chrome and every kit primitive laid out like te's store index + product page,
// so the primitives can be compared with te.com side by side without depending on any page.
// query: path=/library (route for the header), bg=#ffffff (page theme), view=store|product|controls
import { StrictMode, useEffect, useState, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { Header } from '../components/Header'
import { Footer } from '../components/Footer'
import { Toaster, toast } from '../components/Toast'
import {
  Badge,
  Button,
  Field,
  FilterBar,
  Input,
  Segmented,
  Select,
  Slider,
  SpecTable,
  Status,
  Tile,
  Toggle,
} from '../components/kit'
import { usePageTheme } from '../hooks'
import '../tokens.css'

const q = new URLSearchParams(location.search)
const path = q.get('path') ?? '/library'
const bg = q.get('bg') ?? '#ffffff'
const view = q.get('view') ?? 'store'

const well = (label: string): ReactElement => (
  <svg viewBox="0 0 100 60" style={{ width: '40%', height: 'auto' }} aria-hidden>
    <rect x="10" y="18" width="80" height="26" rx="2" fill="none" stroke="#0f0e12" strokeWidth="0.4" />
    <text x="50" y="34" textAnchor="middle" fontSize="5" fill="#0f0e12">
      {label}
    </text>
  </svg>
)

function Store(): ReactElement {
  const [cat, setCat] = useState('all')
  return (
    <div className="page">
      <FilterBar
        items={[
          { id: 'all', label: 'all songs' },
          { id: 'fav', label: 'favorites' },
          { id: 'lofi', label: 'lo-fi tape' },
          { id: 'house', label: 'deep house' },
          { id: 'ambient', label: 'ambient' },
          { id: 'breaks', label: 'breaks' },
        ]}
        value={cat}
        onChange={setCat}
        count="12 songs"
      />
      <div className="grid-12">
        {['copper drift', 'night bus', 'tape hiss'].map((n, i) => (
          <Tile
            key={n}
            style={{ gridColumn: 'span 6' }}
            media={well(n)}
            name={n}
            meta={i === 1 ? 'sold out' : '96 bpm'}
            actionLabel="add"
          />
        ))}
        {['a', 'b', 'c', 'd'].map((n) => (
          <Tile
            key={n}
            style={{ gridColumn: 'span 3' }}
            media={well(n)}
            name={'sketch ' + n}
            meta="120 bpm"
            actionLabel="add"
            badge={n === 'a' ? <Badge>new</Badge> : undefined}
          />
        ))}
      </div>
    </div>
  )
}

function Controls(): ReactElement {
  const [on, setOn] = useState(true)
  const [off, setOff] = useState(false)
  const [sel, setSel] = useState('lo-fi tape')
  const [seg, setSeg] = useState('a')
  const [v, setV] = useState(0.4)
  return (
    <div className="page grid-12" style={{ alignItems: 'start', rowGap: 'var(--space-lg)' }}>
      <div style={{ gridColumn: 'span 4' }} className="stack-md">
        <Button>add to cart</Button>
        <Button tone="blue">generate</Button>
        <Button tone="grey">grey</Button>
        <Button disabled>sold out</Button>
        <Button tone="outline" size="sm">
          outline sm
        </Button>
        <Button size="lg">large</Button>
        <Button tone="link" block={false}>
          back to store
        </Button>
      </div>
      <div style={{ gridColumn: 'span 4' }} className="stack-md">
        <Field label="style">
          <Select
            value={sel}
            options={['lo-fi tape', 'deep house', 'ambient'].map((x) => ({ value: x, label: x }))}
            onChange={setSel}
          />
        </Field>
        <Field label="name">
          <Input placeholder="song name" />
        </Field>
        <div>
          <Toggle checked={on} onChange={setOn} label="send clock" />
        </div>
        <div>
          <Toggle checked={off} onChange={setOff} label="preview audio" />
        </div>
        <Segmented
          value={seg}
          options={[
            { value: 'a', label: 'bars' },
            { value: 'b', label: 'beats' },
          ]}
          onChange={setSeg}
        />
        <Slider value={v} onChange={setV} format={(x) => Math.round(x * 100) + '%'} />
        <div className="row">
          <Badge>reduced price</Badge>
          <Badge tone="white">white</Badge>
          <Badge tone="yellow">new</Badge>
          <Badge tone="outline">outline</Badge>
        </div>
        <Status on>connected</Status>
      </div>
      <div style={{ gridColumn: 'span 4' }}>
        <SpecTable
          rows={[
            { label: 'tempo', value: '96 bpm' },
            { label: 'key', value: 'a minor' },
            { label: 'length', value: '3:12' },
            { label: 'tracks', value: '4' },
          ]}
        />
        <button type="button" className="fs-15" onClick={() => toast('added to library', 'success')}>
          toast
        </button>
      </div>
    </div>
  )
}

function Bench(): ReactElement {
  usePageTheme({ bg })
  useEffect(() => {
    if (q.get('toast')) toast(q.get('toast') ?? 'added', 'success')
  }, [])
  return (
    <>
      <Header />
      <main className="main">{view === 'controls' ? <Controls /> : <Store />}</main>
      <Footer />
      <Toaster />
    </>
  )
}

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <MemoryRouter initialEntries={[path]}>
      <Bench />
    </MemoryRouter>
  </StrictMode>,
)
