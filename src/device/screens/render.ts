// one oled renderer per <OP1Screen/>: reads the device store + audio analysers each frame (no react),
// integrates the animation state and draws the current view. views cut over instantly, like the device.
import type { ScreenView } from '../../core/types'
import { ENCODERS } from '../../core/types'
import { audio } from '../../audio/engine'
import { transport } from '../../audio/transport'
import {
  deviceSong,
  encoderValueAt,
  interpolatedStep,
  syntheticLevel,
  trackSynthetic,
  useDevice,
  useDeviceAnim,
} from '../state'
import { FX_PAL } from '../../fx/ui'
import { H, W, clamp, createMemory, type Frame, type ScreenMemory } from './draw'
import { fillPage } from './pages'
import { songInfo } from './song'
import { drawWalk } from './browser'
import { bubbleTrack, drawCountIn, drawModeBubble, drawUndo } from './overlays'
import { browserWalk, countIn, createMoments, heldMode, shiftGestures, undoShowing } from './moments'
import { reels } from './reels'
import { drawOpenBrowser, drawPresetOverlays } from './presets'
import { drawSeqBrowser } from './seq/index'
import { tapeHead } from '../tape/runtime'
import { drawTape, tickTape } from './tape'
import { BOOT_MS, drawBoot, drawEncoderStrip, drawView, engineOf } from './views'

/** the manual's screen black (a touch warm, not pure black) */
const SCREEN_BG = FX_PAL.bg
const WAVE_N = 256
const BANDS = 64
const SPEC_BINS = 512

/** a full-screen layer over the view (parity B8: the sound path, the master effect browser), set by the device
 *  layer so the screens stay free of its imports. returns true when it drew */
let overlay: ((ctx: CanvasRenderingContext2D, f: Frame) => boolean) | null = null

export function setScreenOverlay(f: ((ctx: CanvasRenderingContext2D, f: Frame) => boolean) | null): void {
  overlay = f
}

/** more layers over the view (parity B11/B12: input / output / com screens, help, the tape browser, the screen's
 *  brightness). `always` layers draw over browsers and count-ins too */
const layers: { f: (ctx: CanvasRenderingContext2D, f: Frame) => boolean; always: boolean }[] = []

export function addScreenOverlay(f: (ctx: CanvasRenderingContext2D, f: Frame) => boolean, always = false): void {
  if (!layers.some((l) => l.f === f)) layers.push({ f, always })
}

/** the boot animation plays once per page load (on the first screen that actually draws) */
let bootedOnce = false

// B16: the power switch (device/power.ts): off = a dark screen, on = the boot from the switch's moment
let power: (() => { on: boolean; bootAt: number }) | null = null

export function setPowerSource(f: (() => { on: boolean; bootAt: number }) | null): void {
  power = f
}

export interface ScreenRenderer {
  /** draw one frame into a backing store of bw × bh device pixels */
  draw(ctx: CanvasRenderingContext2D, bw: number, bh: number, nowMs: number): void
  /** the integrators (dev harnesses read reel angles off it) */
  memory(): ScreenMemory
}

function reducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/** dev harness pages render shots from t = 0: they skip the boot unless they ask for it (?boot=1) */
function devHarness(): boolean {
  if (typeof location === 'undefined') return false
  return location.pathname.includes('/dev/') && !/[?&]boot=1\b/.test(location.search)
}

const quietKeys = typeof location !== 'undefined' && location.pathname.endsWith('/dev/screens.html')

