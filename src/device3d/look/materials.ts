// physically based materials for every MatKey slot (docs/render-reference.md §4), and apply() by mesh.userData.mat
import * as THREE from 'three'
import type { Look, MatKey, Stage } from '../types'
import {
  patchMaterial,
  createSharedUniforms,
  AREA_EDGE,
  AREA_GLASS,
  AREA_GLOSS,
  AREA_METAL,
  AREA_PLASTIC,
  type Knurl,
  type MicroSurface,
  type PatchOptions,
  type SharedUniforms,
} from './shaders'
import type { LookStage } from './stage'
import type { PresetSpec } from './presets'
import { SCREEN_LAYER } from './accum'

// grain: one noise texel = scale mm; amplitudes are standard deviations (shaders.ts: mip-filtered white noise)
// bead-blast: te's sparkle is white noise finer than its 0.082 mm pixels (per-pixel high-pass s.d. 8.5 on the left rim at
// 12.2 px/mm, 3.4 at 4.8 px/mm: ∝ 1/pixel). a 0.04 mm texel keeps ours white at every scale (0.07 mm read as 2–3 px
// blobs). matched at the same mm per pixel — ours 1600 px wide: 4.0 / te 3.4. the 4096² product screenshot is a 2048²
// buffer (view.ts caps the buffer at 3.7 MP) shown 2× — its grain cannot be single-pixel there and its high-pass
// reads less than half of te's native 4096: te itself through the same 2048 → 4096 trip reads 3.4 (left rim), 5.2
// (front rim), 1.4 (plinth); ours 4.6 / 5.9 / ~1.8. raising the amplitude to te's native 8.5 turned the rim into
// sandpaper at 1600 px (6.7 against te's 3.4)
const BEAD: MicroSurface = { scale: 0.04, normal: 0.05, rough: 0.06, albedo: 0.02 }
// satin plastic grain: te 3.6–3.9 at 12.2 px/mm, 1.3 at 4.8 px/mm (plinth), same texel logic (ours 1.4 at 1600 px)
const PLASTIC: MicroSurface = { scale: 0.05, normal: 0.07, rough: 0.05, albedo: 0.08 }
const SOFT: MicroSurface = { scale: 0.08, normal: 0.05, rough: 0.05, albedo: 0.06 }

type Phys = THREE.MeshPhysicalMaterialParameters
type Family = 'metal' | 'plastic' | 'gloss' | 'glass' | 'cavity'
interface SlotSpec {
  params: Phys
  patch: PatchOptions
  family?: Family
  /** shadow flags set by apply() */
  cast?: boolean
  receive?: boolean
  /** satin plastic: its roughness follows the preset (PresetSpec.plasticRoughness) */
  satin?: boolean
  /** not an emitter for the glow pass, whatever its emissive (a pigment kept saturated through the tone curve) */
  noGlow?: boolean
  /** a fixed environment gain (ignores the preset's family gain) */
  envGain?: number
}

const aluminium = (roughness: number, edge = false): SlotSpec => ({
  params: { color: '#d2d2d2', metalness: 1, roughness },
  patch: { micro: BEAD, areaBit: edge ? AREA_METAL | AREA_EDGE : AREA_METAL },
  family: 'metal',
})
const plastic = (color: string, roughness = 0.6, micro: MicroSurface = PLASTIC): SlotSpec => ({
  satin: roughness === 0.6,
  params: {
    color,
    roughness,
    metalness: 0,
    specularIntensity: 0.6,
    sheen: 0.12,
    sheenRoughness: 0.6,
    sheenColor: '#ffffff',
  },
  // softboxes add their highlight only (a crescent on the dome flanks), never their unshadowed diffuse
  patch: { micro, areaBit: AREA_PLASTIC, areaSpecOnly: true },
})
const lacquer = (color: string, more: Phys = {}, areaGain = 1.3): SlotSpec => ({
  params: { color, roughness: 0.24, metalness: 0, clearcoat: 0.85, clearcoatRoughness: 0.08, ...more },
  // area lights: highlight only. their unshadowed diffuse would lift the caps ~1.6x over te's (plain albedo × key).
  // +30 % on the softbox: te's caps carry a broad lacquer sheen on their upper-left
  patch: {
    micro: { scale: 0.05, normal: 0.01, rough: 0.02, albedo: 0.05 },
    areaBit: AREA_GLOSS,
    areaSpecOnly: true,
    areaGain,
  },
  family: 'gloss',
})
// printed ink: a thin matte film. its sheen is low (a full plastic F0 lifted te's cool slate #3C444B to a neutral grey)
const ink = (color: string): SlotSpec => ({
  params: {
    color,
    roughness: 0.7,
    metalness: 0,
    specularIntensity: 0.35,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  },
  patch: { noArea: true, ink: true },
  cast: false,
})

