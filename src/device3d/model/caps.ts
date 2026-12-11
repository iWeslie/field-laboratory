// the key plate: plinths (each cell a separate block standing 2 mm proud of the deck) and the
// "cupcake" caps on them — round domes, white-key pills, the blank key, black-key bases — plus the
// encoder blocks with their groove ring, the volume block, the speaker grille and the screen glass.
// heights are H (above the deck); x / z are local to the part's centre.
import * as THREE from 'three'
import { arc, circle, contour, flat, lathe, merge, sweep, type Outline, type PP } from './geom'
import {
  BLACK_BORE_R,
  BLACK_DISC_DROP,
  BLACK_LIP_ROUND,
  CAP_TOP,
  CUP,
  CUP_FLAT_R,
  GLASS_CHAMFER,
  GLASS_R,
  PLINTH_BOTTOM,
  PLINTH_R,
  PLINTH_ROUND,
  PLINTH_TOP,
  SPEAKER_HOLES,
  VOLUME_HOLE_R,
  WELL,
} from './dims'

export interface Seg {
  /** samples per 90° on round things / on plinth corners */
  round: number
  corner: number
}

/** plinth: a rounded block from deep in the gap up to H +2.0 with a small round on its top edge */
export function plinthProfile(): PP[] {
  return [
    { e: 0, y: PLINTH_BOTTOM },
    { e: 0, y: PLINTH_TOP - PLINTH_ROUND },
    ...arc(-PLINTH_ROUND, PLINTH_TOP - PLINTH_ROUND, PLINTH_ROUND, 0, 90, 5).map(([e, y]) => ({ e, y })),
  ]
}

export function plinth(hw: number, hd: number, seg: Seg, top = true): THREE.BufferGeometry {
  return sweep({ hw, hd, r: PLINTH_R }, plinthProfile(), { segs: seg.corner, top })
}

/** the plinth's flat top contour (where the edge round ends) */
export function plinthTopContour(hw: number, hd: number, seg: Seg): THREE.Vector2[] {
  return contour({ hw, hd, r: PLINTH_R }, -PLINTH_ROUND, seg.corner)
}

/** the cupcake section as [e, h]: e = outward offset from the flat-top outline, h = height above the plinth top. from
 *  the flat top's edge (0, 2) through the convex round to the wall, then the concave flare to the foot (CUP.foot, 0).
 *  one smooth curve: sweep() averages the normals through it, so the shading runs lit → shade → lit without a step */
function cupSection(): [number, number][] {
  const { round: R, draft, a, b, foot, flareSegs, roundSegs } = CUP
  const H = CAP_TOP - PLINTH_TOP
  const d = (draft * Math.PI) / 180
  const pts: [number, number][] = [[0, H]]
  // the convex round: centre (0, H − R), from straight up (90°) down to `draft`° short of horizontal-out
  for (const [e, h] of arc(0, H - R, R, 90, draft, roundSegs)) pts.push([e, h])
  // the flare: a cubic tangent to the round's end (direction draft° off vertical) and to the plinth at the foot
  const p0 = pts[pts.length - 1]
  const p1: [number, number] = [p0[0] + a * Math.sin(d), p0[1] - a * Math.cos(d)]
  const p2: [number, number] = [foot - b, 0]
  const p3: [number, number] = [foot, 0]
  for (let i = 1; i <= flareSegs; i++) {
    // denser near the foot, where the flare flattens out over a long run
    const t = 1 - (1 - i / flareSegs) ** 1.35
    const u = 1 - t
    const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
    pts.push([
      k[0] * p0[0] + k[1] * p1[0] + k[2] * p2[0] + k[3] * p3[0],
      k[0] * p0[1] + k[1] * p1[1] + k[2] * p2[1] + k[3] * p3[1],
    ])
  }
  return pts
}

/** cupcake profile for sweep(): bottom → top (the foot sits 0.01 into the plinth so no seam opens), e from the flat top */
export function cupProfile(): PP[] {
  const sec = cupSection()
  const out: PP[] = []
  for (let i = sec.length - 1; i >= 0; i--)
    out.push({
      e: sec[i][0],
      y: PLINTH_TOP - 0.01 + sec[i][1] * ((CAP_TOP - PLINTH_TOP + 0.01) / (CAP_TOP - PLINTH_TOP)),
    })
  return out
}

/** a cupcake cap over its flat-top outline (a dome: DOME) */
export function cupcake(o: Outline, seg: Seg): THREE.BufferGeometry {
  return sweep(o, cupProfile(), { segs: seg.round, top: true })
}

