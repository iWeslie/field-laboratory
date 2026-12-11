// dev-only stand-in OP–1 field model for tuning the look (src/device3d/look) before the real model lands.
// 1 unit = 1 mm, deck (aluminium top face) at y = 0, every mesh tagged with userData.mat. not shipped.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {
  BODY,
  BUTTONS,
  ENCODER_GEOMS,
  KEYS,
  BLACK_STRIP,
  SPEAKER,
  SPEAKER_GRID,
  SCREEN_CELL,
  VOLUME,
  BLANK_KEY,
  cell,
  type Rect,
} from '../src/device/layout'
import type { MatKey, OP1Model, Control } from '../src/device3d/types'
import type { ButtonId, EncoderColor } from '../src/core/types'

const S = 288 / BODY.w
const W = 288
const D = BODY.h * S
const X = (u: number): number => (u - BODY.x) * S - W / 2
const Z = (v: number): number => (v - BODY.y) * S - D / 2
const GAP = 0.6
const PLINTH_TOP = 2.0

function rrShape(w: number, d: number, r: number): THREE.Shape {
  const s = new THREE.Shape()
  const x0 = -w / 2,
    y0 = -d / 2
  r = Math.min(r, w / 2, d / 2)
  s.moveTo(x0 + r, y0)
  s.lineTo(x0 + w - r, y0)
  s.absarc(x0 + w - r, y0 + r, r, -Math.PI / 2, 0, false)
  s.lineTo(x0 + w, y0 + d - r)
  s.absarc(x0 + w - r, y0 + d - r, r, 0, Math.PI / 2, false)
  s.lineTo(x0 + r, y0 + d)
  s.absarc(x0 + r, y0 + d - r, r, Math.PI / 2, Math.PI, false)
  s.lineTo(x0, y0 + r)
  s.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false)
  return s
}

/** rounded-rect slab from y0 to y1 with a round-ish bevel of b, centred at (cx, cz) */
function slab(
  w: number,
  d: number,
  r: number,
  y0: number,
  y1: number,
  b: number,
  cx = 0,
  cz = 0,
  seg = 10,
): THREE.BufferGeometry {
  const depth = Math.max(0.01, y1 - y0 - 2 * b)
  const g = new THREE.ExtrudeGeometry(rrShape(w, d, r), {
    depth,
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelOffset: -b,
    bevelSegments: 4,
    curveSegments: seg,
  })
  g.rotateX(-Math.PI / 2)
  g.translate(cx, y0 + b, cz)
  // extrude puts the shape's +y at -z: mirror back so the rect is not flipped (it is symmetric anyway)
  return g
}

/** te "cupcake": flare foot -> crease wall -> rounded flat top. returns a lathe (y from 0 to h) */
function cupcakeProfile(rTop: number, h: number, flare: number, round: number, hole = 0): THREE.Vector2[] {
  const pts: THREE.Vector2[] = []
  const rw = rTop
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2)
    pts.push(new THREE.Vector2(rw + flare - Math.sin(a) * flare, flare - Math.cos(a) * flare))
  }
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2)
    pts.push(new THREE.Vector2(rw - round + Math.cos(a) * round, h - round + Math.sin(a) * round))
  }
  if (hole > 0) {
    pts.push(new THREE.Vector2(hole, h), new THREE.Vector2(hole, h - 0.3), new THREE.Vector2(0.001, h - 0.3))
  } else pts.push(new THREE.Vector2(0.001, h))
  return pts
}

function mesh(g: THREE.BufferGeometry, mat: MatKey): THREE.Mesh {
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#f0f' }))
  m.userData.mat = mat
  m.castShadow = true
  m.receiveShadow = true
  return m
}

function rectMM(r: Rect): { cx: number; cz: number; w: number; d: number } {
  return { cx: X(r.x + r.w / 2), cz: Z(r.y + r.h / 2), w: r.w * S - GAP, d: r.h * S - GAP }
}

function iconTexture(text: string): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.font = '300 52px "Inter Tight Variable", sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 64, 66)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

const ICON_TEXT: Partial<Record<ButtonId, string>> = {
  t1: '1',
  t2: '2',
  t3: '3',
  t4: '4',
  shift: 'shift',
  k1: '1',
  k2: '2',
  k3: '3',
  k4: '4',
  k5: '5',
  k6: '6',
  k7: '7',
  k8: '8',
  left: '←',
  right: '→',
  lift: '↑',
  drop: '↓',
  play: '▶',
  stop: '■',
  com: 'COM',
}