const SLOTS: Record<Exclude<MatKey, 'screen'>, SlotSpec> = {
  body: aluminium(0.4),
  bodyEdge: aluminium(0.3, true),
  strip: aluminium(0.4),
  bodyBottom: plastic('#ece6de', 0.85, SOFT),
  // the floor and walls of the deep slots: te's gaps read bluish black (#0C1319–#171B20). the room light (ibl) is
  // not occluded in a 0.6 mm slot, so these get almost none of it (family 'cavity')
  // the slots read bluish black, not neutral: the light bounced down between the bright plinth walls lands on a blue-
  // black floor (te #0B1016–#11161C, L 15–21; the preset's cavity gain stands in for that bounce)
  plate: {
    params: { color: '#0a1321', roughness: 0.85, specularIntensity: 0.3 },
    patch: { noArea: true },
    family: 'cavity',
  },
  gap: {
    params: { color: '#0a1321', roughness: 0.9, specularIntensity: 0.3 },
    patch: { noArea: true },
    family: 'cavity',
  },
  keycap: plastic('#e9e5e4'),
  button: plastic('#e9e5e4'),
  icon: ink('#2e343a'),
  // te's record dot is a saturated orange-red (#F64F04, B≈0) under any light: matte, no sheen (a neutral F0 greyed it
  // toward pink), and a trace of emission so the tone curve and the warm fill never dull it. not a glow emitter
  recordDot: {
    ...ink('#f34d00'),
    params: {
      ...ink('#f34d00').params,
      color: '#f34d00',
      transparent: false,
      depthWrite: true,
      roughness: 0.9,
      specularIntensity: 0,
      emissive: '#f64f04',
      emissiveIntensity: 0.1,
    },
    noGlow: true,
  },
  blackKeyBase: plastic('#e9e5e4'),
  // matte black (te's discs read #19191A flat), a faint softbox sheen at the rim
  blackKeyDisc: {
    params: { color: '#151516', roughness: 0.55, specularIntensity: 0.2 },
    patch: { micro: PLASTIC, areaBit: AREA_PLASTIC, areaSpecOnly: true, areaGain: 0.15 },
  },
  // the knobs' off-white: te's lit shaft top round a cap reads a pinkish warm white #E9E5E3 (L 229, R−B 6); #ECE7E2
  // read #DAD4CF (L 213, yellowish) — it sits in the cap's ao and under its lacquer's shadow
  encoderShaft: plastic('#fbf7f5', 0.45),
  // the groove ring's walls and floor: te's ring reads a warm mauve-brown core (#958683, L≈137 on the lit side, L≈90–117
  // under the knob's shadow) — far darker than a 0.6 mm slot in the off-white gets from the shadow map and the
  // half-resolution ao, which neither resolve it. the floor's own albedo carries that occlusion
  encoderWell: plastic('#ab9d99'),
  // te's navy (#181C31 centre, #161A2E measured): saturated and dark, with a thinner lacquer than the light caps —
  // te's blue carries a third of their reflection (its sheen only shows on the outer crown)
  capBlue: lacquer('#0e1230', { clearcoat: 0.45, specularIntensity: 0.6 }, 0.8),
  capOchre: lacquer('#a87a4d'),
  capGray: lacquer('#858383'),
  capOrange: lacquer('#ee501c'),
  volumeKnob: plastic('#fbf7f5', 0.45),
  speaker: plastic('#e9e5e4'),
  // the bores' floor: its light is mostly the glow bounced down the bore (shaders.ts HOLE_GLOW), te's cores L≈27–34
  speakerHole: {
    params: { color: '#1b1f25', roughness: 1, specularIntensity: 0 },
    patch: { noArea: true, holeGlow: true },
    cast: false,
    family: 'cavity',
    envGain: 0.1,
  },
  screenGlass: {
    params: {
      color: '#020303',
      roughness: 0.2,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      ior: 1.5,
      specularIntensity: 0.4,
    },
    patch: { areaBit: AREA_GLASS, glassRamp: true },
    family: 'glass',
  },
  led: {
    params: { color: '#5d5c5a', roughness: 0.5, emissive: '#fff4e6', emissiveIntensity: 0 },
    patch: { noArea: true },
    cast: false,
  },
  // the strip's printing ("field" tag, crosshair): near-black (te L≈12), no sheen lifting it off the bright metal
  tag: {
    params: {
      color: '#16191b',
      roughness: 0.7,
      metalness: 0,
      specularIntensity: 0.12,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    },
    patch: { noArea: true, ink: true },
    family: 'cavity',
    envGain: 0.08,
    cast: false,
  },
  port: plastic('#ded9d5', 0.6),
  foot: plastic('#e9e6e0', 0.7, SOFT),
}

