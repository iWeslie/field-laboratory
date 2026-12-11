// the live oled as a texture: the same renderer as the svg device's <OP1Screen/> (device/screens/render.ts)
// draws into an offscreen 2d canvas, uploaded every frame while the screen is on. in hero mode it shows te's
// product-shot screen instead (hero.ts): a still, drawn once per backing store, so nothing is drawn or uploaded
// until the owner hands the screen over to the live device. the backing store is sized to the display on screen
// (oversampled, mipmapped, anisotropic): the reels' spokes and rings stay crisp in a 4k frame and at a grazing angle.
import * as THREE from 'three'
import { createScreenRenderer, type ScreenRenderer } from '../device/screens/render'
import { BOOT_MS } from '../device/screens/views'
import { FX_PAL } from '../fx/ui'
import { drawHero } from './hero'

/** logical oled size; the backing store keeps its 2:1 */
const LOGICAL_W = 320
const LOGICAL_H = 160
/** backing store width: OVERSAMPLE × the display's width on screen in device pixels (rounded up to STEP), MIN_W …
 *  MAX_W. 2× (not just the 1.5× that clears aliasing): trilinear filtering then lands on a whole mip level, the one
 *  at the display's own resolution box-filtered from twice it — at 1.5× it blends a sharper level with one at 0.75×
 *  and softens the reels' rings and spokes (measured in a 2560 product frame: the ring's peak +24 % at 2×) */
const OVERSAMPLE = 2
const STEP = 64
const MIN_W = 640
const MAX_W = 2048
/** a display that got smaller only shrinks the store once it would fit in this share of it (no reallocation on
 *  every step of a resize drag) */
const SHRINK = 0.66
const ANISOTROPY = 8

export interface ScreenTexture {
  readonly texture: THREE.CanvasTexture
  /** draw one frame (only while on) */
  draw(nowMs: number): void
  /** the screen is dark glass when off */
  setOn(on: boolean): void
  /** pick a backing store for the display's width on screen, in device pixels (OVERSAMPLE × it, capped) */
  fit(screenDevicePx: number): void
  /** the backing store's size in pixels */
  readonly size: { readonly w: number; readonly h: number }
  /** te's product-shot screen (true) or the live device (false). once the live screen has drawn, it does not boot */
  setHero(on: boolean): void
  readonly hero: boolean
  /** the canvas already holds a picture that does not change (the hero, once drawn): no frame needs drawing until
   *  something is set */
  readonly still: boolean
  dispose(): void
}

export function createScreenTexture(opts: { hero?: boolean } = {}): ScreenTexture {
  const canvas = document.createElement('canvas')
  canvas.width = MIN_W
  canvas.height = (MIN_W * LOGICAL_H) / LOGICAL_W
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('no 2d canvas for the screen')
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  // trilinear + anisotropic: the canvas is drawn larger than it shows, the mips take it down without stair-steps
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.anisotropy = ANISOTROPY
  texture.name = 'op1-screen'

  let renderer: ScreenRenderer | null = null
  let hero = !!opts.hero
  /** the hero was up: the device is already on, so the live screen skips its boot animation */
  let heroShown = false
  /** the hero is on the canvas at its current size */
  let painted = false
  let on = false
  let failed = false

  const black = (): void => {
    ctx.fillStyle = FX_PAL.bg
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    texture.needsUpdate = true
  }
  black()

  return {
    texture,
    draw(nowMs) {
      if (!on || (hero && painted)) return
      try {
        if (hero) {
          // painted first: a still that fails to draw is not retried every frame
          painted = true
          heroShown = true
          drawHero(ctx, canvas.width, canvas.height)
        } else {
          if (!renderer) {
            renderer = createScreenRenderer()
            // a first frame far enough back that the boot is over by the real one (painted over right after)
            if (heroShown) renderer.draw(ctx, canvas.width, canvas.height, nowMs - 2 * BOOT_MS)
          }
          renderer.draw(ctx, canvas.width, canvas.height, nowMs)
        }
      } catch (err) {
        if (!failed) console.error('[op1 3d screen] draw failed', err)
        failed = true
      }
      texture.needsUpdate = true
    },
    setOn(next) {
      if (next === on) return
      on = next
      painted = false
      if (!on) black()
    },
    get hero() {
      return hero
    },
    get size() {
      return { w: canvas.width, h: canvas.height }
    },
    get still() {
      return on && hero && painted
    },
    setHero(next) {
      if (next === hero) return
      hero = next
      painted = false
    },
    fit(px) {
      const fine = Number.isFinite(px) ? Math.max(0, px) : MAX_W
      const want = Math.min(MAX_W, Math.max(MIN_W, Math.ceil((fine * OVERSAMPLE) / STEP) * STEP))
      const w = canvas.width
      if (want === w || (want < w && want > w * SHRINK)) return
      painted = false
      canvas.width = want
      canvas.height = (want * LOGICAL_H) / LOGICAL_W
      // a resized canvas needs a fresh gpu texture of the new size
      texture.dispose()
      if (on) texture.needsUpdate = true
      else black()
    },
    dispose() {
      texture.dispose()
      renderer = null
      canvas.width = canvas.height = 1
    },
  }
}
