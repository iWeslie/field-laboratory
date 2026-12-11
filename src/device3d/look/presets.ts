// per-preset lighting / camera / post numbers (see docs/render-reference.md §2–§3).
// angles in degrees, lengths in mm. light azimuth: direction from the device to the light in the xz plane,
// measured from +x (right end) toward +z (keyboard edge); -138° = back-left, the frame's upper-left in a top view.
import * as THREE from 'three'
import type { LookPreset } from '../types'

export interface KeySpec {
  azimuth: number
  elevation: number
  distance: number
  /** irradiance (lux-ish, three units) at the aim point on a surface facing the light */
  irradiance: number
  color: string
  /** angular diameter of the source seen from the device (softness), radians */
  size: number
  /** cone half-angle and penumbra (0..1) */
  angle: number
  penumbra: number
  /** aim point offset from the model centre (x, z) */
  aim: [number, number]
  /** the key on the aluminium (its mirror image in the bead-blast), 1 = physical. te's dark shot keeps the deck dark
   *  grey under a key that rakes the plastics: the softbox sits where the deck cannot mirror it */
  metal?: number
  /** the key on the screen glass (its highlight through the glass's soft base layer), 1 = physical. te's dark shot
   *  keeps the display's black at L≈2–3: its softbox sits where the glass cannot mirror it */
  glass?: number
  /** a flag (a black card) cutting the key off across the deck: full key up to `at` mm from the model centre along
   *  the deck direction `azimuth` (same convention as the light's), gone `width` mm further (smooth). the dark looks
   *  fall into black toward the near-right corner this way — a spot cone's edge runs along the light instead, and
   *  blacked out the far-right cells next to lit keys. the fill, the keybox and the crescents follow it */
  flag?: { azimuth: number; at: number; width: number }
  /** soft shadows that hug the contact (te's dark shots): a far blocker weighs `far` (1 = physical), the shadow fades
   *  out toward the end of the march instead of stopping on a line, and the penumbra spreads at most `spread` mm.
   *  without it the shadows are the physical ray-marched ones (the product shot's encoder profile) */
  soft?: { far: number; spread: number }
}

export interface AreaSpec {
  azimuth: number
  elevation: number
  distance: number
  w: number
  h: number
  intensity: number
  color: string
  aim: [number, number]
  /** material families it lights (AREA_METAL 1 | AREA_GLASS 2 | AREA_GLOSS 4 caps, highlight only | AREA_PLASTIC 8,
   *  highlight only | AREA_KEYBOX 16 the key's softbox: diffuse on the plastics under the key's shadow | AREA_EDGE 32
   *  the machined fillets only) */
  affects: number
}

export interface CameraSpec {
  kind: 'top' | 'orbit'
  /** vertical fov */
  fov: number
  elevation: number
  azimuth: number
  /** fraction of the frame width the body may fill, and of the height */
  fillW: number
  fillH: number
  /** look-at offset from the model centre */
  target: [number, number, number]
}

export interface PresetSpec {
  /** null = transparent canvas (the page shows through) */
  background: string | null
  /** linear exposure before the tone curve (output.ts: khronos pbr neutral's shoulder without its toe — measured
   *  against te's renders it beats aces / agx, which darken and desaturate the lacquered caps and warm whites) */
  exposure: number
  env: EnvSpec
  key: KeySpec
  areas: AreaSpec[]
  camera: CameraSpec
  ao: { radius: number; thickness: number; intensity: number }
  /** the display's halo (glow.ts: emitters only, finest mip). threshold: on the brightest channel, relative to the
   *  display's white (1 = only pixels at full white) */
  bloom: { strength: number; radius: number; threshold: number } | null
  /** emissive gain of the display (1 = the screens' cream lands on te's rendered display white, L≈227) */
  screenGain: number
  /** darkening of the soft contact shadow on the ground (0 = none: te's product renders have none; on black it only
   *  shows when a page lets its own backdrop through) */
  contact: number
  /** satin plastics (keycaps, buttons, wells, speaker) roughness, default 0.6: the raking dark looks want a tighter
   *  sheen (crisp crescents on every dome) than the top shot's broad soft one */
  plasticRoughness?: number
  /** the key's softbox highlight on the satin plastics (the upper-left crescents) relative to its diffuse, default 1 */
  crescent?: number
  /** the screen glass's reflection as one smooth ramp over its flat top (shaders.ts GLASS_RAMP): srgb L at its corners
   *  (top-left, top-right, bottom-left, bottom-right in the top view) and what the glass shows there without it, and
   *  the chamfer's crisp line where it faces the back (the top edge) and the left */
  glassRamp?: { ul: number; ur: number; ll: number; lr: number; base: number; bevelTop?: number; bevelLeft?: number }
}

