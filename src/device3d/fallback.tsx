// when the photoreal device cannot run (no webgl, the stage / model throws, the gpu context is gone for good)
// the svg drawing takes its place with the same props: 'product' → the solid render, 'studio' / 'stage' → dark.
import { Component, type ErrorInfo, type ReactElement, type ReactNode } from 'react'
import { OP1Field, type OP1FieldProps } from '../device/OP1Field'
import type { LookPreset } from './types'

let webgl: boolean | null = null

/** webgl2 is what three r186 needs; probed once per page */
export function webglAvailable(): boolean {
  if (webgl !== null) return webgl
  try {
    const c = document.createElement('canvas')
    const gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: false })
    webgl = !!gl
    // free the probe context right away (browsers cap live contexts)
    ;(gl as WebGL2RenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    webgl = false
  }
  return webgl
}

export type SvgProps = Omit<OP1FieldProps, 'variant' | 'callouts' | 'highlight'>

export function SvgFallback({ preset, ...rest }: SvgProps & { preset: LookPreset }): ReactElement {
  return <OP1Field {...rest} variant={preset === 'product' ? 'solid' : 'dark'} />
}

interface BoundaryProps {
  fallback: ReactNode
  children: ReactNode
  onError?: (err: unknown) => void
}

/** catches a render-time throw in the 3d subtree and shows the svg instead */
export class Fallback3D extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(err: unknown, info: ErrorInfo): void {
    console.error('[op1 3d] falling back to the svg drawing', err, info.componentStack)
    this.props.onError?.(err)
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
