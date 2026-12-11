// printed legends as textures: our own key pictograms (src/device/glyphs.tsx) rendered through
// react-dom/server → svg → Image → one canvas atlas, plus the boxed "field" tag on the right strip.
// textures carry the ink colour in rgb and coverage in alpha (dark slate ink; the input key's mic is
// orange-red like the unit). they are drawn asynchronously: the texture exists at once and updates
// itself when the images (and the ui font for "shift") have loaded.
import * as THREE from 'three'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ButtonId } from '../../core/types'
import { Glyph } from '../../device/glyphs'
import { BUTTONS } from '../../device/layout'
import { S } from './dims'

export const ICON_INK = '#2E343A'
export const ICON_RED = '#F2500A'
export const TAG_INK = '#16191B'
/** the glyph viewBox is ±15 svg units round the cap centre */
const VB = 15
/** half size in mm of the square one atlas cell covers on a cap */
export const ICON_HALF_MM = VB * S
/** max anisotropic filtering (three clamps it to what the gpu offers) */
const ANISOTROPY = 16
const FONT = '"Inter Tight Variable", "Inter Tight", "Helvetica Neue", Helvetica, Arial, sans-serif'

const CSS = `
.op1-g{fill:none;stroke:${ICON_INK};stroke-width:0.9;stroke-linecap:round;stroke-linejoin:round;vector-effect:none}
.op1-gf{fill:${ICON_INK}}
.op1-gf:not(.op1-g){stroke:none}
.op1-g-mic .op1-g{stroke:${ICON_RED}}
.op1-g-mic .op1-gf{fill:${ICON_RED}}
.op1-g-rec{fill:${ICON_RED}}
.op1-gt{display:none}
`

/** the stroke-alphabet words (numerals, the small caps COM / IN / OUT / MI / M2) are paths drawn in a 10-unit glyph box
 *  and scaled by their transform, which scales the css stroke with them: the tiny caps came out 0.17 mm (grey, L 82–127
 *  at their darkest against te's 41–46) and the big track numerals 0.46 mm. te prints them all about 0.2 mm (coverage-
 *  integrated on the top master: "1" 0.19–0.20, "IN" / "COM" 0.20–0.21, darkest L 42–60). each word path gets an
 *  explicit width in mm instead: the small caps a little heavier than te's (the atlas's mip filtering and the still-
 *  frame jitter spread a hairline, so it lands at te's darkness), the numerals at te's weight */
const WORD_INK_MM = { caps: 0.25, numerals: 0.22, capsBelow: 2.2 }

function wordStrokes(markup: string): string {
  return markup.replace(
    /<path([^>]*?) transform="([^"]*?)scale\(([\d.]+)\)"/g,
    (all, attrs: string, tr: string, sc: string) => {
      const k = Number(sc)
      if (!(k > 0)) return all
      const capMm = 10 * k * S
      const mm = capMm < WORD_INK_MM.capsBelow ? WORD_INK_MM.caps : WORD_INK_MM.numerals
      return `<path${attrs} style="stroke-width:${(mm / (k * S)).toFixed(4)}" transform="${tr}scale(${sc})"`
    },
  )
}

export interface UVRect {
  u0: number
  v0: number
  u1: number
  v1: number
}

export interface IconAtlas {
  texture: THREE.CanvasTexture
  /** atlas cell of a key's legend, null for keys without one (blank key, record = geometry dot) */
  rect(id: ButtonId): UVRect | null
  /** resolves when every legend has been drawn */
  ready: Promise<void>
  dispose(): void
}

function loadSvg(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('icon svg failed to load'))
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  })
}

async function fontReady(spec: string): Promise<void> {
  try {
    await document.fonts.load(spec)
  } catch {
    /* fall back to whatever sans is there */
  }
}

