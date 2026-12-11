// DEV ONLY — a crude stand-in for model/ + look/ so the component (screen texture, animation, picking, rotary
// drags, fallback) can be exercised before the real builders land. dev/op1-3d.html ?standin=model,look,stage
// swaps them in through factories.ts. never imported by the app.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { ButtonId, EncoderColor } from '../core/types'
import {
  BODY,
  BUTTONS,
  ENCODER_GEOMS,
  ENC_CAP_R,
  ENC_RING_R,
  ENC_SHAFT_R,
  KEYS,
  PLATE,
  SCREEN,
  SCREEN_CELL,
  VOLUME,
  WHITE_INSET,
  CAP_R,
  center,
} from '../device/layout'
import { createIconSet } from './icons'
import type { BuildOptions, Control, Look, LookPreset, MatKey, OP1Model, Stage } from './types'

const S = 288 / BODY.w
const X = (u: number): number => (u - (BODY.x + BODY.w / 2)) * S
const Z = (u: number): number => (u - (BODY.y + BODY.h / 2)) * S
const H = 12
const DECK = H / 2
const PLINTH = 2

function mesh(geo: THREE.BufferGeometry, mat: MatKey): THREE.Mesh {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial())
  m.userData.mat = mat
  m.castShadow = true
  m.receiveShadow = true
  return m
}

