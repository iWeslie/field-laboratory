// shader patches for the look's materials (onBeforeCompile):
//  · micro-surface: bead-blast sparkle / plastic grain (albedo, roughness, normal) from a mipmapped white-noise tile,
//    sampled triplanar in object space. the mip chain is the band limit: n² grains under a pixel average to 1/n, so
//    there is no low-frequency mottling at any distance (the old interpolated value noise read as concrete)
//  · knurl: diamond studs on the side of a shaft, in the knob's own space (turns with the knob)
//  · ink: printed pictograms use only the texture's alpha (optionally dilated: thin printed strokes)
//  · soft shadows: rays toward samples of the key's disk, marched through the shadow map (the unit is a heightfield
//    seen from the key). penumbra = blocker distance × light size, exact at the contact (contact hardening)
//  · area masks / gain: each rect-area light lights only some material families, scaled per material
import * as THREE from 'three'

/** uniforms shared by every patched material, written by the stage each frame */
export interface SharedUniforms {
  /** x: light angular diameter (rad), y: longest blocker distance marched (mm), z: depth bias (mm), w: least solid
   *  thickness behind a lit surface (mm) */
  uPcss: { value: THREE.Vector4 }
  /** x: near, y: far, z: 1 = perspective, w: ortho: 1/frustum width · persp: 1/(2 tan(fov/2)) */
  uPcssCam: { value: THREE.Vector4 }
  /** rotates the sampling pattern (progressive refinement averages frames with different phases) */
  uPcssPhase: { value: number }
  /** x: a far blocker's weight (mid-window, 1 = physical), y: 1 = fade the shadow out toward the window's end,
   *  z: the rays' widest lateral spread (the penumbra, mm in light space) */
  uPcssFade: { value: THREE.Vector3 }
  /** the soft shadows' sample budget this frame: x light directions (≤ SS_DIRS), y steps per ray (≤ SS_STEPS), z probe
   *  rays (≤ 12). a moving frame is shown once and then thrown away: it takes a smaller budget (stage.ts) */
  uPcssQ: { value: THREE.Vector3 }
  /** per rect-area light (index 0..AREA_MAX-1): bitmask of the material families it lights (AREA_METAL | …) */
  uAreaMask: { value: number[] }
  /** the micro-surface noise tile (rgba white noise, mipmapped) */
  uMicroTex: { value: THREE.Texture }
  /** its mip bias: -1 for the refinement's frames (per-pixel sparkle, box-filtered by the sub-pixel jitter); a moving
   *  frame is never averaged, so it takes the band-limited mip (no sandy aliasing while keys move) */
  uMsBias: { value: number }
  /** exposure of the output pass (the display is pre-inverted through the tone curve) */
  uToneExposure: { value: number }
  /** screen-space ambient occlusion (gtao, rendered before the scene): it darkens only the fill (indirect light),
   *  never the key — te's lit side of a shaft base stays lit while the shadow next to it deepens */
  uAoTex: { value: THREE.Texture | null }
  /** the scene's drawing-buffer size (px) */
  uAoRes: { value: THREE.Vector2 }
  /** 0 = no ao (no texture this frame), 1 = full */
  uAoMix: { value: number }
  /** how much the plastics' fill follows the key's cone (0 = an even room; 1 = the bounce off the plinths, which is
   *  only there where the key lands — the dark looks fall into black past the key's reach) */
  uFillFollow: { value: number }
  /** the key's softbox highlight (the crescents) on the satin plastics, × its diffuse (PresetSpec.crescent) */
  uKeyboxSpec: { value: number }
  /** the key's flag (presets.ts KeySpec.flag): a plane in view space (xyz normal, w constant); the key is full where
   *  the signed distance is ≤ 0 and gone at uKeyFlagW mm. (0, 0, 0, -1) = no flag */
  uKeyFlag: { value: THREE.Vector4 }
  uKeyFlagW: { value: number }
}

/** material families a RectAreaLight may light (the look's softboxes are reflections, not fill) */
export const AREA_METAL = 1
export const AREA_GLASS = 2
export const AREA_GLOSS = 4
/** satin plastics: the softbox's highlight only (its diffuse is unshadowed and would lift the caps) */
export const AREA_PLASTIC = 8
/** the key's own softbox (same place as the key spot): on the plastics it also lights diffusely — the wrap of a big
 *  source round a dome's flank — and both its terms take the key's soft shadow */
export const AREA_KEYBOX = 16
/** the machined fillets (bodyEdge) only: a grazing strip mirrored as the hot rim line, which the flat deck must not
 *  see (the edge material carries AREA_METAL | AREA_EDGE) */
export const AREA_EDGE = 32
/** a raking softbox for the satin plastics (dark looks): a highlight under the key's soft shadow, but not its cone
 *  or flag — the flanks facing the far upper-left keep their sheen down the frame while the plinths' diffuse falls into
 *  black with the key (te: crescents L 230–250 from the far end to two thirds down). its own distance is its falloff.
 *  set AREA_PLASTIC with it (and AREA_GLOSS for the lacquered caps' highlight, unshadowed) */
export const AREA_RAKE = 64
/** rect-area lights a preset may have (each with its own family mask) */
export const AREA_MAX = 8

