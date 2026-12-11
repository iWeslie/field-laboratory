// code-split entry: three.js and the device builders load on first use, so pages that show the 3d device keep
// their first paint light. while loading, an empty host of the same size holds the place (no art swap flash).
import { Suspense, lazy } from 'react'
import type { ReactElement } from 'react'
import type { OP1Field3DProps } from './OP1Field3D'
import './op1field3d.css'

const Lazy = lazy(() => import('./OP1Field3D').then((m) => ({ default: m.OP1Field3D })))

export function OP1Field3DLazy(props: OP1Field3DProps): ReactElement {
  const preset = props.preset ?? 'product'
  const hold = <div className={['op3', 'op3-' + preset, props.className ?? ''].filter(Boolean).join(' ')} aria-hidden />
  return (
    <Suspense fallback={hold}>
      <Lazy {...props} />
    </Suspense>
  )
}

export type { OP1Field3DProps }
