// geometry primitives (mm). the workhorse is sweep(): a 2d profile swept round a rounded-rectangle plan,
// with analytic smooth normals — it makes the shell, plinths, domes, pills, the blank key, black-key bases,
// knob shafts and caps (a circle is a rounded rect with r = half size; lathe() is the r = 0 special case).
// every geometry is indexed with position / normal / uv so static parts merge per material slot.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** plan outline: half width (x), half depth (z), corner radius, all at profile offset e = 0 */
export interface Outline {
  hw: number
  hd: number
  r: number
}
/** profile point: e = outward offset from the outline (mm, negative = inward), y = height. crease = hard edge */
export interface PP {
  e: number
  y: number
  crease?: boolean
}

/** box-projected uvs are in mm / UV_MM (1 uv unit = 100 mm) so the look can tile grain maps in real units */
export const UV_MM = 100

interface Ring {
  e: number
  y: number
  nr: number
  ny: number
  join: boolean
}

function segNormal(a: PP, b: PP): [number, number] {
  const de = b.e - a.e
  const dy = b.y - a.y
  const l = Math.hypot(de, dy) || 1
  return [dy / l, -de / l]
}

/** expand a profile into rings with normals (creases duplicate the ring) */
function rings(p: PP[]): Ring[] {
  const out: Ring[] = []
  for (let i = 0; i < p.length; i++) {
    const nIn = i > 0 ? segNormal(p[i - 1], p[i]) : null
    const nOut = i < p.length - 1 ? segNormal(p[i], p[i + 1]) : null
    if (p[i].crease && nIn && nOut) {
      out.push({ e: p[i].e, y: p[i].y, nr: nIn[0], ny: nIn[1], join: true })
      out.push({ e: p[i].e, y: p[i].y, nr: nOut[0], ny: nOut[1], join: false })
      continue
    }
    let nr = (nIn?.[0] ?? 0) + (nOut?.[0] ?? 0)
    let ny = (nIn?.[1] ?? 0) + (nOut?.[1] ?? 0)
    const l = Math.hypot(nr, ny) || 1
    nr /= l
    ny /= l
    out.push({ e: p[i].e, y: p[i].y, nr, ny, join: i > 0 })
  }
  return out
}

/** a slot cut through the outline's +z straight edge (the front), between x0 < x1 (both on the straight run) */
export interface Notch {
  x0: number
  x1: number
}

/** points of the plan ring at offset e: position + outward direction. with a notch, the front straight run gains a
 *  point at x1 and one at x0 (in ring order), the first flagged `cut`: the faces between them are left out */
export function planRing(
  o: Outline,
  e: number,
  segs: number,
  notch?: Notch,
): { x: number; z: number; dx: number; dz: number; cut?: boolean }[] {
  const pts: { x: number; z: number; dx: number; dz: number; cut?: boolean }[] = []
  const re = Math.max(o.r + e, 0)
  const cxh = Math.max(o.hw + e - re, 0)
  const czh = Math.max(o.hd + e - re, 0)
  const noX = o.hw - o.r < 1e-6
  const noZ = o.hd - o.r < 1e-6
  const corners: [number, number, number][] = [
    [1, 1, 0],
    [-1, 1, 90],
    [-1, -1, 180],
    [1, -1, 270],
  ]
  corners.forEach(([sxk, szk, a0], k) => {
    // skip a corner's first point when the straight before it has zero length (it would duplicate)
    const skipFirst = k % 2 === 1 ? noX : noZ
    for (let i = skipFirst ? 1 : 0; i <= segs; i++) {
      const a = ((a0 + (90 * i) / segs) * Math.PI) / 180
      const dx = Math.cos(a)
      const dz = Math.sin(a)
      pts.push({ x: sxk * cxh + re * dx, z: szk * czh + re * dz, dx, dz })
    }
    // the front run goes from the front-right corner (k 0) to the front-left one (k 1), +x → −x
    if (k === 0 && notch) {
      const z = czh + re
      pts.push({ x: notch.x1, z, dx: 0, dz: 1, cut: true }, { x: notch.x0, z, dx: 0, dz: 1 })
    }
  })
  return pts
}

/** flip a triangle range so its winding agrees with the vertex normals */
export function orient(idx: number[], from: number, pos: number[], nrm: number[]): void {
  const v = (i: number): THREE.Vector3 => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])
  for (let t = from; t < idx.length; t += 3) {
    const a = v(idx[t])
    const b = v(idx[t + 1])
    const c = v(idx[t + 2])
    const n = b.sub(a).cross(c.sub(a))
    if (n.lengthSq() < 1e-12) continue
    const vn = new THREE.Vector3(nrm[idx[t] * 3], nrm[idx[t] * 3 + 1], nrm[idx[t] * 3 + 2])
    if (n.dot(vn) < 0) {
      for (let s = from; s < idx.length; s += 3) {
        const tmp = idx[s + 1]
        idx[s + 1] = idx[s + 2]
        idx[s + 2] = tmp
      }
    }
    return
  }
}

export interface SweepOpts {
  /** samples per 90° corner */
  segs?: number
  /** close the top / bottom with a flat fan */
  top?: boolean
  bottom?: boolean
  /** faces point inward (a hole's wall) */
  inside?: boolean
  /** only emit the rings in [from, to] (profile indices) — normals still use the whole profile */
  from?: number
  to?: number
  /** leave a slot through the front straight run (see Notch); not for top / bottom caps */
  notch?: Notch
}