function makeSlot(spec: SlotSpec, shared: SharedUniforms, extra: PatchOptions = {}): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial(spec.params)
  patchMaterial(m, { ...spec.patch, ...extra }, shared)
  m.userData.family = spec.family ?? 'plastic'
  m.userData.baseRoughness = m.roughness
  if (spec.envGain !== undefined) m.userData.envGain = spec.envGain
  if (spec.satin) m.userData.satin = true
  if (spec.noGlow) m.userData.glow = false
  return m
}

/** the display's white balance: the screens are drawn in the manual's palette, whose white is a greenish cream
 *  (src/fx/ui.ts FX_PAL.white #c9cbba, a flat screenshot), while te's renders show the lit oled as a warm white
 *  (#E4E3D9–#EDEAE6 in the top shot). per-channel linear gains map one onto the other; screenGain scales on top */
const UI_WHITE = new THREE.Color('#c9cbba')
const TE_WHITE = new THREE.Color('#e6e3da')
const SCREEN_BALANCE = new THREE.Color(TE_WHITE.r / UI_WHITE.r, TE_WHITE.g / UI_WHITE.g, TE_WHITE.b / UI_WHITE.b)

/** the screen: additive emission over the glass (black pixels let the glass reflection through). it lives on its
 *  own layer and is drawn after the scene (stage OverlayPass), so a live display never smears the still-frame average */
function makeScreen(shared: SharedUniforms): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
  })
  // the display is light, not a lit surface: it stays out of the output pass's tone curve (below its shoulder, see
  // op1InvTone), so screenGain × the canvas colour is what lands on screen
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uToneExposure = shared.uToneExposure
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uToneExposure;
        vec3 op1InvTone( vec3 o ) {
          // output.ts is linear up to 0.8 and compresses + desaturates above: the display stays under its shoulder
          // (its whites land at L≈231, its reds stay red), so what is drawn is what shows
          float p = max( o.r, max( o.g, o.b ) );
          return o * min( 1.0, 0.8 / max( p, 1e-4 ) ) / uToneExposure;
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        '#include <opaque_fragment>\ngl_FragColor.rgb = op1InvTone( gl_FragColor.rgb );',
      )
  }
  // the stage's glow pass blooms it (and nothing that is merely bright)
  m.userData.glow = true
  return m
}

/** knurl band for a shaft mesh: the full-radius part of its geometry, minus te's smooth bands (3.0 below, 1.2 on top) */
function knurlFor(geo: THREE.BufferGeometry): Knurl | null {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined
  if (!pos) return null
  if (!geo.boundingBox) geo.computeBoundingBox()
  const bb = geo.boundingBox!
  const ax = (bb.min.x + bb.max.x) / 2
  const az = (bb.min.z + bb.max.z) / 2
  let rMax = 0
  for (let i = 0; i < pos.count; i++) rMax = Math.max(rMax, Math.hypot(pos.getX(i) - ax, pos.getZ(i) - az))
  let y0 = Infinity,
    y1 = -Infinity
  for (let i = 0; i < pos.count; i++) {
    if (Math.hypot(pos.getX(i) - ax, pos.getZ(i) - az) < rMax - 0.08) continue
    y0 = Math.min(y0, pos.getY(i))
    y1 = Math.max(y1, pos.getY(i))
  }
  const h = y1 - y0
  if (!(h > 5)) return null
  const lo = y0 + Math.min(3.0, h * 0.3)
  const hi = y1 - Math.min(1.2, h * 0.12)
  const count = Math.max(24, Math.round((2 * Math.PI * rMax) / 0.54))
  return { ax, az, y0: lo, y1: hi, rMin: rMax - 0.2, count, pitch: 0.53, slope: 0.42 }
}

