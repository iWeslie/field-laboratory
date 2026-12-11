// progressive refinement for still frames: while nothing changes, successive renders jitter the camera by a sub-pixel
// and rotate the soft-shadow sampling, and average into an accumulation buffer — the soft shadows, ao, bead-blast
// sparkle and knurl converge to a clean, supersampled image (te's renders are path traced: no noise anywhere).
// a camera move or a material tweak restarts from a plain single frame; a key moving or a knob turning restarts only
// the pixels around it (MotionTracker).
import * as THREE from 'three'
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

/** layer of the live display: drawn over the (accumulated) frame every render, never averaged */
export const SCREEN_LAYER = 7

/** dirty rectangles a frame can restart (a key and its neighbours, a knob…); more are merged */
export const MAX_RECTS = 8

// the average lives in a float buffer with a per-pixel sample count packed into alpha (count·4 + coverage), so a
// moving key restarts only the pixels around it: the rest of the converged image stays put instead of dropping back
// to one noisy frame (a press used to flash grainy shadows and stair-stepped edges over the whole device)
const BlendShader = {
  uniforms: {
    tNew: { value: null as THREE.Texture | null },
    tAcc: { value: null as THREE.Texture | null },
    reset: { value: 1 },
    skip: { value: 0 },
    target: { value: 24 },
    rects: { value: Array.from({ length: MAX_RECTS }, () => new THREE.Vector4()) },
    nRects: { value: 0 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tNew; uniform sampler2D tAcc; uniform float reset; uniform float skip; uniform float target;
    uniform vec4 rects[${MAX_RECTS}]; uniform int nRects; varying vec2 vUv;
    void main() {
      vec4 n = texture2D(tNew, vUv);
      vec4 a = texture2D(tAcc, vUv);
      float c = floor(a.a / 4.0);
      float al = a.a - c * 4.0;
      bool dirty = reset > 0.5;
      for (int i = 0; i < ${MAX_RECTS}; i++) {
        if (i >= nRects) break;
        vec4 r = rects[i];
        if (vUv.x >= r.x && vUv.y >= r.y && vUv.x <= r.z && vUv.y <= r.w) dirty = true;
      }
      if (dirty) c = 0.0;
      if (c >= target) { gl_FragColor = a; return; }
      float w = 1.0 / (c + 1.0);
      // a skipped frame (a reduced-resolution moving one) is shown but not counted: the next frame replaces it
      float nc = skip > 0.5 ? c : c + 1.0;
      gl_FragColor = vec4(mix(a.rgb, n.rgb, w), nc * 4.0 + clamp(mix(al, n.a, w), 0.0, 1.0));
    }`,
}
const CopyShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null } },
  vertexShader: BlendShader.vertexShader,
  fragmentShader: /* glsl */ `uniform sampler2D tDiffuse; varying vec2 vUv; void main() { gl_FragColor = texture2D(tDiffuse, vUv); }`,
}
const DecodeShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null } },
  vertexShader: BlendShader.vertexShader,
  fragmentShader: /* glsl */ `uniform sampler2D tDiffuse; varying vec2 vUv;
    void main() { vec4 a = texture2D(tDiffuse, vUv); gl_FragColor = vec4(a.rgb, a.a - floor(a.a / 4.0) * 4.0); }`,
}

export class AccumPass extends Pass {
  /** restart every pixel (a camera move, a resize, a material change, the first frame) */
  reset = true
  /** this frame is shown but not counted into the average */
  skip = false
  /** samples a pixel averages before it holds */
  target = 24
  /** output the stored average without blending a new frame (the scene passes are skipped) */
  hold = false
  /** pixels to restart, uv boxes (x0, y0, x1, y1) */
  readonly rects: THREE.Vector4[] = []
  private a: THREE.WebGLRenderTarget
  private b: THREE.WebGLRenderTarget
  private blend = new THREE.ShaderMaterial({
    ...BlendShader,
    uniforms: THREE.UniformsUtils.clone(BlendShader.uniforms),
    depthTest: false,
    depthWrite: false,
  })
  private decode = new THREE.ShaderMaterial({
    ...DecodeShader,
    uniforms: THREE.UniformsUtils.clone(DecodeShader.uniforms),
    depthTest: false,
    depthWrite: false,
  })
  private quad = new FullScreenQuad()

  constructor() {
    super()
    // float: the packed count needs exact integers next to a fractional coverage
    const opts = {
      type: THREE.FloatType,
      depthBuffer: false,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    }
    this.a = new THREE.WebGLRenderTarget(1, 1, opts)
    this.b = new THREE.WebGLRenderTarget(1, 1, opts)
  }

  setSize(w: number, h: number): void {
    this.a.setSize(w, h)
    this.b.setSize(w, h)
    this.reset = true
  }

  render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    this.needsSwap = !this.renderToScreen
    if (!this.hold) {
      const u = this.blend.uniforms
      u.tNew.value = readBuffer.texture
      u.tAcc.value = this.a.texture
      u.reset.value = this.reset ? 1 : 0
      u.skip.value = this.skip ? 1 : 0
      u.target.value = this.target
      const n = Math.min(MAX_RECTS, this.rects.length)
      for (let i = 0; i < n; i++) u.rects.value[i].copy(this.rects[i])
      u.nRects.value = n
      this.quad.material = this.blend
      renderer.setRenderTarget(this.b)
      this.quad.render(renderer)
      const t = this.a
      this.a = this.b
      this.b = t
    }
    this.decode.uniforms.tDiffuse.value = this.a.texture
    this.quad.material = this.decode
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer)
    this.quad.render(renderer)
  }

  dispose(): void {
    this.a.dispose()
    this.b.dispose()
    this.blend.dispose()
    this.decode.dispose()
    this.quad.dispose()
  }
}

/** draws one layer (the live display) over the accumulated frame, unaveraged, so the screen never ghosts */
export class OverlayPass extends Pass {
  constructor(
    private scene: THREE.Scene,
    private camera: THREE.Camera,
    private layer: number,
  ) {
    super()
    this.needsSwap = false
  }

  render(renderer: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const mask = this.camera.layers.mask
    const bg = this.scene.background
    const autoClear = renderer.autoClear
    const shadowAuto = renderer.shadowMap.autoUpdate
    this.camera.layers.set(this.layer)
    this.scene.background = null
    renderer.autoClear = false
    renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(readBuffer)
    // the buffer's depth is whatever an earlier pass left there: the overlay parts sort among themselves only
    renderer.clearDepth()
    renderer.render(this.scene, this.camera)
    renderer.shadowMap.autoUpdate = shadowAuto
    renderer.autoClear = autoClear
    this.scene.background = bg
    this.camera.layers.mask = mask
  }
}

/** a cheap fingerprint of everything that can change the whole picture: the camera, visibility, material values.
 *  part transforms are left to MotionTracker (a moving part restarts only its own pixels) */
export function signature(scene: THREE.Scene, camera: THREE.Camera, extra: number): number {
  let h = extra
  let k = 1
  const add = (v: number): void => {
    h = (h + v * ((k++ % 97) + 1)) % 1e9
  }
  camera.matrixWorld.elements.forEach(add)
  ;(camera as THREE.PerspectiveCamera).projectionMatrix.elements.forEach(add)
  const mats = new Set<THREE.Material>()
  scene.traverse((o) => {
    // parts on other layers (the display, the vu leds) are drawn over the refined frame: they never restart it
    if (!o.layers.test(camera.layers)) return
    if (!o.visible) {
      add(7)
      return
    }
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    add(3)
    const mm = m.material
    if (Array.isArray(mm)) mm.forEach((x) => mats.add(x))
    else if (mm) mats.add(mm)
  })
  mats.forEach((mat) => {
    const p = mat as THREE.MeshPhysicalMaterial
    add(p.version)
    add(p.opacity)
    if (p.color) {
      add(p.color.r)
      add(p.color.g)
      add(p.color.b)
    }
    if (p.emissive) {
      add(p.emissive.r)
      add(p.emissive.g)
      add(p.emissive.b)
      add(p.emissiveIntensity)
    }
    if (p.roughness !== undefined) add(p.roughness)
    if (p.envMapIntensity !== undefined) add(p.envMapIntensity)
  })
  return h
}

/** finds the meshes that moved since the last call and the screen boxes (uv) their old and new places cover, grown
 *  by `margin` mm for the shadow, ao and contact they carry along */
export class MotionTracker {
  private last = new Map<THREE.Mesh, { h: number; box: THREE.Box3 }>()
  private box = new THREE.Box3()
  private v = new THREE.Vector3()
  private vp = new THREE.Matrix4()
  constructor(public margin = 5) {}

  /** forget everything (the next update reports nothing, it only records) */
  clear(): void {
    this.last.clear()
  }

  /** uv rects of what moved; null when a moved part reaches behind the camera (restart everything) */
  update(scene: THREE.Scene, camera: THREE.Camera): THREE.Vector4[] | null {
    const out: THREE.Vector4[] = []
    let all = false
    const first = this.last.size === 0
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || !o.layers.test(camera.layers)) return
      const e = o.matrixWorld.elements
      const h =
        e[12] * 1.3 + e[13] * 7.1 + e[14] * 3.7 + e[0] * 11.3 + e[2] * 5.9 + e[5] * 13.1 + e[8] * 17.3 + e[10] * 2.3
      const prev = this.last.get(m)
      if (prev && prev.h === h) return
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox()
      const box = this.box.copy(m.geometry.boundingBox!).applyMatrix4(o.matrixWorld).expandByScalar(this.margin)
      if (prev && !first) {
        const r = this.project(prev.box)
        const r2 = this.project(box)
        if (!r || !r2) all = true
        else out.push(r, r2)
      }
      if (prev) {
        prev.h = h
        prev.box.copy(box)
      } else this.last.set(m, { h, box: box.clone() })
    })
    if (all) return null
    return merge(out)
  }

  private project(b: THREE.Box3): THREE.Vector4 | null {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity
    for (let i = 0; i < 8; i++) {
      const p = this.v
        .set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z)
        .applyMatrix4(this.vp)
      // applyMatrix4 divides by w; a corner behind the camera flips
      const w =
        this.vp.elements[3] * (i & 1 ? b.max.x : b.min.x) +
        this.vp.elements[7] * (i & 2 ? b.max.y : b.min.y) +
        this.vp.elements[11] * (i & 4 ? b.max.z : b.min.z) +
        this.vp.elements[15]
      if (w <= 0) return null
      const u = p.x * 0.5 + 0.5
      const v = p.y * 0.5 + 0.5
      x0 = Math.min(x0, u)
      y0 = Math.min(y0, v)
      x1 = Math.max(x1, u)
      y1 = Math.max(y1, v)
    }
    return new THREE.Vector4(x0, y0, x1, y1)
  }
}

/** union overlapping / touching rects until at most MAX_RECTS remain */
function merge(rs: THREE.Vector4[]): THREE.Vector4[] {
  const out = rs.map((r) => r.clone())
  const touch = (a: THREE.Vector4, b: THREE.Vector4): boolean => a.x <= b.z && b.x <= a.z && a.y <= b.w && b.y <= a.w
  const join = (a: THREE.Vector4, b: THREE.Vector4): void => {
    a.set(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.z, b.z), Math.max(a.w, b.w))
  }
  let changed = true
  while (changed) {
    changed = false
    for (let i = 0; i < out.length && !changed; i++)
      for (let j = i + 1; j < out.length; j++)
        if (touch(out[i], out[j])) {
          join(out[i], out[j])
          out.splice(j, 1)
          changed = true
          break
        }
  }
  while (out.length > MAX_RECTS) {
    // join the pair whose union grows the least
    let bi = 0,
      bj = 1,
      best = Infinity
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i],
          b = out[j]
        const area =
          (Math.max(a.z, b.z) - Math.min(a.x, b.x)) * (Math.max(a.w, b.w) - Math.min(a.y, b.y)) -
          (a.z - a.x) * (a.w - a.y) -
          (b.z - b.x) * (b.w - b.y)
        if (area < best) {
          best = area
          bi = i
          bj = j
        }
      }
    join(out[bi], out[bj])
    out.splice(bj, 1)
  }
  return out
}

/** total uv area of rects (overlaps counted twice: an upper bound) */
export function rectArea(rs: THREE.Vector4[]): number {
  return rs.reduce((s, r) => s + Math.max(0, r.z - r.x) * Math.max(0, r.w - r.y), 0)
}

/** halton (2, 3) sub-pixel offsets in -0.5..0.5 */
export function halton(i: number, base: number): number {
  let f = 1
  let r = 0
  while (i > 0) {
    f /= base
    r += f * (i % base)
    i = Math.floor(i / base)
  }
  return r - 0.5
}

/** the scene, multisampled, into the (single-sampled) composer buffer. the composer's own buffers stay plain: every
 *  pass that writes a multisampled target pays a full resolve, and the chain has five of them */
export class MsaaScenePass extends Pass {
  private msaa: THREE.WebGLRenderTarget
  /** the reduced-resolution target of a moving frame (see `scale`), allocated on first use */
  private low: THREE.WebGLRenderTarget | null = null
  private w = 1
  private h = 1
  private ms = true
  /** linear resolution of the next frame (1 = full). a moving frame is shown once and thrown away: on a dense buffer
   *  it is drawn smaller and upsampled, the still frames that follow are full size */
  scale = 1
  private copy = new THREE.ShaderMaterial({
    ...CopyShader,
    uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms),
    depthTest: false,
    depthWrite: false,
  })
  private quad = new FullScreenQuad()

  constructor(
    private scene: THREE.Scene,
    private camera: THREE.Camera,
    samples = 4,
  ) {
    super()
    this.needsSwap = false
    this.msaa = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples })
  }

  /** false: draw the scene straight into the chain's (single-sample) buffer and free the multisampled one. on a dense
   *  buffer (dpr ≥ 1.25) msaa is a third of a moving frame's cost for edges a device pixel wide, and a still frame is
   *  supersampled by the accumulation's sub-pixel jitter anyway */
  get multisample(): boolean {
    return this.ms
  }
  set multisample(on: boolean) {
    if (on === this.ms) return
    this.ms = on
    this.msaa.setSize(on ? this.w : 1, on ? this.h : 1)
  }

  setSize(w: number, h: number): void {
    this.w = w
    this.h = h
    if (this.ms) this.msaa.setSize(w, h)
  }

  /** the size a frame at `scale` is drawn at */
  lowSize(out: THREE.Vector2): THREE.Vector2 {
    return out.set(Math.max(1, Math.round(this.w * this.scale)), Math.max(1, Math.round(this.h * this.scale)))
  }

  render(renderer: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const autoClear = renderer.autoClear
    renderer.autoClear = true
    if (this.scale < 1 && !this.ms) {
      const lw = Math.max(1, Math.round(this.w * this.scale))
      const lh = Math.max(1, Math.round(this.h * this.scale))
      if (!this.low) this.low = new THREE.WebGLRenderTarget(lw, lh, { type: THREE.HalfFloatType })
      else if (this.low.width !== lw || this.low.height !== lh) this.low.setSize(lw, lh)
      renderer.setRenderTarget(this.low)
      renderer.render(this.scene, this.camera)
      renderer.autoClear = autoClear
      this.copy.uniforms.tDiffuse.value = this.low.texture
      this.quad.material = this.copy
      renderer.setRenderTarget(this.renderToScreen ? null : readBuffer)
      this.quad.render(renderer)
      return
    }
    if (!this.ms) {
      renderer.setRenderTarget(this.renderToScreen ? null : readBuffer)
      renderer.render(this.scene, this.camera)
      renderer.autoClear = autoClear
      return
    }
    renderer.setRenderTarget(this.msaa)
    renderer.render(this.scene, this.camera)
    renderer.autoClear = autoClear
    this.copy.uniforms.tDiffuse.value = this.msaa.texture
    this.quad.material = this.copy
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer)
    this.quad.render(renderer)
  }

  dispose(): void {
    this.msaa.dispose()
    this.low?.dispose()
    this.copy.dispose()
    this.quad.dispose()
  }
}