export function buildStandInModel(): OP1Model {
  const root = new THREE.Group()
  root.name = 'op1-standin'
  const add = (o: THREE.Object3D, parent: THREE.Object3D = root): THREE.Object3D => (parent.add(o), o)

  // shell: aluminium unibody, H 0 -> -10, top fillet 0.5; cream panel; feet
  {
    // shell with the plate opening (the cells sit in a recess, the gaps show the dark plate)
    const pr0 = rectMM(cell(1, 1, 17, 6))
    const outer = rrShape(W, D, 5.1)
    const hole = rrShape(pr0.w + GAP, pr0.d + GAP, 0.8)
    const hp = new THREE.Path(
      hole
        .getPoints(8)
        .map((p) => new THREE.Vector2(p.x + pr0.cx, p.y - pr0.cz))
        .reverse(),
    )
    outer.holes.push(hp)
    const depth = 10 - 1.0
    const g = new THREE.ExtrudeGeometry(outer, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.5,
      bevelSize: 0.5,
      bevelOffset: -0.5,
      bevelSegments: 4,
      curveSegments: 16,
    })
    g.rotateX(-Math.PI / 2)
    g.translate(0, -10 + 0.5, 0)
    add(mesh(g, 'body'))
  }
  add(mesh(slab(W - 9, D - 9, 3, -12.1, -9.9, 0.6), 'bodyBottom'))
  for (const [fx, fz] of [
    [-108, -37],
    [108, -37],
    [-108, 37],
    [108, 37],
  ]) {
    const f = mesh(new THREE.CylinderGeometry(7.5, 7.3, 2, 40), 'foot')
    f.position.set(fx, -13.1, fz)
    add(f)
  }
  // the dark plate under the cells (gap floor)
  const plateR = cell(1, 1, 17, 6)
  const pr = rectMM(plateR)
  add(mesh(slab(pr.w + GAP, pr.d + GAP, 0.8, -3, -1.2, 0, pr.cx, pr.cz), 'plate'))

  // plinths (static cells, merged), keyed cells get their own plinth under the moving cap
  const plinths: THREE.BufferGeometry[] = []
  const plinth = (r: Rect): void => {
    const m = rectMM(r)
    plinths.push(slab(m.w, m.d, 0.5, -1.2, PLINTH_TOP, 0.25, m.cx, m.cz, 4))
  }
  for (const b of BUTTONS) plinth(b)
  for (const e of ENCODER_GEOMS) plinth(e.cell)
  plinth(cell(3, 1, 2, 1))
  for (const s of BLACK_STRIP) plinth(s)
  for (const k of KEYS) if (!k.black) plinth(k)
  add(mesh(mergeGeometries(plinths)!, 'keycap'))
  // speaker plate + holes
  const sp = rectMM(SPEAKER)
  add(mesh(slab(sp.w, sp.d, 0.5, -1.2, PLINTH_TOP, 0.25, sp.cx, sp.cz, 4), 'speaker'))
  const holes: THREE.BufferGeometry[] = []
  const n = SPEAKER_GRID.n
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const dx = (i - (n - 1) / 2) * 2.02,
        dz = (j - (n - 1) / 2) * 2.02
      const lim = ((n - 1) / 2) * 2.02
      if (Math.abs(dx) + Math.abs(dz) > lim * 1.62) continue
      const h = new THREE.CircleGeometry(0.55, 14)
      h.rotateX(-Math.PI / 2)
      h.translate(sp.cx + dx, PLINTH_TOP + 0.01, sp.cz + dz)
      holes.push(h)
    }
  add(mesh(mergeGeometries(holes)!, 'speakerHole')).castShadow = false

  // screen glass + display
  const sc = rectMM(SCREEN_CELL)
  add(mesh(slab(sc.w, sc.d, 1.0, -1.2, PLINTH_TOP, 0.3, sc.cx, sc.cz, 6), 'screenGlass'))
  const screen = mesh(new THREE.PlaneGeometry(58, 29), 'screen') as THREE.Mesh
  screen.rotation.x = -Math.PI / 2
  screen.position.set(sc.cx, PLINTH_TOP + 0.02, sc.cz)
  screen.castShadow = false
  add(screen)

  // buttons (cupcakes) + icons
  const buttons = new Map<ButtonId, THREE.Object3D>()
  const pickables: THREE.Object3D[] = []
  const ctl = new Map<THREE.Object3D, Control>()
  const domeGeo = new THREE.LatheGeometry(cupcakeProfile(5.05, 2.0, 1.15, 0.5), 64)
  for (const b of BUTTONS) {
    const g = new THREE.Group()
    const m = rectMM(b)
    g.position.set(m.cx, PLINTH_TOP, m.cz)
    const cap = b.id === 'shot' ? mesh(slab(8.5, 8.5, 2.5, 0, 2.0, 0.6), 'button') : mesh(domeGeo, 'button')
    g.add(cap)
    const txt = ICON_TEXT[b.id]
    if (txt || b.id === 'record') {
      const p = mesh(new THREE.PlaneGeometry(8, 8), b.id === 'record' ? 'recordDot' : 'icon')
      p.rotation.x = -Math.PI / 2
      p.position.y = 2.005
      p.castShadow = false
      if (b.id === 'record') p.geometry = new THREE.CircleGeometry(0.95, 24)
      else p.userData.map = iconTexture(txt!)
      g.add(p)
    }
    add(g)
    buttons.set(b.id, g)
    pickables.push(cap)
    ctl.set(cap, { kind: 'button', id: b.id })
  }

  // keys
  const keys: THREE.Object3D[] = []
  const blackBase = new THREE.LatheGeometry(cupcakeProfile(5.05, 2.0, 1.15, 0.45, 4.55), 64)
  const disc = new THREE.CylinderGeometry(4.55, 4.55, 0.3, 64)
  disc.translate(0, 1.6, 0)
  const pill = mergeGeometries([
    slab(9.9, 25.2, 4.95, 0.4, 2.0, 0.5, 0, 0, 16),
    slab(12.0, 27.3, 6.0, 0, 0.6, 0.3, 0, 0, 16),
  ])!
  for (const k of KEYS) {
    const g = new THREE.Group()
    g.position.set(X(k.cx), PLINTH_TOP, Z(k.cy))
    if (k.black) {
      const b = mesh(blackBase, 'blackKeyBase'),
        d = mesh(disc, 'blackKeyDisc')
      g.add(b, d)
      pickables.push(b, d)
      ctl.set(b, { kind: 'key', index: k.index })
      ctl.set(d, { kind: 'key', index: k.index })
    } else {
      const p = mesh(pill, 'keycap')
      g.add(p)
      pickables.push(p)
      ctl.set(p, { kind: 'key', index: k.index })
    }
    add(g)
    keys.push(g)
  }

  // encoders + volume
  const shaft = new THREE.CylinderGeometry(4.95, 4.95, 10, 72, 1)
  shaft.translate(0, 3.7 + 5, 0)
  const neck = new THREE.CylinderGeometry(4.05, 4.05, 1.8, 48)
  neck.translate(0, 2.9, 0)
  const capPts: THREE.Vector2[] = [new THREE.Vector2(3.95, 0)]
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2)
    capPts.push(new THREE.Vector2(3.95 - 0.6 + Math.cos(a) * 0.6, 1.3 + Math.sin(a) * 0.3 - (1 - Math.sin(a)) * 0))
  }
  capPts.push(new THREE.Vector2(0.001, 1.6))
  const capGeo = new THREE.LatheGeometry(capPts, 64)
  capGeo.translate(0, 13.7, 0)
  const CAP: Record<EncoderColor, MatKey> = {
    blue: 'capBlue',
    green: 'capOchre',
    white: 'capGray',
    orange: 'capOrange',
  }
  const encoders = {} as OP1Model['encoders']
  for (const e of ENCODER_GEOMS) {
    const group = new THREE.Group()
    group.position.set(X(e.cx), 0, Z(e.cy))
    const knob = new THREE.Group()
    const sh = mesh(shaft, 'encoderShaft'),
      ne = mesh(neck, 'encoderShaft'),
      cp = mesh(capGeo, CAP[e.color])
    knob.add(sh, ne, cp)
    group.add(knob)
    add(group)
    encoders[e.color] = { group, knob }
    for (const o of [sh, ne, cp]) {
      pickables.push(o)
      ctl.set(o, { kind: 'encoder', color: e.color })
    }
  }
  const volume = new THREE.Group()
  volume.position.set(X(VOLUME.cx), 0, Z(VOLUME.cy))
  const vs = new THREE.CylinderGeometry(4.7, 4.7, 11.7, 64)
  vs.translate(0, 2.0 + 11.7 / 2, 0)
  const vc = new THREE.LatheGeometry(
    capPts.map((p) => new THREE.Vector2(p.x * 0.94, p.y)),
    48,
  )
  vc.translate(0, 13.7, 0)
  const vsm = mesh(vs, 'volumeKnob'),
    vcm = mesh(vc, 'volumeKnob')
  volume.add(vsm, vcm)
  add(volume)
  for (const o of [vsm, vcm]) {
    pickables.push(o)
    ctl.set(o, { kind: 'volume' })
  }

  // right strip: vu slot + leds, mic hole
  const stripX = X(BODY.x + BODY.w) - 8.7
  for (let i = 0; i < 14; i++) {
    const l = mesh(new THREE.BoxGeometry(0.55, 0.2, 1.07), 'led')
    l.position.set(stripX, -0.15, Z(BODY.y) + 34.5 + i * 1.32 + 0.53)
    add(l)
  }
  const mic = mesh(new THREE.CircleGeometry(0.55, 16), 'speakerHole')
  mic.rotation.x = -Math.PI / 2
  mic.position.set(stripX, 0.01, Z(BODY.y) + 12.3)
  add(mic)

  const box = new THREE.Box3().setFromObject(root)
  const center = box.getCenter(new THREE.Vector3())
  root.position.sub(center)
  return {
    root,
    size: { w: W, d: D, h: 12.1 },
    keys,
    buttons,
    encoders,
    volume,
    screen,
    pickables,
    controlOf: (o) => ctl.get(o) ?? null,
    centerOf: (c) => {
      const o =
        c.kind === 'key'
          ? keys[c.index]
          : c.kind === 'button'
            ? buttons.get(c.id)!
            : c.kind === 'encoder'
              ? encoders[c.color].group
              : volume
      return o.getWorldPosition(new THREE.Vector3())
    },
    keyTravel: 1.2,
    buttonTravel: 1.0,
    dispose: () => root.traverse((o) => (o as THREE.Mesh).geometry?.dispose()),
  }
}
