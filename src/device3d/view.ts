// the imperative core of <OP1Field3D/>: stage + model + look in a canvas it owns, the live screen texture, the
// animator and the pointer interaction. renders on demand — every frame only while the live screen is on or a
// part is moving (te's hero screen is a still: drawn once, then nothing); nothing at all offscreen or in a hidden tab.
import { usePower } from '../device/power'
import * as THREE from 'three'
import { useDevice } from '../device/state'
import { createAnimator, type Animator } from './anim'
import { createController, getVolume, subscribeVolume, type Controller, type Handlers } from './controls'
import { frameDetail } from './detail'
import { getFactories } from './factories'
import { createIconSet, type IconSet } from './icons'
import { createInteraction, type Interaction } from './interact'
import { createMeter, type Meter } from './meter'
import { createScreenTexture, type ScreenTexture } from './screenTexture'
import type { BuildOptions, Look, LookPreset, OP1Model, Stage } from './types'

/** device-pixel-ratio cap, and a cap on the drawing buffer (the post chain runs several passes over it). a moving
 *  frame costs ≈ 12 ms + 2.5 ms a megapixel on an m4 (measured, scene shading is most of it): 2.6 MP keeps a big host
 *  at a dpr of ~1.8 (msaa off, look/stage.ts) and its moving frames near 16 ms; a still frame is supersampled by the
 *  accumulation whatever the size */
const DPR_CAP = 2
const MAX_BUFFER_PX = 2.6e6
/** when a frame costs more than this, screen-only frames (nothing moving) run at half rate */
const HEAVY_MS = 14
/** dynamic resolution for sustained motion (a show, a knob drag, the home's idle fidgeting): when moving frames keep
 *  coming slower than SLOW_MS for MOTION_MS, the buffer steps down by STEP (each step reallocates the post chain: one
 *  hitch), not below MIN_SCALE or a dpr of 1. RESTORE_MS after the last moving frame it goes back to full size, so a
 *  still frame always refines at full resolution. a short press never changes the size */
const SLOW_MS = 21
const MOTION_MS = 500
const STEP = 0.8
const MIN_SCALE = 0.64
const RESTORE_MS = 900

/** 'auto' = the preset's framing; in squarish hosts 'studio' crops in like te's dark shot and 'stage' trims its
 *  margin (detail.ts). 'full' = always the stage's own whole-device framing */
export type Framing = 'auto' | 'full'

export interface ViewOptions {
  preset: LookPreset
  interactive: boolean
  showScreen: boolean
  /** te's product-shot screen (hero.ts) until the first press or the device store comes alive */
  hero?: boolean
  framing?: Framing
  quality?: 'high' | 'medium'
  /** who prints the key legends: the model's own atlas (default) or ours (icons.ts, white ink, alpha = coverage) */
  legends?: 'model' | 'own'
  handlers: () => Handlers
  /** the view broke after it was built (render threw / the context is gone for good) */
  onFail?: (err: unknown) => void
  /** the gpu context came back: the owner rebuilds the view */
  onRestored?: () => void
}

export interface DeviceView {
  readonly canvas: HTMLCanvasElement
  readonly stage: Stage
  readonly model: OP1Model
  setPreset(p: LookPreset): void
  setInteractive(on: boolean): void
  setShowScreen(on: boolean): void
  /** show te's product-shot screen until someone plays the device (a press, a turn, the store moving) */
  setHero(on: boolean): void
  setFraming(f: Framing): void
  /** override the preset's backdrop: a css colour, null = transparent (the page shows through), undefined = preset's.
   *  needs a stage that offers it (look/stage.ts does) */
  setBackground(c: string | null | undefined): void
  /** render the next frame even if nothing moved */
  invalidate(): void
  dispose(): void
}

// ------------------------------------------------------------ one live view at a time
// a page may hold several devices (home: the hero, the close-up, the studio band). at most one of them animates
// continuously — the live screen, moving parts, the vu leds: the one with the most of itself on screen, and a device
// a hand is playing keeps it for a while. the others draw a frame when something changes them (a resize, coming into
// view) and otherwise hold still, so two heavy renders never share an animation frame.

