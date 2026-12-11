// the stage: renderer, scene, lights, environment, shadows (pcss), contact shadow, post (msaa scene, gtao, still-frame
// refinement, live overlay, selective glow, tone curve) and camera framing.
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js'
import type { LookPreset, OP1Model, Stage } from '../types'
import { buildEnvironment } from './env'
import { PRESETS, dirFrom, type PresetSpec } from './presets'
import { AREA_MAX, createSharedUniforms, type SharedUniforms } from './shaders'
import { fitCamera, modelBoxes, type ModelBoxes } from './framing'
import { createTonePass, invTone, TONE_LINEAR_MAX } from './output'
import {
  AccumPass,
  MotionTracker,
  MsaaScenePass,
  OverlayPass,
  SCREEN_LAYER,
  halton,
  rectArea,
  signature,
} from './accum'
import { GlowPass } from './glow'
import { ContactShadow } from './contact'
/** frames averaged for a still image */
const ACCUM_FRAMES = 24
/** …and for a big or dense drawing buffer: there a pixel is a fraction of the soft shadows' penumbra and the grain, so
 *  each pixel sees fewer distinct rays per frame — 24 frames left the 4096² product shot (a 2048² buffer, the view's
 *  cap) with stippled shadows and a speckled outline, though their means were right. ≤ 2 MP: 24 frames; from 3.5 MP
 *  (or a dpr over 1.5): 56; linear between */
function accumFramesFor(cssW: number, cssH: number, dpr: number): number {
  const mp = (cssW * cssH * dpr * dpr) / 1e6
  if (mp >= 3.5 || dpr > 1.5) return 56
  if (mp <= 2) return ACCUM_FRAMES
  return Math.round(ACCUM_FRAMES + ((mp - 2) / 1.5) * (56 - ACCUM_FRAMES))
}
/** soft-shadow budget of a moving frame: light directions, steps per ray, probe rays (still frames: 8, 8, 12) */
const PCSS_MOTION = [4, 5, 8] as const
/** gtao buffer size relative to the frame (moving frames; the refinement's frames take a full-size one, see aoFine) */
const AO_SCALE = 0.5
/** linear resolution of a moving frame on a dense buffer (dpr ≥ MOTION_DPR): ~56 % of the pixels. the scene's
 *  shading is per-pixel bound (2.6 MP at dpr 1.73: ~10 ms of a ~14 ms frame), and a moving frame is shown once */
const MOTION_SCALE = 0.7
const MOTION_DPR = 1.5
/** the full-size ao for still frames: up to this many pixels (the half-size one's bilinear lookup steps along the foot
 *  of every dome in a close view; full size it is clean) */
const AO_FINE_MAX_PX = 4.2e6
/** moving parts covering more of the frame than this restart it whole (the cheap moving-frame path) */
const LOCAL_MAX_AREA = 0.3

/** the stage with the extras the look (and the component, optionally) can use */
export interface LookStage extends Stage {
  readonly shared: SharedUniforms
  /** the active preset's numbers */
  readonly spec: PresetSpec
  /** shadow-casting key light */
  readonly key: THREE.SpotLight
  /** the plastics' own environment (presets with env.fill), else null: the look gives it to the plastic family */
  readonly fillEnvironment: THREE.Texture | null
  /** override the preset background: a css colour, or null for a transparent canvas; undefined = preset's */
  setBackground(c: string | null | undefined): void
  /** listen to preset changes (the look retunes its materials); returns an unsubscribe */
  onPreset(fn: (p: LookPreset, spec: PresetSpec) => void): () => void
  /** turn post-processing off (plain render, faster) or back on */
  setQuality(q: 'high' | 'low'): void
  /** re-read the preset numbers after PRESETS was edited at runtime (rebuilds the environment) */
  refresh(): void
  /** still-frame refinement: frames averaged so far / target. the stage refines by itself on animation frames
   *  after a render() while nothing changes; set false to render exactly one frame per render() call */
  readonly refinement: { frames: number; target: number; auto: boolean }
  /** the post chain (dev tools: timing, toggling passes) */
  readonly post: EffectComposer
}

