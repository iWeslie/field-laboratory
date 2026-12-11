// procedural studio environment: a neutral room with softboxes, prefiltered through pmrem.
// it gives the bead-blasted aluminium its soft reflections and the plastics their fill.
import * as THREE from 'three'
import { dirFrom, type RoomSpec } from './presets'

const R = 50 // room radius (arbitrary units: the cube camera sits at the origin)

function buildEnvScene(spec: RoomSpec): { scene: THREE.Scene; dispose(): void } {
  const scene = new THREE.Scene()
  const disposables: { dispose(): void }[] = []
  const tint = new THREE.Color(spec.tint)
  const gTint = new THREE.Color(spec.groundTint ?? spec.tint)
  const c = new THREE.Color()

  // the room: a sphere with a vertical gradient (ground darker than the walls)
  const room = new THREE.SphereGeometry(R * 1.5, 48, 24)
  const pos = room.getAttribute('position')
  const cols = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / (R * 1.5)
    // a short horizon blend: a surface facing up sees the sky only, a flank sees half sky, half ground
    const t = THREE.MathUtils.smoothstep(y, -0.2, 0.08)
    c.copy(gTint).multiplyScalar(spec.ground).lerp(tint.clone().multiplyScalar(spec.ambient), t)
    cols[i * 3] = c.r
    cols[i * 3 + 1] = c.g
    cols[i * 3 + 2] = c.b
  }
  room.setAttribute('color', new THREE.BufferAttribute(cols, 3))
  const roomMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })
  scene.add(new THREE.Mesh(room, roomMat))
  disposables.push(room, roomMat)

  // softboxes: rounded panels facing the origin, with a soft falloff toward their edges
  const tex = softboxTexture()
  disposables.push(tex)
  for (const b of spec.boxes) {
    const w = 2 * R * Math.tan(THREE.MathUtils.degToRad(b.w / 2))
    const h = 2 * R * Math.tan(THREE.MathUtils.degToRad(b.h / 2))
    const g = new THREE.PlaneGeometry(w, h)
    const bc = new THREE.Color(b.color ?? '#ffffff').multiplyScalar(b.radiance)
    const m = new THREE.MeshBasicMaterial({
      color: bc,
      map: tex,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(g, m)
    const d = dirFrom(b.azimuth, b.elevation).multiplyScalar(R)
    mesh.position.copy(d)
    mesh.lookAt(0, 0, 0)
    scene.add(mesh)
    disposables.push(g, m)
  }
  return { scene, dispose: () => disposables.forEach((d) => d.dispose()) }
}

/** a white rectangle with feathered edges (alpha), 64², linear */
function softboxTexture(): THREE.DataTexture {
  const n = 64
  const data = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = Math.abs((x + 0.5) / n - 0.5) * 2
      const v = Math.abs((y + 0.5) / n - 0.5) * 2
      const a = (1 - THREE.MathUtils.smoothstep(u, 0.7, 1)) * (1 - THREE.MathUtils.smoothstep(v, 0.7, 1))
      const i = (y * n + x) * 4
      data[i] = data[i + 1] = data[i + 2] = 255
      data[i + 3] = Math.round(a * 255)
    }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat)
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

/** prefiltered env map for a preset (caller owns the returned target: use .texture, dispose() when done) */
export function buildEnvironment(renderer: THREE.WebGLRenderer, spec: RoomSpec): THREE.WebGLRenderTarget {
  const pm = new THREE.PMREMGenerator(renderer)
  const { scene, dispose } = buildEnvScene(spec)
  const rt = pm.fromScene(scene, 0.02, 0.1, R * 4)
  dispose()
  pm.dispose()
  return rt
}
