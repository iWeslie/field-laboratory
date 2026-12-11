// the aluminium unibody and everything that is not a key: shell with 0.5 fillets, the deck (rim + right
// strip) with the plate opening, mic hole, vu slot + leds, printed crosshair and "field" tag, the antenna
// insert, the right-end port panel + power switch, the cream bottom panel, feet and velcro rings.
// x / z are three.js plan coordinates (centred), y is H (above the deck).
import * as THREE from 'three'
import type { MatKey } from '../types'
import { arc, circle, contour, finish, flat, lathe, merge, orient, sweep, type Outline, type PP } from './geom'
import {
  ANTENNA,
  BODY_R,
  CHARGE_LED,
  CROSSHAIR,
  D,
  FEET,
  FIELD_TAG,
  FILLET,
  FLOOR,
  JACK_R,
  JACKS,
  MIC,
  OPENING,
  PANEL_BOTTOM,
  PANEL_INSET,
  PORT_H,
  PORT_PANEL,
  POWER_SWITCH,
  SHELL_BOTTOM,
  USB_C,
  VELCRO,
  VU_SLOT,
  W,
  FOOT_BOTTOM,
  tx,
  tz,
} from './dims'

export interface Part {
  geom: THREE.BufferGeometry
  mat: MatKey
  name?: string
  /** keep as its own mesh (not merged into the static mesh of its material) */
  own?: boolean
}

const SHELL: Outline = { hw: W / 2, hd: D / 2, r: BODY_R }

function clipX(poly: THREE.Vector2[], xs: number, keepLeft: boolean): THREE.Vector2[] {
  const inside = (p: THREE.Vector2): boolean => (keepLeft ? p.x <= xs : p.x >= xs)
  const out: THREE.Vector2[] = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    if (inside(a)) out.push(a)
    if (inside(a) !== inside(b)) {
      const t = (xs - a.x) / (b.x - a.x)
      out.push(new THREE.Vector2(xs, a.y + t * (b.y - a.y)))
    }
  }
  return out
}

/** the plate opening in the deck, as an outline + centre (three.js plan coords) */
export function openingOutline(): { o: Outline; cx: number; cz: number } {
  return {
    o: { hw: (OPENING.x1 - OPENING.x0) / 2, hd: (OPENING.y1 - OPENING.y0) / 2, r: OPENING.r },
    cx: tx((OPENING.x0 + OPENING.x1) / 2),
    cz: tz((OPENING.y0 + OPENING.y1) / 2),
  }
}

/** the body's 0.5 edges (top and bottom) as te renders them: not a fillet but a flat facet with a small round where
 *  it meets the deck and a larger one where it turns down into the wall. te's top master shows, on all four sides, an
 *  even 4 px band (the facet: front L 129–155, right end 109–119, lit left 174–188, back 179–186) parted from the deck
 *  by a crisp 1–2 px line — dark on the sides facing away from the key (front L ≈ 88, right end 68), bright on the lit
 *  ones (left 248, back 250) — where a true fillet gave a soft ramp. its front elevation puts the facet at ≈ 36° (a
 *  3 px band 0.25 tall under 0.35 of plan), a dark line at the deck and a 3 px bright line where the wall round faces
 *  the camera. facet = the slope from the deck, deckRound = the small round's radius; the wall round's radius follows
 *  from the plan width and height (both FILLET) */
const EDGE = { facet: 36, deckRound: 0.12, deckSegs: 3, wallSegs: 6 }

