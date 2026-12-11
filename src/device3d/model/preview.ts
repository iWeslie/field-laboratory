// neutral stand-in materials per slot (base colours from docs/render-reference.md §4). the model uses them
// so it renders on its own; the look replaces them through Look.apply(). also used by dev/model3d.
import * as THREE from 'three'
import type { MatKey } from '../types'

const std = (color: string, roughness: number, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness })
const lacquer = (color: string): THREE.MeshPhysicalMaterial =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.1 })

export function createPreviewMaterials(): Record<MatKey, THREE.Material> {
  const alu = std('#d2d2d2', 0.42, 1)
  const cap = std('#e8e4e1', 0.6)
  const ink = new THREE.MeshStandardMaterial({ color: '#2e343a', roughness: 0.7, transparent: true, alphaTest: 0.02 })
  return {
    body: alu,
    bodyEdge: alu,
    strip: alu,
    bodyBottom: std('#ece6de', 0.85),
    plate: std('#0e1216', 0.85),
    gap: std('#0c1014', 0.9),
    keycap: cap,
    button: cap,
    icon: ink,
    recordDot: std('#f04e0a', 0.6),
    blackKeyBase: cap,
    blackKeyDisc: std('#151516', 0.55),
    encoderShaft: std('#ece7e2', 0.48),
    encoderWell: std('#9a8682', 0.7),
    capBlue: lacquer('#1a1f38'),
    capOchre: lacquer('#a07448'),
    capGray: lacquer('#7c7a7a'),
    capOrange: lacquer('#d9471c'),
    volumeKnob: std('#ece7e2', 0.48),
    speaker: cap,
    speakerHole: std('#181d24', 0.9),
    screenGlass: new THREE.MeshPhysicalMaterial({
      color: '#050607',
      roughness: 0.06,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
    }),
    screen: new THREE.MeshBasicMaterial({ color: '#000000' }),
    led: std('#5c5b59', 0.5),
    tag: new THREE.MeshStandardMaterial({ color: '#16191b', roughness: 0.7 }),
    port: std('#ded9d5', 0.6),
    foot: std('#e9e6e0', 0.7),
  }
}

/** a decal material for a printed-legend texture (rgb = ink, alpha = coverage) */
export function decalMaterial(map: THREE.Texture, roughness = 0.7): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map,
    roughness,
    transparent: true,
    alphaTest: 0.02,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
}
