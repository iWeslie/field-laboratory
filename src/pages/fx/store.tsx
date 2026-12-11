// te.com's store vocabulary, redrawn for the app pages (/fx, /fx/:id, /compose): the category row, the product
// tile, the secondary tile ("accessories"), the centred section title, option chips, a labelled select and the
// tech-spec rows. values follow te's store css: 980-unit fluid scale, fs-15 captions, #f5f5f5 wells, square corners.
import type { ReactElement, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import './store.css'

// ---------------------------------------------------------------- icons (our own line drawings)
/** the thin "+" of te's store tiles: two 1-unit bars on a 20 grid */
export function PlusIcon(): ReactElement {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className="tes-plus">
      <path d="M9.5 0h1v9.5H20v1h-9.5V20h-1v-9.5H0v-1h9.5z" fill="currentColor" />
    </svg>
  )
}

/** a 24-grid chevron (select arrow, mobile nav, link rows) */
export function ChevronIcon({ dir = 'down' }: { dir?: 'down' | 'up' | 'left' | 'right' }): ReactElement {
  const d = { down: 'M18 9l-6 6-6-6', up: 'M6 15l6-6 6 6', left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6' }[dir]
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="tes-chev">
      <path d={d} fill="none" stroke="currentColor" />
    </svg>
  )
}

// ---------------------------------------------------------------- category row
export interface NavItem<T extends string> {
  id: T
  label: string
}

/** the store's category row: lowercase links, grey until active, the count on the right. on a phone it folds into
 *  te's centred dropdown (small kicker + the current category big). */
export function StoreNav<T extends string>({
  items,
  value,
  onChange,
  count,
  kicker,
}: {
  items: NavItem<T>[]
  value: T
  onChange: (id: T) => void
  count?: ReactNode
  /** the small word over the mobile dropdown, e.g. "effects" */
  kicker: string
}): ReactElement {
  const current = items.find((i) => i.id === value) ?? items[0]
  const list = (close?: (el: HTMLElement) => void) => (
    <ul className="tes-nav-items">
      {items.map((it) => (
        <li key={it.id}>
          <button
            type="button"
            className={'tes-nav-item' + (it.id === value ? ' is-active' : '')}
            aria-pressed={it.id === value}
            onClick={(e) => {
              onChange(it.id)
              close?.(e.currentTarget)
            }}
          >
            {it.label}
          </button>
        </li>
      ))}
    </ul>
  )
  return (
    <div className="tes-nav">
      <nav className="tes-nav-desk" aria-label={kicker}>
        {list()}
      </nav>
      <details className="tes-nav-mob">
        <summary>
          <span className="tes-nav-kicker">
            {kicker} <ChevronIcon />
          </span>
          <span className="tes-nav-current">{current?.label}</span>
        </summary>
        {list((el) => el.closest('details')?.removeAttribute('open'))}
      </details>
      {count != null && <div className="tes-nav-count">{count}</div>}
    </div>
  )
}

// ---------------------------------------------------------------- product tile
export interface StoreTileProps {
  /** a link (the whole well + name) … */
  to?: string
  /** … or a button */
  onOpen?: () => void
  media: ReactNode
  name: ReactNode
  /** the price line */
  meta?: ReactNode
  /** pills in the well's top-right corner */
  badges?: { label: string; tone?: 'black' | 'white' }[]
  /** the "+" in the corner */
  addLabel: string
  onAdd?: () => void
  /** 6 columns (two per row) or 3 (four per row) */
  span?: 6 | 3
  className?: string
  current?: boolean
}

export function StoreTile({
  to,
  onOpen,
  media,
  name,
  meta,
  badges,
  addLabel,
  onAdd,
  span = 3,
  className,
  current,
}: StoreTileProps): ReactElement {
  const well = (
    <>
      {media}
      {badges && badges.length > 0 && (
        <span className="tes-badges">
          {badges.map((b) => (
            <span key={b.label} className={'tes-badge tes-badge-' + (b.tone ?? 'white')}>
              {b.label}
            </span>
          ))}
        </span>
      )}
    </>
  )
  const details = (
    <>
      <h2 className="tes-name">{name}</h2>
      {meta != null && <div className="tes-price">{meta}</div>}
    </>
  )
  const cls = ['tes-tile', span === 6 ? 'is-wide' : 'is-narrow', current ? 'is-current' : '', className ?? ''].join(' ')
  return (
    <div className={cls}>
      {to ? (
        <>
          <Link to={to} className="tes-img" tabIndex={-1} aria-hidden>
            {well}
          </Link>
          <Link to={to} className="tes-details">
            {details}
          </Link>
        </>
      ) : (
        <>
          <button type="button" className="tes-img" tabIndex={-1} aria-hidden onClick={onOpen}>
            {well}
          </button>
          <button type="button" className="tes-details" onClick={onOpen} aria-pressed={current}>
            {details}
          </button>
        </>
      )}
      <button type="button" className="tes-add" aria-label={addLabel} title={addLabel} onClick={onAdd}>
        <PlusIcon />
      </button>
    </div>
  )
}

