// host for an effect's screen illustration: canvas sizing at devicePixelRatio, one shared animation ticker,
// optional encoder bars below the scene (y 146–160, off: the field has none) and an idle "someone is playing with it" feed for tiles.
import type { FxParams } from '../../core/types'
import type { FxDef, FxProbe, FxScreenState } from '../../fx/types'
import { ENC_COLORS, FX_CONTENT_BOTTOM, FX_H, FX_PAL, FX_W, clamp01, lerp } from '../../fx/ui'

/** what a screen needs each frame besides time */
export interface ScreenFeed {
  params: FxParams
  touched: [number, number, number, number]
  level: number
  probe: FxProbe | null
  bpm: number
  playing: boolean
  master: boolean
  /** a/b: draw the scene dimmed with a "dry" mark */
  bypass?: boolean
}

/** host extras. the field's own effect screens have no encoder bars (manual 1.7.0), so they are off by default */
export interface RunnerOpts {
  bars?: boolean
  /** screen clock at start, seconds. tiles start past the effects' intros: they have been running a while */
  t0?: number
}

// ---------------------------------------------------------------- shared ticker
// one rAF for every screen on the page; each subscriber is throttled to its own fps.

interface Sub {
  fps: number
  last: number
  cb: (dt: number) => void
}

const subs = new Set<Sub>()
let raf = 0

function loop(now: number): void {
  raf = 0
  for (const s of subs) {
    const min = 1000 / s.fps - 3
    if (s.last && now - s.last < min) continue
    const dt = s.last ? Math.min(0.1, (now - s.last) / 1000) : 1 / s.fps
    s.last = now
    try {
      s.cb(dt)
    } catch (err) {
      console.error('[fx] screen frame failed', err)
    }
  }
  if (subs.size) raf = requestAnimationFrame(loop)
}

/** run `cb(dt)` at most `fps` times per second until the returned stop is called */
export function onTick(fps: number, cb: (dt: number) => void): () => void {
  const s: Sub = { fps, last: 0, cb }
  subs.add(s)
  if (!raf) raf = requestAnimationFrame(loop)
  return () => {
    subs.delete(s)
    if (!subs.size && raf) {
      cancelAnimationFrame(raf)
      raf = 0
    }
  }
}

// ---------------------------------------------------------------- runner

const warned = new WeakSet<FxDef>()

export class ScreenRunner {
  private g: CanvasRenderingContext2D | null
  private def: FxDef | null = null
  private mem: Record<string, unknown> = {}
  private t: number
  private scale = 1

  constructor(
    private canvas: HTMLCanvasElement,
    private opts: RunnerOpts = {},
  ) {
    this.g = canvas.getContext('2d', { alpha: false })
    this.t = opts.t0 ?? 0
  }

  /** seconds since this effect's screen started */
  get time(): number {
    return this.t
  }

  setDef(def: FxDef | null): void {
    if (def === this.def) return
    this.def = def
    this.mem = {}
    this.t = this.opts.t0 ?? 0
  }

  /** match the backing store to the css size × devicePixelRatio (2:1) */
  fit(cssWidth: number): void {
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1))
    const w = Math.max(64, Math.round(cssWidth * dpr))
    const h = Math.round(w / 2)
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w
      this.canvas.height = h
    }
    this.scale = w / FX_W
  }

  frame(dt: number, feed: ScreenFeed): void {
    const g = this.g
    if (!g) return
    this.t += dt
    g.setTransform(this.scale, 0, 0, this.scale, 0, 0)
    g.globalAlpha = 1
    g.fillStyle = FX_PAL.bg
    g.fillRect(0, 0, FX_W, FX_H)
    const def = this.def
    if (def) {
      const s: FxScreenState = { t: this.t, dt, ...feed, mem: this.mem }
      g.save()
      try {
        def.draw(g, s)
      } catch (err) {
        if (!warned.has(def)) {
          warned.add(def)
          console.error(`[fx] ${def.id} screen failed`, err)
        }
      }
      g.restore()
      g.setTransform(this.scale, 0, 0, this.scale, 0, 0)
      g.globalAlpha = 1
    }
    if (feed.bypass) drawBypass(g)
    if (this.opts.bars) drawBars(g, feed.params, feed.touched)
  }
}

/** a/b: the dry signal passes, the scene sleeps */
function drawBypass(g: CanvasRenderingContext2D): void {
  g.fillStyle = 'rgba(10, 11, 8, 0.66)'
  g.fillRect(0, 0, FX_W, FX_CONTENT_BOTTOM)
  g.font = '300 9px "Inter Tight Variable", "Inter Tight", Helvetica, Arial, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.strokeStyle = FX_PAL.value
  g.lineWidth = 1
  g.strokeRect(FX_W / 2 - 24.5, 66.5, 49, 15)
  g.fillStyle = FX_PAL.white
  g.fillText('BYPASS', FX_W / 2, 74.5)
}

/** the host's four encoder bars (y 146–160): hairline track, value fill, a tick at the value */
function drawBars(g: CanvasRenderingContext2D, p: FxParams, touched: readonly number[]): void {
  g.fillStyle = FX_PAL.bg
  g.fillRect(0, FX_CONTENT_BOTTOM, FX_W, FX_H - FX_CONTENT_BOTTOM)
  const w = 66
  const gap = (FX_W - 24 - w * 4) / 3
  for (let k = 0; k < 4; k++) {
    const x = 12 + k * (w + gap)
    const v = clamp01(p[k])
    const hot = clamp01(touched[k] ?? 0)
    g.fillStyle = '#23251f'
    g.fillRect(x, 152, w, 1)
    g.globalAlpha = 0.55 + 0.45 * hot
    g.fillStyle = ENC_COLORS[k]
    g.fillRect(x, 151.5, w * v, 2)
    g.globalAlpha = 1
    g.fillRect(x + w * v - 0.5, 149 - hot * 1.5, 1, 6 + hot * 1.5)
  }
}

// ---------------------------------------------------------------- idle feed

const fract = (x: number): number => x - Math.floor(x)
const hash = (n: number, k: number): number => fract(Math.sin(n * 12.9898 + k * 78.233) * 43758.5453)
const ease = (x: number): number => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2)

/** a slow, believable hand on the encoders: each one turns once per cycle, staggered */
export function idleFeed(def: FxDef, t: number, phase: number, out?: ScreenFeed): ScreenFeed {
  const f: ScreenFeed = out ?? {
    params: [0.5, 0.5, 0.5, 0.5],
    touched: [0, 0, 0, 0],
    level: 0,
    probe: null,
    bpm: 120,
    playing: true,
    master: false,
  }
  const cycle = 6
  for (let k = 0; k < 4; k++) {
    const d = def.params[k].default
    const u = t + phase + k * (cycle / 4)
    const n = Math.floor(u / cycle)
    const x = u - n * cycle
    const tgt = (m: number) => clamp01(d + (hash(m, k) - 0.5) * 0.5)
    f.params[k] = lerp(tgt(n - 1), tgt(n), ease(Math.min(1, x / 1.1)))
    f.touched[k] = x < 1.1 ? 0.7 : Math.max(0, 0.7 - (x - 1.1) / 1.6)
  }
  // a soft kick-ish envelope at 120 bpm
  const beat = fract((t + phase) * 2)
  f.level = 0.18 + 0.5 * Math.exp(-beat * 6)
  return f
}