/** the top edge in (e, y), from the wall top (0, −FILLET) — not included — to the deck (−FILLET, 0) */
export function topEdge(): [number, number][] {
  const b = (EDGE.facet * Math.PI) / 180
  const r1 = EDGE.deckRound
  const t1 = r1 * Math.tan(b / 2)
  // the facet's virtual corners: on the deck at e = −a, on the wall at y = −h
  const a = FILLET - t1
  const h = a * Math.tan(b)
  const t2 = FILLET - h
  const r2 = t2 / Math.tan((Math.PI / 2 - b) / 2)
  const turn = 90 - EDGE.facet
  const k = (turn * Math.PI) / 180
  return [
    // the wall round (centre (−r2, −FILLET)) from the wall up to the facet's normal
    ...arc(-r2, -FILLET, r2, 0, turn, EDGE.wallSegs),
    // the facet runs straight to the deck round, which turns it flat onto the deck (centre (−FILLET, −r1))
    [-FILLET + r1 * Math.cos(k), -r1 + r1 * Math.sin(k)],
    ...arc(-FILLET, -r1, r1, turn, 90, EDGE.deckSegs),
  ]
}

/** the bottom edge in (e, y), from the underside (−FILLET, SHELL_BOTTOM) — not included — to the wall foot
 *  (0, SHELL_BOTTOM + FILLET): the top edge mirrored */
export function bottomEdge(): [number, number][] {
  const top: [number, number][] = [[0, -FILLET], ...topEdge()]
  return top
    .reverse()
    .slice(1)
    .map(([e, y]) => [e, SHELL_BOTTOM - y])
}

/** the antenna insert's slot: insert width + a seam each side, as a notch through the shell's front run */
function antennaSlot(): { x0: number; x1: number; s0: number; s1: number } {
  const x0 = tx(ANTENNA.X) - ANTENNA.w / 2
  return { x0, x1: x0 + ANTENNA.w, s0: x0 - ANTENNA.seam, s1: x0 + ANTENNA.w + ANTENNA.seam }
}

/** the rim with the antenna slot cut from the plate opening's front edge to the deck's front edge: one polygon, the
 *  outer ring walked to the slot, up its right side, round the opening backwards, down its left side and on */
function notchedRim(outer: THREE.Vector2[], hole: THREE.Vector2[], s0: number, s1: number): THREE.Vector2[] {
  const front = (ring: THREE.Vector2[]): number =>
    ring.findIndex((a, i) => {
      const b = ring[(i + 1) % ring.length]
      return Math.abs(a.y - b.y) < 1e-6 && a.y > 0 && a.x > s1 && b.x < s0
    })
  const i = front(outer)
  const h = front(hole)
  if (i < 0 || h < 0) return outer
  const zo = outer[i].y
  const zh = hole[h].y
  const V = (x: number, z: number): THREE.Vector2 => new THREE.Vector2(x, z)
  const out = outer.slice(0, i + 1)
  out.push(V(s1, zo), V(s1, zh))
  for (let k = 0; k < hole.length; k++) out.push(hole[(h - k + hole.length) % hole.length])
  out.push(V(s0, zh), V(s0, zo))
  out.push(...outer.slice(i + 1))
  return out
}

