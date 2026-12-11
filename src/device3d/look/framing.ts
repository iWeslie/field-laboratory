// camera framing per preset: te's top product shot (near-orthographic, body 85.2 % of the frame width, centred)
// and the angled studio pose (fit the projected body into the frame, centred).
import * as THREE from 'three'
import type { OP1Model } from '../types'
import { dirFrom, type CameraSpec } from './presets'

export interface ModelBoxes {
  /** the aluminium shell (meshes tagged body / bodyEdge / strip), or the whole model if none are tagged */
  body: THREE.Box3
  /** everything */
  all: THREE.Box3
}

export function modelBoxes(m: OP1Model): ModelBoxes {
  const all = new THREE.Box3().setFromObject(m.root)
  const body = new THREE.Box3()
  const tmp = new THREE.Box3()
  m.root.traverse((o) => {
    const mat = o.userData.mat
    if ((mat === 'body' || mat === 'bodyEdge' || mat === 'strip') && (o as THREE.Mesh).isMesh) {
      const g = (o as THREE.Mesh).geometry
      if (!g.boundingBox) g.computeBoundingBox()
      tmp.copy(g.boundingBox!).applyMatrix4(o.matrixWorld)
      body.union(tmp)
    }
  })
  if (body.isEmpty()) body.copy(all)
  return { body, all }
}

const corners = (b: THREE.Box3): THREE.Vector3[] => {
  const out: THREE.Vector3[] = []
  for (let i = 0; i < 8; i++)
    out.push(new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z))
  return out
}

export function fitCamera(cam: THREE.PerspectiveCamera, boxes: ModelBoxes, spec: CameraSpec, aspect: number): void {
  cam.fov = spec.fov
  cam.aspect = aspect
  const body = boxes.body
  const c = body.getCenter(new THREE.Vector3())
  const s = body.getSize(new THREE.Vector3())
  const t = Math.tan(THREE.MathUtils.degToRad(spec.fov) / 2)

  if (spec.kind === 'top') {
    // straight down, long side horizontal, keyboard edge at the bottom of the frame
    const dw = s.x / spec.fillW / (2 * t * aspect)
    const dh = s.z / spec.fillH / (2 * t)
    const d = Math.max(dw, dh)
    cam.up.set(0, 0, -1)
    cam.position.set(c.x + spec.target[0], body.max.y + d, c.z + spec.target[2])
    cam.lookAt(c.x + spec.target[0], body.max.y, c.z + spec.target[2])
    cam.near = d * 0.5
    cam.far = d * 1.5
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    return
  }

  // orbit: direction from the target; azimuth = swing from the front (+z) toward the right end (+x)
  const dir = dirFrom(90 - spec.azimuth, spec.elevation)
  const target = c.clone().add(new THREE.Vector3(...spec.target))
  // fit the deck-level body box plus a little height for the caps
  const fitBox = body.clone()
  fitBox.max.y += 4
  const pts = corners(fitBox)
  cam.up.set(0, 1, 0)
  const extent = (d: number, tgt: THREE.Vector3): { sx: number; sy: number; cx: number; cy: number } => {
    cam.position.copy(tgt).addScaledVector(dir, d)
    cam.lookAt(tgt)
    cam.near = Math.max(1, d * 0.2)
    cam.far = d * 3
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity
    const v = new THREE.Vector3()
    for (const p of pts) {
      v.copy(p).project(cam)
      x0 = Math.min(x0, v.x)
      x1 = Math.max(x1, v.x)
      y0 = Math.min(y0, v.y)
      y1 = Math.max(y1, v.y)
    }
    return { sx: (x1 - x0) / 2, sy: (y1 - y0) / 2, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }
  }
  let d = Math.max(s.x, s.z) / spec.fillW / (2 * t * aspect)
  for (let pass = 0; pass < 3; pass++) {
    // distance: bisection on the projected half-size against the fill fractions
    let lo = d * 0.2,
      hi = d * 5
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      const e = extent(mid, target)
      if (Math.max(e.sx / spec.fillW, e.sy / spec.fillH) > 1) lo = mid
      else hi = mid
    }
    d = hi
    // recentre: pan the target so the projected box sits in the middle of the frame
    const e = extent(d, target)
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
    const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1)
    const halfH = d * t
    target.addScaledVector(right, e.cx * halfH * aspect).addScaledVector(up, e.cy * halfH)
  }
  extent(d, target)
}