let microTex: THREE.DataTexture | null = null
/** 512² rgba white noise (seeded), mipmapped and repeating: one texel = one grain (MicroSurface.scale mm) */
export function microNoiseTexture(): THREE.DataTexture {
  if (microTex) return microTex
  const n = MICRO_N
  const data = new Uint8Array(n * n * 4)
  let s = 0x9e3779b9
  for (let i = 0; i < data.length; i++) {
    // mulberry32
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    data[i] = ((t ^ (t >>> 14)) >>> 0) & 255
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.colorSpace = THREE.NoColorSpace
  t.name = 'op1-micro-noise'
  t.needsUpdate = true
  microTex = t
  return t
}

function ownMicroTexture(): THREE.DataTexture {
  const t = microNoiseTexture().clone()
  t.needsUpdate = true
  return t
}

export function createSharedUniforms(): SharedUniforms {
  return {
    uPcss: { value: new THREE.Vector4(0.5, 22, 0.02, 2) },
    uPcssCam: { value: new THREE.Vector4(1, 1000, 1, 1) },
    uPcssPhase: { value: 0 },
    uPcssFade: { value: new THREE.Vector3(1, 0, 1000) },
    uPcssQ: { value: new THREE.Vector3(8, 8, 12) },
    uAreaMask: { value: new Array<number>(AREA_MAX).fill(7) },
    // a texture object of its own per stage (the noise data is shared): a renderer hooks its dispose listener onto
    // every texture it uploads, so one module-level texture kept every disposed renderer reachable (a leak per view)
    uMicroTex: { value: ownMicroTexture() },
    uMsBias: { value: -1 },
    uToneExposure: { value: 1 },
    uAoTex: { value: null },
    uAoRes: { value: new THREE.Vector2(1, 1) },
    uAoMix: { value: 0 },
    uFillFollow: { value: 0 },
    uKeyboxSpec: { value: 1 },
    uKeyFlag: { value: new THREE.Vector4(0, 0, 0, -1) },
    uKeyFlagW: { value: 1 },
  }
}

export interface MicroSurface {
  /** grain size in mm (one noise texel) */
  scale: number
  /** normal perturbation, s.d. (0..~0.3) */
  normal: number
  /** roughness, s.d. */
  rough: number
  /** albedo, relative s.d. */
  albedo: number
}

export interface Knurl {
  /** axis centre in object space (x, z), band y0..y1, studs only where radius > rMin */
  ax: number
  az: number
  y0: number
  y1: number
  rMin: number
  /** studs around the circumference, pitch along y (mm), facet slope */
  count: number
  pitch: number
  slope: number
}

export interface PatchOptions {
  micro?: MicroSurface
  knurl?: Knurl
  ink?: boolean
  /** grow the ink's coverage by this much (uv units, x / y): thin printed strokes stay solid when minified */
  inkDilate?: [number, number]
  noArea?: boolean
  /** which area lights reach this material: its family bit (see uAreaMask). 0 = none */
  areaBit?: number
  /** take only the specular term of the area lights (no diffuse) */
  areaSpecOnly?: boolean
  /** multiplies the area lights on this material (material.userData.uAreaGain.value can retune it) */
  areaGain?: number
  pcss?: boolean
  /** the screen glass's reflection ramp (product shot): a smooth diagonal gradient over the flat top, set per preset
   *  through material.userData.uGlassRamp / uGlassBox (see GLASS_RAMP) */
  glassRamp?: boolean
  /** the speaker holes' backing: the light that finds its way down a bore (see HOLE_GLOW); its centre is set through
   *  material.userData.uHoleCentre */
  holeGlow?: boolean
}

const MICRO_N = 512
const MICRO = /* glsl */ `
#define MICRO_N ${MICRO_N.toFixed(1)}
uniform sampler2D uMicroTex;
varying vec3 vMsPos;
varying vec3 vMsNrm;
varying vec3 vMsAx;
varying vec3 vMsAy;
varying vec3 vMsAz;
vec3 msToView(vec3 o) { return o.x * vMsAx + o.y * vMsAy + o.z * vMsAz; }
// triplanar white noise, each channel -1..1 at unit s.d. (x: albedo, y: roughness, zw: normal tilt in the plane).
// trilinear / anisotropic mip filtering averages the grains under a pixel: the exact 1/n falloff of a fine grain.
// one mip finer than the pixel (bias -1): the mip's bilinear footprint spans ~2 pixels and smeared the grain into
// 0.3 mm clouds; a finer mip leaves per-pixel sparkle, and the still-frame refinement's sub-pixel jitter box-filters
// it (te's bead-blast is per-pixel and isotropic, no low-frequency mottling)
uniform float uMsBias;
#define MS_BIAS uMsBias
vec4 msTriplanar(vec3 p, vec3 nrm, out vec3 pert) {
  vec3 w = pow(abs(nrm), vec3(4.0));
  w /= max(1e-4, w.x + w.y + w.z);
  vec4 a = texture2D(uMicroTex, p.yz, MS_BIAS) * 2.0 - 1.0;
  vec4 b = texture2D(uMicroTex, p.xz + vec2(0.371, 0.713), MS_BIAS) * 2.0 - 1.0;
  vec4 c = texture2D(uMicroTex, p.xy + vec2(0.537, 0.191), MS_BIAS) * 2.0 - 1.0;
  // blending planes averages independent noise: rescale so the variance holds across the blend
  float k = 1.7320508 * inversesqrt(dot(w, w));
  pert = (w.x * vec3(0.0, a.z, a.w) + w.y * vec3(b.z, 0.0, b.w) + w.z * vec3(c.z, c.w, 0.0)) * k;
  return (a * w.x + b * w.y + c * w.z) * k;
}
`

// soft shadows from a disk light. for each light sample a ray leaves the receiver toward it; the ray point at distance
// t (mm toward the light) sits laterally u·t off the receiver in the shadow map and at depth zR - t. it is inside a
// solid when it lies a little behind the first surface the light sees there (behind by less than a thickness: a point
// far behind is only in that surface's shadow volume, like the receiver itself). this is what a path tracer does with
// a heightfield: contact shadows are hard, far blockers soft, and a big source wraps the terminator
const PCSS = /* glsl */ `
// per frame: 8 light samples × 8 steps (the still-frame refinement rotates both: 24 frames → 192 rays a pixel)
#ifndef SS_DIRS
  #define SS_DIRS 8
#endif
#ifndef SS_STEPS
  #define SS_STEPS 8
#endif
uniform vec4 uPcss;
uniform vec4 uPcssCam;
uniform float uPcssPhase;
uniform vec3 uPcssFade;
uniform vec3 uPcssQ;
// the key's soft shadow at this fragment (the spot loop runs before the area lights; the key's softbox reuses it)
float pcssKeyShadow = 1.0;
float pcssKeep(float s) { pcssKeyShadow = s; return s; }
float pcssIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec2 pcssVogel(int i, int n, float phi) {
  float r = sqrt((float(i) + 0.5) / float(n));
  float t = float(i) * 2.399963229728653 + phi;
  return vec2(cos(t), sin(t)) * r;
}
// shadow-map depth -> distance from the light along its axis (mm)
float pcssLinear(float d) {
  if (uPcssCam.z > 0.5) return uPcssCam.x * uPcssCam.y / (uPcssCam.y - d * (uPcssCam.y - uPcssCam.x));
  return uPcssCam.x + d * (uPcssCam.y - uPcssCam.x);
}
// shadow uv per mm at depth z
float pcssUvPerMm(float z) { return uPcssCam.z > 0.5 ? uPcssCam.w / z : uPcssCam.w; }
// the receiver's plane in the shadow map (depth mm per uv), from screen derivatives taken in uniform control flow
// (receiver-plane depth bias): texels of the receiver's own surface never count as blockers, however grazing
vec2 pcssPlaneGrad = vec2(0.0);
vec2 pcssReceiverGrad(vec4 sc) {
  vec3 p = vec3(sc.xy / sc.w, pcssLinear(sc.z / sc.w));
  vec3 dx = dFdx(p);
  vec3 dy = dFdy(p);
  float det = dx.x * dy.y - dx.y * dy.x;
  if (abs(det) < 1e-16) return vec2(0.0);
  vec2 g = vec2(dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z) / det;
  // silhouettes: the derivatives straddle two surfaces
  float k = pcssUvPerMm(p.z);
  float m = length(g) * k;
  return m > 6.0 ? g * (6.0 / m) : g;
}
float pcssShadow(sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, vec4 shadowCoord, float ndl) {
  shadowCoord.xyz /= shadowCoord.w;
  bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
  if (!inFrustum || shadowCoord.z > 1.0) return 1.0;
  float zR = pcssLinear(shadowCoord.z);
  float k = pcssUvPerMm(zR);
  float texMm = 1.0 / (shadowMapSize.x * k);
  // the map holds back faces (three draws a FrontSide material's back side into it): a receiver facing the key is not
  // in it, so nothing of its own surface can shadow it — only the exit faces of solids between it and the key. it
  // needs no slope bias and no receiver-plane guard, and blockers right at the contact count (a cap's wall over its
  // own concave flare: biased, the flare next to the wall leaked light and its shadow broke into stepped rings).
  // a receiver facing away is in the map itself: it keeps the slope-scaled bias (texel × tan θ) and the plane guard.
  // the two blend over the terminator (smooth normals and faceted back faces disagree there)
  float front = smoothstep(-0.02, 0.06, ndl);
  float slope = clamp(sqrt(max(0.0, 1.0 - ndl * ndl)) / max(abs(ndl), 0.05), 0.0, 8.0);
  float eps = uPcss.z + texMm * mix(0.6 + 0.7 * slope, 0.35, front);
  float tanL = uPcss.x * 0.5;
  float tMax = uPcss.y;
  vec2 grad = pcssPlaneGrad * (1.0 - front);
  float tol = mix(texMm * (0.75 + length(pcssPlaneGrad) * k), 0.0, front) + uPcss.z;
  float ign = pcssIgn(gl_FragCoord.xy);
  float phi = (ign + uPcssPhase) * 6.28318530718;
  float jit = fract(ign * 7.137 + uPcssPhase * 1.618);
  // the rays' lateral spread (the penumbra) never exceeds uPcssFade.z mm: past it they run parallel. a big source at
  // a grazing angle otherwise smears one far blocker into a wide dark wedge
  float tLat = uPcssFade.z / max(tanL, 1e-3);
  // 1. is anything inside (twice) the light's cone above the receiver? if not, it is fully lit
  bool any = false;
  int nProbe = int(uPcssQ.z);
  int nDirs = int(uPcssQ.x);
  int nSteps = int(uPcssQ.y);
  for (int i = 0; i < 12; i++) {
    if (i >= nProbe) break;
    vec2 u = pcssVogel(i, nProbe, phi + 1.3) * tanL;
    // the first sample sits on the receiver (a blocker at the contact is never stepped over)
    float f = (float(i) + (i == 0 ? 0.0 : jit)) / float(nProbe);
    float t = eps + (tMax - eps) * f * f;
    vec2 o = u * (min(t, tLat) * k);
    float d = pcssLinear(texture2D(shadowMap, shadowCoord.xy + o).r);
    if (d < zR - 0.5 * t - eps && d < zR + dot(grad, o) - tol) { any = true; break; }
  }
  if (!any) return 1.0;
  // 2. one ray per light sample, steps dense at the contact. the thickness covers at least a step (no tunnelling)
  float lit = 0.0;
  float span = tMax - eps;
  // a least penumbra (~2 texels): the contact edge is hard, but never the shadow map's texel staircase
  float r0 = max(0.1, 2.0 * texMm) * k;
  for (int i = 0; i < SS_DIRS; i++) {
    if (i >= nDirs) break;
    vec2 u = pcssVogel(i, nDirs, phi) * tanL;
    vec2 o0 = pcssVogel(i, nDirs, phi * 1.618 + 2.1) * r0;
    float vis = 1.0;
    // the previous step's depth behind the exit face (< 0: in front of it, or no step yet)
    float prevB = -1.0;
    for (int j = 0; j < SS_STEPS; j++) {
      if (j >= nSteps) break;
      // step 0 on the receiver: its window (a thickness behind the blocker's exit face) covers the contact
      float f = (float(j) + (j == 0 ? 0.0 : jit)) / float(nSteps);
      float t = eps + span * f * f;
      vec2 o = o0 + u * (min(t, tLat) * k);
      float d = pcssLinear(texture2D(shadowMap, shadowCoord.xy + o).r);
      float behind = zR - t - d;
      float thick = max(uPcss.w, 3.2 * span * f / float(nSteps));
      // a step that lands just in front of the exit face right after one behind it crossed that face between the
      // two: blocked too. off-axis rays drift sideways over a knob's curved, stepped back faces (skirt, knurl, collar),
      // the face's depth jumps under them and a step can leap the whole window behind it — those rays slipped through
      // the shaft and left lit streaks and slivers in the knobs' contact shadows. a ray that leaves the solid's
      // footprint instead lands far in front (the deck's depth), so the penumbra keeps its rays
      bool inside = behind > -thick && behind < thick && (behind > 0.0 || prevB > 0.0);
      prevB = behind;
      if (inside && d < zR + dot(grad, o) - tol) {
        // (dark looks, uPcssFade) a blocker's weight falls with its distance: full at the contact, uPcssFade.x from
        // mid-window, nothing where the march ends — one far blocker never makes a full umbra, and the shadow fades
        // out instead of stopping on a straight line
        float q = f * f;
        vis = 1.0 - mix(1.0, uPcssFade.x, smoothstep(0.0, 0.35, q)) * (1.0 - uPcssFade.y * smoothstep(0.45, 1.0, q));
        break;
      }
    }
    lit += vis;
  }
  return mix(1.0, lit / float(nDirs), shadowIntensity);
}
`

export function patchMaterial(mat: THREE.Material, opts: PatchOptions, shared: SharedUniforms): void {
  const { micro, knurl, ink, pcss = true } = opts
  const areaBit = opts.noArea ? 0 : (opts.areaBit ?? AREA_METAL)
  const noArea = areaBit === 0
  const dilate = ink && opts.inkDilate ? opts.inkDilate : null
  const key = [
    micro ? 'm' : '',
    knurl ? 'k' : '',
    ink ? 'i' : '',
    dilate ? 'd' : '',
    `a${areaBit}`,
    pcss ? 'p' : '',
    opts.areaSpecOnly ? 's' : '',
    opts.glassRamp ? 'g' : '',
    opts.holeGlow ? 'h' : '',
  ].join('')
  const uMs = { value: new THREE.Vector4(micro?.scale ?? 1, micro?.normal ?? 0, micro?.rough ?? 0, micro?.albedo ?? 0) }
  const uKnurl = { value: new THREE.Vector4(knurl?.ax ?? 0, knurl?.az ?? 0, knurl?.y0 ?? 0, knurl?.y1 ?? 0) }
  const uKnurl2 = {
    value: new THREE.Vector4(knurl?.rMin ?? 0, knurl?.count ?? 56, knurl?.pitch ?? 0.52, knurl?.slope ?? 0.5),
  }
  const uAreaGain = { value: opts.areaGain ?? 1 }
  const uKeyGain = { value: 1 }
  const uInkDilate = { value: new THREE.Vector2(dilate?.[0] ?? 0, dilate?.[1] ?? 0) }
  mat.userData.uMs = uMs
  mat.userData.uKnurl = uKnurl
  mat.userData.uKnurl2 = uKnurl2
  mat.userData.uAreaGain = uAreaGain
  /** multiplies the key (spot) light on this material: the look dims the key's mirror image on the aluminium */
  mat.userData.uKeyGain = uKeyGain
  /** glass ramp: x0, z0 (object space) and 1 / width, 1 / depth of the flat top */
  const uGlassBox = { value: new THREE.Vector4(0, 0, 1, 1) }
  /** glass ramp: srgb L at the top-left, top-right, bottom-left, bottom-right corners (0 = off) */
  const uGlassRamp = { value: new THREE.Vector4(0, 0, 0, 0) }
  /** glass ramp: srgb L the glass shows there without it (the ramp adds the difference) */
  const uGlassBase = { value: 0 }
  /** glass ramp: srgb L of the chamfer line where it faces the back (top edge) and the left */
  const uGlassBevel = { value: new THREE.Vector2(0, 0) }
  mat.userData.uGlassBevel = uGlassBevel
  /** speaker backing: the grille's centre (object space x, z) */
  const uHoleCentre = { value: new THREE.Vector2(0, 0) }
  mat.userData.uHoleCentre = uHoleCentre
  mat.userData.uGlassBox = uGlassBox
  mat.userData.uGlassRamp = uGlassRamp
  mat.userData.uGlassBase = uGlassBase
  mat.customProgramCacheKey = () => key
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uMs = uMs
    sh.uniforms.uKnurl = uKnurl
    sh.uniforms.uKnurl2 = uKnurl2
    sh.uniforms.uAreaGain = uAreaGain
    sh.uniforms.uKeyGain = uKeyGain
    sh.uniforms.uInkDilate = uInkDilate
    sh.uniforms.uGlassBox = uGlassBox
    sh.uniforms.uGlassRamp = uGlassRamp
    sh.uniforms.uGlassBase = uGlassBase
    sh.uniforms.uGlassBevel = uGlassBevel
    sh.uniforms.uHoleCentre = uHoleCentre
    sh.uniforms.uMicroTex = shared.uMicroTex
    sh.uniforms.uMsBias = shared.uMsBias
    sh.uniforms.uPcss = shared.uPcss
    sh.uniforms.uPcssCam = shared.uPcssCam
    sh.uniforms.uPcssPhase = shared.uPcssPhase
    sh.uniforms.uPcssFade = shared.uPcssFade
    sh.uniforms.uPcssQ = shared.uPcssQ
    sh.uniforms.uAreaMask = shared.uAreaMask
    sh.uniforms.uAoTex = shared.uAoTex
    sh.uniforms.uAoRes = shared.uAoRes
    sh.uniforms.uAoMix = shared.uAoMix
    sh.uniforms.uFillFollow = shared.uFillFollow
    sh.uniforms.uKeyboxSpec = shared.uKeyboxSpec
    sh.uniforms.uKeyFlag = shared.uKeyFlag
    sh.uniforms.uKeyFlagW = shared.uKeyFlagW
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D uAoTex;\nuniform vec2 uAoRes;\nuniform float uAoMix;\nuniform float uFillFollow;\nuniform float uKeyGain;\nuniform vec4 uKeyFlag;\nuniform float uKeyFlagW;\nfloat msKeyCone = 1.0;',
      )
      .replace('#include <aomap_fragment>', AO_INDIRECT)
    if (micro || knurl) {
      sh.vertexShader = sh.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vMsPos;\nvarying vec3 vMsNrm;\nvarying vec3 vMsAx;\nvarying vec3 vMsAy;\nvarying vec3 vMsAz;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vMsPos = position;
          vMsNrm = objectNormal;
          vMsAx = normalMatrix * vec3(1.0, 0.0, 0.0);
          vMsAy = normalMatrix * vec3(0.0, 1.0, 0.0);
          vMsAz = normalMatrix * vec3(0.0, 0.0, 1.0);`,
        )
      let early = micro
        ? `
        vec3 msPert;
        // one texel = one grain: the tile is MICRO_N texels
        vec4 msR = msTriplanar(vMsPos / (uMs.x * MICRO_N), normalize(vMsNrm), msPert);
        diffuseColor.rgb *= max(0.0, 1.0 + uMs.w * msR.x);
        vec3 knPert = vec3(0.0);
      `
        : `
        vec3 msPert = vec3(0.0);
        vec4 msR = vec4(0.0);
        vec3 knPert = vec3(0.0);
      `
      if (knurl) {
        // studs carried by the normal; only a faint darkening in the valleys (te's shafts read off-white, not grey)
        early += `
        {
          vec2 kd = vMsPos.xz - uKnurl.xy;
          float kr = length(kd);
          if (kr > uKnurl2.x && vMsPos.y > uKnurl.z && vMsPos.y < uKnurl.w) {
            float th = atan(kd.y, kd.x);
            float ku = th / 6.28318530718 * uKnurl2.y;
            float kv = (vMsPos.y - uKnurl.z) / uKnurl2.z;
            vec2 fu = fract(vec2(ku, kv)) - 0.5;
            float fw = max(fwidth(ku), fwidth(kv));
            float ka = clamp(1.6 - fw * 2.2, 0.0, 1.0);
            vec2 g = abs(fu.x) > abs(fu.y) ? vec2(sign(fu.x), 0.0) : vec2(0.0, sign(fu.y));
            vec3 tTh = vec3(-kd.y, 0.0, kd.x) / kr;
            knPert = (g.x * tTh + g.y * vec3(0.0, 1.0, 0.0)) * uKnurl2.w * ka;
            float edge = smoothstep(0.32, 0.5, max(abs(fu.x), abs(fu.y)));
            diffuseColor.rgb *= 1.0 - mix(0.015, 0.04 * edge, ka);
          }
        }
        `
      }
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\n' + MICRO + 'uniform vec4 uMs;\nuniform vec4 uKnurl;\nuniform vec4 uKnurl2;',
        )
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + early)
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + uMs.z * msR.y, 0.03, 1.0);',
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          {
            vec3 pv = msToView(msPert);
            pv -= normal * dot(pv, normal);
            normal = normalize(normal + uMs.y * pv + msToView(knPert));
          }`,
        )
    }
    if (opts.holeGlow) {
      sh.uniforms.uToneExposure = shared.uToneExposure
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vHlPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHlPos = position.xz;')
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform vec2 uHoleCentre;\nuniform float uToneExposure;\nvarying vec2 vHlPos;',
        )
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + HOLE_GLOW)
    }
    if (opts.glassRamp) {
      sh.uniforms.uToneExposure = shared.uToneExposure
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGlPos;\nvarying vec3 vGlNrm;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlPos = position;\nvGlNrm = objectNormal;')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + GLASS_RAMP_PARS)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + GLASS_RAMP)
    }
    if (ink) {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec2 uInkDilate;')
        .replace(
          '#include <map_fragment>',
          // decal maps: alpha = coverage. white texels are plain coverage (tinted with the slot's ink colour, e.g. the
          // component's own legends); coloured texels carry their own ink (the model's atlas, the orange mic)
          // a -0.5 mip bias and a steeper coverage ramp (centred on 0.5, so the 0.25 mm strokes keep their width): the
          // trilinear blur plus the refinement's jitter otherwise soften the print into a wide grey line
          `#ifdef USE_MAP
            vec4 inkTex = texture2D( map, vMapUv, -0.5 );
            ${
              dilate
                ? `inkTex.a = max( max( inkTex.a, texture2D( map, vMapUv + vec2( uInkDilate.x, 0.0 ) ).a ),
                  max( texture2D( map, vMapUv - vec2( uInkDilate.x, 0.0 ) ).a, max( texture2D( map, vMapUv + vec2( 0.0, uInkDilate.y ) ).a,
                  texture2D( map, vMapUv - vec2( 0.0, uInkDilate.y ) ).a ) ) );
                  inkTex.a = min( 1.0, inkTex.a * 1.25 );`
                : ''
            }
            float inkWhite = step( 2.7, inkTex.r + inkTex.g + inkTex.b );
            // the orange-red print (the input key's mic) is a solid fill on te's: full opacity wherever it is
            float inkRed = step( 0.3, inkTex.r - inkTex.b );
            ${dilate ? '' : 'inkTex.a = smoothstep( 0.2, 0.8, min( 1.0, inkTex.a * ( 1.0 + 0.6 * inkRed ) ) );'}
            diffuseColor.rgb = mix( inkTex.rgb, diffuseColor.rgb, inkWhite );
            diffuseColor.a *= inkTex.a;
          #endif`,
        )
    }
    if (noArea) {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <lights_physical_pars_fragment>',
        '#include <lights_physical_pars_fragment>\n#undef RE_Direct_RectArea',
      )
    }
    if (!noArea) {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <lights_physical_pars_fragment>',
        (opts.areaSpecOnly ? AREA_SPEC_ONLY_CHUNK : '#include <lights_physical_pars_fragment>') +
          `\nuniform float uAreaMask[ ${AREA_MAX} ];\nuniform float uAreaGain;\n#define AREA_BIT ${areaBit}\n` +
          (areaBit === AREA_PLASTIC ? '#define AREA_KEY_DIFFUSE\n' : '') +
          AREA_SCALE,
      )
    }
    if (pcss) {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <shadowmap_pars_fragment>',
        '#include <shadowmap_pars_fragment>\n#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_BASIC )\n' +
          PCSS +
          '\n#endif\n' +
          PCSS_DEFINE,
      )
    }
    // soft-shadow lookups + area masks (the macro falls back to three's getShadow for other shadow types)
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', LIGHTS)
    if (!pcss)
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <shadowmap_pars_fragment>',
        '#include <shadowmap_pars_fragment>\n#define PCSS_SHADOW( m, size, inten, bias, rad, coord ) getShadow( m, size, inten, bias, rad, coord )',
      )
  }
}