export function shellParts(segs: number): Part[] {
  const bottom = bottomEdge()
  const top = topEdge()
  const p: PP[] = [
    { e: -PANEL_INSET - 0.3, y: SHELL_BOTTOM },
    { e: -FILLET, y: SHELL_BOTTOM },
    ...bottom.map(([e, y]) => ({ e, y })),
    { e: 0, y: -FILLET },
    ...top.map(([e, y]) => ({ e, y })),
  ]
  const wallFrom = 1 + bottom.length
  const wallTo = wallFrom + 1
  const slot = antennaSlot()
  const notch = { x0: slot.s0, x1: slot.s1 }
  const edge = merge([
    sweep(SHELL, p, { segs, from: 0, to: 1 }),
    sweep(SHELL, p, { segs, from: 1, to: wallFrom, notch }),
    sweep(SHELL, p, { segs, from: wallTo, to: p.length - 1, notch }),
  ])
  const wall = sweep(SHELL, p, { segs, from: wallFrom, to: wallTo, notch })

  // deck: the rim (body) and the right strip, split just right of the plate opening
  const outer = contour(SHELL, -FILLET, segs)
  const op = openingOutline()
  const xs = tx(OPENING.x1) + 0.3
  const hole = contour(op.o, 0, 4, op.cx, op.cz)
  const rim = flat(notchedRim(clipX(outer, xs, true), hole, slot.s0, slot.s1), [], 0)
  const strip = flat(
    clipX(outer, xs, false),
    [circle(tx(MIC.X), tz(MIC.Y), MIC.r, 20), ...vuWindows().map((w) => contour(w.o, 0, 3, w.cx, w.cz))],
    0,
  )
  // the opening's inner wall (reads as the dark line round the plate) and the floor
  const openWall = sweep(
    op.o,
    [
      { e: 0, y: 0 },
      { e: 0, y: FLOOR },
    ],
    { segs: 4 },
  )
  openWall.translate(op.cx, 0, op.cz)
  const floor = flat(contour(op.o, 0.5, 4, op.cx, op.cz), [], FLOOR)
  return [
    { geom: edge, mat: 'bodyEdge' },
    { geom: wall, mat: 'body' },
    { geom: rim, mat: 'body' },
    { geom: strip, mat: 'strip' },
    { geom: openWall, mat: 'gap' },
    { geom: floor, mat: 'plate' },
  ]
}

/** the 14 vu windows (index 0 = nearest the keyboard edge): te's pitch 1.32 — 1.07 window, 0.25 web — centred on the
 *  slot's span */
function vuWindows(): { o: Outline; cx: number; cz: number }[] {
  const { X, Y0, Y1, w, segments: n, win, web, r } = VU_SLOT
  const pitch = win + web
  const run = n * win + (n - 1) * web
  const yEnd = (Y0 + Y1) / 2 + run / 2
  return Array.from({ length: n }, (_, i) => ({
    o: { hw: w / 2, hd: win / 2, r },
    cx: tx(X),
    cz: tz(yEnd - win / 2 - i * pitch),
  }))
}

/** mic pinhole and the level meter: 14 windows cut into the aluminium (walls in the machined-edge finish, a dark floor
 *  for the clearance round each segment), aluminium webs at deck height between them, and the 14 led segments (index 0
 *  = nearest the keyboard edge) filling each window VU_SLOT.ledDrop below the deck */
export function stripParts(): { parts: Part[]; leds: Part[] } {
  const mic = lathe(
    [
      { r: MIC.r, y: 0 },
      { r: MIC.r, y: -MIC.depth },
    ],
    20,
  )
  mic.translate(tx(MIC.X), 0, tz(MIC.Y))
  const micBottom = flat(circle(tx(MIC.X), tz(MIC.Y), MIC.r, 20), [], -MIC.depth)
  const walls: THREE.BufferGeometry[] = []
  const floors: THREE.BufferGeometry[] = []
  const leds: Part[] = []
  const d = VU_SLOT.depth
  const top = -VU_SLOT.ledDrop
  vuWindows().forEach((w, i) => {
    const wall = sweep(
      w.o,
      [
        { e: 0, y: 0 },
        { e: 0, y: -d },
      ],
      { segs: 3 },
    )
    wall.translate(w.cx, 0, w.cz)
    walls.push(wall)
    floors.push(flat(contour(w.o, 0, 3, w.cx, w.cz), [], -d))
    // the segment: a block filling the window (0.03 clearance) with a small round on its top edge
    const c = 0.03
    const g = sweep(
      { hw: w.o.hw - c, hd: w.o.hd - c, r: Math.max(w.o.r - c, 0.02) },
      [{ e: 0, y: -d }, { e: 0, y: top - 0.03 }, ...arc(-0.03, top - 0.03, 0.03, 0, 90, 2).map(([e, y]) => ({ e, y }))],
      { segs: 3, top: true },
    )
    g.translate(w.cx, 0, w.cz)
    leds.push({ geom: g, mat: 'led', name: `led-${i}`, own: true })
  })
  // printed crosshair: one hairline across the strip, stopping at the window it meets
  const line = (x0: number, x1: number): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(x1 - x0, CROSSHAIR.w)
    g.rotateX(-Math.PI / 2)
    g.translate(tx((x0 + x1) / 2), 0.004, tz(CROSSHAIR.Y))
    return g
  }
  const half = VU_SLOT.w / 2 + 0.15
  const cross = merge([line(CROSSHAIR.X0, VU_SLOT.X - half), line(VU_SLOT.X + half, CROSSHAIR.X1)])
  return {
    parts: [
      { geom: merge([mic, micBottom, ...floors]), mat: 'gap' },
      { geom: merge(walls), mat: 'bodyEdge' },
      { geom: cross, mat: 'tag', name: 'crosshair', own: true },
    ],
    leds,
  }
}

