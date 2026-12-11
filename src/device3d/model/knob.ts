// encoder and volume knobs: neck, banded shaft with a real knurl (flat-topped square studs,
// 60 round × 12 rows) and the cap. heights here are H (above the deck); the caller offsets them.
import * as THREE from 'three'
import { arc, finish, lathe, merge } from './geom'
import {
  KNOB_CAP_R,
  KNOB_TOP,
  KNURL,
  NECK_R,
  SHAFT_H0,
  SHAFT_H1,
  SHAFT_R,
  VOLUME_CAP,
  VOLUME_CAP_R,
  VOLUME_DIMPLE,
  VOLUME_KNURL,
  VOLUME_SHAFT_R,
  VOLUME_SHOULDER,
} from './dims'

type RP = { r: number; y: number; crease?: boolean }

/** the knurl band: flat-shaded truncated square pyramids (a flat square top, four bevels) on an orthogonal grid
 *  round a cylinder — te's low-angle photo shows square studs with flat lit tops and dark valleys between them */
export function knurlBand(k: typeof KNURL = KNURL): THREE.BufferGeometry {
  const { r, relief, h0, h1, top, around, rows } = k
  const pos: number[] = []
  const nrm: number[] = []
  const idx: number[] = []
  const P = (a: number, y: number, rr: number): THREE.Vector3 =>
    new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr)
  const dy = (h1 - h0) / rows
  const da = (Math.PI * 2) / around
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void => {
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
    // outward: the face normal must point away from the axis
    const mid = a.clone().add(b).add(c)
    mid.y = 0
    const flip = n.dot(mid) < 0
    const base = pos.length / 3
    for (const v of flip ? [a, c, b] : [a, b, c]) pos.push(v.x, v.y, v.z)
    const s = flip ? -1 : 1
    for (let k = 0; k < 3; k++) nrm.push(n.x * s, n.y * s, n.z * s)
    idx.push(base, base + 1, base + 2)
  }
  const quadF = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): void => {
    tri(a, b, c)
    tri(a, c, d)
  }
  // the flat top covers `top` of the cell in each direction
  const ia = (da * (1 - top)) / 2
  const iy = (dy * (1 - top)) / 2
  const rt = r + relief
  for (let j = 0; j < rows; j++) {
    const y0 = h0 + j * dy
    const y1 = y0 + dy
    for (let i = 0; i < around; i++) {
      const a0 = i * da
      const a1 = a0 + da
      const c00 = P(a0, y0, r)
      const c10 = P(a1, y0, r)
      const c11 = P(a1, y1, r)
      const c01 = P(a0, y1, r)
      const t00 = P(a0 + ia, y0 + iy, rt)
      const t10 = P(a1 - ia, y0 + iy, rt)
      const t11 = P(a1 - ia, y1 - iy, rt)
      const t01 = P(a0 + ia, y1 - iy, rt)
      quadF(c00, c10, t10, t00)
      quadF(c10, c11, t11, t10)
      quadF(c11, c01, t01, t11)
      quadF(c01, c00, t00, t01)
      quadF(t00, t10, t11, t01)
    }
  }
  return finish(pos, nrm, idx)
}

/** shaft below and above the knurl. volume = true: the volume knob's slimmer body (Ø 9.4) with no neck, dropping into
 *  the plinth hole. the stud tips stay ≥ 0.1 inside the smooth bands (the silhouette and the shadow's edge are the bands') */