let areaLibReady = false

export function createStage(canvas: HTMLCanvasElement, preset: LookPreset): LookStage {
  if (!areaLibReady) {
    RectAreaLightUniformsLib.init()
    areaLibReady = true
  }
  // no multisampled canvas: the last pass is a full-screen quad (the scene's edges are anti-aliased in the chain), so
  // a multisampled default framebuffer would only cost memory and a resolve every frame
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: true,
    powerPreference: 'high-performance',
  })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  // tone mapping happens in our own output pass (output.ts)
  renderer.toneMapping = THREE.NoToneMapping
  renderer.shadowMap.enabled = true
  // basic = raw depth in a sampler2D; the look's materials replace the lookup with pcss (shaders.ts)
  renderer.shadowMap.type = THREE.BasicShadowMap

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(20, 16 / 9, 10, 5000)
  camera.layers.enable(0)
  camera.layers.disable(SCREEN_LAYER)
  const shared = createSharedUniforms()
  shared.uMicroTex.value.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy())

  // key light (shadows), area lights (sheen on metal / glass / caps), set per preset
  const key = new THREE.SpotLight('#ffffff', 1, 0, Math.PI / 8, 1, 2)
  key.castShadow = true
  // 4096² over a frustum hugging the unit: ≤ 0.1 mm a texel in the product shot, so the 1.6 mm cap shadows the shaft
  // top and the contact shadow starts at the shaft. the soft shadows bias by the texel themselves (shaders.ts)
  const maxTex = renderer.capabilities.maxTextureSize
  key.shadow.mapSize.setScalar(Math.min(4096, maxTex))
  key.shadow.bias = 0
  // 0.15 mm (1.5 texels in the dark looks): the concave flare at a dome's foot otherwise leaked a lit ring between its
  // own wall's shadow and the plinth's (the 45° profile off a black key's base read 63 / 69 / 77 / 55 into the corner;
  // at 0.15: 63 / 60 / 55 / 51, then the cast shadow's rise)
  key.shadow.normalBias = 0.15
  // lights live on the overlay layer too (three only collects lights the camera's layers see)
  key.layers.enable(SCREEN_LAYER)
  scene.add(key, key.target)
  const areas: THREE.RectAreaLight[] = []
  const contact = new ContactShadow()
  scene.add(contact.mesh)

  // post
  const size = new THREE.Vector2(1, 1)
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
  const composer = new EffectComposer(renderer, rt)
  const renderPass = new MsaaScenePass(scene, camera, 4)
  // ao first: it renders its own normals + depth, and the materials read its result for their fill only
  const gtao = new GTAOPass(scene, camera, 1, 1)
  gtao.output = GTAOPass.OUTPUT.Off
  gtao.needsSwap = false
  shared.uAoTex.value = gtao.pdRenderTarget.texture
  // ao at half resolution: its radius is 3 mm (several pixels even at half), and its own normal + depth pass of the
  // whole scene is the single most expensive thing in the frame at full size
  const gtaoSetSize = gtao.setSize.bind(gtao)
  gtao.setSize = (w: number, h: number) =>
    gtaoSetSize(Math.max(1, Math.round(w * AO_SCALE)), Math.max(1, Math.round(h * AO_SCALE)))
  const accum = new AccumPass()
  const overlay = new OverlayPass(scene, camera, SCREEN_LAYER)
  const glow = new GlowPass(scene, camera, SCREEN_LAYER)
  const tone = createTonePass()
  // the refinement's ao: full size, sized on first use (moving-only views never allocate it)
  const aoFine = new GTAOPass(scene, camera, 1, 1)
  aoFine.output = GTAOPass.OUTPUT.Off
  aoFine.needsSwap = false
  aoFine.enabled = false
  const aoFineSize = { w: 1, h: 1, live: false }
  const aoFineSetSize = aoFine.setSize.bind(aoFine)
  aoFine.setSize = (w: number, h: number) => {
    aoFineSize.w = w
    aoFineSize.h = h
    if (aoFineSize.live) aoFineSetSize(w, h)
  }
  composer.addPass(gtao)
  composer.addPass(aoFine)
  composer.addPass(renderPass)
  composer.addPass(accum)
  composer.addPass(overlay)
  composer.addPass(glow)
  composer.addPass(tone)
  let quality: 'high' | 'low' = 'high'
  const refinement = { frames: 0, target: ACCUM_FRAMES, auto: true }
  let lastSig = NaN
  let stateVersion = 0
  let refineTimer = 0
  /** finds the parts that moved since the last frame */
  const tracker = new MotionTracker(5)
  /** jitter sequence index, runs on across part moves */
  let sample = 0
  /** consecutive moving frames, and the camera the last ao / shadow map were made for: a run of moving frames (keys,
   *  knobs) refreshes the ao and the key's shadow map every other frame (a pressed key's shadow a frame late is
   *  invisible at 60 Hz); anything else — the first moving frame, a camera move, every still frame — refreshes them */
  let motionRun = 0
  let aoCam = ''
  let shadowStale = false
  const camKey = (): string => camera.matrixWorld.elements.join(',') + camera.projectionMatrix.elements.join(',')
  let disposed = false

  const envCache = new Map<LookPreset, THREE.WebGLRenderTarget>()
  const fillCache = new Map<LookPreset, THREE.WebGLRenderTarget>()
  let fillEnv: THREE.Texture | null = null
  const listeners = new Set<(p: LookPreset, spec: PresetSpec) => void>()
  let bgOverride: string | null | undefined = undefined
  let model: OP1Model | null = null
  let boxes: ModelBoxes | null = null
  let spec = PRESETS[preset]

  function applyBackground(): void {
    const bg = bgOverride === undefined ? spec.background : bgOverride
    if (bg === null) {
      scene.background = null
      renderer.setClearColor(0x000000, 0)
    } else {
      // the background goes through the tone curve too: pre-invert it so the page colour comes out exact
      const c = new THREE.Color(bg)
      c.setRGB(invTone(c.r, spec.exposure), invTone(c.g, spec.exposure), invTone(c.b, spec.exposure))
      scene.background = c
      renderer.setClearColor(c, 1)
    }
  }

  function placeLights(): void {
    const c = boxes ? boxes.body.getCenter(new THREE.Vector3()) : new THREE.Vector3()
    const radius = boxes ? boxes.body.getSize(new THREE.Vector3()).length() / 2 : 160
    const k = spec.key
    const aim = new THREE.Vector3(c.x + k.aim[0], c.y, c.z + k.aim[1])
    key.position.copy(aim).addScaledVector(dirFrom(k.azimuth, k.elevation), k.distance)
    key.target.position.copy(aim)
    key.target.updateMatrixWorld()
    key.color.set(k.color)
    key.intensity = k.irradiance * k.distance * k.distance
    key.angle = THREE.MathUtils.degToRad(k.angle)
    key.penumbra = k.penumbra
    // the shadow frustum hugs the device: fov from the farthest corner seen from the light
    const dist = key.position.distanceTo(c)
    const off = aim.distanceTo(c)
    const half = Math.atan((radius + off + 12) / Math.max(1, dist - radius))
    key.shadow.focus = Math.min(1, half / key.angle)
    key.shadow.camera.near = Math.max(1, dist - radius - 40)
    key.shadow.camera.far = dist + radius + 40
    key.shadow.camera.updateProjectionMatrix()

    for (const a of areas) {
      scene.remove(a)
      a.dispose()
    }
    areas.length = 0
    const mask = shared.uAreaMask.value
    mask.fill(0)
    spec.areas.forEach((s, i) => {
      if (i < AREA_MAX) mask[i] = s.affects
    })
    if (spec.areas.length > AREA_MAX)
      console.warn(`[op1 look] ${spec.areas.length} area lights: only ${AREA_MAX} are supported`)
    for (const s of spec.areas) {
      const a = new THREE.RectAreaLight(s.color, s.intensity, s.w, s.h)
      a.layers.enable(SCREEN_LAYER)
      const t = new THREE.Vector3(c.x + s.aim[0], c.y, c.z + s.aim[1])
      a.position.copy(t).addScaledVector(dirFrom(s.azimuth, s.elevation), s.distance)
      // a panel straight overhead: keep its width along x and its height along z
      if (s.elevation > 85) a.up.set(0, 0, -1)
      a.lookAt(t)
      scene.add(a)
      areas.push(a)
    }
  }

  const flagPlane = new THREE.Plane()
  const tmpC = new THREE.Vector3()
  const tmpN = new THREE.Vector3()
  const tmpP = new THREE.Vector3()
  function updateShadowUniforms(): void {
    const sc = key.shadow.camera
    const fov = 2 * key.angle * key.shadow.focus
    // march as far as the tallest blocker (the knob tops, 15.3 mm over the deck) seen along the key's elevation
    const tMax = Math.min(34, 17 / Math.sin(THREE.MathUtils.degToRad(Math.max(10, spec.key.elevation))))
    shared.uPcss.value.set(spec.key.size, tMax, 0.02, 2)
    shared.uPcssCam.value.set(sc.near, sc.far, 1, 1 / (2 * Math.tan(fov / 2)))
    const soft = spec.key.soft
    shared.uPcssFade.value.set(soft ? soft.far : 1, soft ? 1 : 0, soft ? soft.spread : 1000)
    // the key's flag: a vertical plane across the deck, in view space (the lighting runs in view space)
    const fl = spec.key.flag
    if (fl) {
      const c = boxes ? boxes.body.getCenter(tmpC) : tmpC.set(0, 0, 0)
      const n = dirFrom(fl.azimuth, 0, tmpN)
      flagPlane.setFromNormalAndCoplanarPoint(n, tmpP.copy(c).addScaledVector(n, fl.at))
      camera.updateMatrixWorld()
      flagPlane.applyMatrix4(camera.matrixWorldInverse)
      shared.uKeyFlag.value.set(flagPlane.normal.x, flagPlane.normal.y, flagPlane.normal.z, flagPlane.constant)
      shared.uKeyFlagW.value = Math.max(1, fl.width)
    } else {
      shared.uKeyFlag.value.set(0, 0, 0, -1)
      shared.uKeyFlagW.value = 1
    }
  }

  function setPreset(p: LookPreset): void {
    spec = PRESETS[p]
    stage.preset = p
    tone.uniforms.exposure.value = spec.exposure
    shared.uToneExposure.value = spec.exposure
    shared.uFillFollow.value = spec.env.fillFollowsKey ?? 0
    shared.uKeyboxSpec.value = spec.crescent ?? 1
    stateVersion++
    applyBackground()
    let env = envCache.get(p)
    if (!env) {
      env = buildEnvironment(renderer, spec.env)
      envCache.set(p, env)
    }
    scene.environment = env.texture
    if (spec.env.fill) {
      let fill = fillCache.get(p)
      if (!fill) {
        fill = buildEnvironment(renderer, spec.env.fill)
        fillCache.set(p, fill)
      }
      fillEnv = fill.texture
    } else fillEnv = null
    placeLights()
    for (const g of [gtao, aoFine]) {
      g.updateGtaoMaterial({
        radius: spec.ao.radius,
        thickness: spec.ao.thickness,
        distanceExponent: 1.4,
        scale: 1,
        samples: 12,
      })
      g.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 8 })
      g.blendIntensity = spec.ao.intensity
    }
    contact.strength = spec.contact
    gtao.enabled = quality === 'high'
    // the display's halo is part of the dark looks, whatever the quality (it is a half-resolution pass)
    glow.enabled = spec.bloom !== null
    if (spec.bloom) {
      glow.bloom.strength = spec.bloom.strength
      glow.bloom.radius = spec.bloom.radius
      // relative to the display's white: the display is kept under the tone curve's linear part (materials.ts)
      glow.bloom.threshold = (spec.bloom.threshold * TONE_LINEAR_MAX) / spec.exposure
    }
    if (model) frame(model)
    listeners.forEach((fn) => fn(p, spec))
  }

  function frame(m: OP1Model): void {
    model = m
    m.root.updateMatrixWorld(true)
    boxes = modelBoxes(m)
    fitCamera(camera, boxes, spec.camera, size.x / Math.max(1, size.y))
    if (gtao) {
      const clip = boxes.all.clone().expandByScalar(4)
      gtao.setSceneClipBox(clip)
      aoFine.setSceneClipBox(clip)
    }
    contact.fit(boxes.body, boxes.all)
    placeLights()
  }

  /** one frame. three kinds: a global change (camera, size, materials) restarts every pixel from a cheap moving
   *  frame; a part moving (a key, a knob) restarts only the pixels around it, at full quality, while the rest of the
   *  converged image holds; nothing changed = the next refinement step (jittered, averaged) */
  function render(): void {
    if (disposed) return
    if (refineTimer) {
      clearTimeout(refineTimer)
      refineTimer = 0
    }
    scene.updateMatrixWorld()
    camera.updateMatrixWorld()
    updateShadowUniforms()
    const sig = signature(scene, camera, stateVersion * 7919 + size.x * 3 + size.y + (bgOverride === null ? 1 : 0))
    const global = sig !== lastSig || quality !== 'high'
    lastSig = sig
    let rects = global ? null : tracker.update(scene, camera)
    if (global) {
      tracker.clear()
      tracker.update(scene, camera)
    } else if (rects === null || rectArea(rects) > LOCAL_MAX_AREA) {
      rects = null
      tracker.clear()
      tracker.update(scene, camera)
    }
    const fresh = global || rects === null
    const local = !fresh && rects!.length > 0
    if (fresh) refinement.frames = 0
    else if (local) refinement.frames = 1
    else refinement.frames = Math.min(refinement.frames + 1, refinement.target)
    const converged = !fresh && !local && refinement.frames >= refinement.target
    const n = refinement.frames
    sample = fresh ? 0 : sample + 1
    // a fresh frame on a dense buffer is drawn smaller (MOTION_SCALE) and left out of the average
    const dense = renderer.getPixelRatio() >= MOTION_DPR
    const low = fresh && dense && quality === 'high'
    renderPass.scale = low ? MOTION_SCALE : 1
    accum.reset = fresh
    accum.skip = low
    accum.target = refinement.target
    accum.rects.length = 0
    if (local) accum.rects.push(...rects!)
    accum.hold = converged
    // a fresh frame is shown once: half the soft-shadow rays; everything else takes the full budget
    if (fresh) shared.uPcssQ.value.set(PCSS_MOTION[0], PCSS_MOTION[1], PCSS_MOTION[2])
    else shared.uPcssQ.value.set(8, 8, 12)
    shared.uMsBias.value = fresh ? 0.5 : -1
    renderPass.enabled = !converged
    const fine = !fresh && aoFineSize.w * aoFineSize.h <= AO_FINE_MAX_PX
    if (fine && !aoFineSize.live) {
      aoFineSize.live = true
      aoFineSetSize(aoFineSize.w, aoFineSize.h)
    }
    // a run of fresh frames (an orbit, a resize) refreshes the half-size ao and the shadow map every other frame
    motionRun = fresh ? motionRun + 1 : 0
    const cam = fresh ? camKey() : ''
    const reuse = fresh && motionRun > 1 && motionRun % 2 === 0 && cam === aoCam
    gtao.enabled = !converged && quality === 'high' && !fine && !reuse
    // the full-size ao: every frame a part moves, else on the refinement's first frame and every fourth after (the
    // sub-pixel jitter between them moves it by under a pixel)
    aoFine.enabled = !converged && quality === 'high' && fine && (local || (n - 1) % 4 === 0)
    if (gtao.enabled) aoCam = cam
    shared.uAoTex.value = (fine ? aoFine : gtao).pdRenderTarget.texture
    // the materials look the ao up by gl_FragCoord: the size of the buffer the scene is drawn into this frame
    if (low) renderPass.lowSize(shared.uAoRes.value)
    else
      shared.uAoRes.value.set(
        Math.round(size.x * renderer.getPixelRatio()),
        Math.round(size.y * renderer.getPixelRatio()),
      )
    shared.uAoMix.value = quality === 'high' ? spec.ao.intensity : 0
    renderer.shadowMap.autoUpdate = false
    // the key's shadow map: every frame something moves (every other one in a fresh run), and the next frame if the
    // last one skipped it
    renderer.shadowMap.needsUpdate = (fresh && !reuse) || local || (!fresh && shadowStale)
    shadowStale = reuse
    if (!fresh && !converged) {
      // sub-pixel camera jitter + a new rotation of the soft-shadow kernel. the sequence runs on across part moves:
      // the pixels that did not restart keep averaging new samples
      const w = size.x * renderer.getPixelRatio()
      const h = size.y * renderer.getPixelRatio()
      const j = (sample % 251) + 1
      camera.setViewOffset(w, h, halton(j, 2), halton(j, 3), w, h)
      shared.uPcssPhase.value = halton(j, 5) + 0.5
    } else shared.uPcssPhase.value = 0
    composer.render()
    if (camera.view) camera.clearViewOffset()
    // refine by itself while the owner is idle. a timer, not a rAF: an owner rendering every animation frame (a live
    // screen) cancels it on its next render() call, so there is never a second render in the same frame
    if (!converged && refinement.auto && quality === 'high')
      refineTimer = window.setTimeout(() => {
        refineTimer = 0
        render()
      }, 18)
  }

  function resize(cssW: number, cssH: number, dpr: number): void {
    size.set(Math.max(1, cssW), Math.max(1, cssH))
    renderer.setPixelRatio(dpr)
    renderer.setSize(size.x, size.y, false)
    // msaa only where a pixel is big enough for its stair-steps to show; denser buffers rely on the accumulation
    renderPass.multisample = dpr < 1.25
    composer.setPixelRatio(dpr)
    composer.setSize(size.x, size.y)
    shared.uAoRes.value.set(Math.round(size.x * dpr), Math.round(size.y * dpr))
    refinement.target = accumFramesFor(size.x, size.y, dpr)
    refinement.frames = Math.min(refinement.frames, refinement.target)
    camera.aspect = size.x / size.y
    camera.updateProjectionMatrix()
    if (model) frame(model)
  }

  const stage: LookStage = {
    renderer,
    scene,
    camera,
    preset,
    shared,
    key,
    get spec() {
      return spec
    },
    get fillEnvironment() {
      return fillEnv
    },
    setPreset,
    frame,
    render,
    resize,
    setBackground(c) {
      bgOverride = c
      applyBackground()
      stateVersion++
    },
    onPreset(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    refresh() {
      envCache.get(stage.preset)?.dispose()
      envCache.delete(stage.preset)
      fillCache.get(stage.preset)?.dispose()
      fillCache.delete(stage.preset)
      setPreset(stage.preset)
    },
    setQuality(q) {
      quality = q
      gtao.enabled = q === 'high'
      aoFine.enabled = false
      glow.enabled = spec.bloom !== null
      stateVersion++
    },
    get refinement() {
      return refinement
    },
    post: composer,
    dispose() {
      disposed = true
      if (refineTimer) clearTimeout(refineTimer)
      listeners.clear()
      envCache.forEach((e) => e.dispose())
      envCache.clear()
      fillCache.forEach((e) => e.dispose())
      fillCache.clear()
      for (const a of areas) a.dispose()
      key.dispose()
      contact.dispose()
      gtao.dispose()
      aoFine.dispose()
      glow.dispose()
      accum.dispose()
      tone.dispose()
      renderPass.dispose()
      shared.uMicroTex.value.dispose()
      composer.dispose()
      rt.dispose()
      renderer.dispose()
    },
  }
  setPreset(preset)
  return stage
}