/** the strip wordmark's decal plane: w (across X) × h (along Y) mm, centred at device (X, Y); u runs along +X, v toward
 *  −Y (up in a top view), like the tag's plane — the text's rotation lives in its texture */
export function wordmarkPlane(w: number, h: number, X: number, Y: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h)
  g.rotateX(-Math.PI / 2)
  g.translate(tx(X), 0.005, tz(Y))
  return g
}

/** the boxed "field" tag decal plane (w × h mm, centred on the printed box) */
export function tagPlane(w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h)
  g.rotateX(-Math.PI / 2)
  g.translate(tx((FIELD_TAG.X0 + FIELD_TAG.X1) / 2), 0.005, tz((FIELD_TAG.Y0 + FIELD_TAG.Y1) / 2))
  return g
}

/** the antenna insert's path in the front section (z, y), with outward normals: along the deck from the plate opening,
 *  over the top edge, down the front face and round the bottom edge to the underside */
function antennaPath(): { z: number; y: number; nz: number; ny: number }[] {
  const zf = D / 2
  const pe: [number, number][] = [
    [tz(OPENING.y1) - zf, 0],
    [-FILLET, 0],
    ...[[0, -FILLET] as [number, number], ...topEdge()].reverse().slice(1),
    ...[[-FILLET, SHELL_BOTTOM] as [number, number], ...bottomEdge()].reverse(),
  ]
  // normals: the path runs deck → front → down, so the outside is to its left: (−dy, de), averaged at each point
  const seg = (a: [number, number], b: [number, number]): [number, number] => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]
  }
  return pe.map((p, i) => {
    const n0 = i > 0 ? seg(pe[i - 1], p) : null
    const n1 = i < pe.length - 1 ? seg(p, pe[i + 1]) : null
    let ne = (n0?.[0] ?? 0) + (n1?.[0] ?? 0)
    let ny = (n0?.[1] ?? 0) + (n1?.[1] ?? 0)
    const l = Math.hypot(ne, ny) || 1
    ne /= l
    ny /= l
    return { z: zf + p[0], y: p[1], nz: ne, ny }
  })
}

/** the 2.4 GHz antenna: the insert recessed in its slot through the deck and the shell's front (shellParts cuts the
 *  rim and the edge / wall sweeps), the slot's seams dark. insert = its face `recess` under the aluminium and its
 *  sides down to the seam floor (port: the body's cream plastic); slot = the seam floors, the slot walls and the cap
 *  closing its end on the underside (gap) */
