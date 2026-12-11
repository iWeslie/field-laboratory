// a soft contact shadow on the ground under the unit (a blurred rounded rectangle on a plane just under the feet).
// te's own renders have none (docs/render-reference.md §2.1), so the product preset keeps it off; on the dark
// presets it is black on black — it shows when a page puts the device on its own light backdrop (transparent canvas).
import * as THREE from 'three'

const TEX = 256
/** blur reach on every side, as a fraction of the texture width */
const PAD = 0.12

/** alpha = darkness: the body's plan (a rounded rect) with a soft gaussian falloff outside and a tighter core */
function shadowTexture(aspect: number): THREE.DataTexture {
  const pad = TEX * PAD
  const w = TEX - 2 * pad
  const rh = w / aspect
  const H = Math.max(8, Math.round(rh + 2 * pad))
  const data = new Uint8Array(TEX * H * 4)
  const hx = w / 2
  const hz = rh / 2
  const r = Math.min(hz, w * 0.018)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < TEX; x++) {
      const qx = Math.abs(x + 0.5 - TEX / 2) - (hx - r)
      const qz = Math.abs(y + 0.5 - H / 2) - (hz - r)
      const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r
      const wide = Math.exp(-((Math.max(d + pad * 0.15, 0) / (pad * 0.45)) ** 2))
      const core = Math.exp(-((Math.max(d, 0) / (pad * 0.08)) ** 2))
      const i = (y * TEX + x) * 4
      data[i] = data[i + 1] = data[i + 2] = Math.round(255 * Math.min(1, 0.55 * wide + 0.45 * core))
      data[i + 3] = 255
    }
  const t = new THREE.DataTexture(data, TEX, H, THREE.RGBAFormat)
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

export class ContactShadow {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private tex: THREE.DataTexture | null = null
  private aspect = 0

  constructor() {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)
    this.mesh.rotation.x = -Math.PI / 2
    this.mesh.name = 'op1:contact'
    this.mesh.renderOrder = -1
    this.mesh.visible = false
  }

  /** fit under a body box (world space) */
  fit(body: THREE.Box3, all: THREE.Box3): void {
    const s = body.getSize(new THREE.Vector3())
    const c = body.getCenter(new THREE.Vector3())
    const aspect = s.x / Math.max(1, s.z)
    if (Math.abs(aspect - this.aspect) > 0.01) {
      this.tex?.dispose()
      this.tex = shadowTexture(aspect)
      this.aspect = aspect
      this.mesh.material.alphaMap = this.tex
      this.mesh.material.needsUpdate = true
    }
    // the texture's padding is the blur's reach: the plane is the body plus that margin on every side
    const mm = s.x / (TEX * (1 - 2 * PAD))
    this.mesh.scale.set(TEX * mm, this.tex!.image.height * mm, 1)
    this.mesh.position.set(c.x, all.min.y - 0.05, c.z)
  }

  set strength(v: number) {
    this.mesh.material.opacity = v
    this.mesh.visible = v > 0.001
  }

  dispose(): void {
    this.tex?.dispose()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