/** a pmrem room: a sky / ground gradient plus softboxes (direction az / el as above, angular size, radiance) */
export interface RoomSpec {
  /** radiance of the upper hemisphere */
  ambient: number
  /** radiance of the lower hemisphere (for the plastics: the bounce off the lit plinths round every cap) */
  ground: number
  tint: string
  groundTint?: string
  boxes: { azimuth: number; elevation: number; w: number; h: number; radiance: number; color?: string }[]
}

/** the reflection environment (aluminium, lacquered caps, glass) and, optionally, the plastics' own fill */
export interface EnvSpec extends RoomSpec {
  /** env (ibl) strength per material family: aluminium, matte plastics, glossy caps, glass, and the deep slots
   *  (cavity: the ibl is not occluded inside a 0.6 mm slot, default 0.08) */
  gain: { metal: number; plastic: number; gloss: number; glass: number; cavity?: number }
  /** the plastics' (and slots') environment: a soft room with a bright ground — the light bounced off the plinths is
   *  what keeps te's self-shadowed dome flanks at L≈145 instead of black. without it they share the reflection room */
  fill?: RoomSpec
  /** the fill dims with the key's cone (0..1, shaders.ts uFillFollow) */
  fillFollowsKey?: number
}

export const PRESETS: Record<LookPreset, PresetSpec> = {
  // te store / products page: orthographic-looking top shot, soft key from the frame's upper-left (device back-left)
  product: {
    background: '#f5f5f5',
    exposure: 1.0,
    env: {
      // reflections: te's zenith is dark (the screen glass reads 6/255 at the lower right): one big softbox at the
      // back-left, a dim room and a faint front fill
      ambient: 0.1,
      ground: 0.04,
      tint: '#ffffff',
      // glass 0.15: te's glass falls to L≈9 at its lower right (the room's black zenith). cavity 12: the slots' floor
      // gets the light bounced between the plinth walls (te's gap core L≈20–28, bluish), which the ssao would kill
      gain: { metal: 1.6, plastic: 1, gloss: 0.6, glass: 0.15, cavity: 20 },
      boxes: [
        { azimuth: -138, elevation: 50, w: 50, h: 40, radiance: 2.5 },
        { azimuth: 45, elevation: 35, w: 40, h: 30, radiance: 0.35 },
      ],
      // the plastics' fill: key : fill ≈ 3–4 : 1 on a flat plinth (te: cast shadow 25–30 % of lit, ~12 % at a knob's
      // foot with the ao), and a bright ground — the lit plinths bouncing into every flank that faces away from the
      // key (te: dome flank L≈144, ours 137–143; not black). barely warm: te's lit plinth is #E7E3E2 (R−B 5) and its
      // upper-left flanks carry no pink
      fill: { ambient: 0.15, ground: 1.1, tint: '#fdf8f5', groundTint: '#fbf7f4', boxes: [] },
    },
    key: {
      azimuth: -138,
      // 50°: the encoder shadow profile (te: L 98 / 124 / 159 at 7.4 / 10.7 / 13.2 mm from the axis)
      elevation: 50,
      distance: 1600,
      irradiance: 2.94,
      color: '#ffffff',
      // a disk ~40° across (soft shadows marched through the shadow map: contact-hard, far-soft). te's encoder shadow:
      // L 87 / 102 / 145 / 181 at 5.6 / 8 / 12 / 15.2 mm from the axis — ours 86 / 102 / 142 / 180
      size: 0.7,
      // 13°: the cone's own falloff across the unit — te's plinths fall L 228 → 202 from the left end to the right
      // (16° gave 226 → 207, the right half ~5 L too bright)
      angle: 11,
      penumbra: 1,
      aim: [-45, -15],
    },
    // the overhead softbox, seen in reflection only (on the metal; highlight only on the caps' lacquer and the satin
    // plastics): a horizontal panel above the back-left. the bead-blasted deck blurs it into te's diagonal gradient
    // (bright top-left, ~2.5x darker bottom-right); it gives the blue cap its upper-left sheen
    areas: [
      {
        azimuth: 0,
        elevation: 90,
        distance: 380,
        w: 600,
        h: 500,
        intensity: 1.53,
        color: '#ffffff',
        aim: [-370, -295],
        affects: 13,
      },
      // a dim panel over the back-right, metal only: te's deck and strip stay lighter toward the right end (strip top
      // L 168, deck top-right 172) than the big softbox alone gives; the caps never see it
      {
        azimuth: 0,
        elevation: 90,
        distance: 380,
        w: 320,
        h: 220,
        intensity: 0.27,
        color: '#ffffff',
        aim: [190, -170],
        affects: 1,
      },
      // the caps' lacquer: a small far panel 16° off the zenith toward the back-left. the outer crown of each cap
      // mirrors it (te's broad upper-left sheen), the flat centre does not
      {
        azimuth: -138,
        elevation: 74,
        distance: 1200,
        w: 300,
        h: 300,
        intensity: 2,
        color: '#ffffff',
        aim: [48, -31],
        affects: 4,
      },
    ],
    // the glass's reflection: one smooth diagonal ramp (te: the top margin L 58 → 13, down the left side L 57 → 21,
    // lower-right L≈10). a rect-area light here mirrored as a flat L 60 plateau ending on a hard edge
    // and the chamfer's crisp line: te L≈109 along the top edge, L≈72 down the left (a 2 px line, #414243 at 1600 px)
    glassRamp: { ul: 58, ur: 11, ll: 19, lr: 9, base: 7, bevelTop: 115, bevelLeft: 72 },
    camera: { kind: 'top', fov: 2, elevation: 90, azimuth: 0, fillW: 0.852, fillH: 0.8, target: [0, 0, 0] },
    // ao darkens the fill only (shaders.ts). seen from the top a knob's wall is edge-on: its occlusion comes from the
    // cap 13 mm above the plinth, so the thickness must span that height
    ao: { radius: 6, thickness: 18, intensity: 1.1 },
    bloom: null,
    screenGain: 1.0,
    contact: 0.0,
  },
  // te's dark table shot, horizontal: one big soft key low beyond the far-left (the frame's upper-left), almost no fill,
  // falling off into black toward the near-right corner. the room is black: everything spatial comes from the key spot
  // (cone + distance falloff), a softbox seen only in the plastics' and caps' highlights, a grazing strip for the hot
  // far rim, and a dim card low in front that the vertical aluminium walls reflect
  studio: {
    background: '#000000',
    exposure: 1.0,
    env: {
      ambient: 0.0,
      ground: 0.0,
      tint: '#ffffff',
      gain: { metal: 1, plastic: 1, gloss: 0.45, glass: 0.08, cavity: 0 },
      boxes: [
        // the key's softbox, low: the caps' sheen. its mirror image on the flat deck lies far above it
        { azimuth: -122, elevation: 16, w: 50, h: 20, radiance: 0.5 },
        // the walls' card, low in front below the camera: the 10 mm front wall reads a dim graded grey, lighter toward
        // the left end (its reflection there looks further round toward the key), not a flat lighter band
        { azimuth: 124, elevation: -42, w: 46, h: 40, radiance: 0.075 },
        { azimuth: 100, elevation: -42, w: 34, h: 40, radiance: 0.03 },
      ],
      // fill: the bounce off the lit plinths — a dim sky (cast-shadow cores L≈10–15) and a bright ground: a dome's wall
      // turned away from the key faces the lit plinth beyond it (te: L≈100 under the dark crease of its top edge, falling
      // smoothly into the corner with the ao, ~2/3 of the lit top; at 0.18 ours read L≈44 and the flank broke into a
      // dark wall over a lighter flare). it follows the key's cone: past the key it is black
      fill: { ambient: 0.012, ground: 0.35, tint: '#fdfaf8', groundTint: '#fcf8f5', boxes: [] },
      fillFollowsKey: 1,
    },
    key: {
      azimuth: -122,
      // low and raking (te's dark shot: a dome's flank facing the key reads L 230–250 over a lit top at L≈155, a 2.6×
      // linear ratio — a source ~22–26° over the deck; at 38° ours stayed 1.6×, the caps read as grey clay)
      elevation: 24,
      distance: 440,
      // far plinth tops land at te's L≈150–185 (#BDB8B5 at the brightest); near neutral (te reads #9E9894–#A8A9AB)
      irradiance: 3.5,
      color: '#fffcfa',
      // ~17°: te's dark-shot shadows are soft but hug the contact (a 49° source at this grazing angle smeared every
      // knob into a long dark streak)
      size: 0.3,
      // a wide cone (it only shapes the far-left): the flag below does the falloff into black toward the near-right
      angle: 26,
      penumbra: 1,
      aim: [-55, -40],
      // te keeps the deck lit two thirds down the frame and falls into black over the last third
      flag: { azimuth: 30, at: -50, width: 175 },
      soft: { far: 0.75, spread: 5 },
      // the deck mirrors a little of the key (its sparkle on the far-left deck); more burns it past te's L≈100–140
      metal: 0.14,
      glass: 0.12,
    },
    areas: [
      // the key's softbox: diffuse wrap on the plastics (under the key's shadow and cone), crescents, cap sheen
      {
        azimuth: -122,
        elevation: 24,
        distance: 400,
        w: 420,
        h: 260,
        intensity: 1.8,
        color: '#fffcfa',
        aim: [-55, -40],
        affects: 28,
      },
      // a grazing strip low beyond the far (back) edge, along its full length: the camera sees it mirrored in the far
      // fillet ~20° down its curve — te's hot, near-white sparkling rim line. too low for the flat deck to mirror
      // (the visible part of the 0.5 mm fillet is ~1.5 px: it takes a very bright strip to burn it). 70 tall: the whole
      // length of the rim finds it somewhere down its fillet (te: a near-white line, L 240+ with sparkle, end to end)
      {
        azimuth: -94,
        elevation: 6,
        distance: 320,
        w: 820,
        h: 70,
        intensity: 120,
        color: '#ffffff',
        aim: [-70, -51],
        affects: 32,
      },
      // a broad dim panel high behind the left half, metal only: what the far deck mirrors toward the camera — te's
      // far rim reads L≈100–140 with sparkle, graded toward the right end (the strip falls off top to bottom)
      {
        azimuth: -100,
        elevation: 50,
        distance: 400,
        w: 520,
        h: 120,
        intensity: 0.32,
        color: '#ffffff',
        aim: [-150, -45],
        affects: 1,
      },
      // the rake: a long softbox at the horizon beyond the far upper-left, far away (no falloff down the device). a
      // highlight only (shaders.ts AREA_RAKE: under the key's shadow, not its cone or flag): the flanks turned to the
      // far upper-left keep their sheen down the frame while the plinths' diffuse falls into black with the key. the
      // flat tops never mirror it (31° off their half vector)
      {
        azimuth: -135,
        elevation: 6,
        distance: 1400,
        w: 1200,
        h: 200,
        intensity: 32,
        color: '#fffcfa',
        aim: [-40, -30],
        affects: 76,
      },
    ],
    camera: { kind: 'orbit', fov: 21, elevation: 54, azimuth: 17, fillW: 0.88, fillH: 0.86, target: [0, 6, -4] },
    ao: { radius: 4, thickness: 14, intensity: 1 },
    // glow.ts keeps the bloom to its finest mip: a 1–2 mm halo round the display's brightest pixels only
    // (threshold relative to the display's white, see glow.ts)
    bloom: { strength: 0.35, radius: 0, threshold: 0.9 },
    // te's dark shot keeps the display crisp: the glass slab and its reflection still read round it
    screenGain: 0.8,
    contact: 0.55,
    // satin: a tighter sheen and a stronger softbox highlight — crisp upper-left crescents on every dome and pill
    plasticRoughness: 0.38,
    crescent: 3.2,
  },
  // perform page: te's moody top hero — a low raking key from the frame's upper-left, about half the product exposure,
  // long soft shadows, the display and lit leds glowing. same camera as studio, a little lower
  stage: {
    background: '#000000',
    exposure: 1.0,
    env: {
      ambient: 0.0,
      ground: 0.0,
      tint: '#ffffff',
      gain: { metal: 1, plastic: 1, gloss: 0.35, glass: 0.2, cavity: 0 },
      boxes: [
        { azimuth: -135, elevation: 14, w: 46, h: 18, radiance: 0.45 },
        // the front wall's card, graded like the studio's (lighter toward the left end)
        { azimuth: 124, elevation: -38, w: 46, h: 40, radiance: 0.06 },
        { azimuth: 100, elevation: -38, w: 34, h: 40, radiance: 0.024 },
      ],
      // neutral: te's moody hero stays a warm grey (#B8B0AE–#8D8582), a warm fill turned ours brown, like concrete
      // a bright ground, as the studio's: the walls turned away from the key face the lit plinths beyond them
      fill: { ambient: 0.008, ground: 0.45, tint: '#fdf9f6', groundTint: '#fbf6f2', boxes: [] },
      fillFollowsKey: 1,
    },
    key: {
      azimuth: -132,
      // raking, as the studio's: the flanks facing the key read ~2.5× their lit tops (crisp upper-left crescents)
      elevation: 23,
      distance: 460,
      // ~0.6× the product shot on the tops: lit plinth tops L≈170–180 (te's moody hero: #B8B0AE–#8D8582)
      irradiance: 3.4,
      color: '#fffaf6',
      size: 0.3,
      angle: 26,
      penumbra: 1,
      aim: [-60, -35],
      flag: { azimuth: 62, at: -10, width: 150 },
      soft: { far: 0.85, spread: 6 },
      // lower than the studio's: this key sits where the left rim mirrors it (te's far-end aluminium reads L≈122)
      metal: 0.04,
      glass: 0.12,
    },
    areas: [
      {
        azimuth: -132,
        elevation: 23,
        distance: 420,
        w: 380,
        h: 220,
        intensity: 1.95,
        color: '#fffaf6',
        aim: [-60, -35],
        affects: 28,
      },
      // the hot far rim line (fillets only) and the far deck's even sheen (metal only), as in the studio
      {
        azimuth: -96,
        elevation: 6,
        distance: 330,
        w: 820,
        h: 70,
        intensity: 100,
        color: '#ffffff',
        aim: [-70, -51],
        affects: 32,
      },
      {
        azimuth: -100,
        elevation: 45,
        distance: 400,
        w: 520,
        h: 120,
        intensity: 0.5,
        color: '#ffffff',
        aim: [-150, -45],
        affects: 1,
      },
      // the glass's faint gradient over its upper-left (glass only). small and dim: a big one reflected as a milky fog
      // over the display (te: L≈45 at most)
      {
        azimuth: -125,
        elevation: 46,
        distance: 400,
        w: 120,
        h: 60,
        intensity: 0.3,
        color: '#ffffff',
        aim: [-100, -30],
        affects: 2,
      },
      // the rake (see the studio's): the far upper-left flanks' sheen down the frame, highlight only
      {
        azimuth: -138,
        elevation: 6,
        distance: 1400,
        w: 1200,
        h: 200,
        intensity: 40,
        color: '#fffaf6',
        aim: [-40, -30],
        affects: 76,
      },
    ],
    camera: { kind: 'orbit', fov: 21, elevation: 46, azimuth: 15, fillW: 0.88, fillH: 0.86, target: [0, 6, -4] },
    ao: { radius: 4, thickness: 14, intensity: 1 },
    bloom: { strength: 0.35, radius: 0, threshold: 0.9 },
    screenGain: 0.8,
    contact: 0.55,
    plasticRoughness: 0.45,
    crescent: 2.2,
  },
}

/** unit vector from the device toward (azimuth, elevation) */
export function dirFrom(azimuth: number, elevation: number, out = new THREE.Vector3()): THREE.Vector3 {
  const a = THREE.MathUtils.degToRad(azimuth)
  const e = THREE.MathUtils.degToRad(elevation)
  return out.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e))
}