export function antenna(): { insert: THREE.BufferGeometry; slot: THREE.BufferGeometry } {
  const path = antennaPath()
  const { recess, depth } = ANTENNA
  const { x0, x1, s0, s1 } = antennaSlot()
  const at = (p: (typeof path)[number], d: number): [number, number] => [p.z - d * p.nz, p.y - d * p.ny]
  /** a strip across x from xa to xb along the path, `d` in, facing out */
  const face = (d: number, xa: number, xb: number): THREE.BufferGeometry => {
    const pos: number[] = []
    const nrm: number[] = []
    const idx: number[] = []
    path.forEach((p, i) => {
      const [z, y] = at(p, d)
      pos.push(xa, y, z, xb, y, z)
      nrm.push(0, p.ny, p.nz, 0, p.ny, p.nz)
      if (i > 0) idx.push((i - 1) * 2, i * 2, (i - 1) * 2 + 1, (i - 1) * 2 + 1, i * 2, i * 2 + 1)
    })
    orient(idx, 0, pos, nrm)
    return finish(pos, nrm, idx)
  }
  /** a wall at x between the path `d0` and `d1` in, facing nx (±1) */
  const side = (x: number, d0: number, d1: number, nx: number): THREE.BufferGeometry => {
    const pos: number[] = []
    const nrm: number[] = []
    const idx: number[] = []
    path.forEach((p, i) => {
      const [za, ya] = at(p, d0)
      const [zb, yb] = at(p, d1)
      pos.push(x, ya, za, x, yb, zb)
      nrm.push(nx, 0, 0, nx, 0, 0)
      if (i > 0) idx.push((i - 1) * 2, i * 2, (i - 1) * 2 + 1, (i - 1) * 2 + 1, i * 2, i * 2 + 1)
    })
    orient(idx, 0, pos, nrm)
    return finish(pos, nrm, idx)
  }
  // the slot's end on the underside: a cap from the underside up to the seam floor, facing into the slot (+z)
  const end = path[path.length - 1]
  const cap = new THREE.PlaneGeometry(s1 - s0, depth)
  cap.translate((s0 + s1) / 2, end.y + depth / 2, end.z)
  const insert = merge([face(recess, x0, x1), side(x0, recess, depth, -1), side(x1, recess, depth, 1)])
  const slot = merge([face(depth, s0, x0), face(depth, x1, s1), side(s0, 0, depth, 1), side(s1, 0, depth, -1), cap])
  return { insert, slot }
}

/** rotate a part built "facing +y" so it faces +x on the right end face, centred at (front distance f, H h) */
function onRight(g: THREE.BufferGeometry, f: number, h: number, out = 0): THREE.BufferGeometry {
  g.rotateZ(-Math.PI / 2)
  g.translate(W / 2 + out, h, D / 2 - f)
  return g
}

/** flat printed / dark shapes on the port panel */
function patch(o: Outline, lift: number): THREE.BufferGeometry {
  return sweep(
    o,
    [
      { e: 0, y: 0 },
      { e: 0, y: lift, crease: true },
    ],
    { segs: 6, top: true },
  )
}

