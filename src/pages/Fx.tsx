// /fx — the effects bench: all ten OP–1 field effects, editable live. /fx/:id opens one on the bench.
import type { ReactElement } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getFxDef } from '../fx/registry'
import { Empty } from '../ui/components/kit'
import { usePageTheme } from '../ui/hooks'
import { FxIndex } from './fx/FxIndex'
import { FxEditor } from './fx/FxEditor'

/** te's store: a white page, products on #f5f5f5 wells and bands */
const THEME = { bg: '#ffffff', ink: '#0f0e12', ink2: '#4d4d4d', ink3: '#767676' }

export function Fx(): ReactElement {
  usePageTheme(THEME)
  const { id } = useParams()
  if (!id) return <FxIndex />
  const def = getFxDef(id)
  if (!def) {
    return (
      <div className="page">
        <Empty
          action={
            <Link to="/fx" className="discreet">
              all effects →
            </Link>
          }
        >
          no effect called “{id}”.
        </Empty>
      </div>
    )
  }
  return <FxEditor def={def} />
}
