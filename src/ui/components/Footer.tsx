// te's footer. desktop: one 65-unit row on the 12-column grid — empty span 3 · centred links (fs-15 thin,
// 15-unit gaps, underline on hover) span 6 · "©2026 …" right-aligned span 3, ink from the page (--theme-fct).
// phones: te's black block — big centred lines, a grey button, a chevron link list on #272727 rules,
// the mark, and a dim three-part info row.
import { Link } from 'react-router-dom'
import type { ReactElement } from 'react'
import { Chevron, Mark } from '../icons/NavIcons'
import { JP_LINES } from './jp'
import './footer.css'

const LINKS: { label: string; to: string }[] = [
  { label: 'compose', to: '/compose' },
  { label: 'library', to: '/library' },
  { label: 'effects', to: '/fx' },
  { label: 'guide', to: '/guide' },
  { label: 'device', to: '/device' },
  { label: 'OP–1 field setup', to: '/guide#setup' },
  { label: 'shortcuts', to: '/guide#shortcuts' },
]

export function Footer(): ReactElement {
  return (
    <>
      <footer className="ftr desktop-only">
        <div className="ftr-zone" />
        <nav className="ftr-zone ftr-links" aria-label="footer">
          {LINKS.map((l) => (
            <Link key={l.label} to={l.to}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ftr-zone ftr-right">©2026 field laboratory · unofficial</div>
      </footer>

      <footer className="ftr-m mobile-only">
        <section className="ftr-m-lines">
          <span>an unofficial companion</span>
          <span className="thin">for the OP–1 field.</span>
          <span className="thin ftr-m-terms">
            runs in the browser over web midi. please read the <Link to="/guide">guide</Link>.
          </span>
        </section>
        <Link to="/device" className="ftr-m-btn">
          connect your OP–1 field
        </Link>
        <ul className="ftr-m-list">
          {LINKS.map((l) => (
            <li key={l.label}>
              <Link to={l.to}>
                <span>{l.label}</span>
                <Chevron />
              </Link>
            </li>
          ))}
        </ul>
        <Link to="/" className="ftr-m-mark" aria-label="field laboratory home">
          <Mark />
        </Link>
        {/* te: three span-4 cells at fs-15, dimmed — copyright lines · the japanese block · address lines */}
        <div className="ftr-m-info">
          <div>
            <p>copyright ©2026</p>
            <p>field laboratory</p>
            <p>unofficial</p>
          </div>
          <p className="ftr-m-jp" lang="ja">
            {JP_LINES.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </p>
          <div>
            <p>web midi</p>
            <p>OP–1 field</p>
            <p>in the browser</p>
          </div>
        </div>
      </footer>
    </>
  )
}