/** a Look plus a couple of extras the component may use */
export interface LookExtras extends Look {
  /** the material actually assigned to a mesh can be a derived copy (per icon texture, per knurl band) */
  materialOf(mesh: THREE.Mesh): THREE.Material | null
}

export function createLook(stage: Stage): LookExtras {
  const ls = stage as Partial<LookStage>
  const shared = ls.shared ?? createSharedUniforms()
  const materials = {} as Record<MatKey, THREE.Material>
  for (const k of Object.keys(SLOTS) as Exclude<MatKey, 'screen'>[]) {
    const m = makeSlot(SLOTS[k], shared)
    m.name = `op1:${k}`
    materials[k] = m
  }
  const screen = makeScreen(shared)
  screen.name = 'op1:screen'
  materials.screen = screen
  const derived = new Map<string, THREE.Material>()

  // per preset: display gain, and the environment per material family (scene.environment would force one
  // intensity on everything; the plastics need far less ibl fill than the aluminium needs reflection)
  const retune = (spec: PresetSpec | undefined): void => {
    if (!spec) return
    screen.color.copy(SCREEN_BALANCE).multiplyScalar(spec.screenGain)
    const env = stage.scene.environment
    // the plastics (and the slots) see their own fill room when the preset has one: a bright ground for the bounce
    const fill = ls.fillEnvironment ?? env
    const each = (m: THREE.Material): void => {
      const p = m as THREE.MeshPhysicalMaterial
      if (!p.isMeshPhysicalMaterial) return
      const fam = (p.userData.family ?? 'plastic') as Family
      const e = fam === 'plastic' || fam === 'cavity' ? fill : env
      if (p.envMap !== e) {
        p.envMap = e
        p.needsUpdate = true
      }
      p.envMapIntensity =
        (p.userData.envGain as number | undefined) ?? spec.env.gain[fam] ?? (fam === 'cavity' ? 0.08 : 1)
      const kg = p.userData.uKeyGain as { value: number } | undefined
      if (kg) kg.value = fam === 'metal' ? (spec.key.metal ?? 1) : fam === 'glass' ? (spec.key.glass ?? 1) : 1
      if (p.userData.satin) p.roughness = spec.plasticRoughness ?? (p.userData.baseRoughness as number)
      const gr = p.userData.uGlassRamp as { value: THREE.Vector4 } | undefined
      if (gr && fam === 'glass') {
        const r = spec.glassRamp
        gr.value.set(r?.ul ?? 0, r?.ur ?? 0, r?.ll ?? 0, r?.lr ?? 0)
        ;(p.userData.uGlassBase as { value: number }).value = r?.base ?? 0
        ;(p.userData.uGlassBevel as { value: THREE.Vector2 }).value.set(r?.bevelTop ?? 0, r?.bevelLeft ?? 0)
      }
    }
    Object.values(materials).forEach(each)
    derived.forEach(each)
  }
  retune(ls.spec)
  const off = ls.onPreset?.((_p, spec) => retune(spec))

  function inkFor(mesh: THREE.Mesh, key: 'icon' | 'recordDot' | 'tag'): THREE.Material {
    const prev = mesh.material as THREE.Material & { map?: THREE.Texture | null }
    const tex = (mesh.userData.map ??
      mesh.userData.iconTexture ??
      (prev && !prev.name?.startsWith('op1:') ? prev.map : null)) as THREE.Texture | null | undefined
    if (!tex || !tex.isTexture) return materials[key]
    const id = `${key}:${tex.uuid}`
    let m = derived.get(id)
    if (!m) {
      const spec = SLOTS[key]
      // the tag's hairlines (0.2 mm) and light lowercase print a touch heavier: te's read as solid ink at any size
      let inkDilate: [number, number] | undefined
      if (key === 'tag') {
        const g = mesh.geometry
        if (!g.boundingBox) g.computeBoundingBox()
        const sz = g.boundingBox!.getSize(new THREE.Vector3())
        const w = Math.max(sz.x, 1e-3)
        const h = Math.max(sz.y > sz.z ? sz.y : sz.z, 1e-3)
        inkDilate = [0.035 / w, 0.035 / h]
      }
      const mm = makeSlot(
        {
          ...spec,
          params: { ...spec.params, transparent: true, depthWrite: false, alphaTest: 0.01 },
          patch: { ...spec.patch, ink: true, inkDilate },
        },
        shared,
      )
      mm.map = tex
      mm.name = `op1:${key}`
      derived.set(id, mm)
      retune(ls.spec)
      m = mm
    }
    return m
  }

  function shaftFor(mesh: THREE.Mesh, key: 'encoderShaft' | 'volumeKnob'): THREE.Material {
    if (mesh.userData.knurl === false || mesh.geometry.userData?.knurled) return materials[key]
    const id = `${key}:${mesh.geometry.uuid}`
    let m = derived.get(id)
    if (!m) {
      const kn = knurlFor(mesh.geometry)
      if (kn) {
        m = makeSlot(SLOTS[key], shared, { knurl: kn })
        m.name = `op1:${key}`
      } else m = materials[key]
      derived.set(id, m)
      retune(ls.spec)
    }
    return m
  }

  /** the mint charge led on the right end face: always on (te's side elevation shows it lit, #64F39D) */
  function chargeLed(): THREE.Material {
    let m = derived.get('chargeLed')
    if (!m) {
      const mm = makeSlot(
        {
          ...SLOTS.led,
          params: { ...SLOTS.led.params, color: '#1d3a28', emissive: '#64f39d', emissiveIntensity: 1.6 },
        },
        shared,
      )
      mm.name = 'op1:led:charge'
      derived.set('chargeLed', mm)
      retune(ls.spec)
      m = mm
    }
    return m
  }

  const assigned = new WeakMap<THREE.Mesh, THREE.Material>()

  return {
    materials,
    apply(root) {
      root.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh) return
        const key = o.userData.mat as MatKey | undefined
        if (!key || !(key in materials)) return
        let m: THREE.Material
        if (key === 'icon' || key === 'recordDot' || key === 'tag') m = inkFor(mesh, key)
        else if (key === 'encoderShaft' || key === 'volumeKnob') m = shaftFor(mesh, key)
        else if (key === 'led' && mesh.name === 'charge-led') m = chargeLed()
        else m = materials[key]
        mesh.material = m
        assigned.set(mesh, m)
        if (key === 'speakerHole') {
          const g = mesh.geometry
          if (!g.boundingBox) g.computeBoundingBox()
          const c = g.boundingBox!.getCenter(new THREE.Vector3())
          ;(m.userData.uHoleCentre as { value: THREE.Vector2 } | undefined)?.value.set(c.x, c.z)
        }
        // the glass ramp spans the slab's flat top (object space; one glass on the unit)
        if (key === 'screenGlass') {
          const g = mesh.geometry
          if (!g.boundingBox) g.computeBoundingBox()
          const bb = g.boundingBox!
          const box = m.userData.uGlassBox as { value: THREE.Vector4 } | undefined
          box?.value.set(
            bb.min.x,
            bb.min.z,
            1 / Math.max(1e-3, bb.max.x - bb.min.x),
            1 / Math.max(1e-3, bb.max.z - bb.min.z),
          )
        }
        // the display and the vu leds change while everything else stands still: they are drawn over the refined
        // (averaged) frame every render, so they never ghost and never restart the refinement
        if (key === 'screen' || (key === 'led' && mesh.name !== 'charge-led')) mesh.layers.set(SCREEN_LAYER)
        const spec = key === 'screen' ? null : SLOTS[key]
        mesh.castShadow = spec !== null && spec.cast !== false
        mesh.receiveShadow = spec !== null
      })
    },
    setScreenTexture(tex) {
      const had = screen.map !== null
      screen.map = tex
      if (!had) screen.needsUpdate = true
    },
    materialOf(mesh) {
      return assigned.get(mesh) ?? null
    },
    dispose() {
      off?.()
      for (const m of Object.values(materials)) m.dispose()
      derived.forEach((m) => m.dispose())
      derived.clear()
    },
  }
}
