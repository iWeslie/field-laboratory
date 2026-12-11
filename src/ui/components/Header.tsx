// the global header, built like te.com's: on desktop one drawing on a 980×80 unit frame (wordmark, columns of
// big pictogram + 19.5-unit heading + three 9-unit links, the tiny japanese block, the mark at the far right),
// scrolling away with the page; on phones te's fixed bar (status glyph left, three dots right) that opens a
// full-screen black menu. colours and fill/outline variant follow the page, like te's per-page --theme vars.
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useEffect, useRef, useState, type CSSProperties, type ReactElement, type RefObject } from 'react'
import {
  CloseCross,
  ComposeIcon,
  DeviceIcon,
  EffectsIcon,
  GuideIcon,
  LibraryIcon,
  Mark,
  MenuDots,
  PerformIcon,
} from '../icons/NavIcons'
import { useApp } from '../../state/store'
import { JP_LINES } from './jp'
import './header.css'

interface NavItem {
  to: string
  label: string
  icon: (p: { filled?: boolean; lit?: boolean }) => ReactElement
  sub: { label: string; to: string }[]
}

const NAV: NavItem[] = [
  {
    to: '/compose',
    label: 'compose',
    icon: ComposeIcon,
    sub: [
      { label: 'new song', to: '/compose' },
      { label: 'styles', to: '/compose#styles' },
      { label: 'mutate', to: '/compose#mutate' },
    ],
  },
  {
    to: '/library',
    label: 'library',
    icon: LibraryIcon,
    sub: [
      { label: 'all songs', to: '/library' },
      { label: 'favorites', to: '/library?filter=favorites' },
      { label: 'export midi', to: '/library?export=1' },
    ],
  },
  {
    to: '/perform',
    label: 'perform',
    icon: PerformIcon,
    sub: [
      { label: 'show mode', to: '/perform' },
      { label: 'macros', to: '/perform#macros' },
      { label: 'automation', to: '/perform#automation' },
    ],
  },
  {
    to: '/fx',
    label: 'effects',
    icon: EffectsIcon,
    sub: [
      { label: 'all effects', to: '/fx' },
      { label: 'cwo', to: '/fx/cwo' },
      { label: 'mother', to: '/fx/mother' },
    ],
  },
  {
    to: '/device',
    label: 'device',
    icon: DeviceIcon,
    sub: [
      { label: 'connect', to: '/device' },
      { label: 'midi monitor', to: '/device#monitor' },
      { label: 'mapping', to: '/device#mapping' },
    ],
  },
  {
    to: '/guide',
    label: 'guide',
    icon: GuideIcon,
    sub: [
      { label: 'getting started', to: '/guide' },
      { label: 'OP–1 setup', to: '/guide#setup' },
      { label: 'shortcuts', to: '/guide#shortcuts' },
    ],
  },
]

type Variant = 'fill' | 'outline'
interface Chrome {
  /** header ink, te's --theme-mc */
  mc: string
  /** header background, te's --theme-bc (transparent unless the page paints a band, like a store item) */
  bc?: string
  variant: Variant
}

/** te sets the header per page: fill on the light store pages, outline on the paper / dark pages */
const CHROME: [string, Chrome][] = [
  // te /store/<item>: a black band behind a white drawing over the white product page
  ['/library/', { mc: '#ffffff', bc: '#000000', variant: 'fill' }],
  ['/library', { mc: '#000000', variant: 'fill' }], // te /store: white page, black fill
  ['/compose', { mc: '#0f0e12', variant: 'fill' }], // te /products: #f5f5f5
  ['/perform', { mc: '#f1f2f2', variant: 'outline' }], // te home: black stage
  // /fx is laid out as te's store (tiles) and /fx/<id> as a store item (grey gallery band): same chrome as /library
  ['/fx/', { mc: '#ffffff', bc: '#000000', variant: 'fill' }],
  ['/fx', { mc: '#000000', variant: 'fill' }],
  ['/device', { mc: '#4d4d4d', variant: 'outline' }],
  ['/guide', { mc: '#4d4d4d', variant: 'outline' }],
]
const HOME_CHROME: Chrome = { mc: '#77777b', variant: 'outline' } // te /products/op-1
/** any unknown path: te's 404 runs the header filled, in full ink over its grey page */
const NOT_FOUND_CHROME: Chrome = { mc: '#0f0e12', variant: 'fill' }

function chromeFor(pathname: string): Chrome {
  for (const [prefix, c] of CHROME) {
    // a prefix ending in "/" only matches the pages under it (/library/<id>, not /library)
    const hit = prefix.endsWith('/')
      ? pathname.startsWith(prefix) && pathname.length > prefix.length
      : pathname === prefix || pathname.startsWith(prefix + '/')
    if (hit) return c
  }
  return pathname === '/' ? HOME_CHROME : NOT_FOUND_CHROME
}

const isActive = (pathname: string, to: string): boolean => pathname === to || pathname.startsWith(to + '/')

function reducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/**
 * te spins its pinwheel while the pointer is on the nav: a kick, constant acceleration up to a cap, then an
 * exponential spin-down after the pointer leaves. we spin the tape reels with the same physics.
 */