/** sweep a profile round a rounded-rect outline. y up, plan in xz, centred at the origin */
export function sweep(o: Outline, profile: PP[], opts: SweepOpts = {}): THREE.BufferGeometry {
  const segs = opts.segs ?? 12
  // map profile indices to ring indices (creases expand)
  const all = rings(profile)
  let lo = 0
  let hi = all.length - 1
  if (opts.from !== undefined || opts.to !== undefined) {
    let k = 0
    const firstOf: number[] = []
    const lastOf: number[] = []
    for (let i = 0; i < profile.length; i++) {
      firstOf[i] = k
      k += profile[i].crease && i > 0 && i < profile.length - 1 ? 2 : 1
      lastOf[i] = k - 1
    }
    lo = opts.from !== undefined ? lastOf[opts.from] : 0
    hi = opts.to !== undefined ? firstOf[opts.to] : all.length - 1
  }
  const rs = all.slice(lo, hi + 1)
  const sgn = opts.inside ? -1 : 1
  const pos: number[] = []
  const nrm: number[] = []
  const idx: number[] = []
  let n = 0
  let cut = -1
  rs.forEach((r) => {
    const ring = planRing(o, r.e, segs, opts.notch)
    n = ring.length
    cut = ring.findIndex((p) => p.cut)
    for (const p of ring) {
      pos.push(p.x, r.y, p.z)
      nrm.push(sgn * r.nr * p.dx, sgn * r.ny, sgn * r.nr * p.dz)
    }
  })
  for (let i = 1; i < rs.length; i++) {
    if (!rs[i].join) continue
    const a0 = (i - 1) * n
    const b0 = i * n
    for (let j = 0; j < n; j++) {
      if (j === cut) continue
      const j1 = (j + 1) % n
      idx.push(a0 + j, b0 + j, b0 + j1, a0 + j, b0 + j1, a0 + j1)
    }
  }
  orient(idx, 0, pos, nrm)
  const cap = (r: Ring, up: number): void => {
    const ring = planRing(o, r.e, segs)
    const base = pos.length / 3
    for (const p of ring) {
      pos.push(p.x, r.y, p.z)
      nrm.push(0, up, 0)
    }
    pos.push(0, r.y, 0)
    nrm.push(0, up, 0)
    const c = base + ring.length
    const from = idx.length
    for (let j = 0; j < ring.length; j++) idx.push(c, base + j, base + ((j + 1) % ring.length))
    orient(idx, from, pos, nrm)
  }
  if (opts.top) cap(rs[rs.length - 1], 1)
  if (opts.bottom) cap(rs[0], -1)
  return finish(pos, nrm, idx)
}

/** a profile in (radius, y) swept round the y axis */
export function lathe(
  profile: { r: number; y: number; crease?: boolean }[],
  segs: number,
  opts: Omit<SweepOpts, 'segs'> = {},
): THREE.BufferGeometry {
  return sweep(
    { hw: 0, hd: 0, r: 0 },
    profile.map((p) => ({ e: p.r, y: p.y, crease: p.crease })),
    { ...opts, segs: Math.max(2, Math.round(segs / 4)) },
  )
}

export function finish(pos: number[], nrm: number[], idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  g.setIndex(idx)
  boxUV(g)
  return g
}

/** box-projected uvs from the dominant normal axis, in mm / UV_MM */
export function boxUV(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position')
  const nn = g.getAttribute('normal')
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(nn.getX(i))
    const ay = Math.abs(nn.getY(i))
    const az = Math.abs(nn.getZ(i))
    let u: number
    let v: number
    if (ay >= ax && ay >= az) {
      u = p.getX(i)
      v = -p.getZ(i)
    } else if (ax >= az) {
      u = p.getZ(i)
      v = p.getY(i)
    } else {
      u = p.getX(i)
      v = p.getY(i)
    }
    uv[i * 2] = u / UV_MM
    uv[i * 2 + 1] = v / UV_MM
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}

/** a flat face at height y with holes. contour points are (x, z) in plan. up = normal +y */
export function flat(outer: THREE.Vector2[], holes: THREE.Vector2[][], y: number, up = true): THREE.BufferGeometry {
  // ShapeGeometry is built in xy with +z normal; rotating −90° about x maps (x, s) → (x, 0, −s)
  const flip = (v: THREE.Vector2): THREE.Vector2 => new THREE.Vector2(v.x, up ? -v.y : v.y)
  const shape = new THREE.Shape(outer.map(flip))
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(flip)))
  const g = new THREE.ShapeGeometry(shape, 1)
  g.rotateX(up ? -Math.PI / 2 : Math.PI / 2)
  g.translate(0, y, 0)
  return boxUV(g)
}

/** plan contour of an outline at offset e as Vector2 (x, z) */
export function contour(o: Outline, e: number, segs: number, cx = 0, cz = 0): THREE.Vector2[] {
  return planRing(o, e, segs).map((p) => new THREE.Vector2(p.x + cx, p.z + cz))
}

export function circle(cx: number, cz: number, r: number, n: number): THREE.Vector2[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    return new THREE.Vector2(cx + Math.cos(a) * r, cz + Math.sin(a) * r)
  })
}

/** merge (and dispose the inputs) */
export function merge(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const list = gs.filter((g) => g.getAttribute('position').count > 0)
  const m = mergeGeometries(list, false)
  if (!m) throw new Error('model: merge failed (attribute mismatch)')
  for (const g of gs) g.dispose()
  return m
}

/** quadratic bezier samples (exclusive of the start point) */
export function quad(a: [number, number], c: [number, number], b: [number, number], n: number): [number, number][] {
  const out: [number, number][] = []
  for (let i = 1; i <= n; i++) {
    const t = i / n
    const u = 1 - t
    out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]])
  }
  return out
}

/** quarter-arc samples from angle a0 to a1 (degrees) round centre (cx, cy), radius r — exclusive of a0 */
export function arc(cx: number, cy: number, r: number, a0: number, a1: number, n: number): [number, number][] {
  const out: [number, number][] = []
  for (let i = 1; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return out
}