// the screen glass's reflection in te's product shot: one smooth ramp, brightest at the glass's upper-left corner and
// darkest at its lower-right (te: the top margin L 58 → 13, the left side L 57 → 21, the lower-right L≈10). the
// near-orthographic top camera sees the same mirror direction at every point of a flat glass, so no environment can
// draw it, and a rect-area light's crisp mirror image read as a flat L 60 plateau ending on a hard edge. the ramp is
// bilinear in srgb L over the flat top (not the chamfer or the sides), added as reflected light; the display adds over it
const GLASS_RAMP_PARS = /* glsl */ `
uniform vec4 uGlassBox;
uniform vec4 uGlassRamp;
uniform float uGlassBase;
uniform vec2 uGlassBevel;
uniform float uToneExposure;
varying vec3 vGlPos;
varying vec3 vGlNrm;
float glLin( float l ) { return pow( ( l / 255.0 + 0.055 ) / 1.055, 2.4 ); }
`
const GLASS_RAMP = /* glsl */ `
if ( uGlassRamp.x > 0.0 ) {
  // te's ramp holds near its corner and falls faster toward the far edges (top margin L 56 / 50 / 42 / 26 / 13 at
  // 0 / ¼ / ½ / ¾ / 1 of the width): a 1.25 power on the bilinear weights
  vec2 gq = pow( clamp( ( vGlPos.xz - uGlassBox.xy ) * uGlassBox.zw, 0.0, 1.0 ), vec2( 1.25 ) );
  float gL = mix( mix( uGlassRamp.x, uGlassRamp.y, gq.x ), mix( uGlassRamp.z, uGlassRamp.w, gq.x ), gq.y );
  vec3 gn = normalize( vGlNrm );
  float gAdd = max( 0.0, glLin( gL ) - glLin( uGlassBase ) ) * smoothstep( 0.9, 0.99, gn.y );
  // the 45° chamfer round the top: a crisp line where it faces the back (te L≈109) and the left (L≈72), mirroring the
  // studio's horizon there; the edges facing the camera's side stay dark
  float gCh = smoothstep( 0.45, 0.6, gn.y ) * ( 1.0 - smoothstep( 0.82, 0.92, gn.y ) );
  float gBv = max( uGlassBevel.x * clamp( -gn.z * 1.41421, 0.0, 1.0 ), uGlassBevel.y * clamp( -gn.x * 1.41421, 0.0, 1.0 ) );
  gAdd += max( 0.0, glLin( gBv ) - glLin( uGlassBase ) ) * gCh;
  reflectedLight.indirectSpecular += vec3( gAdd ) / max( uToneExposure, 1e-3 );
}
`