/** cell = atlas px per legend square (2 × ICON_HALF_MM ≈ 10 mm): 512 → 51 px/mm, crisp strokes at close range */
export function createIconAtlas(cell = 512): IconAtlas {
  const ids = BUTTONS.filter((b) => b.glyph !== 'blank' && b.id !== 'record').map((b) => b.id)
  const cols = 8
  const rows = Math.ceil(ids.length / cols)
  const canvas = document.createElement('canvas')
  canvas.width = cols * cell
  canvas.height = rows * cell
  const ctx = canvas.getContext('2d')!
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = ANISOTROPY
  texture.name = 'op1-icon-atlas'
  const slot = new Map<ButtonId, number>(ids.map((id, i) => [id, i]))
  const px = cell / (2 * VB) // canvas px per svg unit

  const draw = async (id: ButtonId, i: number): Promise<void> => {
    const x0 = (i % cols) * cell
    const y0 = Math.floor(i / cols) * cell
    const b = BUTTONS.find((bb) => bb.id === id)!
    if (b.glyph === 'shift') {
      const spec = `350 ${9.6 * px}px ${FONT}`
      await fontReady(spec)
      ctx.save()
      ctx.font = spec
      ctx.fillStyle = ICON_INK
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('shift', x0 + cell / 2, y0 + cell / 2 + 0.3 * px)
      ctx.restore()
      return
    }
    const markup = wordStrokes(renderToStaticMarkup(createElement(Glyph, { name: b.glyph })))
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="${cell}" viewBox="${-VB} ${-VB} ${2 * VB} ${2 * VB}"><style>${CSS}</style>${markup}</svg>`
    const img = await loadSvg(svg)
    ctx.drawImage(img, x0, y0, cell, cell)
  }

  const ready = Promise.all(
    ids.map((id, i) =>
      draw(id, i).then(
        () => {
          texture.needsUpdate = true
        },
        (e) => console.warn('[op1 model] legend', id, e),
      ),
    ),
  ).then(() => undefined)

  return {
    texture,
    rect(id) {
      const i = slot.get(id)
      if (i === undefined) return null
      const c = i % cols
      const r = Math.floor(i / cols)
      return { u0: c / cols, u1: (c + 1) / cols, v1: 1 - r / rows, v0: 1 - (r + 1) / rows }
    },
    ready,
    dispose() {
      texture.dispose()
    },
  }
}

/** the small boxed "field" tag printed on the strip: texture covering w × h mm */
export function createTagTexture(
  w: number,
  h: number,
  box: { w: number; h: number; r: number; stroke: number },
): {
  texture: THREE.CanvasTexture
  ready: Promise<void>
} {
  const ppm = 64
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * ppm)
  canvas.height = Math.round(h * ppm)
  const ctx = canvas.getContext('2d')!
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = ANISOTROPY
  texture.name = 'op1-field-tag'
  const paint = (): void => {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const bw = box.w * ppm
    const bh = box.h * ppm
    const x = (canvas.width - bw) / 2
    const y = (canvas.height - bh) / 2
    ctx.strokeStyle = TAG_INK
    ctx.fillStyle = TAG_INK
    ctx.lineWidth = box.stroke * ppm
    ctx.beginPath()
    ctx.roundRect(x, y, bw, bh, box.r * ppm)
    ctx.stroke()
    ctx.font = `300 ${2.5 * ppm}px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('field', canvas.width / 2, canvas.height / 2 - 0.08 * ppm)
    texture.needsUpdate = true
  }
  paint()
  const ready = fontReady(`300 ${2.5 * ppm}px ${FONT}`).then(paint)
  return { texture, ready }
}

export interface WordmarkSpec {
  text: string
  /** the ink box in device mm: X0 (letter tops) → X1 (baseline) across, Y0 (text end) → Y1 (text start) along */
  X0: number
  X1: number
  Y0: number
  Y1: number
  /** letter height (ascender ink) wanted, mm; css weight; letter spacing in em */
  asc: number
  weight: number
  tracking: number
}

/** the strip wordmark: a texture over the ink box + `margin` mm round it (u = device X, across the letters; v = up the
 *  top view, along the text) holding `text` in TAG_INK, turned 90° ccw so it reads bottom → top with the letters' tops
 *  toward −X. keeping the texture's axes on the device's (rather than rotating the plane) lets the look's per-axis ink
 *  dilation be right. the font size is fitted to the box whatever font ends up loaded: ascender ink = spec.asc unless
 *  the text would then overrun the box's length (or its width, with descenders); the baseline sits on X1 (less any
 *  descent), the first ink on Y1 */
export function createWordmarkTexture(
  spec: WordmarkSpec,
  margin: number,
): {
  texture: THREE.CanvasTexture
  ready: Promise<void>
  /** plane size (mm) and centre (device X / Y) */
  w: number
  h: number
  X: number
  Y: number
} {
  const ppm = 64
  const w = spec.X1 - spec.X0 + 2 * margin
  const h = spec.Y1 - spec.Y0 + 2 * margin
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * ppm)
  canvas.height = Math.round(h * ppm)
  const ctx = canvas.getContext('2d')!
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = ANISOTROPY
  texture.name = 'op1-strip-wordmark'
  type Ctx = CanvasRenderingContext2D & { letterSpacing?: string }
  const setFont = (px: number): TextMetrics => {
    ctx.font = `${spec.weight} ${px}px ${FONT}`
    ;(ctx as Ctx).letterSpacing = `${spec.tracking * px}px`
    return ctx.measureText(spec.text)
  }
  const paint = (): void => {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    // fit at a reference size (every metric scales linearly with it)
    const ref = 100
    const m0 = setFont(ref)
    const asc = m0.actualBoundingBoxAscent / ref
    const desc = Math.max(m0.actualBoundingBoxDescent, 0) / ref
    const len = (m0.actualBoundingBoxLeft + m0.actualBoundingBoxRight) / ref
    const px = Math.min(
      (spec.asc * ppm) / asc,
      ((spec.Y1 - spec.Y0) * ppm) / len,
      ((spec.X1 - spec.X0) * ppm) / (asc + desc),
    )
    const m = setFont(px)
    ctx.fillStyle = TAG_INK
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    // text space (tx along the text, ty down the letters) → canvas (ox + ty, oy − tx) under rotate(−90°)
    const ox = (margin + spec.X1 - spec.X0) * ppm - Math.max(m.actualBoundingBoxDescent, 0)
    const oy = (margin + spec.Y1 - spec.Y0) * ppm - m.actualBoundingBoxLeft
    ctx.translate(ox, oy)
    ctx.rotate(-Math.PI / 2)
    ctx.fillText(spec.text, 0, 0)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    texture.needsUpdate = true
  }
  paint()
  const ready = fontReady(`${spec.weight} 100px ${FONT}`).then(paint)
  return { texture, ready, w, h, X: (spec.X0 + spec.X1) / 2, Y: (spec.Y0 + spec.Y1) / 2 }
}