export function shaftGeometry(segs: number, volume: boolean): THREE.BufferGeometry {
  const kn = volume ? VOLUME_KNURL : KNURL
  const R = volume ? VOLUME_SHAFT_R : SHAFT_R
  const capR = volume ? VOLUME_CAP_R : KNOB_CAP_R
  const { r: rv, h0, h1 } = kn
  const lower: RP[] = volume
    ? [
        { r: R - 0.3, y: 1.0 },
        { r: R, y: 1.0, crease: true },
      ]
    : [
        { r: NECK_R, y: -0.3 },
        { r: NECK_R, y: SHAFT_H0, crease: true },
        { r: R - 0.22, y: SHAFT_H0 },
        ...arc(R - 0.22, SHAFT_H0 + 0.22, 0.22, -90, 0, 4).map(([r, y]) => ({ r, y })),
      ]
  lower.push(
    { r: R, y: h0 - 0.32, crease: true },
    { r: R - 0.14, y: h0 - 0.22, crease: true },
    { r: R, y: h0 - 0.12, crease: true },
    { r: R, y: h0, crease: true },
    { r: rv, y: h0 },
  )
  // the shaft's top edge: the encoders' 0.3 chamfer; the volume knob's a soft round shoulder (te's top master shows
  // its annulus round the cap as one smooth gradient into the hole ring, the knob reading bigger and softer — the
  // chamfer drew two crisp concentric lines there)
  const S = VOLUME_SHOULDER
  const upper: RP[] = volume
    ? [
        { r: rv, y: h1 },
        { r: R, y: h1, crease: true },
        { r: R, y: SHAFT_H1 - S },
        ...arc(R - S, SHAFT_H1 - S, S, 0, 90, 8).map(([r, y]) => ({ r, y })),
        { r: capR - 0.05, y: SHAFT_H1 },
      ]
    : [
        { r: rv, y: h1 },
        { r: R, y: h1, crease: true },
        { r: R, y: SHAFT_H1 - 0.3, crease: true },
        { r: R - 0.3, y: SHAFT_H1, crease: true },
        { r: capR - 0.05, y: SHAFT_H1 },
      ]
  // a smooth core just inside the studs' valleys (never seen: the studs cover every cell). from the key it is the
  // nearest back face behind the band, so the shadow map holds a clean cylinder instead of the studs' jagged far
  // facets — those let thin lit streaks leak into the knob's shadow on the plinth
  const core = lathe(
    [
      { r: rv - 0.03, y: h0 - 0.05, crease: true },
      { r: rv - 0.03, y: h1 + 0.05, crease: true },
    ],
    segs,
  )
  const g = merge([lathe(lower, segs), knurlBand(kn), core, lathe(upper, segs)])
  // the knurl is real geometry: tells the look not to add its shader knurl on top
  g.userData.knurled = true
  return g
}

/** encoder cap: glossy, gently crowned, edge round */
export function encoderCapGeometry(segs: number): THREE.BufferGeometry {
  const R = KNOB_CAP_R
  const edge = 0.45
  const top = KNOB_TOP - 0.12
  const p: RP[] = [
    { r: R - 0.1, y: SHAFT_H1 - 0.05 },
    { r: R, y: SHAFT_H1 + 0.05, crease: true },
    { r: R, y: top - edge },
    ...arc(R - edge, top - edge, edge, 0, 80, 6).map(([r, y]) => ({ r, y })),
  ]
  // crown: a shallow spherical cap from the round to the centre
  const r0 = p[p.length - 1].r
  const y0 = p[p.length - 1].y
  for (let i = 1; i <= 8; i++) {
    const t = i / 8
    const rr = r0 * (1 - t)
    p.push({ r: rr, y: y0 + (KNOB_TOP - y0) * (1 - (rr / r0) ** 2) })
  }
  return lathe(p, segs)
}

/** volume cap: off-white, a soft VOLUME_CAP.edge round and a ~0.2 crown, with the indicator dimple toward −z (the
 *  back edge) at rest. the side + round + outer crown are a lathe; the inner top is a polar grid whose heights and
 *  normals come from one smooth function (crown − pit), so the dimple is a shallow shaded pit with no crease anywhere */
