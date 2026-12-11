// contract for the photoreal OP–1 field (three.js). three parts, built in parallel:
//   model/   procedural geometry, 1 unit = 1 mm, every mesh tagged with a material slot (userData.mat)
//   look/    renderer setup, physically based materials per slot, lights / environment, camera presets
//   OP1Field3D.tsx  the react component: stage + model + look + live screen texture + interaction + animation
// the parts hot-reload into running pages while they are built, so a module's exports change export-first: add the
// new export (and keep the old one) before any importer uses it, drop the old one only after the last importer has
// moved. an importer saved first links against a missing export ("does not provide an export named …") and the
// page keeps running on stale modules with that error in its console
import type * as THREE from 'three'
import type { ButtonId, EncoderColor } from '../core/types'

/** material slots. the model tags meshes with one of these in mesh.userData.mat; the look provides a material each */
export type MatKey =
  | 'body' // anodized aluminium unibody (top face + sides)
  | 'bodyEdge' // chamfers / machined edges catching light
  | 'bodyBottom' // underside / cream back panel
  | 'plate' // the control plate inside the frame (between cells)
  | 'gap' // near-black gaps between key cells
  | 'keycap' // off-white white-key caps and cell tops
  | 'button' // off-white raised round buttons on function keys
  | 'icon' // printed pictograms / numerals on keys (dark ink)
  | 'recordDot' // the orange-red record dot
  | 'blackKeyBase' // off-white round base of a black key
  | 'blackKeyDisc' // black disc on top of a black key
  | 'encoderShaft' // off-white knurled encoder shaft
  | 'encoderWell' // recessed ring around an encoder
  | 'capBlue'
  | 'capOchre'
  | 'capGray'
  | 'capOrange'
  | 'volumeKnob' // small knurled volume knob
  | 'speaker' // speaker grille plate
  | 'speakerHole' // holes (dark)
  | 'screenGlass' // black glass over the display
  | 'screen' // emissive display plane (live canvas texture)
  | 'strip' // right aluminium strip
  | 'led' // vu led line
  | 'tag' // small boxed "field" tag
  | 'port' // side ports, switch
  | 'foot' // rubber feet

export type Control =
  | { kind: 'key'; index: number }
  | { kind: 'button'; id: ButtonId }
  | { kind: 'encoder'; color: EncoderColor }
  | { kind: 'volume' }
  /** B16: the power switch on the right end */
  | { kind: 'power' }

export interface OP1Model {
  /** centred at the origin; top face is +y, the keyboard edge faces +z (towards a front camera), long side along x */
  root: THREE.Group
  /** outer size in mm: w (x) 288 · d (z) 102 · h (y) body height without knobs */
  size: { w: number; d: number; h: number }
  /** 24 keys, index 0 = lowest F. each object's local origin is its rest position; press = move along -y */
  keys: THREE.Object3D[]
  buttons: Map<ButtonId, THREE.Object3D>
  /** knob = the part that rotates (around local +y); 0..1 maps to -135°..+135° */
  encoders: Record<EncoderColor, { group: THREE.Object3D; knob: THREE.Object3D }>
  volume: THREE.Object3D
  /** B16: the power switch (slides up = on, down = off) */
  power?: THREE.Object3D
  /** display plane, uv 0..1 over the active 2:1 area */
  screen: THREE.Mesh
  /** meshes that can be clicked */
  pickables: THREE.Object3D[]
  controlOf(o: THREE.Object3D): Control | null
  /** world-space centre of a control (for rotary drags projected to the screen) */
  centerOf(c: Control): THREE.Vector3
  /** press travel in mm */
  keyTravel: number
  buttonTravel: number
  dispose(): void
}

export interface BuildOptions {
  /** a texture for a key's printed pictogram (alpha = ink). null = no icon */
  iconTexture?: (id: ButtonId) => THREE.Texture | null
  quality?: 'high' | 'medium'
}

/** 'product' = te.com store/product shot: near top-down, soft studio light on light grey.
 *  'studio'  = te's dark table shot: angled, key light upper left, falls off into black.
 *  'stage'   = perform page: dark, a little moodier, screen glow. */
export type LookPreset = 'product' | 'studio' | 'stage'

export interface Look {
  materials: Record<MatKey, THREE.Material>
  /** assign materials by mesh.userData.mat across a subtree */
  apply(root: THREE.Object3D): void
  /** live display texture */
  setScreenTexture(tex: THREE.Texture): void
  dispose(): void
}

export interface Stage {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  preset: LookPreset
  /** lights, environment, background, shadow setup and camera pose for a preset */
  setPreset(p: LookPreset): void
  /** fit the camera to the model for the current preset at the current aspect */
  frame(model: OP1Model): void
  /** render one frame (with post-processing if any) */
  render(): void
  resize(cssW: number, cssH: number, dpr: number): void
  dispose(): void
}