// the speaker holes' cores: te's read a dark bluish slate (#1B1F25, L 25–35), a little lighter over the driver in the
// middle of the grille (L 30–35 against 23–27 at the edge). in a Ø 1.1 bore 1.5 deep the key never reaches the floor
// and the ao crushes any fill, so the floor carries the light that is bounced down the bore itself — a direct term
// (outside the ao), following the key's reach in the dark looks
const HOLE_GLOW = /* glsl */ `
{
  float hk = mix( 1.05, 0.7, smoothstep( 4.0, 11.0, length( vHlPos - uHoleCentre ) ) );
  reflectedLight.directDiffuse += vec3( 0.0105, 0.0134, 0.0185 ) * hk * mix( 1.0, msKeyCone, uFillFollow ) / max( uToneExposure, 1e-3 );
}
`

// lights_fragment_begin with the spot / directional shadow lookups swapped for the soft shadows (basic type only)
const PCSS_LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(
  /getShadow\(\s*(spotShadowMap\[ i \]|directionalShadowMap\[ i \]),\s*(\w+)\.shadowMapSize,\s*\2\.shadowIntensity,\s*\2\.shadowBias,\s*\2\.shadowRadius,\s*([^)]+?)\s*\)/g,
  (_m, map: string, s: string, coord: string) =>
    `PCSS_SHADOW( ${map}, ${s}.shadowMapSize, ${s}.shadowIntensity, ${s}.shadowBias, ${s}.shadowRadius, ${coord} )`,
)

