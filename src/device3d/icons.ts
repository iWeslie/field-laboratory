// printed key legends as textures for the 3d caps. the pictograms are the svg device's own (device/glyphs.tsx):
// we walk the element tree that <Glyph/> returns (plain svg elements, pure function components) and replay it on
// a 2d canvas — synchronous, and the page's fonts are available for the one word legend ("shift").
// texture: the cap's bounding square (2 × CAP_R svg units, centred on the cap, svg -y = the device's back edge at
// the top of the image), white ink, alpha = coverage. works as a colour map (× the icon material) or an alphaMap.
import * as THREE from 'three'
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import type { ButtonId } from '../core/types'
import { BUTTON_BY_ID, CAP_R } from '../device/layout'
import { Glyph } from '../device/glyphs'

/** texture size (px) */
const SIZE = 256
/** svg units across the texture */
const SPAN = CAP_R * 2
/** printed ink line: ~0.25 mm on the unit = 0.75 svg units (288 mm / 865.9 units) */
const INK_UNITS = 0.72
const FONT = '"Inter Tight Variable", "Inter Tight", "Helvetica Neue", Arial, sans-serif'

type M = DOMMatrix

function parseTransform(src: string | undefined, base: M): M {
  let m = base
  if (!src) return m
  const re = /(translate|scale|rotate|matrix)\s*\(([^)]*)\)/g
  let hit: RegExpExecArray | null
  while ((hit = re.exec(src))) {
    const a = hit[2]
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number)
    switch (hit[1]) {
      case 'translate':
        m = m.translate(a[0] ?? 0, a[1] ?? 0)
        break
      case 'scale':
        m = m.scale(a[0] ?? 1, a[1] ?? a[0] ?? 1)
        break
      case 'rotate':
        m = a.length >= 3 ? m.translate(a[1], a[2]).rotate(a[0]).translate(-a[1], -a[2]) : m.rotate(a[0] ?? 0)
        break
      case 'matrix':
        m = m.multiply(new DOMMatrix(a.slice(0, 6)))
        break
    }
  }
  return m
}

interface Ctx2 {
  ctx: CanvasRenderingContext2D
  /** px per svg unit */
  k: number
  skipRec: boolean
  /** elements drawn */
  n: number
}

function shapePath(type: string, p: Record<string, unknown>): Path2D | null {
  const n = (v: unknown, d = 0): number => (typeof v === 'number' ? v : typeof v === 'string' ? Number(v) || d : d)
  const path = new Path2D()
  switch (type) {
    case 'path':
      return typeof p.d === 'string' ? new Path2D(p.d) : null
    case 'circle':
      path.arc(n(p.cx), n(p.cy), n(p.r), 0, Math.PI * 2)
      return path
    case 'rect': {
      const w = n(p.width)
      const h = n(p.height)
      const r = Math.min(n(p.rx), w / 2, h / 2)
      if (r > 0) path.roundRect(n(p.x), n(p.y), w, h, r)
      else path.rect(n(p.x), n(p.y), w, h)
      return path
    }
    default:
      return null
  }
}