function useReelSpin(): { ref: RefObject<HTMLElement | null>; onEnter: () => void; onLeave: () => void } {
  const ref = useRef<HTMLElement | null>(null)
  const s = useRef({ angle: 0, vel: 0, hover: false, last: 0, raf: 0 })
  useEffect(() => () => cancelAnimationFrame(s.current.raf), [])
  const tick = (t: number): void => {
    const st = s.current
    const dt = Math.min(0.05, (t - st.last) / 1000)
    st.last = t
    st.vel = st.hover ? Math.min(820, st.vel + 900 * dt) : st.vel * Math.exp(-1.55 * dt)
    st.angle = (st.angle + st.vel * dt) % 360
    ref.current?.style.setProperty('--spin', st.angle.toFixed(2) + 'deg')
    if (!st.hover && st.vel < 4) {
      st.raf = 0
      return
    }
    st.raf = requestAnimationFrame(tick)
  }
  const onEnter = (): void => {
    if (reducedMotion()) return
    const st = s.current
    st.hover = true
    st.vel = Math.min(820, st.vel + 160)
    if (!st.raf) {
      st.last = performance.now()
      st.raf = requestAnimationFrame(tick)
    }
  }
  const onLeave = (): void => {
    s.current.hover = false
  }
  return { ref, onEnter, onLeave }
}

/** te's phone bar fades out while scrolling down (past 180 units) and comes back on the way up */
function useBarHidden(enabled: boolean): boolean {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    if (!enabled) return
    let last = window.scrollY
    const onScroll = (): void => {
      const y = window.scrollY
      const threshold = (180 / 980) * window.innerWidth
      setHidden(y > threshold && y > last)
      last = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [enabled])
  return enabled && hidden
}

export function Header(): ReactElement {
  const { pathname } = useLocation()
  const midi = useApp((s) => s.midi)
  const active = midi.outputs.find((o) => o.id === midi.activeOutputId)
  const connected = midi.status === 'ready' && !!active
  const status = connected
    ? `connected · ${active!.name.toLowerCase()}`
    : midi.status === 'unsupported'
      ? 'no web midi'
      : 'no device'
  const chrome = chromeFor(pathname)
  const spin = useReelSpin()
  const [menu, setMenu] = useState(false)
  const barHidden = useBarHidden(!menu)

  // the menu closes on navigation and with escape; the page underneath doesn't scroll while it is open
  useEffect(() => setMenu(false), [pathname])
  useEffect(() => {
    if (!menu) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setMenu(false)
    }
    const prev = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.documentElement.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [menu])

  const style = { '--hdr-mc': chrome.mc, '--hdr-bc': chrome.bc ?? 'transparent' } as CSSProperties
  return (
    <header
      className="hdr"
      data-variant={chrome.variant}
      data-band={chrome.bc ? '' : undefined}
      style={style}
      ref={spin.ref}
    >
      {/* ---------------------------------------------------------------- desktop: the 980×80 drawing */}
      <div className="hdr-d desktop-only">
        <Link to="/" className="hdr-word" aria-label="field laboratory home">
          field
          <br />
          laboratory
        </Link>
        <nav className="hdr-nav" aria-label="main" onPointerEnter={spin.onEnter} onPointerLeave={spin.onLeave}>
          {NAV.map((item) => {
            const on = isActive(pathname, item.to)
            const Icon = item.icon
            const isDevice = item.to === '/device'
            return (
              <div key={item.to} className={'hdr-item' + (on ? ' is-active' : '')}>
                <NavLink
                  to={item.to}
                  className="hdr-ico"
                  aria-hidden
                  tabIndex={-1}
                  title={isDevice ? status : undefined}
                >
                  <Icon filled={on || chrome.variant === 'fill'} lit={isDevice && connected} />
                </NavLink>
                <div className="hdr-txt">
                  <NavLink to={item.to} className="hdr-h" title={isDevice ? status : undefined}>
                    {item.label}
                  </NavLink>
                  <ul className="hdr-sub">
                    {item.sub.map((s) => (
                      <li key={s.label}>
                        <Link to={s.to}>{s.label}</Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )
          })}
        </nav>
        <p className="hdr-jp" lang="ja">
          {JP_LINES.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </p>
        <Link to="/" className="hdr-mark" aria-label="field laboratory" title="field laboratory">
          <Mark filled={chrome.variant === 'fill'} />
        </Link>
      </div>

      {/* ---------------------------------------------------------------- phones: te's fixed bar + menu */}
      <div className={'hdr-m mobile-only' + (barHidden ? ' is-hidden' : '')} aria-hidden={barHidden || undefined}>
        <Link to="/device" className="hdr-m-device" title={status} aria-label={'device: ' + status}>
          <DeviceIcon filled lit={connected} />
        </Link>
        <button
          type="button"
          className="hdr-m-dots"
          aria-label="menu"
          aria-expanded={menu}
          onClick={() => setMenu(true)}
        >
          <MenuDots />
        </button>
      </div>
      {menu && (
        <div className="hdr-menu mobile-only" role="dialog" aria-modal="true" aria-label="menu">
          <div className="hdr-menu-head">
            <Link to="/device" className="hdr-m-device" title={status} aria-label={'device: ' + status}>
              <DeviceIcon filled lit={connected} />
            </Link>
            <Link to="/" className="hdr-menu-mark" aria-label="field laboratory home">
              <Mark />
            </Link>
            <button type="button" className="hdr-menu-close" aria-label="close menu" onClick={() => setMenu(false)}>
              <CloseCross />
            </button>
          </div>
          <nav className="hdr-menu-groups" aria-label="main">
            {NAV.map((item) => (
              <div key={item.to} className="hdr-menu-group">
                <p className="hdr-menu-title">{item.label}</p>
                <ul>
                  {item.sub.map((s) => (
                    <li key={s.label}>
                      <Link to={s.to} onClick={() => setMenu(false)}>
                        {s.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          <p className="hdr-menu-status">
            <i className={connected ? 'is-on' : undefined} />
            {status}
          </p>
        </div>
      )}
    </header>
  )
}
