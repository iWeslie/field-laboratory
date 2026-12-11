// 404: te's not-found page (teenage.engineering/<anything>): #e5e5e5 paper, one yellow lost page,
// a two-line .l statement and an underlined way home, all centred in the window under the header.
import type { ReactElement } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { usePageTheme } from '../ui/hooks'
import './home.css'

// te's 404 paper and ink
const THEME = { bg: '#e5e5e5', ink: '#000000', ink2: '#4d4d4d' }

/** a sheet with its corner folded down and a question in it (our own drawing, 147 × 205u) */
function LostPage(): ReactElement {
  return (
    <svg className="nf-icon" viewBox="0 0 192 268" aria-hidden>
      {/* the sheet, its top right corner cut away along the fold */}
      <path className="nf-sheet" d="M8 7 H98 V91 H184 V259 H8 Z" />
      {/* the folded flap, parted from the sheet by a paper-coloured gap */}
      <path className="nf-sheet" d="M102 7 L184 87 H102 Z" />
      {/* the question, drawn in the paper colour */}
      <path className="nf-mark" d="M62 140 V128 A34 34 0 0 1 130 128 C130 152 96 160 96 190 V202" />
      <path className="nf-mark" d="M96 218 V231" />
    </svg>
  )
}

export function NotFound(): ReactElement {
  usePageTheme(THEME)
  const { pathname } = useLocation()
  return (
    <div className="page nf">
      <div className="nf-col">
        <LostPage />
        <h1 className="nf-title">
          404. nothing here.
          <br />
          no page lives at <span className="nf-path">{pathname}</span>
        </h1>
        <p className="nf-back">
          <Link to="/" className="nf-link">
            back to the console
          </Link>
        </p>
      </div>
    </div>
  )
}
