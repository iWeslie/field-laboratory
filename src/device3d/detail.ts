// studio's tighter "detail" framing for squarish hosts (docs/render-reference.md §2.2): te's dark shot crops hard
// and fills the frame (the left ~60 % of the device, cut at the blue encoder), where the stage's whole-body fit
// leaves a small device in a band of black. the stage poses the camera for the whole body first (same angle, lens
// and light); this keeps that orientation and moves the camera in on the left part: a hair of black beyond the
// speaker end, the cut at the right edge of the frame. it blends in as the host narrows, so a resize never jumps.
// 'fill' is the gentle version for 'stage' (the perform page plays every key): the whole body, just less margin.
import * as THREE from 'three'
import type { OP1Model } from './types'
import { modelBoxes } from './look/framing'

/** host aspect where the crop starts (whole body above) and where it is complete */
const A_FULL = 1.55
const A_DETAIL = 1.25
/** share of the body's length kept in frame once cropped (te: the left 60 %) */
const KEEP = 0.62
/** narrow / portrait hosts keep a little less, down to KEEP_TALL at A_TALL, so the device does not become a strip */
const KEEP_TALL = 0.5
const A_TALL = 0.8
/** the stage's own studio fill (look/presets.ts studio camera fillW / fillH), where the blend starts */
const FULL_FILL_W = 0.88
const FULL_FILL_H = 0.86
/** cropped: black left of the speaker end (share of the frame width). the crop is set by the length kept, the
 *  depth falls where it falls (te's: about half the frame across the depth); only a part taller than the frame
 *  (a portrait host) backs off */
const LEFT_MARGIN = 0.04
const MAX_FILL_H = 1
/** 'fill': the whole body, centred, with this little margin left */
const FILL_W = 0.97
const FILL_H = 0.95
/** the caps above the deck (as the stage fits them) */
const CAPS_MM = 4

const smooth = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** 0 = the stage's whole-body framing, 1 = fully cropped */
export function detailAmount(aspect: number): number {
  return smooth(A_FULL, A_DETAIL, aspect)
}

function keepFor(aspect: number): number {
  if (aspect >= A_DETAIL) return KEEP
  if (aspect <= A_TALL) return KEEP_TALL
  return THREE.MathUtils.lerp(KEEP_TALL, KEEP, (aspect - A_TALL) / (A_DETAIL - A_TALL))
}

const corners = (b: THREE.Box3): THREE.Vector3[] => {
  const out: THREE.Vector3[] = []
  for (let i = 0; i < 8; i++)
    out.push(new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z))
  return out
}

/** re-pose an orbit camera the stage has just framed (perspective, looking down at the deck): 'crop' = studio's
 *  detail crop, 'fill' = the whole body with less margin. returns false (camera untouched) when the host is wide
 *  enough for the stage's own framing */
export function frameDetail(
  cam: THREE.PerspectiveCamera,
  model: OP1Model,
  aspect: number,
  mode: 'crop' | 'fill' = 'crop',
): boolean {
  const u = detailAmount(aspect)
  if (u <= 0) return false
  model.root.updateMatrixWorld(true)
  const body = modelBoxes(model).body
  if (body.isEmpty()) return false
  const crop = mode === 'crop'
  const keep = crop ? THREE.MathUtils.lerp(1, keepFor(aspect), u) : 1
  const roi = body.clone()
  roi.max.x = body.min.x + (body.max.x - body.min.x) * keep
  roi.max.y += CAPS_MM
  const fillW = THREE.MathUtils.lerp(FULL_FILL_W, crop ? 1 - LEFT_MARGIN : FILL_W, u)
  const fillH = THREE.MathUtils.lerp(FULL_FILL_H, crop ? MAX_FILL_H : FILL_H, u)

  cam.updateMatrixWorld()
  const back = new THREE.Vector3(0, 0, 1).applyQuaternion(cam.quaternion)
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion)
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion)
  const pts = corners(roi)
  const target = roi.getCenter(new THREE.Vector3())
  const t = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)
  const v = new THREE.Vector3()
  const extent = (d: number): { sx: number; sy: number; cx: number; cy: number } => {
    cam.position.copy(target).addScaledVector(back, d)
    cam.near = Math.max(1, d * 0.2)
    cam.far = d * 3
    cam.aspect = aspect
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity
    for (const p of pts) {
      v.copy(p).project(cam)
      x0 = Math.min(x0, v.x)
      x1 = Math.max(x1, v.x)
      y0 = Math.min(y0, v.y)
      y1 = Math.max(y1, v.y)
    }
    return { sx: (x1 - x0) / 2, sy: (y1 - y0) / 2, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }
  }
  let d = Math.max(50, cam.position.distanceTo(target))
  for (let pass = 0; pass < 3; pass++) {
    // distance: the part fills fillW of the width or fillH of the height, whichever comes first
    let lo = d * 0.2
    let hi = d * 5
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      const e = extent(mid)
      if (Math.max(e.sx / fillW, e.sy / fillH) > 1) lo = mid
      else hi = mid
    }
    d = hi
    // pan: centred (the stage's framing) blending to the left end pinned at the margin; vertically centred
    const e = extent(d)
    const wantX = crop ? THREE.MathUtils.lerp(0, -1 + 2 * LEFT_MARGIN + e.sx, u) : 0
    const halfH = d * t
    target.addScaledVector(right, (e.cx - wantX) * halfH * aspect).addScaledVector(up, e.cy * halfH)
  }
  extent(d)
  return true
}