export function createScreenRenderer(): ScreenRenderer {
  const mem = createMemory()
  const moments = createMoments()
  const rawWave = new Float32Array(1024)
  const rawSpec = new Uint8Array(SPEC_BINS)
  const wave = new Float32Array(WAVE_N)
  const spec = new Float32Array(BANDS)
  const levels = new Float32Array(4)
  const hits = new Float32Array(24)
  const pv = new Float32Array(4)
  const pt = new Float32Array(4)
  const onsetKeys = new Int8Array(8)
  const onsetVel = new Float32Array(8)
  let onsets = 0
  const reduced = reducedMotion()
  let level = 0
  let prevKeys: Partial<Record<number, number>> = {}
  let lastKeyAt = -1e9
  let last = 0
  let bootStart = -1
  let wantBoot = !bootedOnce && !reduced && !devHarness()
  let powerBoot = -1

  // ---------------------------------------------------------------- inputs

  function readLevels(now: number): void {
    let lv: ArrayLike<number> | null = null
    try {
      lv = audio?.getLevels?.() ?? null
    } catch {
      lv = null
    }
    let master = syntheticLevel(now)
    for (let i = 0; i < 4; i++) {
      const raw = lv && Number.isFinite(lv[i]) ? Math.sqrt(Math.max(0, lv[i])) * 1.15 : 0
      const target = clamp(Math.max(raw, trackSynthetic(i as 0 | 1 | 2 | 3, now)))
      levels[i] += (target - levels[i]) * (target > levels[i] ? 0.5 : 0.1)
      if (levels[i] > master) master = levels[i]
    }
    master = clamp(master)
    level += (master - level) * (master > level ? 0.5 : 0.08)
  }

  function readWave(): void {
    let n = 0
    try {
      if (audio?.readWaveform) {
        rawWave.fill(Number.NaN)
        audio.readWaveform(rawWave)
        while (n < rawWave.length && Number.isFinite(rawWave[n])) n++
        let energy = 0
        for (let i = 0; i < n; i += 8) energy += Math.abs(rawWave[i])
        if (energy < 1e-4) n = 0
      }
    } catch {
      n = 0
    }
    if (n >= 32) {
      for (let i = 0; i < WAVE_N; i++) wave[i] = clamp(rawWave[Math.floor((i / WAVE_N) * n)], -1, 1)
      return
    }
    // no analyser: a soft synthetic wave that follows the level
    const p = mem.phase
    for (let i = 0; i < WAVE_N; i++) {
      const u = i / WAVE_N
      wave[i] =
        level * (0.62 * Math.sin((u * 3 + p * 0.5) * Math.PI * 2) + 0.24 * Math.sin((u * 7.3 + p * 0.9) * Math.PI * 2))
    }
  }

  function readSpec(): void {
    let any = false
    try {
      if (audio?.readSpectrum) {
        rawSpec.fill(0)
        audio.readSpectrum(rawSpec)
        for (let i = 0; i < SPEC_BINS; i += 4) if (rawSpec[i] > 0) any = true
      }
    } catch {
      any = false
    }
    if (any) {
      for (let b = 0; b < BANDS; b++) {
        const lo = Math.max(1, Math.floor(Math.pow(SPEC_BINS, b / BANDS)))
        const hi = Math.max(lo + 1, Math.floor(Math.pow(SPEC_BINS, (b + 1) / BANDS)))
        let mx = 0
        for (let i = lo; i < hi && i < SPEC_BINS; i++) if (rawSpec[i] > mx) mx = rawSpec[i]
        const v = mx / 255
        spec[b] += (v - spec[b]) * (v > spec[b] ? 0.6 : 0.15)
      }
      return
    }
    const p = mem.phase
    for (let b = 0; b < BANDS; b++) {
      const v = level * clamp(0.95 - b / 75) * (0.55 + 0.45 * Math.sin(b * 0.9 + p * 3))
      spec[b] += (v - spec[b]) * 0.25
    }
  }

  function readHits(keys: Partial<Record<number, number>>, now: number, dt: number): void {
    const decay = Math.exp(-dt * 5)
    onsets = 0
    for (let i = 0; i < 24; i++) {
      const v = keys[i]
      if (v !== undefined && prevKeys[i] !== v) {
        hits[i] = Math.max(hits[i], 0.45 + 0.55 * clamp(v / 127))
        lastKeyAt = now
        if (onsets < onsetKeys.length) {
          onsetKeys[onsets] = i
          onsetVel[onsets] = clamp(v / 127)
          onsets++
        }
      }
      hits[i] = v !== undefined ? Math.max(hits[i] * decay, 0.35) : hits[i] * decay
      if (hits[i] < 0.005) hits[i] = 0
    }
    prevKeys = keys
  }

  function audibleStep(playing: boolean, tapePosition: number, len: number, now: number): number {
    // the device's tape player runs the head (rewind / fast forward held, reverse play)
    const run = tapeHead()
    if (run !== null) return run
    try {
      if (transport?.playing) {
        const p = transport.position()
        if (Number.isFinite(p)) return Math.max(0, p)
      }
    } catch {
      /* transport not ready */
    }
    if (playing || !len) return interpolatedStep(now)
    return clamp(tapePosition) * len
  }

  // ---------------------------------------------------------------- frame

  function draw(ctx: CanvasRenderingContext2D, bw: number, bh: number, now: number): void {
    const dt = last ? clamp((now - last) / 1000, 0, 0.1) : 1 / 60
    last = now
    const s = useDevice.getState()
    const anim = useDeviceAnim.getState()
    const song = deviceSong()
    const info = songInfo(song)

    readLevels(now)
    readWave()
    readSpec()
    readHits(s.keys, now, dt)

    const enc = { blue: 0, green: 0, white: 0, orange: 0 }
    for (const e of ENCODERS) enc[e] = encoderValueAt(e, now)

    const f: Frame = {
      t: now / 1000,
      dt,
      now,
      s,
      anim,
      enc,
      level,
      levels,
      wave,
      spec,
      song,
      info,
      step: audibleStep(s.playing, s.tapePosition, info?.len ?? 0, now),
      hits,
      sinceKey: (now - lastKeyAt) / 1000,
      pv,
      pt,
      onsets,
      onsetKeys,
      onsetVel,
      engine: '',
    }
    f.engine = engineOf(f)

    // integrators: the tape reels run whatever the screen shows, so a coast or a spin carries across a cut
    tickTape(f, mem)
    mem.reelSpeed = reels(mem).v
    const pace = reduced ? 0.35 : 1
    mem.phase += dt * (1 + level * 2.5) * pace
    mem.spin += dt * (0.6 + level * 1.4) * pace
    mem.lfo += dt * (0.2 + enc.blue * 2.4) * pace

    // B16: switched off: the screen is dark; switched on: the boot plays from the switch
    const pw = power?.()
    if (pw && !pw.on) {
      ctx.setTransform(bw / W, 0, 0, bh / H, 0, 0)
      ctx.globalAlpha = 1
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, W, H)
      return
    }
    if (pw && pw.bootAt >= 0 && pw.bootAt !== powerBoot) {
      powerBoot = pw.bootAt
      bootStart = pw.bootAt
      wantBoot = true
    }
    // which view: boot first (once), then the device's view; a change is a hard cut (the field never cross-fades)
    if (wantBoot && bootStart < 0) bootStart = now
    const bootP = bootStart >= 0 ? (now - bootStart) / BOOT_MS : 2
    if (bootStart >= 0 && now - bootStart > 300) bootedOnce = true
    if (bootP >= 1) wantBoot = false
    const view: ScreenView = bootP < 1 ? 'boot' : s.view

    ctx.setTransform(bw / W, 0, 0, bh / H, 0, 0)
    ctx.globalAlpha = 1
    ctx.lineCap = 'butt'
    ctx.fillStyle = SCREEN_BG
    ctx.fillRect(0, 0, W, H)
    paint(ctx, view, f, bootP)
  }

  function paint(ctx: CanvasRenderingContext2D, view: ScreenView, f: Frame, bootP: number): void {
    if (view === 'boot') {
      if (bootP < 2) drawBoot(ctx, Math.min(1, bootP))
      else drawView(ctx, view, f, mem)
      return
    }
    fillPage(f, view)
    // a count-in takes the tape screen with the deck already red; a browser walk stands in for the page
    const beats = countIn(moments, f)
    const armed = shiftGestures(moments, f)
    const walk = browserWalk(moments, f, view)
    const onTape = view === 'tape' || view === 'idle'
    ctx.save()
    const browsing = beats <= 0 && !(armed && onTape) && (drawOpenBrowser(ctx, f.now) || drawSeqBrowser(ctx, f.now))
    if (browsing) {
      /* a browser opened by hand (shift + 1–8 / T1 / T3 / T4) */
    } else if (beats > 0 || (armed && onTape)) drawTape(ctx, f, mem, { red: true })
    else if (walk && drawWalk(ctx, walk, f.now)) {
      /* the browser is up */
    } else {
      if (walk) moments.walk = null
      drawView(ctx, view, f, mem)
    }
    ctx.restore()
    // canvas state hygiene: views may leave dashes / alpha behind
    ctx.globalAlpha = 1
    ctx.setLineDash([])
    // the knob bars belong to the effect screens (the fx contract keeps y 146–160 for them); every other page
    // uses the full screen like the field does and shows its knobs in its own illustration
    if (!walk && !browsing && beats <= 0 && (view === 'fx' || (view === 'master' && f.anim.masterPage === 'fx')))
      drawEncoderStrip(ctx, f)
    if (!browsing) drawPresetOverlays(ctx, f)
    if (!browsing && beats <= 0 && overlay) {
      try {
        overlay(ctx, f)
      } catch {
        /* a broken layer never takes the screen down */
      }
      ctx.globalAlpha = 1
    }
    for (const l of layers) {
      if (!l.always && (browsing || beats > 0)) continue
      try {
        l.f(ctx, f)
      } catch {
        /* a broken layer never takes the screen down */
      }
      ctx.globalAlpha = 1
      ctx.setLineDash([])
    }
    if (beats > 0) drawCountIn(ctx, beats)
    else if (onTape && undoShowing(f)) drawUndo(ctx)
    // the help / mode bubble, over everything while a mode key is held (the shared shot harness never releases
    // the store's implied key presses, so it stays quiet there)
    const held = quietKeys ? null : heldMode(moments, f)
    if (held) drawModeBubble(ctx, held, bubbleTrack(f, held))
    ctx.globalAlpha = 1
  }

  return { draw, memory: () => mem }
}