interface Seat {
  /** visible css px² (0 = offscreen) */
  area: number
  /** last local press / turn (performance.now) */
  touched: number
  /** the seat was won or lost: render / reschedule */
  wake(): void
}

const seats = new Set<Seat>()
let leader: Seat | null = null
/** a hand on a device keeps it live this long, whatever else scrolls into view */
const TOUCH_HOLD_MS = 4000
/** a new leader needs this much more of itself on screen than the current one (no flapping on a tie) */
const HYSTERESIS = 1.25

function elect(): void {
  const now = performance.now()
  let best: Seat | null = null
  let bestScore = 0
  for (const s of seats) {
    if (s.area <= 0) continue
    const score = s.area * (now - s.touched < TOUCH_HOLD_MS ? 8 : 1) * (s === leader ? HYSTERESIS : 1)
    if (score > bestScore) {
      best = s
      bestScore = score
    }
  }
  if (best === leader) return
  const old = leader
  leader = best
  old?.wake()
  best?.wake()
}

/** dev / tests: how many views are on the page and which one is live */
export function liveViewStats(): { views: number; leading: boolean } {
  return { views: seats.size, leading: leader !== null }
}

/** textures the stage's materials use but nobody here owns (module-level in three: see dispose) */
function sharedTextures(st: Stage): THREE.Texture[] {
  const out = new Set<THREE.Texture>()
  const props = st.renderer.properties
  st.scene.traverse((o) => {
    const mats = (o as THREE.Mesh).material
    for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
      const uniforms = (props.get(m) as { uniforms?: Record<string, { value?: unknown }> }).uniforms
      if (!uniforms) continue
      for (const k of ['dfgLUT', 'ltc_1', 'ltc_2']) {
        const t = uniforms[k]?.value as THREE.Texture | undefined
        if (t?.isTexture) out.add(t)
      }
    }
  })
  return [...out]
}

function reducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function defaultQuality(): 'high' | 'medium' {
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  return coarse ? 'medium' : 'high'
}

/** B16: how far the power switch slides between on and off (mm) */
const POWER_TRAVEL_MM = 1.4

