// the photoreal, playable OP–1 field (three.js). same props as the svg <OP1Field/> plus a look preset:
// 'product' = te's store top shot, 'studio' = the angled dark table shot, 'stage' = the dark perform variant.
// the canvas lives in a host div this component owns; view.ts does the work. falls back to the svg drawing when
// webgl is missing or anything in the 3d path throws.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import type { OP1FieldProps } from '../device/OP1Field'
import { Fallback3D, SvgFallback, webglAvailable } from './fallback'
import type { LookPreset } from './types'
import { createDeviceView, type DeviceView, type Framing } from './view'
import './op1field3d.css'

export interface OP1Field3DProps extends Omit<OP1FieldProps, 'variant' | 'callouts' | 'highlight'> {
  preset?: LookPreset
  /** the volume knob (0..1). without a handler it rides the preview's master volume */
  onVolume?: (value: number) => void
  /** geometry detail; default 'high' on desktop, 'medium' on touch devices */
  quality?: 'high' | 'medium'
  /** backdrop behind the device: a css colour, null = transparent (the page shows through), default = the preset's */
  background?: string | null
  /** te's product-shot screen (the tape mid-song at 2:29, track 3, ▶) until the device is first played — a press or
   *  a turn on it, or the device store moving (a show, midi). default: on for 'product' and 'studio', off for 'stage' */
  hero?: boolean
  /** 'auto' (default): in a squarish host (aspect under ~1.5) 'studio' crops in like te's dark shot (the left 60 %,
   *  cut at the blue encoder) and 'stage' trims its margin; 'full' = always the preset's whole-device framing */
  framing?: Framing
}

export function OP1Field3D(props: OP1Field3DProps): ReactElement {
  const {
    preset = 'product',
    className,
    showScreen = false,
    interactive = false,
    quality,
    background,
    framing = 'auto',
  } = props
  const hero = props.hero ?? preset !== 'stage'
  const [failed, setFailed] = useState(() => typeof document === 'undefined' || !webglAvailable())
  /** bumped when the gpu context comes back: rebuild from scratch */
  const [gen, setGen] = useState(0)
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<DeviceView | null>(null)
  const propsRef = useRef(props)
  useLayoutEffect(() => {
    propsRef.current = props
  })

  // build the view (StrictMode mounts twice: every mount makes its own canvas + context and disposes it)
  useEffect(() => {
    if (failed) return
    const host = hostRef.current
    if (!host) return
    let view: DeviceView
    try {
      const p = propsRef.current
      view = createDeviceView(host, {
        preset: p.preset ?? 'product',
        interactive: !!p.interactive,
        showScreen: !!p.showScreen,
        hero: p.hero ?? (p.preset ?? 'product') !== 'stage',
        framing: p.framing ?? 'auto',
        quality,
        handlers: () => propsRef.current,
        onFail: () => setFailed(true),
        onRestored: () => setGen((g) => g + 1),
      })
    } catch (err) {
      console.error('[op1 3d] could not build the device, showing the svg drawing', err)
      setFailed(true)
      return
    }
    viewRef.current = view
    return () => {
      if (viewRef.current === view) viewRef.current = null
      view.dispose()
    }
  }, [failed, gen, quality])

  useEffect(() => {
    viewRef.current?.setPreset(preset)
  }, [preset, gen, failed])
  useEffect(() => {
    viewRef.current?.setInteractive(interactive)
  }, [interactive, gen, failed])
  useEffect(() => {
    viewRef.current?.setShowScreen(showScreen)
  }, [showScreen, gen, failed])
  useEffect(() => {
    viewRef.current?.setBackground(background)
  }, [background, gen, failed])
  useEffect(() => {
    viewRef.current?.setHero(hero)
  }, [hero, gen, failed])
  useEffect(() => {
    viewRef.current?.setFraming(framing)
  }, [framing, gen, failed])

  const { preset: _p, onVolume: _v, quality: _q, background: _b, hero: _h, framing: _f, ...svgProps } = props
  const fallback = <SvgFallback {...svgProps} preset={preset} />
  if (failed) return fallback

  const cls = ['op3', 'op3-' + preset, interactive ? 'is-interactive' : '', className ?? ''].filter(Boolean).join(' ')
  return (
    <Fallback3D fallback={fallback} onError={() => setFailed(true)}>
      <div
        ref={hostRef}
        className={cls}
        data-preset={preset}
        role={interactive ? 'group' : 'img'}
        aria-label={interactive ? 'OP–1 field, playable' : 'OP–1 field'}
        onContextMenu={interactive ? (e) => e.preventDefault() : undefined}
      />
    </Fallback3D>
  )
}
