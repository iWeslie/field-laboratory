// procedural OP–1 field, 1 unit = 1 mm (see ../types.ts and docs/render-reference.md).
// root is centred on the body (feet → key tops), +y up, +z toward the keyboard edge, long side on x.
// static geometry is merged per material slot; every moving part (24 keys, 30 buttons, 4 encoder knobs,
// the volume knob) is its own group whose local origin sits on the deck under the control's centre:
// local y is H (height above the aluminium deck), so a press is group.position.y = userData.restY − depth.
//
// conventions for the look / component (beyond the contract):
// - every mesh has userData.mat (MatKey). decals (mat 'icon' / 'tag' / 'recordDot') carry their texture in
//   userData.map: rgb = ink colour, alpha = coverage (the input key's mic is baked orange-red in the atlas).
//   a look that swaps materials should give 'icon' / 'tag' meshes a material with map = userData.map,
//   color white, transparent + alphaTest, depthWrite false, polygonOffset (see preview.ts decalMaterial).
// - leds: 14 vu segments (mat 'led', index 0 nearest the keyboard edge), chargeLed on the right end.
// - uv: box-projected in mm / 100 on everything except the screen (0..1 over the 2:1 active area) and decals.
import * as THREE from 'three'
import type { ButtonId, EncoderColor } from '../../core/types'
import { BLACK_STRIP, BUTTONS, CAP_R, ENCODER_GEOMS, KEYS, VOLUME } from '../../device/layout'
import type { BuildOptions, Control, MatKey, OP1Model } from '../types'
import { antenna, bottomParts, portParts, shellParts, stripParts, tagPlane, wordmarkPlane, type Part } from './body'
import {
  blackKeyBase,
  blackKeyDisc,
  cupcake,
  decalDisc,
  DOME,
  encoderBlock,
  glassSlab,
  plinth,
  speakerBlock,
  volumeBlock,
  type Seg,
} from './caps'
import {
  BLANK_HALF,
  BLANK_R,
  BUTTON_TRAVEL,
  CAP_TOP,
  CUP_FLAT_R,
  D,
  DECK_Y,
  DISPLAY,
  FIELD_TAG,
  GAP,
  H_BODY,
  KEY_TRAVEL,
  KNOB_TOP,
  PILL_HALF_LEN,
  PITCH_MM,
  PLINTH_TOP,
  RECORD_R,
  S,
  STRIP_WORDMARK,
  W,
  block,
  sx,
  sy,
  tx,
  tz,
} from './dims'
import { createIconAtlas, createTagTexture, createWordmarkTexture, ICON_HALF_MM } from './icons'
import { encoderCapGeometry, shaftGeometry, volumeCapGeometry } from './knob'
import { merge } from './geom'
import { createPreviewMaterials, decalMaterial } from './preview'

export { DECK_Y, H_BODY, KNOB_TOP, CAP_TOP } from './dims'
export { createPreviewMaterials, decalMaterial } from './preview'

export interface OP1ModelExt extends OP1Model {
  /** vu meter segments (mat 'led'), index 0 nearest the keyboard edge */
  leds: THREE.Mesh[]
  /** mint charge led on the right end face (mat 'led') */
  chargeLed: THREE.Mesh
  /** resolves once the printed legends (icon atlas, tag) are drawn */
  ready: Promise<void>
}

const CAP_MAT: Record<EncoderColor, MatKey> = {
  blue: 'capBlue',
  green: 'capOchre',
  white: 'capGray',
  orange: 'capOrange',
}
const DECAL_LIFT = 0.03

