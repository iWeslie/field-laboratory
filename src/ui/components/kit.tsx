// core te-style primitives. every page builds from these so the whole console reads as one system.
import { Link } from 'react-router-dom'
import type { ButtonHTMLAttributes, CSSProperties, InputHTMLAttributes, ReactElement, ReactNode } from 'react'
import './kit.css'

// ---------------------------------------------------------------- button
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** black (default), blue, grey, orange, outline, link */
  tone?: 'black' | 'blue' | 'grey' | 'orange' | 'outline' | 'link'
  size?: 'sm' | 'md' | 'lg'
  /** full width (default true, like te.com). false = fit content */
  block?: boolean
  icon?: ReactNode
}

export function Button({
  tone = 'black',
  size = 'md',
  block = true,
  icon,
  className,
  children,
  ...rest
}: ButtonProps): ReactElement {
  return (
    <button
      type="button"
      {...rest}
      className={['btn', `btn-${tone}`, `btn-${size}`, block ? 'btn-block' : '', className ?? ''].join(' ')}
    >
      {icon && <span className="btn-icon">{icon}</span>}
      {children}
    </button>
  )
}

// ---------------------------------------------------------------- headings
/** big thin page statement, e.g. "notice. read this first." */
export function Statement({
  children,
  sub,
  align = 'center',
}: {
  children: ReactNode
  sub?: ReactNode
  align?: 'center' | 'left'
}): ReactElement {
  return (
    <div className={'statement statement-' + align}>
      <h1 className="fs-40 light">{children}</h1>
      {sub && <p className="fs-15 muted statement-sub">{sub}</p>}
    </div>
  )
}

/** product-page style title row: big name + small label chip + side meta, like "OP–1 [field]  portable synthesizer" */
export function TitleRow({
  title,
  chip,
  meta,
  right,
}: {
  title: ReactNode
  chip?: ReactNode
  meta?: ReactNode
  right?: ReactNode
}): ReactElement {
  return (
    <div className="titlerow">
      <div className="titlerow-main">
        <h1 className="titlerow-title">{title}</h1>
        {chip && <span className="chip">{chip}</span>}
      </div>
      {meta && <div className="titlerow-meta fs-20 thin">{meta}</div>}
      {right && <div className="titlerow-right fs-10">{right}</div>}
    </div>
  )
}

/** small section header: hairline on top, label left, optional right slot */
export function SectionHead({ label, right, id }: { label: ReactNode; right?: ReactNode; id?: string }): ReactElement {
  return (
    <div className="sectionhead" id={id}>
      <span className="fs-15">{label}</span>
      {right && <span className="fs-15 muted">{right}</span>}
    </div>
  )
}

/** a tiny bordered label chip like the "field" tag in te's guides */
export function Chip({
  children,
  tone,
}: {
  children: ReactNode
  tone?: 'blue' | 'green' | 'orange' | 'white' | 'black'
}): ReactElement {
  return <span className={'chip' + (tone ? ' chip-' + tone : '')}>{children}</span>
}

// ---------------------------------------------------------------- tiles (store grid)
export interface TileProps {
  to?: string
  onClick?: () => void
  media: ReactNode
  name: ReactNode
  meta?: ReactNode
  /** right-side affordance, defaults to "+" */
  action?: ReactNode
  /** accessible name + tooltip of the corner button, e.g. "generate lo-fi tape", "preview copper drift" */
  actionLabel?: string
  onAction?: () => void
  /** te's pills pinned top-right of the image well ("reduced price", "new") */
  badge?: ReactNode
  className?: string
  style?: CSSProperties
}

/** te's thin "+": a 1-unit cross in a 20-unit box with a hair of stroke around it (≈0.8px at 1280) */
export function PlusIcon(): ReactElement {
  return (
    <svg viewBox="0 0 20 20" className="plus-ico" aria-hidden>
      <path
        d="M9.5 0h1v9.5H20v1h-9.5V20h-1v-9.5H0v-1h9.5Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth={0.25}
      />
    </svg>
  )
}