function drawNode(node: ReactNode, m: M, c: Ctx2, classes: string): void {
  if (node === null || node === undefined || typeof node === 'boolean') return
  if (Array.isArray(node)) {
    for (const child of node) drawNode(child as ReactNode, m, c, classes)
    return
  }
  if (!isValidElement(node)) return
  const el = node as ReactElement<Record<string, unknown>>
  const props = el.props ?? {}
  if (typeof el.type === 'function') {
    // our glyph helpers are pure function components (no hooks)
    drawNode((el.type as (p: unknown) => ReactNode)(props), m, c, classes)
    return
  }
  if (typeof el.type !== 'string') return
  const cls = typeof props.className === 'string' ? props.className : ''
  const all = classes + ' ' + cls
  const mm = parseTransform(typeof props.transform === 'string' ? props.transform : undefined, m)
  if (el.type === 'g' || el.type === 'svg') {
    drawNode(props.children as ReactNode, mm, c, all)
    return
  }
  if (c.skipRec && /\bop1-g-rec\b/.test(all)) return
  if (/\bop1-gt-guide\b/.test(cls)) return // the guide drawing's spelling, not the unit's
  const { ctx, k } = c
  if (el.type === 'text') {
    const text =
      typeof props.children === 'string' ? props.children : Array.isArray(props.children) ? props.children.join('') : ''
    if (!text) return
    const unit = /\bop1-gt-unit\b/.test(cls)
    ctx.save()
    ctx.setTransform(new DOMMatrix([k, 0, 0, k, SIZE / 2, SIZE / 2]).multiply(mm))
    ctx.font = `${unit ? 350 : 250} ${unit ? 9.6 : 10.4}px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, Number(props.x ?? 0), Number(props.y ?? 0))
    ctx.restore()
    c.n++
    return
  }
  const shape = shapePath(el.type, props)
  if (!shape) return
  const path = new Path2D()
  path.addPath(shape, mm)
  const fill = /\bop1-gf\b/.test(cls) || /\bop1-g-rec\b/.test(all)
  const stroke = /\bop1-g\b/.test(cls)
  ctx.save()
  ctx.setTransform(k, 0, 0, k, SIZE / 2, SIZE / 2)
  if (fill || stroke) c.n++
  if (fill) ctx.fill(path)
  if (stroke) {
    // non-scaling hairline, like the svg (vector-effect)
    ctx.lineWidth = INK_UNITS
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.stroke(path)
  }
  ctx.restore()
}

function drawGlyph(ctx: CanvasRenderingContext2D, glyph: string, skipRec: boolean): boolean {
  ctx.clearRect(0, 0, SIZE, SIZE)
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#ffffff'
  const tree = Glyph({ name: glyph })
  if (!tree) return false
  const c: Ctx2 = { ctx, k: SIZE / SPAN, skipRec, n: 0 }
  drawNode(tree, new DOMMatrix(), c, '')
  return c.n > 0
}

export interface IconSet {
  /** BuildOptions.iconTexture */
  get(id: ButtonId): THREE.Texture | null
  dispose(): void
}

/**
 * one texture per keycap legend, made on demand. `skipRecordDot`: the model draws the record dot as its own part
 * (MatKey 'recordDot'), so the legend leaves it out. `onChange` fires when a texture was redrawn (web font loaded).
 */
export function createIconSet(
  opts: { skipRecordDot?: boolean; anisotropy?: number; onChange?: () => void } = {},
): IconSet {
  const made = new Map<ButtonId, { tex: THREE.CanvasTexture; ctx: CanvasRenderingContext2D; glyph: string } | null>()
  let disposed = false
  const skipRec = opts.skipRecordDot ?? true

  // the one text legend waits for the web font, then redraws
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    void document.fonts.ready.then(() => {
      if (disposed) return
      let changed = false
      for (const v of made.values()) {
        if (!v || v.glyph !== 'shift') continue
        drawGlyph(v.ctx, v.glyph, skipRec)
        v.tex.needsUpdate = true
        changed = true
      }
      if (changed) opts.onChange?.()
    })
  }

  return {
    get(id) {
      if (made.has(id)) return made.get(id)?.tex ?? null
      const geom = BUTTON_BY_ID[id]
      const glyph = geom?.glyph ?? id
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = SIZE
      const ctx = canvas.getContext('2d')
      if (!ctx || !drawGlyph(ctx, glyph, skipRec)) {
        made.set(id, null)
        return null
      }
      const tex = new THREE.CanvasTexture(canvas)
      tex.name = 'op1-icon-' + id
      tex.colorSpace = THREE.NoColorSpace
      tex.anisotropy = opts.anisotropy ?? 8
      tex.generateMipmaps = true
      tex.minFilter = THREE.LinearMipmapLinearFilter
      tex.magFilter = THREE.LinearFilter
      made.set(id, { tex, ctx, glyph })
      return tex
    },
    dispose() {
      disposed = true
      for (const v of made.values()) v?.tex.dispose()
      made.clear()
    },
  }
}