export const DOME: Outline = { hw: CUP_FLAT_R, hd: CUP_FLAT_R, r: CUP_FLAT_R }

/** black key base: the cupcake, its flat top bored out to BLACK_BORE_R — a 0.5–0.6 off-white lip at H +4.0 with a
 *  small round on its inner edge (a crisp line that catches the key) and a wall down past the recessed disc */
export function blackKeyBase(seg: Seg): THREE.BufferGeometry {
  const L = BLACK_LIP_ROUND
  const eBore = BLACK_BORE_R - CUP_FLAT_R
  const p = cupProfile()
  p.push({ e: eBore + L, y: CAP_TOP })
  for (const [e, y] of arc(eBore + L, CAP_TOP - L, L, 90, 180, 4)) p.push({ e, y })
  p.push({ e: eBore, y: CAP_TOP - BLACK_DISC_DROP - 0.15 })
  return sweep(DOME, p, { segs: seg.round })
}

/** the black disc: its own part, a flat top BLACK_DISC_DROP under the lip with a crisp edge (a 0.03 round) that
 *  fills the bore (0.015 clearance) */
export function blackKeyDisc(seg: Seg): THREE.BufferGeometry {
  const y = CAP_TOP - BLACK_DISC_DROP
  const r = BLACK_BORE_R - 0.015
  const e = 0.03
  return lathe(
    [{ r, y: y - 0.15 }, { r, y: y - e }, ...arc(r - e, y - e, e, 0, 90, 3).map(([rr, yy]) => ({ r: rr, y: yy }))],
    seg.round * 4 * 2,
    { top: true },
  )
}

/** a flat printed disc (decal / record dot) at height y with uvs mapping ±half mm onto rect */
export function decalDisc(
  r: number,
  y: number,
  half: number,
  rect = { u0: 0, v0: 0, u1: 1, v1: 1 },
  n = 48,
): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(r, n)
  g.rotateX(-Math.PI / 2)
  g.translate(0, y, 0)
  const p = g.getAttribute('position')
  const uv = g.getAttribute('uv')
  for (let i = 0; i < p.count; i++) {
    const u = 0.5 + p.getX(i) / (2 * half)
    const v = 0.5 - p.getZ(i) / (2 * half)
    uv.setXY(i, rect.u0 + u * (rect.u1 - rect.u0), rect.v0 + v * (rect.v1 - rect.v0))
  }
  return g
}

/** encoder block: plinth with a groove ring cut into its top (WELL): a slot wall to wall rIn → rOut, `depth` deep with
 *  hard floor corners, a small round on each lip, and the disc inside crowned a little. lips and disc are the plinth
 *  (keycap); walls and floor are the groove (encoderWell: te's warm, darker floor) */
export function encoderBlock(hw: number, seg: Seg): { plinth: THREE.BufferGeometry; well: THREE.BufferGeometry } {
  const n = seg.round * 4 * 2
  const { rIn, rOut, depth, lipIn, lipOut, crown } = WELL
  const T = PLINTH_TOP
  const sides = plinth(hw, hw, seg, false)
  const top = flat(plinthTopContour(hw, hw, seg), [circle(0, 0, rOut + lipOut, n)], T)
  const outerLip = lathe(
    [{ r: rOut + lipOut, y: T }, ...arc(rOut + lipOut, T - lipOut, lipOut, 90, 180, 4).map(([r, y]) => ({ r, y }))],
    n,
  )
  // the crowned disc: from under the neck out to the inner lip, a shallow cone (WELL.coneR → the rim, ~5°) eased into a
  // flat top under the knob, that the lip round continues down onto the inner wall. te's disc reads lighter than the
  // plinth outside the ring on the key's side (L +10…17 at 6.6–8.4 mm from the axis) and darker on the far side: it
  // tilts toward the key. a 1.6° parabola left it flat (±1)
  const r0 = 3.6
  const rRim = rIn - lipIn
  const span = rRim - WELL.coneR
  const disc: { r: number; y: number }[] = []
  for (let i = 0; i <= 16; i++) {
    const r = r0 + ((rRim - r0) * i) / 16
    // linear from the rim inward, a quadratic ease over the last `ease` mm into the flat top
    const d = rRim - r
    const ease = 1.2
    const h = d >= span + ease / 2 ? span : d <= span - ease / 2 ? d : span - (span + ease / 2 - d) ** 2 / (2 * ease)
    disc.push({ r, y: T + (crown * h) / span })
  }
  for (const [r, y] of arc(rRim, T - lipIn, lipIn, 90, 0, 4)) disc.push({ r, y })
  // sweep() takes its normals from the profile's direction: the disc runs up the lip and in to the axis (normals up)
  const inner = lathe([...disc.reverse(), { r: 0.01, y: T + crown }], n)
  const b = T - depth
  const well = lathe(
    [
      { r: rOut, y: T - lipOut },
      { r: rOut, y: b, crease: true },
      { r: rIn, y: b, crease: true },
      { r: rIn, y: T - lipIn },
    ],
    n,
  )
  return { plinth: merge([sides, top, inner, outerLip]), well }
}