export function portParts(): Part[] {
  const pp = PORT_PANEL
  const panel = sweep(
    { hw: (pp.h0 - pp.h1) / 2, hd: (pp.f1 - pp.f0) / 2, r: pp.r },
    [
      { e: 0, y: -0.4 },
      { e: 0, y: pp.proud - 0.08 },
      ...arc(-0.08, pp.proud - 0.08, 0.08, 0, 90, 3).map(([e, y]) => ({ e, y })),
    ],
    { segs: 6, top: true },
  )
  onRight(panel, (pp.f0 + pp.f1) / 2, (pp.h0 + pp.h1) / 2)
  // the power nub: a rounded slab whose outer end is fully rounded — its end-face corners and its edge round share one
  // radius, so the corners are sphere octants (soft in plan, in section and end-on). it sits in a slightly larger
  // dark slot in the panel (te's side elevation shows the thin dark outline round it)
  const sw = POWER_SWITCH
  const swLen = sw.f1 - sw.f0
  const swO: Outline = { hw: (sw.h0 - sw.h1) / 2, hd: swLen / 2, r: sw.round }
  const sw3 = sweep(
    swO,
    [
      { e: 0, y: -1 },
      { e: 0, y: sw.out - sw.round },
      ...arc(-sw.round, sw.out - sw.round, sw.round, 0, 90, 10).map(([e, y]) => ({ e, y })),
    ],
    { segs: 10, top: true },
  )
  onRight(sw3, (sw.f0 + sw.f1) / 2, (sw.h0 + sw.h1) / 2, pp.proud)
  const slot = onRight(
    patch({ hw: swO.hw + sw.slot, hd: swO.hd + sw.slot, r: sw.round + sw.slot }, 0.015),
    (sw.f0 + sw.f1) / 2,
    (sw.h0 + sw.h1) / 2,
    pp.proud,
  )
  const z = pp.proud
  const usb = onRight(patch({ hw: USB_C.h / 2, hd: USB_C.w / 2, r: USB_C.h / 2 }, 0.02), USB_C.f, PORT_H, z)
  const jacks = JACKS.map((f) => onRight(patch({ hw: JACK_R, hd: JACK_R, r: JACK_R }, 0.02), f, PORT_H, z))
  const led = onRight(patch({ hw: CHARGE_LED.r, hd: CHARGE_LED.r, r: CHARGE_LED.r }, 0.03), CHARGE_LED.f, PORT_H, z)
  return [
    { geom: panel, mat: 'port' },
    // B16: the switch is its own part, so it can slide (on / off) and be clicked
    { geom: sw3, mat: 'port', name: 'power-switch', own: true },
    { geom: merge([usb, ...jacks, slot]), mat: 'gap' },
    { geom: led, mat: 'led', name: 'charge-led', own: true },
  ]
}

export function bottomParts(segs: number): Part[] {
  const o: Outline = { hw: W / 2 - PANEL_INSET, hd: D / 2 - PANEL_INSET, r: 1.5 }
  // profiles run bottom → top so the swept normals face outward
  const sides = sweep(
    o,
    [
      { e: -0.6, y: PANEL_BOTTOM },
      ...arc(-0.6, PANEL_BOTTOM + 0.6, 0.6, -90, 0, 5).map(([e, y]) => ({ e, y })),
      { e: 0, y: SHELL_BOTTOM + 0.1 },
    ],
    { segs },
  )
  const under = flat(contour(o, -0.6, segs), [], PANEL_BOTTOM, false)
  const feet: THREE.BufferGeometry[] = []
  for (const X of [FEET.fromEnd, W - FEET.fromEnd]) {
    for (const Y of [FEET.fromEdge, D - FEET.fromEdge]) {
      const f = lathe(
        [
          { r: FEET.r - 0.7, y: FOOT_BOTTOM },
          ...arc(FEET.r - 0.7, FOOT_BOTTOM + 0.7, 0.7, -90, 0, 5).map(([r, y]) => ({ r, y })),
          { r: FEET.r, y: PANEL_BOTTOM + 0.1 },
        ],
        64,
      )
      const b = flat(circle(0, 0, FEET.r - 0.7, 64), [], FOOT_BOTTOM, false)
      const m = merge([f, b])
      m.translate(tx(X), 0, tz(Y))
      feet.push(m)
    }
  }
  const velcro = VELCRO.X.map((X) => {
    const g = lathe(
      [
        { r: VELCRO.hole, y: PANEL_BOTTOM + 0.1 },
        { r: VELCRO.hole, y: PANEL_BOTTOM - VELCRO.h, crease: true },
        { r: VELCRO.r, y: PANEL_BOTTOM - VELCRO.h, crease: true },
        { r: VELCRO.r, y: PANEL_BOTTOM + 0.1 },
      ],
      96,
    )
    g.translate(tx(X), 0, tz(VELCRO.Y))
    return g
  })
  return [
    { geom: merge([sides, under]), mat: 'bodyBottom' },
    { geom: merge(feet), mat: 'foot' },
    { geom: merge(velcro), mat: 'gap', name: 'velcro', own: true },
  ]
}
