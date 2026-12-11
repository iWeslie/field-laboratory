// selective glow: only what emits light blooms (the live display, lit vu leds, the charge led) — never the hot
// specular on the aluminium rim. te's dark shots show a 1–2 mm halo round bright display pixels and lit leds and
// nothing else. the pass renders the scene once more with every non-emissive mesh swapped for an opaque black
// stand-in (so knobs still occlude), blooms that buffer, and adds only the halo over the frame.
import * as THREE from 'three'
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'

type Emitting = THREE.Material & { emissive?: THREE.Color; emissiveIntensity?: number }

/** does a material give off light? (the display is tagged by the look with userData.glow) */
function emits(m: THREE.Material): boolean {
  if (m.userData.glow !== undefined) return !!m.userData.glow
  const e = m as Emitting
  return !!e.emissive && (e.emissiveIntensity ?? 0) > 0.01 && e.emissive.r + e.emissive.g + e.emissive.b > 0.01
}

const AddShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, gain: { value: 1 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `uniform sampler2D tDiffuse; uniform float gain; varying vec2 vUv;
    void main() { vec3 c = texture2D(tDiffuse, vUv).rgb * gain; gl_FragColor = vec4(c, clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0)); }`,
}

export class GlowPass extends Pass {
  readonly bloom: UnrealBloomPass
  /** multiplies the halo (the bloom's own strength still applies) */
  gain = 1
  private rt: THREE.WebGLRenderTarget
  private black = new THREE.MeshBasicMaterial({ color: 0x000000 })
  private add = new THREE.ShaderMaterial({
    ...AddShader,
    uniforms: THREE.UniformsUtils.clone(AddShader.uniforms),
    // colour: plain add (three's AdditiveBlending weighs the source by its alpha); alpha: the halo's own coverage
    // over a transparent backdrop, added under what is there
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.OneMinusDstAlphaFactor,
    blendDstAlpha: THREE.OneFactor,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  private quad = new FullScreenQuad()
  private stash: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []
  private hidden: THREE.Object3D[] = []
  /** per geometry: tall enough to stand in front of an emitter (the knobs, the body's walls), else hidden in the
   *  emitters' pass — the flat plinths and caps can never cover the display or the leds, and drawing the whole unit
   *  again (half a million triangles) was most of this pass */
  private tall = new WeakMap<THREE.BufferGeometry, boolean>()
  private bgColor = new THREE.Color()

  constructor(
    private scene: THREE.Scene,
    private camera: THREE.Camera,
    private extraLayer: number,
  ) {
    super()
    this.needsSwap = false
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.6, 0.3, 0)
    // a tight halo (te: 1–2 mm round the display's brightest pixels): the finest mip only, the wide ones wash the
    // whole glass and turn the display into a glowing sticker
    const f = this.bloom.compositeMaterial.uniforms.bloomFactors.value as number[]
    f.splice(0, f.length, 1, 0, 0, 0, 0)
    // …so only that mip is blurred: the other four would be weighed by 0 (their targets stay clear)
    this.bloom.nMips = 1
    // the threshold is on the brightest channel, not luminance: a saturated red bar is as bright an emitter as the
    // white (te's red bar carries the same thin halo as the white reels; the dim blue lines carry none)
    const hp = this.bloom.materialHighPassFilter
    hp.fragmentShader = hp.fragmentShader.replace(
      'float v = luminance( texel.xyz );',
      'float v = max( texel.r, max( texel.g, texel.b ) );',
    )
    hp.needsUpdate = true
  }

  setSize(w: number, h: number): void {
    // the emitters at half resolution (four times cheaper); the bloom's finest mip at half the frame (the bloom
    // halves what it is given): its 3-tap kernel is ~1–2 mm on the device
    const hw = Math.max(1, Math.round(w / 2))
    const hh = Math.max(1, Math.round(h / 2))
    this.rt.setSize(hw, hh)
    this.bloom.setSize(Math.max(1, w), Math.max(1, h))
  }

  render(renderer: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    // 1. emitters only, everything else black (and still depth-tested)
    let any = false
    this.scene.traverseVisible((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      if (mats.some((m) => m && emits(m))) {
        any = true
        return
      }
      if (!this.isTall(mesh)) {
        mesh.visible = false
        this.hidden.push(mesh)
        return
      }
      this.stash.push([mesh, mesh.material])
      mesh.material = this.black
    })
    if (any) {
      const mask = this.camera.layers.mask
      const bg = this.scene.background
      const env = this.scene.environment
      const autoClear = renderer.autoClear
      const shadowAuto = renderer.shadowMap.autoUpdate
      renderer.getClearColor(this.bgColor)
      const clearAlpha = renderer.getClearAlpha()
      this.camera.layers.enable(0)
      this.camera.layers.enable(this.extraLayer)
      this.scene.background = null
      this.scene.environment = null
      renderer.shadowMap.autoUpdate = false
      renderer.autoClear = true
      renderer.setClearColor(0x000000, 1)
      renderer.setRenderTarget(this.rt)
      renderer.render(this.scene, this.camera)
      renderer.setClearColor(this.bgColor, clearAlpha)
      renderer.autoClear = autoClear
      renderer.shadowMap.autoUpdate = shadowAuto
      this.scene.background = bg
      this.scene.environment = env
      this.camera.layers.mask = mask
    }
    for (const [mesh, m] of this.stash) mesh.material = m
    this.stash.length = 0
    for (const o of this.hidden) o.visible = true
    this.hidden.length = 0
    if (!any) return
    // 2. bloom it (UnrealBloomPass leaves the halo alone in renderTargetsHorizontal[0])
    this.bloom.render(renderer, this.rt, this.rt, 0, false)
    // 3. add the halo only (the sharp emitters are already in the frame)
    this.add.uniforms.tDiffuse.value = this.bloom.renderTargetsHorizontal[0].texture
    this.add.uniforms.gain.value = this.gain
    this.quad.material = this.add
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer)
    const autoClear = renderer.autoClear
    renderer.autoClear = false
    this.quad.render(renderer)
    renderer.autoClear = autoClear
  }

  private isTall(mesh: THREE.Mesh): boolean {
    const g = mesh.geometry
    let t = this.tall.get(g)
    if (t === undefined) {
      if (!g.boundingBox) g.computeBoundingBox()
      const s = g.boundingBox!.getSize(new THREE.Vector3())
      // scaled by the mesh (and its parents) in world units: mm in this scene. a knob is ~13 tall, a dome 2–4
      const k = mesh.matrixWorld.getMaxScaleOnAxis()
      t = s.y * k > 6
      this.tall.set(g, t)
    }
    return t
  }

  dispose(): void {
    this.rt.dispose()
    this.bloom.dispose()
    this.black.dispose()
    this.add.dispose()
    this.quad.dispose()
  }
}