export function buildOP1Model(opts: BuildOptions = {}): OP1ModelExt {
  const high = (opts.quality ?? 'high') === 'high'
  const seg: Seg = high ? { round: 20, corner: 4 } : { round: 12, corner: 3 }
  const shellSegs = high ? 24 : 14
  const knobSegs = high ? 96 : 56

  const mats = createPreviewMaterials()
  const extraMats: THREE.Material[] = []
  const textures: THREE.Texture[] = []
  const root = new THREE.Group()
  root.name = 'op1-field'
  const deck = new THREE.Group()
  deck.name = 'op1-static'
  deck.position.y = DECK_Y
  root.add(deck)

  const mesh = (geom: THREE.BufferGeometry, mat: MatKey, name?: string, material?: THREE.Material): THREE.Mesh => {
    const m = new THREE.Mesh(geom, material ?? mats[mat])
    m.userData.mat = mat
    m.castShadow = true
    m.receiveShadow = true
    if (name) m.name = name
    return m
  }
  const decal = (
    geom: THREE.BufferGeometry,
    mat: MatKey,
    map: THREE.Texture,
    material: THREE.Material,
    name: string,
  ): THREE.Mesh => {
    const m = mesh(geom, mat, name, material)
    m.userData.map = map
    m.castShadow = false
    m.renderOrder = 1
    return m
  }

  // ------------------------------------------------------------ static parts, merged per slot
  const statics = new Map<MatKey, THREE.BufferGeometry[]>()
  const own: THREE.Mesh[] = []
  const addPart = (p: Part): void => {
    if (p.own) {
      own.push(mesh(p.geom, p.mat, p.name))
      return
    }
    const list = statics.get(p.mat) ?? []
    list.push(p.geom)
    statics.set(p.mat, list)
  }
  const at = (g: THREE.BufferGeometry, X: number, Y: number): THREE.BufferGeometry => g.translate(tx(X), 0, tz(Y))

  shellParts(shellSegs).forEach(addPart)
  const strip = stripParts()
  strip.parts.forEach(addPart)
  const ledMeshes = strip.leds.map((p) => mesh(p.geom, p.mat, p.name))
  ledMeshes.forEach((m) => own.push(m))
  portParts().forEach(addPart)
  const chargeLed = own.find((m) => m.name === 'charge-led')!
  // B16: the power switch: its own mesh, a control
  const power = own.find((m) => m.name === 'power-switch')
  if (power) {
    power.geometry.computeBoundingBox()
    power.userData.control = { kind: 'power' } as Control
  }
  bottomParts(shellSegs).forEach(addPart)
  const ant = antenna()
  addPart({ geom: ant.insert, mat: 'port' })
  addPart({ geom: ant.slot, mat: 'gap' })

  // speaker (C1–C2 × R1–R2)
  {
    const b = block(1, 1, 2, 2)
    const sp = speakerBlock(b.hw, seg)
    addPart({ geom: at(sp.plinth, b.X, b.Y), mat: 'speaker' })
    addPart({ geom: at(sp.holes, b.X, b.Y), mat: 'speakerHole' })
  }
  // screen glass (C5–C8 × R1–R2) + the display plane
  const b5 = block(5, 1, 4, 2)
  addPart({ geom: at(glassSlab(b5.hw, b5.hd, seg), b5.X, b5.Y), mat: 'screenGlass' })
  const dispGeom = new THREE.PlaneGeometry(DISPLAY.w, DISPLAY.h)
  dispGeom.rotateX(-Math.PI / 2)
  dispGeom.translate(tx(b5.X), PLINTH_TOP + 0.02, tz(b5.Y))
  const screen = mesh(dispGeom, 'screen', 'op1-display')
  screen.castShadow = false
  own.push(screen)

  // printed "field" tag
  const tag = createTagTexture(10, 5, {
    w: FIELD_TAG.X1 - FIELD_TAG.X0,
    h: FIELD_TAG.Y1 - FIELD_TAG.Y0,
    r: FIELD_TAG.r,
    stroke: FIELD_TAG.stroke,
  })
  textures.push(tag.texture)
  const tagMat = decalMaterial(tag.texture)
  extraMats.push(tagMat)
  own.push(decal(tagPlane(10, 5), 'tag', tag.texture, tagMat, 'field-tag'))

  // our vertical wordmark where te prints its logotype, inside te's footprint (dims STRIP_WORDMARK)
  const mark = createWordmarkTexture(STRIP_WORDMARK, 0.5)
  textures.push(mark.texture)
  const markMat = decalMaterial(mark.texture)
  extraMats.push(markMat)
  own.push(decal(wordmarkPlane(mark.w, mark.h, mark.X, mark.Y), 'tag', mark.texture, markMat, 'strip-wordmark'))

  const pickables: THREE.Object3D[] = []
  const tagControl = (o: THREE.Object3D, c: Control): void => {
    o.userData.control = c
  }

  // ------------------------------------------------------------ buttons: plinth + dome + printed legend
  const atlas = opts.iconTexture ? null : createIconAtlas(high ? 512 : 384)
  if (atlas) textures.push(atlas.texture)
  const atlasMat = atlas ? decalMaterial(atlas.texture) : null
  if (atlasMat) extraMats.push(atlasMat)
  const cellHalf = (PITCH_MM - GAP) / 2
  const plinth1 = plinth(cellHalf, cellHalf, seg)
  const dome = cupcake(DOME, seg)
  const buttons = new Map<ButtonId, THREE.Object3D>()
  const buttonGroups = new THREE.Group()
  buttonGroups.name = 'op1-buttons'
  root.add(buttonGroups)
  for (const b of BUTTONS) {
    const X = sx(b.x + b.w / 2)
    const Y = sy(b.y + b.h / 2)
    const g = new THREE.Group()
    g.name = `button-${b.id}`
    g.position.set(tx(X), DECK_Y, tz(Y))
    g.userData.restY = DECK_Y
    tagControl(g, { kind: 'button', id: b.id })
    if (b.id === 'shot') {
      // the blank key: a rounded-square cap on the block it shares with the volume knob
      g.add(mesh(cupcake({ hw: BLANK_HALF, hd: BLANK_HALF, r: BLANK_R }, seg), 'button', 'blank-cap'))
    } else {
      g.add(mesh(plinth1, 'keycap', 'plinth'), mesh(dome, 'button', 'dome'))
      const yTop = CAP_TOP + DECAL_LIFT
      if (b.id === 'record') {
        const dot = mesh(decalDisc(RECORD_R, yTop, RECORD_R, undefined, 40), 'recordDot', 'record-dot')
        dot.castShadow = false
        g.add(dot)
      } else if (opts.iconTexture) {
        const tex = opts.iconTexture(b.id)
        if (tex) {
          const m = decalMaterial(tex)
          extraMats.push(m)
          // BuildOptions.iconTexture (device3d/icons.ts) spans the svg cap's bounding square, 2 × CAP_R units
          g.add(decal(decalDisc(CUP_FLAT_R - 0.1, yTop, CAP_R * S), 'icon', tex, m, 'legend'))
        }
      } else if (atlas && atlasMat) {
        const rect = atlas.rect(b.id)
        if (rect)
          g.add(decal(decalDisc(CUP_FLAT_R - 0.1, yTop, ICON_HALF_MM, rect), 'icon', atlas.texture, atlasMat, 'legend'))
      }
    }
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) pickables.push(o)
    })
    buttons.set(b.id, g)
    buttonGroups.add(g)
  }

  // ------------------------------------------------------------ keyboard: 14 white pills, 10 black keys
  const keyGroups = new THREE.Group()
  keyGroups.name = 'op1-keys'
  root.add(keyGroups)
  const whiteGeom = merge([
    plinth(cellHalf, PITCH_MM - GAP / 2, seg),
    cupcake({ hw: CUP_FLAT_R, hd: PILL_HALF_LEN, r: CUP_FLAT_R }, seg),
  ])
  const blackBase = blackKeyBase(seg)
  const blackDisc = blackKeyDisc(seg)
  let bi = 0
  const keys: THREE.Object3D[] = KEYS.map((k) => {
    const X = sx(k.cx)
    const Y = sy(k.cy)
    const g = new THREE.Group()
    g.name = `key-${k.index}`
    g.position.set(tx(X), DECK_Y, tz(Y))
    g.userData.restY = DECK_Y
    tagControl(g, { kind: 'key', index: k.index })
    if (!k.black) {
      g.add(mesh(whiteGeom, 'keycap', 'white-key'))
    } else {
      const r = BLACK_STRIP[bi++]
      const pg = plinth((r.w * S - GAP) / 2, cellHalf, seg)
      pg.translate(sx(r.x + r.w / 2) - X, 0, 0)
      g.add(
        mesh(pg, 'keycap', 'plinth'),
        mesh(blackBase, 'blackKeyBase', 'base'),
        mesh(blackDisc, 'blackKeyDisc', 'disc'),
      )
    }
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) pickables.push(o)
    })
    keyGroups.add(g)
    return g
  })

  // ------------------------------------------------------------ encoders: block + groove (static), knob (rotates)
  const encHalf = PITCH_MM - GAP / 2
  const enc = encoderBlock(encHalf, seg)
  const shaft = shaftGeometry(knobSegs, false)
  const encCap = encoderCapGeometry(knobSegs)
  const encoders = {} as Record<EncoderColor, { group: THREE.Object3D; knob: THREE.Object3D }>
  const knobGroups = new THREE.Group()
  knobGroups.name = 'op1-encoders'
  root.add(knobGroups)
  for (const e of ENCODER_GEOMS) {
    const X = sx(e.cx)
    const Y = sy(e.cy)
    const c: Control = { kind: 'encoder', color: e.color }
    const blockMesh = mesh(enc.plinth, 'keycap', `encoder-block-${e.color}`)
    blockMesh.position.set(tx(X), 0, tz(Y))
    tagControl(blockMesh, c)
    deck.add(blockMesh)
    pickables.push(blockMesh)
    addPart({ geom: at(enc.well.clone(), X, Y), mat: 'encoderWell' })
    const group = new THREE.Group()
    group.name = `encoder-${e.color}`
    group.position.set(tx(X), DECK_Y, tz(Y))
    group.userData.restY = DECK_Y
    tagControl(group, c)
    const knob = new THREE.Group()
    knob.name = 'knob'
    knob.add(mesh(shaft, 'encoderShaft', 'shaft'), mesh(encCap, CAP_MAT[e.color], 'cap'))
    group.add(knob)
    knob.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) pickables.push(o)
    })
    knobGroups.add(group)
    encoders[e.color] = { group, knob }
  }
  enc.well.dispose()

  // ------------------------------------------------------------ volume: 2 × 1 block with a hole, knurled knob
  const vb = block(3, 1, 2, 1)
  const VX = sx(VOLUME.cx)
  const VY = sy(VOLUME.cy)
  const vol = volumeBlock(vb.hw, vb.hd, VX - vb.X, seg)
  const volBlock = mesh(at(vol.plinth, vb.X, vb.Y), 'keycap', 'volume-block')
  tagControl(volBlock, { kind: 'volume' })
  deck.add(volBlock)
  pickables.push(volBlock)
  // the hole's floor in the plate's off-white (not the encoder groove's dark warm floor): te's gap ring round the volume
  // knob reads a soft light grey on its lit side (L≈180–200), dark only in the knob's shadow
  addPart({ geom: at(vol.hole, vb.X, vb.Y), mat: 'keycap' })
  const volGroup = new THREE.Group()
  volGroup.name = 'volume'
  volGroup.position.set(tx(VX), DECK_Y, tz(VY))
  tagControl(volGroup, { kind: 'volume' })
  const volume = new THREE.Group()
  volume.name = 'knob'
  volume.add(
    mesh(shaftGeometry(knobSegs, true), 'volumeKnob', 'shaft'),
    mesh(volumeCapGeometry(knobSegs), 'volumeKnob', 'cap'),
  )
  volGroup.add(volume)
  root.add(volGroup)
  volume.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) pickables.push(o)
  })

  // ------------------------------------------------------------ merge the static parts
  for (const [mat, list] of statics) deck.add(mesh(merge(list), mat, `static-${mat}`))
  for (const m of own) deck.add(m)
  deck.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh && (m.userData.mat === 'plate' || m.userData.mat === 'screen')) m.castShadow = false
  })

  if (power) pickables.push(power)

  const controlOf = (o: THREE.Object3D): Control | null => {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) {
      if (p.userData.control) return p.userData.control as Control
      if (p === root) break
    }
    return null
  }
  const centerOf = (c: Control): THREE.Vector3 => {
    let o: THREE.Object3D
    let h = CAP_TOP
    if (c.kind === 'key') o = keys[c.index]
    else if (c.kind === 'button') o = buttons.get(c.id)!
    else if (c.kind === 'encoder') {
      o = encoders[c.color].group
      h = KNOB_TOP
    } else if (c.kind === 'power' && power) {
      power.updateWorldMatrix(true, false)
      const bb = power.geometry.boundingBox
      return power.localToWorld(bb ? bb.getCenter(new THREE.Vector3()) : new THREE.Vector3())
    } else {
      o = volGroup
      h = KNOB_TOP
    }
    o.updateWorldMatrix(true, false)
    return o.localToWorld(new THREE.Vector3(0, h, 0))
  }

  const ready = Promise.all([atlas?.ready, tag.ready, mark.ready]).then(() => undefined)

  return {
    root,
    size: { w: W, d: D, h: H_BODY },
    keys,
    buttons,
    encoders,
    volume,
    power,
    screen,
    pickables,
    controlOf,
    centerOf,
    keyTravel: KEY_TRAVEL,
    buttonTravel: BUTTON_TRAVEL,
    leds: ledMeshes,
    chargeLed,
    ready,
    dispose() {
      const geoms = new Set<THREE.BufferGeometry>()
      root.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh) geoms.add(m.geometry)
      })
      geoms.forEach((g) => g.dispose())
      new Set(Object.values(mats)).forEach((m) => m.dispose())
      extraMats.forEach((m) => m.dispose())
      textures.forEach((t) => t.dispose())
      root.removeFromParent()
    },
  }
}