// rect-area lights: each lights only the families in its uAreaMask entry, times the material's gain (the loop is
// unrolled: [ i ] is a literal)
const AREA_CALL = /RE_Direct_RectArea\(\s*rectAreaLight,([^;]*);/
if (!AREA_CALL.test(PCSS_LIGHTS)) console.warn('[op1 look] three changed lights_fragment_begin: area masks off')
const SPOT_INFO = 'getSpotLightInfo( spotLight, geometryPosition, directLight );'
if (!THREE.ShaderChunk.lights_fragment_begin.includes(SPOT_INFO))
  console.warn('[op1 look] three changed lights_fragment_begin: key gain off')
const LIGHTS =
  `#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_BASIC ) && NUM_SPOT_LIGHT_SHADOWS > 0 && defined( PCSS_ON )
  pcssPlaneGrad = pcssReceiverGrad( vSpotLightCoord[ 0 ] );
#endif
` +
  PCSS_LIGHTS.replace(
    AREA_CALL,
    (_m, rest: string) => `if ( ( int( uAreaMask[ i ] ) & AREA_BIT ) != 0 ) {
      RectAreaLight msRal = msAreaScaled( rectAreaLight );
      #if defined( AREA_KEY_DIFFUSE )
      if ( ( int( uAreaMask[ i ] ) & ${AREA_KEYBOX | AREA_RAKE} ) != 0 ) {
        // the key's soft shadow on both. the keybox also takes the key's falloff (cone, flag) and lights diffusely;
        // the rake keeps only its own distance falloff and is a highlight (the satin plastics' chunk has no area diffuse)
        #ifdef KEY_SHADOW
        msRal.color *= KEY_SHADOW;
        #endif
        if ( ( int( uAreaMask[ i ] ) & ${AREA_KEYBOX} ) != 0 ) {
          msRal.color *= msKeyCone;
          msAreaDiffuse( msRal, geometryPosition, geometryNormal, geometryViewDir, material, reflectedLight );
          msRal.color *= uKeyboxSpec;
        }
      }
      #endif
      RE_Direct_RectArea( msRal,${rest};
    }`,
  ).replace(
    SPOT_INFO,
    SPOT_INFO +
      '\n\t\tfloat msFlag = 1.0 - smoothstep( 0.0, uKeyFlagW, dot( uKeyFlag.xyz, geometryPosition ) + uKeyFlag.w );' +
      '\n\t\tdirectLight.color *= uKeyGain * msFlag;' +
      '\n\t\tmsKeyCone = msFlag * smoothstep( spotLight.coneCos, spotLight.penumbraCos, dot( normalize( spotLight.position - geometryPosition ), spotLight.direction ) );',
  )
const AREA_SCALE = `
#if NUM_RECT_AREA_LIGHTS > 0
uniform float uKeyboxSpec;
RectAreaLight msAreaScaled( RectAreaLight l ) { l.color *= uAreaGain; return l; }
// the diffuse term alone (lambert over the rectangle, ltc identity)
void msAreaDiffuse( const in RectAreaLight l, const in vec3 position, const in vec3 normal, const in vec3 viewDir, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 rc[ 4 ];
  rc[ 0 ] = l.position + l.halfWidth - l.halfHeight;
  rc[ 1 ] = l.position - l.halfWidth - l.halfHeight;
  rc[ 2 ] = l.position - l.halfWidth + l.halfHeight;
  rc[ 3 ] = l.position + l.halfWidth + l.halfHeight;
  reflectedLight.directDiffuse += l.color * material.diffuseContribution * LTC_Evaluate( normal, viewDir, position, mat3( 1.0 ), rc );
}
#endif
`

// screen-space ao on the indirect light only (diffuse fill, env reflections, clearcoat / sheen), as three's aoMap does
const AO_INDIRECT = `#include <aomap_fragment>
reflectedLight.indirectDiffuse *= mix( 1.0, msKeyCone, uFillFollow );
#ifdef AREA_KEY_DIFFUSE
// the satin plastics' sheen of the fill room is the same bounce: past the key's reach (cone, flag) it goes too
reflectedLight.indirectSpecular *= mix( 1.0, msKeyCone, uFillFollow );
#endif
if ( uAoMix > 0.0 ) {
  float ssao = mix( 1.0, texture2D( uAoTex, gl_FragCoord.xy / uAoRes ).r, uAoMix );
  reflectedLight.indirectDiffuse *= ssao;
  #if defined( USE_CLEARCOAT )
    clearcoatSpecularIndirect *= ssao;
  #endif
  #if defined( USE_SHEEN )
    sheenSpecularIndirect *= ssao;
  #endif
  float ssaoNV = saturate( dot( geometryNormal, geometryViewDir ) );
  reflectedLight.indirectSpecular *= saturate( pow( ssaoNV + ssao, exp2( -16.0 * material.roughness - 1.0 ) ) - 1.0 + ssao );
}`

/** true if the chunk rewrite found both shadow calls (three changed its chunk otherwise) */
export const PCSS_READY = (PCSS_LIGHTS.match(/PCSS_SHADOW\(/g) ?? []).length >= 2

// the physical lighting chunk without the rect-area diffuse term (specular-only softboxes)
const AREA_DIFFUSE =
  /reflectedLight\.directDiffuse \+= lightColor \* material\.\w+ \* LTC_Evaluate\( normal, viewDir, position, mat3\( 1\.0 \), rectCoords \);/
if (!AREA_DIFFUSE.test(THREE.ShaderChunk.lights_physical_pars_fragment))
  console.warn('[op1 look] three changed lights_physical_pars: area spec-only off')
const AREA_SPEC_ONLY_CHUNK = THREE.ShaderChunk.lights_physical_pars_fragment.replace(AREA_DIFFUSE, '')

// PCSS_SHADOW resolves to the soft shadows for the basic type and to three's own getShadow otherwise
const PCSS_DEFINE = `
#define PCSS_ON
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_BASIC )
  #define PCSS_SHADOW( m, size, inten, bias, rad, coord ) pcssKeep( pcssShadow( m, size, inten, bias, coord, dot( geometryNormal, directLight.direction ) ) )
  #define KEY_SHADOW pcssKeyShadow
#else
  #define PCSS_SHADOW( m, size, inten, bias, rad, coord ) getShadow( m, size, inten, bias, rad, coord )
#endif
`