/** builds everything inside `host` (appends its own canvas). throws when the stage / model / look cannot be built */
export function createDeviceView(host: HTMLElement, opts: ViewOptions): DeviceView {
  const canvas = document.createElement('canvas')
  canvas.className = 'op3-canvas'
  canvas.setAttribute('aria-hidden', 'true')
  host.appendChild(canvas)

  const f = getFactories()
  let stage: Stage | null = null
  let model: OP1Model | null = null
  let look: Look | null = null
  let icons: IconSet | null = null
  let screen: ScreenTexture | null = null
  let dirty = true
  let raf = 0

  const invalidate = (): void => {
    dirty = true
    schedule()
  }
  // set below; invalidate may fire from icon loads before the loop exists
  let schedule = (): void => undefined

  try {
    stage = f.createStage(canvas, opts.preset)
    const maxAniso = stage.renderer.capabilities.getMaxAnisotropy?.() ?? 4
    // key legends: the model prints its own (model/icons.ts atlas); 'own' hands it ours (icons.ts) instead
    let iconTexture: BuildOptions['iconTexture']
    if (opts.legends === 'own') {
      const set = (icons = createIconSet({ anisotropy: Math.min(8, maxAniso), onChange: () => invalidate() }))
      iconTexture = (id) => set.get(id)
    }
    model = f.buildOP1Model({ iconTexture, quality: opts.quality ?? defaultQuality() })
    look = f.createLook(stage)
    if (!model.root.parent) stage.scene.add(model.root)
    look.apply(model.root)
    screen = createScreenTexture()
    look.setScreenTexture(screen.texture)
  } catch (err) {
    screen?.dispose()
    try {
      look?.dispose()
      model?.dispose()
      icons?.dispose()
      stage?.dispose()
      stage?.renderer.forceContextLoss()
    } catch {
      /* half-built */
    }
    canvas.remove()
    throw err
  }

  const st = stage
  const md = model
  const lk = look
  const sc = screen
  const ic = icons as IconSet | null
  const reduced = reducedMotion()
  const anim: Animator = createAnimator(md, getVolume, { reducedMotion: reduced })
  // hero: te's product-shot screen until the device is played. the first press / turn on this device, or the device
  // store coming alive (a show, midi, the svg device), hands the screen to the live device for good
  let heroWanted = !!opts.hero
  // a device that is already alive (a show running, a page someone has been playing) shows itself from the start
  const s0 = useDevice.getState()
  let heroDismissed = s0.playing || s0.recording || (s0.view !== 'idle' && s0.view !== 'boot')
  const syncHero = (): void => {
    const on = heroWanted && !heroDismissed
    if (sc.hero === on) return
    sc.setHero(on)
    invalidate()
  }
  const dismissHero = (): void => {
    if (heroDismissed) return
    heroDismissed = true
    syncHero()
  }
  // this view's place in the one-live-view rule (wake is set once the loop exists)
  const seat: Seat = { area: 0, touched: 0, wake: () => undefined }
  seats.add(seat)
  const leads = (): boolean => leader === seat
  const touch = (): void => {
    seat.touched = performance.now()
    if (!leads()) elect()
  }
  const base = createController(opts.handlers)
  const ctl: Controller = {
    ...base,
    button(id, down) {
      if (down) {
        touch()
        dismissHero()
      }
      base.button(id, down)
    },
    keyPress(index, pointerId) {
      touch()
      dismissHero()
      base.keyPress(index, pointerId)
    },
    latch(id) {
      touch()
      dismissHero()
      base.latch(id)
    },
    encoderDown(color) {
      touch()
      dismissHero()
      base.encoderDown(color)
    },
    encoder(color, value, dragging) {
      touch()
      dismissHero()
      base.encoder(color, value, dragging)
    },
    volume(value) {
      touch()
      base.volume(value)
    },
  }
  let framing: Framing = opts.framing ?? 'auto'
  let showScreen = opts.showScreen
  sc.setOn(showScreen)
  syncHero()
  /** vu leds (after look.apply: lit segments are copies of the look's led material) */
  let meter: Meter | null = null
  try {
    meter = createMeter(md)
  } catch (err) {
    console.warn('[op1 3d] no level meter', err)
  }

  // ------------------------------------------------------------ sizing

  let cssW = 0
  let cssH = 0
  let interactionRef: Interaction | null = null
  /** dynamic resolution (1 = full) */
  let scale = 1
  const box = new THREE.Box3()
  const pa = new THREE.Vector3()
  const pb = new THREE.Vector3()
  const fitScreen = (dpr: number): void => {
    // the display's width on screen in device pixels (its wider edge: an angled camera draws the near one longer)
    // → the oled backing store
    st.camera.updateMatrixWorld()
    box.setFromObject(md.screen)
    if (box.isEmpty()) return
    const cy = (box.min.y + box.max.y) / 2
    let ndc = 0
    for (const z of [box.min.z, box.max.z]) {
      pa.set(box.min.x, cy, z).project(st.camera)
      pb.set(box.max.x, cy, z).project(st.camera)
      ndc = Math.max(ndc, Math.abs(pb.x - pa.x))
    }
    sc.fit((ndc / 2) * cssW * dpr)
  }
  const resize = (): void => {
    const r = host.getBoundingClientRect()
    const w = Math.max(1, Math.round(r.width))
    const h = Math.max(1, Math.round(r.height))
    const dpr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, DPR_CAP, Math.sqrt(MAX_BUFFER_PX / (w * h))))
    cssW = w
    cssH = h
    st.resize(w, h, scale < 1 ? Math.max(Math.min(dpr, 1), dpr * scale) : dpr)
    st.frame(md)
    // a squarish host: studio crops in like te's dark shot, stage keeps every key but drops most of the margin
    if (framing === 'auto' && st.preset !== 'product')
      frameDetail(st.camera, md, w / h, st.preset === 'studio' ? 'crop' : 'fill')
    fitScreen(dpr)
    interactionRef?.refresh()
    invalidate()
  }

  // ------------------------------------------------------------ loop

  let visible = true
  // the stage refines a still frame on its own timer (look/stage.ts): only while this device can be seen, so a page's
  // offscreen devices (home's lower bands at load) leave the gpu to the one in view; the count is kept for later
  const refinement = (st as Stage & { refinement?: { auto: boolean } }).refinement
  const syncRefine = (): void => {
    if (refinement) refinement.auto = visible && !document.hidden
  }
  let lost = false
  let failed = false
  let last = 0
  let heavy = false
  /** dev readouts (window.__op3views) */
  const stats = { renders: 0, lastMs: 0, avgMs: 0 }
  let tick = 0

  const render = (): void => {
    const t0 = performance.now()
    st.render()
    const cost = performance.now() - t0
    heavy = cost > HEAVY_MS
    // the canvas fades in on its first picture (op1field3d.css): no blank-to-device pop when the chunk arrives
    if (stats.renders++ === 0) canvas.classList.add('is-on')
    stats.lastMs = cost
    stats.avgMs += (cost - stats.avgMs) * 0.1
  }

  // sustained-motion pacing (see SLOW_MS): the gap between two moving frames in a row is the frame time the gpu allows
  let motionStart = 0
  let lastMove = 0
  let motionGap = 0
  let restoreTimer = 0
  const pace = (now: number): void => {
    const gap = lastMove ? now - lastMove : 0
    if (!lastMove || gap > 120) {
      motionStart = now
      motionGap = 1000 / 60
    } else motionGap += (gap - motionGap) * 0.2
    lastMove = now
    if (now - motionStart > MOTION_MS && motionGap > SLOW_MS && scale > MIN_SCALE) {
      scale = Math.max(MIN_SCALE, scale * STEP)
      motionStart = now
      motionGap = 1000 / 60
      resize()
    }
    if (scale < 1) {
      window.clearTimeout(restoreTimer)
      restoreTimer = window.setTimeout(() => {
        restoreTimer = 0
        if (failed || scale === 1) return
        scale = 1
        lastMove = 0
        resize()
      }, RESTORE_MS)
    }
  }

  const frame = (now: number): void => {
    raf = 0
    if (failed || lost) return
    // slow frames still settle in real time (the springs sub-step); a long stall does not fling parts
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60
    last = now
    const lead = leads()
    try {
      if (!lead) {
        // another device on the page is the live one: draw what changed this view (a resize, coming into view, a
        // lost lead) as one still frame — parts where the store has them, the screen as it is now — and hold
        last = 0
        if (dirty) {
          dirty = false
          anim.snap(now)
          if (showScreen && !sc.still) sc.draw(now)
          st.renderer.shadowMap.needsUpdate = true
          render()
        }
        return
      }
      const partsMoved = anim.update(now, dt)
      let moved = partsMoved
      if (meter?.update(now)) moved = true
      tick++
      // a still screen (the hero, once painted) needs no frames: the stage refines the rest alone
      const screenLive = showScreen && !sc.still
      const screenFrame = screenLive && (!heavy || tick % 2 === 0)
      if (screenFrame) sc.draw(now)
      if (moved || dirty || screenFrame) {
        if (moved) st.renderer.shadowMap.needsUpdate = true
        dirty = false
        render()
      }
      // only moving parts restart the full render (the leds and the screen are drawn over the settled frame)
      if (partsMoved) pace(now)
      else lastMove = 0
    } catch (err) {
      failed = true
      console.error('[op1 3d] render failed', err)
      opts.onFail?.(err)
      return
    }
    if (anim.busy || (showScreen && !sc.still) || meter?.active) schedule()
    else last = 0
  }
  schedule = (): void => {
    if (!raf && visible && !lost && !failed && !document.hidden && cssW > 0) raf = requestAnimationFrame(frame)
  }
  seat.wake = () => invalidate()
  const stop = (): void => {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    last = 0
  }

  // ------------------------------------------------------------ wiring

  const interaction: Interaction = (interactionRef = createInteraction({
    el: canvas,
    camera: () => st.camera,
    model: md,
    ctl,
    anim,
    invalidate,
  }))
  interaction.setEnabled(opts.interactive)
  canvas.style.touchAction = 'manipulation'

  // only the parts the 3d device shows wake the loop (the store changes far more often during playback); a view that
  // is not the live one stays asleep
  const unsubDevice = useDevice.subscribe((s, prev) => {
    if (leads() && (s.keys !== prev.keys || s.buttons !== prev.buttons || s.encoders !== prev.encoders)) schedule()
    if (
      s.keys !== prev.keys ||
      s.buttons !== prev.buttons ||
      s.encoders !== prev.encoders ||
      s.view !== prev.view ||
      s.mode !== prev.mode ||
      s.track !== prev.track ||
      s.playing !== prev.playing ||
      s.recording !== prev.recording
    )
      dismissHero()
  })
  // the volume knob is one value for every device on the page: the others redraw it as a still
  const unsubVolume = subscribeVolume(() => (leads() ? schedule() : invalidate()))
  // B16: the power switch slides up (on) / down (off) with the device's power
  const powerRest = md.power ? md.power.position.y : 0
  const placePower = (on: boolean): void => {
    if (!md.power) return
    md.power.position.y = powerRest - (on ? 0 : POWER_TRAVEL_MM)
    md.power.updateMatrix()
    invalidate()
  }
  placePower(usePower.getState().on)
  const unsubPower = usePower.subscribe((p, prev) => {
    if (p.on !== prev.on) placePower(p.on)
  })

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null
  ro?.observe(host)
  const onWinResize = (): void => resize()
  if (!ro) window.addEventListener('resize', onWinResize)
  // visibility drives both the pause and the live-view election (how much of the device is on screen)
  const THRESHOLDS = Array.from({ length: 21 }, (_, i) => i / 20)
  const io =
    typeof IntersectionObserver === 'function'
      ? new IntersectionObserver(
          (entries) => {
            const e = entries[entries.length - 1]
            const was = visible
            visible = e ? e.isIntersecting : true
            syncRefine()
            seat.area = e && e.isIntersecting ? Math.max(1, e.intersectionRect.width * e.intersectionRect.height) : 0
            if (visible && !was) invalidate()
            else if (!visible) stop()
            elect()
          },
          { rootMargin: '64px', threshold: THRESHOLDS },
        )
      : null
  if (io) io.observe(host)
  else {
    seat.area = 1
    elect()
  }
  const onVis = (): void => {
    syncRefine()
    if (document.hidden) stop()
    else invalidate()
  }
  document.addEventListener('visibilitychange', onVis)
  // a different screen (dpr) re-sizes the buffer
  let dprQuery: MediaQueryList | null = null
  const onDpr = (): void => {
    resize()
    watchDpr()
  }
  const watchDpr = (): void => {
    dprQuery?.removeEventListener('change', onDpr)
    if (typeof window.matchMedia !== 'function') return
    dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
    dprQuery.addEventListener('change', onDpr)
  }
  watchDpr()

  const onLost = (e: Event): void => {
    e.preventDefault() // ask for it back
    lost = true
    stop()
  }
  const onRestored = (): void => {
    if (opts.onRestored) opts.onRestored()
    else {
      lost = false
      invalidate()
    }
  }
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onRestored)

  // textures that fill in after the build (the model's legend atlas waits for images and the ui font): the loop is
  // on demand, so watch their versions for a while and render when one moves
  const watched: THREE.Texture[] = []
  md.root.traverse((o) => {
    const mats = (o as THREE.Mesh).material
    for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
      for (const v of Object.values(m as unknown as Record<string, unknown>)) {
        const t = v as THREE.Texture | null
        if (t && t.isTexture && t !== sc.texture && !watched.includes(t)) watched.push(t)
      }
    }
  })
  const versions = (): number => watched.reduce((a, t) => a + t.version, 0)
  let seen = versions()
  const watchEnd = performance.now() + 10000
  const watchTimer = window.setInterval(() => {
    const v = versions()
    if (v !== seen) {
      seen = v
      invalidate()
    }
    if (performance.now() > watchEnd) window.clearInterval(watchTimer)
  }, 200)
  void document.fonts?.ready.then(() => invalidate())
  // the model's printed legends resolve later (model/index.ts OP1ModelExt.ready)
  void (md as OP1Model & { ready?: Promise<unknown> }).ready?.then(
    () => invalidate(),
    () => undefined,
  )
  // sound with the loop asleep (screen off or still, nothing moving): a cheap poll wakes it for the meter
  const meterPoll = meter
    ? window.setInterval(() => {
        if (!raf && visible && leads() && !document.hidden && meter?.wake(performance.now())) schedule()
      }, 120)
    : 0

  anim.snap(performance.now())
  // dev only: poke at live views from the console / the dev harness
  const loopState = () => ({
    visible,
    raf,
    lost,
    failed,
    dirty,
    cssW,
    cssH,
    lead: leads(),
    area: Math.round(seat.area),
    hidden: document.hidden,
    scale,
    motionGap: Math.round(motionGap),
  })
  const debug = import.meta.env.DEV
    ? {
        stats,
        stage: st,
        model: md,
        screen: sc,
        project: interaction.project,
        pick: interaction.pick,
        invalidate,
        meter,
        look: lk,
        loopState,
      }
    : null
  type DebugWin = { __op3views?: Set<unknown> }
  if (debug) ((window as DebugWin).__op3views ??= new Set()).add(debug)
  resize()

  let disposed = false
  return {
    canvas,
    stage: st,
    model: md,
    setPreset(p) {
      if (p === st.preset) return
      st.setPreset(p)
      resize()
    },
    setInteractive(on) {
      interaction.setEnabled(on)
    },
    setShowScreen(on) {
      if (on === showScreen) return
      showScreen = on
      sc.setOn(on)
      invalidate()
    },
    setHero(on) {
      heroWanted = on
      syncHero()
    },
    setFraming(f) {
      if (f === framing) return
      framing = f
      resize()
    },
    setBackground(c) {
      const s = st as Stage & { setBackground?: (c: string | null | undefined) => void }
      if (typeof s.setBackground !== 'function') return
      s.setBackground(c)
      invalidate()
    },
    invalidate,
    dispose() {
      if (disposed) return
      disposed = true
      seats.delete(seat)
      if (leader === seat) {
        leader = null
        elect()
      }
      if (debug) (window as DebugWin).__op3views?.delete(debug)
      stop()
      failed = true
      window.clearInterval(watchTimer)
      window.clearTimeout(restoreTimer)
      if (meterPoll) window.clearInterval(meterPoll)
      ro?.disconnect()
      io?.disconnect()
      window.removeEventListener('resize', onWinResize)
      document.removeEventListener('visibilitychange', onVis)
      dprQuery?.removeEventListener('change', onDpr)
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      unsubDevice()
      unsubVolume()
      unsubPower()
      interaction.dispose()
      anim.dispose()
      meter?.dispose()
      // three keeps some textures at module level (the dfg lut of the standard / physical materials, the area
      // lights' ltc tables). every renderer that uploads one hangs a dispose listener on it, which renderer.dispose()
      // does not remove: the listener keeps this renderer — programs, info, everything — alive for good (a leak per
      // view, measured: +4 renderers a round trip home ⇄ perform). find them while the materials still know their
      // uniforms; disposing them after the renderer drops the listeners (live views re-upload on their next frame)
      const shared = sharedTextures(st)
      try {
        if (md.root.parent) md.root.parent.remove(md.root)
        sc.dispose()
        lk.dispose()
        md.dispose()
        ic?.dispose()
        st.dispose()
        shared.forEach((t) => t.dispose())
      } catch (err) {
        console.warn('[op1 3d] dispose', err)
      }
      try {
        st.renderer.forceContextLoss()
      } catch {
        /* already gone */
      }
      canvas.remove()
    },
  }
}