// ---------------------------------------------------------------- secondary tile ("accessories", "related")
export function StoreCard({
  to,
  onOpen,
  title,
  sub,
  media,
  action,
  onAction,
  aside,
  current,
}: {
  to?: string
  onOpen?: () => void
  title: ReactNode
  sub?: ReactNode
  media: ReactNode
  /** the text button at the foot, like "add to cart" */
  action: ReactNode
  onAction?: () => void
  /** a small control pinned to the top-right corner (e.g. delete) */
  aside?: ReactNode
  current?: boolean
}): ReactElement {
  const head = (
    <span className="tes-card-details">
      <span className="tes-card-title">{title}</span>
      {sub != null && <span className="tes-card-sub">{sub}</span>}
    </span>
  )
  return (
    <div className={'tes-card' + (current ? ' is-current' : '')}>
      {to ? (
        <Link to={to} className="tes-card-hit">
          {head}
          <span className="tes-card-img">{media}</span>
        </Link>
      ) : (
        <button type="button" className="tes-card-hit" onClick={onOpen} aria-pressed={current}>
          {head}
          <span className="tes-card-img">{media}</span>
        </button>
      )}
      {to ? (
        <Link to={to} className="tes-card-act">
          {action}
        </Link>
      ) : (
        <button type="button" className="tes-card-act" onClick={onAction ?? onOpen}>
          {action}
        </button>
      )}
      {aside && <span className="tes-card-aside">{aside}</span>}
    </div>
  )
}

/** the centred title over a run of secondary tiles ("accessories", "related") */
export function StoreHeading({
  children,
  id,
  sub,
}: {
  children: ReactNode
  id?: string
  sub?: ReactNode
}): ReactElement {
  return (
    <div className="tes-heading" id={id}>
      <h2>{children}</h2>
      {sub != null && <p className="tes-heading-sub">{sub}</p>}
    </div>
  )
}

// ---------------------------------------------------------------- option chips (te's size / variant selector)
/** equal-width chips with a 1px black border; hover and the checked one invert. */
export function OptionChips<T extends string | number>({
  value,
  options,
  onChange,
  label,
  disabled,
  className,
}: {
  value: T
  options: { value: T; label: ReactNode; title?: string }[]
  onChange: (v: T) => void
  /** accessible name of the group */
  label: string
  disabled?: boolean
  className?: string
}): ReactElement {
  return (
    <div className={'tes-opts ' + (className ?? '')} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={'tes-opt' + (o.value === value ? ' is-on' : '')}
          disabled={disabled}
          title={o.title}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- labelled select (te's floating label field)
/** te's form select: white box, 1px #e5e5e5 border, the label shrunk to 9px inside the top of the box, the value
 *  lowercase under it, a grey chevron on the right. */
export function LabelSelect<T extends string | number>({
  label,
  value,
  options,
  onChange,
  disabled,
  className,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  disabled?: boolean
  className?: string
}): ReactElement {
  const idx = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  )
  return (
    <label className={'tes-field ' + (className ?? '')}>
      <select
        className="tes-select"
        value={String(idx)}
        disabled={disabled}
        onChange={(e) => {
          const o = options[Number(e.target.value)]
          if (o) onChange(o.value)
        }}
      >
        {options.map((o, i) => (
          <option key={String(o.value)} value={String(i)}>
            {o.label}
          </option>
        ))}
      </select>
      <span className="tes-field-label">{label}</span>
      <ChevronIcon />
    </label>
  )
}

// ---------------------------------------------------------------- stock line
/** "ready to ship" with its 8px status dot */
export function StockLine({
  on,
  tone = 'green',
  children,
}: {
  on: boolean
  tone?: 'green' | 'orange' | 'red'
  children: ReactNode
}): ReactElement {
  return (
    <p className={'tes-stock' + (on ? ' is-on tes-stock-' + tone : '')}>
      <i aria-hidden />
      <span>{children}</span>
    </p>
  )
}

// ---------------------------------------------------------------- tech specs (te product page)
/** te's tech-spec band: four 3-column cells, the first a big title, the rest 13/15 lists. */
export function SpecRows({ children, className }: { children: ReactNode; className?: string }): ReactElement {
  return <section className={'tes-specs ' + (className ?? '')}>{children}</section>
}

export function SpecCell({
  title,
  children,
  wide,
}: {
  title?: ReactNode
  children?: ReactNode
  wide?: boolean
}): ReactElement {
  return (
    <div className={'tes-spec' + (title ? ' is-title' : '') + (wide ? ' is-wide' : '')}>
      {title ? <h2 className="tes-spec-title">{title}</h2> : children}
    </div>
  )
}

/** a te spec list: a lead line, then • bullets and key: value lines */
export function SpecList({ lead, items }: { lead?: ReactNode; items: ReactNode[] }): ReactElement {
  return (
    <div className="tes-spec-list">
      {lead != null && <p className="tes-spec-lead">{lead}</p>}
      <ul>
        {items.map((it, i) => (
          <li key={i}>{it}</li>
        ))}
      </ul>
    </div>
  )
}