export function Tile({
  to,
  onClick,
  media,
  name,
  meta,
  action = '+',
  actionLabel,
  onAction,
  badge,
  className,
  style,
}: TileProps): ReactElement {
  const body = (
    <>
      <div className="tile-media">
        {media}
        {badge && <div className="tile-badges">{badge}</div>}
      </div>
      <div className="tile-caption">
        <div>
          <div className="tile-name">{name}</div>
          {meta && <div className="tile-meta">{meta}</div>}
        </div>
      </div>
    </>
  )
  return (
    <div className={'tile ' + (className ?? '')} style={style}>
      {to ? (
        <Link to={to} className="tile-hit">
          {body}
        </Link>
      ) : (
        <button type="button" className="tile-hit" onClick={onClick}>
          {body}
        </button>
      )}
      {action !== null && (
        <button
          type="button"
          className="tile-action"
          aria-label={actionLabel ?? 'action'}
          title={actionLabel}
          onClick={(e) => {
            e.stopPropagation()
            onAction?.()
          }}
        >
          {action === '+' ? <PlusIcon /> : action}
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- badge (te's pills)
/** te's badge pill: fs-10, padding .5em .75em. black (default), white, yellow, purple, outline */
export function Badge({
  children,
  tone = 'black',
}: {
  children: ReactNode
  tone?: 'black' | 'white' | 'yellow' | 'purple' | 'outline' | 'green' | 'red'
}): ReactElement {
  return <span className={'badge badge-' + tone}>{children}</span>
}

// ---------------------------------------------------------------- filter bar (store categories)
export function FilterBar<T extends string>({
  items,
  value,
  onChange,
  count,
}: {
  items: { id: T; label: string }[]
  value: T
  onChange: (id: T) => void
  count?: ReactNode
}): ReactElement {
  return (
    <div className="filterbar">
      <div className="filterbar-items">
        {items.map((it) => (
          <button
            key={it.id}
            type="button"
            className={'filterbar-item' + (it.id === value ? ' is-active' : '')}
            onClick={() => onChange(it.id)}
          >
            {it.label}
          </button>
        ))}
      </div>
      {count !== undefined && <div className="filterbar-count">{count}</div>}
    </div>
  )
}

// ---------------------------------------------------------------- spec table
export function SpecTable({
  rows,
  columns = 1,
}: {
  rows: { label: ReactNode; value: ReactNode }[]
  columns?: 1 | 2
}): ReactElement {
  return (
    <dl className={'spec spec-cols-' + columns}>
      {rows.map((r, i) => (
        <div className="spec-row" key={i}>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  )
}

// ---------------------------------------------------------------- form controls
export function Field({
  label,
  children,
  hint,
}: {
  label: ReactNode
  children: ReactNode
  hint?: ReactNode
}): ReactElement {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export function Select<T extends string | number>({
  value,
  options,
  onChange,
  disabled,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  disabled?: boolean
}): ReactElement {
  return (
    <span className="select">
      <select
        value={String(value)}
        disabled={disabled}
        onChange={(e) => {
          const found = options.find((o) => String(o.value) === e.target.value)
          if (found) onChange(found.value)
        }}
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
      <svg viewBox="0 0 24 24" className="select-chev" preserveAspectRatio="none" aria-hidden>
        <path
          d="M18 9L12 15L6 9"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  )
}

/** te's text field: white, 1-unit #e5e5e5 border, square, 10-unit padding, fs-15 at 1.5em */
export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>): ReactElement {
  return <input type="text" {...rest} className={'input' + (className ? ' ' + className : '')} />
}

/** thin-rail slider. value in [min,max]. */
export function Slider({
  value,
  min = 0,
  max = 1,
  step = 0.01,
  onChange,
  color,
  format,
}: {
  value: number
  min?: number
  max?: number
  step?: number
  onChange: (v: number) => void
  color?: string
  format?: (v: number) => ReactNode
}): ReactElement {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <span className="slider" style={{ ['--pct' as string]: pct + '%', ['--accent' as string]: color ?? 'var(--ink)' }}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {format && <span className="slider-val tnum">{format(value)}</span>}
    </span>
  )
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label?: ReactNode
}): ReactElement {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={'toggle' + (checked ? ' is-on' : '')}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-track">
        <svg viewBox="0 0 47 22" aria-hidden>
          <rect className="toggle-bg" x={0.5} y={0.75} width={45.75} height={20.9} rx={10.45} />
          <circle className="toggle-thumb" cx={11.4} cy={11.3} r={9.15} />
        </svg>
      </span>
      {label && <span className="toggle-label">{label}</span>}
    </button>
  )
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (v: T) => void
}): ReactElement {
  return (
    <div className="seg" role="radiogroup">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={'seg-item' + (o.value === value ? ' is-active' : '')}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- misc
/** small status dot + text */
export function Status({
  on,
  children,
  tone = 'green',
}: {
  on: boolean
  children: ReactNode
  tone?: 'green' | 'orange' | 'blue'
}): ReactElement {
  return (
    <span className={'status' + (on ? ' is-on status-' + tone : '')}>
      <i />
      {children}
    </span>
  )
}

/** a quiet empty state, te-style: one thin line of text + optional action */
export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }): ReactElement {
  return (
    <div className="empty">
      <p className="fs-20 thin">{children}</p>
      {action && <div className="empty-action">{action}</div>}
    </div>
  )
}

/** numbered guide paragraph like te user guides: "1.2  title" */
export function Numbered({ n, title, children }: { n: string; title: ReactNode; children: ReactNode }): ReactElement {
  return (
    <section className="numbered">
      <div className="numbered-n fs-15 tnum">{n}</div>
      <div>
        <h3 className="fs-20 light">{title}</h3>
        <div className="numbered-body fs-15">{children}</div>
      </div>
    </section>
  )
}

/** keyboard key glyph used in guides & tooltips */
export function Kbd({ children }: { children: ReactNode }): ReactElement {
  return <kbd className="kbd">{children}</kbd>
}