export function buildStandInModel(opts: BuildOptions = {}): OP1Model {
  const root = new THREE.Group()
  root.name = 'op1-standin'
  const geos: THREE.BufferGeometry[] = []
  const g = <T extends THREE.BufferGeometry>(x: T): T => (geos.push(x), x)
  const w = BODY.w * S
  const d = BODY.h * S
  root.add(mesh(g(new RoundedBoxGeometry(w, H, d, 4, 3)), 'body'))
  const plate = mesh(g(new THREE.BoxGeometry(PLATE.w * S, 0.4, PLATE.h * S)), 'gap')
  plate.position.set(X(PLATE.x + PLATE.w / 2), DECK + 0.1, Z(PLATE.y + PLATE.h / 2))
  root.add(plate)
  const pickables: THREE.Object3D[] = []
  const controls = new Map<THREE.Object3D, Control>()
  const cellGeo = g(new RoundedBoxGeometry(47.092 * S - 0.6, PLINTH, 47.092 * S - 0.6, 2, 0.6))
  const capGeo = g(new THREE.CylinderGeometry(CAP_R * S, CAP_R * S + 0.6, 2, 48))

  let ownIcons: ReturnType<typeof createIconSet> | null = null
  const keys: THREE.Object3D[] = []
  for (const k of KEYS) {
    const grp = new THREE.Group()
    grp.position.set(X(k.cx), DECK, Z(k.cy))
    if (k.black) {
      const base = mesh(cellGeo, 'keycap')
      base.position.y = PLINTH / 2
      const disc = mesh(capGeo, 'blackKeyDisc')
      disc.position.y = PLINTH + 1
      grp.add(base, disc)
    } else {
      const ph = k.h * S - 0.6
      const base = mesh(g(new RoundedBoxGeometry(47.092 * S - 0.6, PLINTH, ph, 2, 0.6)), 'keycap')
      base.position.y = PLINTH / 2
      const pw = (k.w - WHITE_INSET * 2) * S
      const pill = mesh(g(new RoundedBoxGeometry(pw, 2, (k.h - WHITE_INSET * 2) * S, 4, pw / 2 - 0.01)), 'button')
      pill.position.y = PLINTH + 1
      grp.add(base, pill)
    }
    controls.set(grp, { kind: 'key', index: k.index })
    pickables.push(grp)
    keys.push(grp)
    root.add(grp)
  }

  const buttons = new Map<ButtonId, THREE.Object3D>()
  for (const b of BUTTONS) {
    const { cx, cy } = center(b)
    const grp = new THREE.Group()
    grp.position.set(X(cx), DECK, Z(cy))
    const base = mesh(cellGeo, 'keycap')
    base.position.y = PLINTH / 2
    const cap = mesh(capGeo, 'button')
    cap.position.y = PLINTH + 1
    grp.add(base, cap)
    const tex = (opts.iconTexture ?? ((id: ButtonId) => (ownIcons ??= createIconSet()).get(id)))(b.id)
    if (tex) {
      const icon = new THREE.Mesh(
        g(new THREE.PlaneGeometry(CAP_R * 2 * S, CAP_R * 2 * S).rotateX(-Math.PI / 2)),
        new THREE.MeshBasicMaterial(),
      )
      icon.userData.mat = 'icon'
      icon.userData.map = tex
      icon.position.y = PLINTH + 2.02
      grp.add(icon)
    }
    controls.set(grp, { kind: 'button', id: b.id })
    pickables.push(grp)
    buttons.set(b.id, grp)
    root.add(grp)
  }

  const encoders = {} as OP1Model['encoders']
  const capMat: Record<EncoderColor, MatKey> = {
    blue: 'capBlue',
    green: 'capOchre',
    white: 'capGray',
    orange: 'capOrange',
  }
  for (const e of ENCODER_GEOMS) {
    const grp = new THREE.Group()
    grp.position.set(X(e.cx), DECK, Z(e.cy))
    const well = mesh(g(new THREE.CylinderGeometry(ENC_RING_R * S, ENC_RING_R * S, 0.5, 64)), 'encoderWell')
    well.position.y = 0.3
    const knob = new THREE.Group()
    const shaft = mesh(g(new THREE.CylinderGeometry(ENC_SHAFT_R * S, ENC_SHAFT_R * S, 11, 48)), 'encoderShaft')
    shaft.position.y = 5.5
    const cap = mesh(g(new THREE.CylinderGeometry(ENC_CAP_R * S, ENC_CAP_R * S, 4, 48)), capMat[e.color])
    cap.position.y = 13
    const notch = mesh(g(new THREE.BoxGeometry(0.8, 0.4, 2.4)), 'gap')
    notch.position.set(0, 15.1, -ENC_CAP_R * S + 1.8)
    knob.add(shaft, cap, notch)
    grp.add(well, knob)
    controls.set(grp, { kind: 'encoder', color: e.color })
    pickables.push(grp)
    encoders[e.color] = { group: grp, knob }
    root.add(grp)
  }

  const volume = new THREE.Group()
  volume.position.set(X(VOLUME.cx), DECK, Z(VOLUME.cy))
  const vk = mesh(g(new THREE.CylinderGeometry(VOLUME.r * S, VOLUME.r * S, 7, 40)), 'volumeKnob')
  vk.position.y = 3.5
  const vn = mesh(g(new THREE.BoxGeometry(0.6, 0.3, 2)), 'gap')
  vn.position.set(0, 7.1, -VOLUME.r * S + 1.4)
  volume.add(vk, vn)
  controls.set(volume, { kind: 'volume' })
  pickables.push(volume)
  root.add(volume)

  const glass = mesh(g(new THREE.BoxGeometry(SCREEN_CELL.w * S - 0.6, PLINTH, SCREEN_CELL.h * S - 0.6)), 'screenGlass')
  glass.position.set(X(SCREEN_CELL.x + SCREEN_CELL.w / 2), DECK + PLINTH / 2, Z(SCREEN_CELL.y + SCREEN_CELL.h / 2))
  root.add(glass)
  const screen = mesh(g(new THREE.PlaneGeometry(SCREEN.w * S, SCREEN.h * S).rotateX(-Math.PI / 2)), 'screen')
  screen.castShadow = false
  screen.position.set(X(SCREEN.x + SCREEN.w / 2), DECK + PLINTH + 0.02, Z(SCREEN.y + SCREEN.h / 2))
  root.add(screen)

  const tmp = new THREE.Vector3()
  return {
    root,
    size: { w, d, h: H },
    keys,
    buttons,
    encoders,
    volume,
    screen,
    pickables,
    controlOf: (o) => controls.get(o) ?? null,
    centerOf(c) {
      const o =
        c.kind === 'key'
          ? keys[c.index]
          : c.kind === 'button'
            ? buttons.get(c.id)
            : c.kind === 'encoder'
              ? encoders[c.color].group
              : volume
      if (!o) return tmp.set(0, 0, 0)
      const top = c.kind === 'encoder' ? 15 : c.kind === 'volume' ? 7 : PLINTH + 2
      root.updateMatrixWorld()
      return o.localToWorld(new THREE.Vector3(0, top, 0))
    },
    keyTravel: 1.2,
    buttonTravel: 1,
    dispose() {
      for (const x of geos) x.dispose()
      ownIcons?.dispose()
    },
  }
}