export function volumeCapGeometry(segs: number): THREE.BufferGeometry {
  const R = VOLUME_CAP_R
  const { edge, crownEnd } = VOLUME_CAP
  const apex = KNOB_TOP - 0.02
  // the round ends at crownEnd° (its tangent slope there = the crown's slope at r0), the crown is a parabola
  const aEnd = (crownEnd * Math.PI) / 180
  const slope = 1 / Math.tan(aEnd)
  const r0 = R - edge + edge * Math.cos(aEnd)
  const crown = (r0 * slope) / 2
  const y0 = apex - crown
  const yEdge = y0 - edge * Math.sin(aEnd) // the round's centre height
  const cy = (rho: number): number => y0 + crown * (1 - (rho / r0) ** 2)
  const { r: dr, at, depth, blend } = VOLUME_DIMPLE
  const rs = dr + blend
  /** height of the top: crown minus a smooth pit, (1 − t⁴)² in the distance from the dimple centre: a flat-ish bowl
   *  whose wall is steepest (~36°) at about r, easing to zero slope at r + blend (C1 rim, no crease) */
  const h = (x: number, z: number): number => {
    const d2 = (x * x + (z + at) * (z + at)) / (rs * rs)
    const pit = d2 < 1 ? depth * (1 - d2 * d2) * (1 - d2 * d2) : 0
    return cy(Math.hypot(x, z)) - pit
  }
  // grid inside rGrid; the lathe carries the crown from rGrid out to the round
  const rGrid = r0 * 0.86
  const side: RP[] = [
    { r: R - 0.1, y: SHAFT_H1 - 0.05 },
    { r: R, y: SHAFT_H1 + 0.05, crease: true },
    { r: R, y: yEdge },
    ...arc(R - edge, yEdge, edge, 0, crownEnd, 8).map(([r, y]) => ({ r, y })),
  ]
  for (let i = 1; i <= 6; i++) {
    const rr = r0 + ((rGrid - r0) * i) / 6
    side.push({ r: rr, y: cy(rr) })
  }
  const NA = 192
  const NR = 52
  const pos: number[] = []
  const nrm: number[] = []
  const idx: number[] = []
  const e = 0.004
  const put = (x: number, z: number): void => {
    pos.push(x, h(x, z), z)
    const nx = -(h(x + e, z) - h(x - e, z)) / (2 * e)
    const nz = -(h(x, z + e) - h(x, z - e)) / (2 * e)
    const l = Math.hypot(nx, 1, nz)
    nrm.push(nx / l, 1 / l, nz / l)
  }
  put(0, 0)
  for (let i = 1; i <= NR; i++) {
    const rho = (rGrid * i) / NR
    for (let j = 0; j < NA; j++) {
      const a = (j / NA) * Math.PI * 2
      put(Math.cos(a) * rho, Math.sin(a) * rho)
    }
  }
  const at0 = (i: number, j: number): number => (i === 0 ? 0 : 1 + (i - 1) * NA + (j % NA))
  for (let j = 0; j < NA; j++) idx.push(0, at0(1, j + 1), at0(1, j))
  for (let i = 1; i < NR; i++) {
    for (let j = 0; j < NA; j++) {
      const a = at0(i, j)
      const b = at0(i, j + 1)
      const c = at0(i + 1, j + 1)
      const d = at0(i + 1, j)
      idx.push(a, b, c, a, c, d)
    }
  }
  // (x, z) with y up: a counter-clockwise ring seen from above winds (a, c, b) for an up-facing triangle; finish()
  // keeps the order given, so check one triangle against its normal and flip all if needed
  const top = finish(pos, nrm, idx)
  orientUp(top)
  return merge([lathe(side, Math.max(segs, NA)), top])
}

/** flip a geometry's winding if its first triangle faces down */
function orientUp(g: THREE.BufferGeometry): void {
  const p = g.getAttribute('position')
  const ix = g.getIndex()!
  const v = (k: number): THREE.Vector3 => new THREE.Vector3(p.getX(ix.getX(k)), p.getY(ix.getX(k)), p.getZ(ix.getX(k)))
  const n = v(1)
    .sub(v(0))
    .cross(v(2).sub(v(0)))
  if (n.y >= 0) return
  for (let t = 0; t < ix.count; t += 3) {
    const b = ix.getX(t + 1)
    ix.setX(t + 1, ix.getX(t + 2))
    ix.setX(t + 2, b)
  }
  ix.needsUpdate = true
}