/** the 2 × 1 block shared by the volume knob (in a round hole) and the blank key */
export function volumeBlock(
  hw: number,
  hd: number,
  holeX: number,
  seg: Seg,
): { plinth: THREE.BufferGeometry; hole: THREE.BufferGeometry } {
  const n = seg.round * 4 * 2
  const sides = plinth(hw, hd, seg, false)
  const top = flat(plinthTopContour(hw, hd, seg), [circle(holeX, 0, VOLUME_HOLE_R, n)], PLINTH_TOP)
  // a shallow cavity: its light walls and floor read as the soft grey ring round the knob in te's shots
  const depth = PLINTH_TOP - 0.6
  const wall = lathe(
    [
      { r: VOLUME_HOLE_R, y: PLINTH_TOP },
      { r: VOLUME_HOLE_R, y: depth },
    ],
    n,
  )
  wall.translate(holeX, 0, 0)
  const bottom = flat(circle(holeX, 0, VOLUME_HOLE_R, n), [], depth)
  return { plinth: merge([sides, top, wall]), hole: bottom }
}

/** speaker: a 2 × 2 plinth with the 13 × 13 grille (corners rounded off: 149 holes). each hole is a real bore:
 *  a small round on its lip (te's lit crescent on the far lip, the side facing the key), a near-vertical wall in the
 *  plate material 1.5 deep (so a top view sees the full Ø 1.1 dark core with a crisp edge), and a dark backing plate
 *  under all of them. plinth = plate + lips + walls (speaker),
 *  holes = the backing (speakerHole) */
export function speakerBlock(hw: number, seg: Seg): { plinth: THREE.BufferGeometry; holes: THREE.BufferGeometry } {
  const { n, pitch, r, cut, depth, lip, draft } = SPEAKER_HOLES
  const mid = (n - 1) / 2
  const T = PLINTH_TOP
  const holes: THREE.Vector2[][] = []
  const bores: THREE.BufferGeometry[] = []
  // one bore, translated per hole: the lip round then the wall (normals face the hole's axis)
  const bore = lathe(
    [
      { r: r + lip, y: T },
      ...arc(r + lip, T - lip, lip, 90, 180, 3).map(([rr, y]) => ({ r: rr, y })),
      { r: r - draft, y: T - depth },
    ],
    24,
  )
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const di = i - mid
      const dj = j - mid
      if (di * di + dj * dj > cut) continue
      const x = di * pitch
      const z = dj * pitch
      holes.push(circle(x, z, r + lip, 24))
      bores.push(bore.clone().translate(x, 0, z))
    }
  }
  bore.dispose()
  const sides = plinth(hw, hw, seg, false)
  const top = flat(plinthTopContour(hw, hw, seg), holes, T)
  const back = flat(contour({ hw: hw - 1, hd: hw - 1, r: 1 }, 0, 2), [], T - depth)
  return { plinth: merge([sides, top, ...bores]), holes: back }
}

/** screen glass: one black slab over the screen block, 1.0 corner radius, flush with the plinths, its top edge a 45°
 *  polished chamfer GLASS_CHAMFER across — hard creases both sides, so the chamfer is a band of faces of its own that
 *  mirrors the softbox as a crisp bright line */
export function glassSlab(hw: number, hd: number, seg: Seg): THREE.BufferGeometry {
  const c = GLASS_CHAMFER
  return sweep(
    { hw, hd, r: GLASS_R },
    [
      { e: 0, y: PLINTH_BOTTOM },
      { e: 0, y: PLINTH_TOP - c, crease: true },
      { e: -c, y: PLINTH_TOP },
    ],
    { segs: Math.max(seg.corner, 6), top: true },
  )
}