const COLORS: Partial<Record<MatKey, [string, number, number]>> = {
  body: ['#c4c4c4', 0.85, 0.42],
  gap: ['#10151a', 0, 0.8],
  keycap: ['#e8e4e1', 0, 0.55],
  button: ['#ece8e5', 0, 0.45],
  blackKeyDisc: ['#19191a', 0, 0.6],
  encoderWell: ['#d8d4d1', 0, 0.6],
  encoderShaft: ['#ebe7e4', 0, 0.5],
  capBlue: ['#1a1f35', 0, 0.2],
  capOchre: ['#9a714b', 0, 0.2],
  capGray: ['#7a7878', 0, 0.2],
  capOrange: ['#d4481f', 0, 0.2],
  volumeKnob: ['#ebe7e4', 0, 0.5],
  screenGlass: ['#06080a', 0, 0.08],
  icon: ['#30363c', 0, 0.6],
}

export function createStandInStage(canvas: HTMLCanvasElement, preset: LookPreset): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = env
  const camera = new THREE.PerspectiveCamera(20, 2, 10, 5000)
  const key = new THREE.DirectionalLight('#ffffff', 2.4)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.radius = 6
  const sc = key.shadow.camera as THREE.OrthographicCamera
  sc.left = -170
  sc.right = 170
  sc.top = 80
  sc.bottom = -80
  sc.near = 1
  sc.far = 800
  scene.add(key, key.target)
  let size = { w: 1, h: 1 }
  const stage: Stage = {
    renderer,
    scene,
    camera,
    preset,
    setPreset(p) {
      stage.preset = p
      scene.background = new THREE.Color(p === 'product' ? '#d9d9d9' : '#050505')
      renderer.toneMappingExposure = p === 'stage' ? 0.55 : p === 'studio' ? 0.8 : 1
      key.position.set(-180, 260, -160)
    },
    frame(model) {
      const aspect = size.w / size.h
      camera.aspect = aspect
      const el = stage.preset === 'product' ? 89.9 : stage.preset === 'studio' ? 54 : 45
      const az = stage.preset === 'product' ? 0 : 18
      camera.fov = stage.preset === 'product' ? 4 : 21
      const hfov = 2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * aspect)
      const dist = Math.max(
        model.size.w / 0.85 / 2 / Math.tan(hfov / 2),
        (model.size.d * 1.6) / 2 / Math.tan((camera.fov * Math.PI) / 360),
      )
      const e = (el * Math.PI) / 180
      const a = (az * Math.PI) / 180
      camera.position.set(Math.sin(a) * Math.cos(e) * dist, Math.sin(e) * dist, Math.cos(a) * Math.cos(e) * dist)
      camera.near = dist * 0.5
      camera.far = dist * 1.6
      camera.lookAt(0, 4, 0)
      camera.updateProjectionMatrix()
    },
    render() {
      renderer.render(scene, camera)
    },
    resize(w, h, dpr) {
      size = { w, h }
      renderer.setPixelRatio(dpr)
      renderer.setSize(w, h, false)
    },
    dispose() {
      env.dispose()
      pmrem.dispose()
      renderer.dispose()
    },
  }
  stage.setPreset(preset)
  return stage
}

export function createStandInLook(stage: Stage): Look {
  const materials = {} as Record<MatKey, THREE.Material>
  const keys: MatKey[] = [
    'body',
    'bodyEdge',
    'bodyBottom',
    'plate',
    'gap',
    'keycap',
    'button',
    'icon',
    'recordDot',
    'blackKeyBase',
    'blackKeyDisc',
    'encoderShaft',
    'encoderWell',
    'capBlue',
    'capOchre',
    'capGray',
    'capOrange',
    'volumeKnob',
    'speaker',
    'speakerHole',
    'screenGlass',
    'screen',
    'strip',
    'led',
    'tag',
    'port',
    'foot',
  ]
  for (const k of keys) {
    const [color, metalness, roughness] = COLORS[k] ?? ['#888888', 0, 0.5]
    materials[k] = new THREE.MeshStandardMaterial({ color, metalness, roughness })
  }
  const screenMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false })
  materials.screen = screenMat
  const icons: THREE.Material[] = []
  return {
    materials,
    apply(root) {
      root.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh || !m.userData.mat) return
        if (m.userData.mat === 'icon' && m.userData.map) {
          const mat = new THREE.MeshStandardMaterial({
            color: '#30363c',
            alphaMap: m.userData.map as THREE.Texture,
            transparent: true,
            roughness: 0.6,
            depthWrite: false,
          })
          icons.push(mat)
          m.material = mat
          return
        }
        m.material = materials[m.userData.mat as MatKey] ?? materials.body
      })
    },
    setScreenTexture(tex) {
      screenMat.map = tex
      screenMat.needsUpdate = true
    },
    dispose() {
      for (const m of [...Object.values(materials), ...icons]) m.dispose()
    },
  }
}
