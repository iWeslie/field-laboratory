// dimensions of the OP–1 field in mm, from te's own renders (docs/render-reference.md §5) and the
// control grid in src/device/layout.ts (svg units → mm). coordinates:
//   X along the long side from the left end, Y from the back (encoder) edge toward the keyboard,
//   H height above the flat aluminium deck.
//   three.js: x = X − W/2, z = Y − D/2, y = DECK_Y + H (the root is centred on the body: feet → key tops)
import { BODY, COL_X, PITCH, ROW_Y } from '../../device/layout'

/** svg user unit → mm (the guide drawing's body outline is 288 mm wide) */
export const S = 288 / BODY.w
export const W = 288
/** 103.07: te's render measures 103.1 (the spec sheet's 102 is rounded) */
export const D = BODY.h * S
export const PITCH_MM = PITCH * S

/** svg x / y → device X / Y in mm */
export const sx = (u: number): number => (u - BODY.x) * S
export const sy = (v: number): number => (v - BODY.y) * S
/** device X / Y (mm) → three.js x / z */
export const tx = (X: number): number => X - W / 2
export const tz = (Y: number): number => Y - D / 2

/** grid lines (gap centre lines) in mm: 18 columns edges, 7 row edges */
export const GX: number[] = COL_X.map(sx)
export const GY: number[] = ROW_Y.map(sy)

// ---------------------------------------------------------------- heights (H, above the deck)

export const SHELL_BOTTOM = -10.0
export const PANEL_BOTTOM = -12.1
export const FOOT_BOTTOM = -14.1
/** plinth (cell) tops */
export const PLINTH_TOP = 2.0
/** dome / pill / black-key tops */
export const CAP_TOP = 4.0
/** the dark floor under the plate (seen through the gaps) */
export const FLOOR = -2.9
/** plinths reach down into the gaps to here */
export const PLINTH_BOTTOM = -2.8

/** total body height without knobs (feet → key tops) = 18.1 */
export const H_BODY = CAP_TOP - FOOT_BOTTOM
/** deck height above the root origin (the body is centred vertically) */
export const DECK_Y = H_BODY / 2 - CAP_TOP

// ---------------------------------------------------------------- plan

export const BODY_R = 5.1
export const FILLET = 0.5
/** gap between cells (dark slot) */
export const GAP = 0.6
/** plinth plan corner radius and top-edge round. te's gaps (top master, 12.12 px/mm): a 5 px (0.4–0.45 mm) core at
 *  L 17–28 with 1–2 px edges — a lit 2 px highlight on the side facing the key, a 2–3 px ramp on the other. a 0.2
 *  round keeps the dark core the full gap less a pixel each side (0.3 gave a 2–3 px core and 4–5 px soft ramps) */
export const PLINTH_R = 0.6
export const PLINTH_ROUND = 0.2

/** the opening in the deck that holds the 17 × 6 plate (gap half outside the outer cells) */
export const OPENING = { x0: GX[0] - GAP / 2, x1: GX[17] + GAP / 2, y0: GY[0] - GAP / 2, y1: GY[6] + GAP / 2, r: 0.8 }

/** a cell block (1-based column / row like layout.ts cell()) as a plinth rect in mm: centre + half sizes */
export function block(c: number, r: number, cw = 1, rh = 1): { X: number; Y: number; hw: number; hd: number } {
  const x0 = GX[c - 1]
  const x1 = GX[c - 1 + cw]
  const y0 = GY[r - 1]
  const y1 = GY[r - 1 + rh]
  return { X: (x0 + x1) / 2, Y: (y0 + y1) / 2, hw: (x1 - x0 - GAP) / 2, hd: (y1 - y0 - GAP) / 2 }
}

// ---------------------------------------------------------------- cupcake caps (domes, pills, black-key bases)

/** the cupcake section, fitted to te's front-elevation silhouette (12.12 px/mm; half-widths 5.07 / 5.20 / 5.32 / 5.45 /
 *  5.65 / 6.06 / 6.64 at H 3.96 / 3.80 / 3.47 / 3.13 / 2.72 / 2.31 / 2.06) and the top master (the dark lower-right flank
 *  starts at r ≈ 5.05, te's crease Ø 10.0–10.2). one smooth curve, no ledge: the flat top (outline e = 0), a convex
 *  `round` turning down to `draft`° off vertical — a short near-vertical wall — then one concave flare (a cubic, curvature
 *  ≈ 0.45 → 0.67 → 0.45 /mm, i.e. a fillet of r ≈ 1.5–2.2) that meets the plinth tangentially `foot` out from the flat
 *  top. a and b = the cubic's handle lengths at the wall and at the foot. at 0.2 above the plinth the flare is at
 *  Ø 12.4 (te's visible foot), the tangent point itself at Ø 14.0 */
export const CUP = { round: 0.5, draft: 10, a: 0.6, b: 1.2, foot: 2.22, flareSegs: 24, roundSegs: 9 }
/** radius of a dome's flat top (Ø 9.56; the round's 45° point — the crease a top view reads — is at Ø 10.27) */
export const CUP_FLAT_R = 4.78
/** pill (white key) flat-top half-length: te's top outline 9.9 × 25.2 at the crease → 24.5 flat */
export const PILL_HALF_LEN = 12.25
/** blank key: flat top half-size and corner radius (te: about 8.5 square at the crease, r ≈ 2) */
export const BLANK_HALF = 3.95
export const BLANK_R = 1.85
/** black key: the bore in the base's top (te's top master: the dark disc's 50 % edge at Ø 9.26–9.32), the small round
 *  on the lip's inner edge, and how far the disc's top sits below the lip (H +4.0). the lip is the base's flat top from
 *  the bore round out to the cupcake's convex round: a 0.5–0.6 off-white annulus in a top view */
export const BLACK_BORE_R = 4.66
export const BLACK_LIP_ROUND = 0.06
export const BLACK_DISC_DROP = 0.25
/** record dot radius (printed) */
export const RECORD_R = 1.36

// ---------------------------------------------------------------- encoders / volume

/** the groove ring cut into the encoder block, measured on te's top master across the blue encoder (12.12 px/mm): a
 *  crisp ring — the lit inner edge a 1–2 px bright line (L 243) at r 8.58–8.66, then a 6 px dark warm core (L 132–150
 *  lit side, 112–128 under the knob's shadow) r 8.66–9.1, the outer edge back on the plinth by r 9.2–9.3 (2–3 px ramp,
 *  a 1–2 px lit line on the shadow side). a real slot, rIn → rOut wall to wall (0.62 wide), `depth` deep with hard
 *  floor corners and only a small round on each lip, so the floor reads across the whole slot. the disc inside the
 *  ring is crowned by `crown` (rim → r 4): its lit half tilts a degree or two toward the key and reads brighter */
// the ring as te's lower-res frames read it (1612 px, 4.77 px/mm): the dark core 2 samples (0.4 mm) wide, L 140–166
// on the lit side and ≥ 79 under the knob's shadow, with the inner lip's lit round a near-white line (L 220–243) just
// inside it. 0.62 wide with 0.05 lips read 3 samples, L 137–152 lit, 64 shaded, and no lit line (L 193–222)
export const WELL = { rIn: 8.62, rOut: 9.12, depth: 0.42, lipIn: 0.12, lipOut: 0.06, crown: 0.65, coneR: 4.6 }
export const NECK_R = 4.05
export const SHAFT_R = 4.95
/** knurl: valley radius, relief, studs round / rows, band heights, flat-top fraction of a stud */
// (the stud tips stay 0.1 inside the smooth bands: the silhouette is straight, and a top view — even with the product
// camera's slight parallax 100 mm off axis — shows a clean ring round the cap, never the studs)
export const KNURL = { r: 4.72, relief: 0.13, around: 60, rows: 12, h0: 6.75, h1: 12.45, top: 0.42 }
export const SHAFT_H0 = 3.7
export const SHAFT_H1 = 13.7
export const KNOB_CAP_R = 3.96
export const KNOB_TOP = 15.4
/** the volume knob: te's top master, radial scans on its lit sides — the shaft's outer edge at r 5.03–5.07 (Ø ≈ 10.1,
 *  the encoders' body, not the 9.4 the spec sheet suggests), the cap's round from r 3.5 to its edge at ≈ 3.95, a dark
 *  gap ring r 5.1–5.6 down into the plinth hole. so: the encoders' bands, knurl (stud tips 0.1 inside the bands) and cap
 *  size, in a Ø 11.1 hole */
// te's Ø ≈ 10.1 (r 5.03–5.07), a little more than the encoders' 9.9: at 4.95 the knob read smaller than te's and its
// gap ring a crisp dark line at r 5.5 (te: a soft mid-grey band r 5.1–5.5, L 184–190)
export const VOLUME_SHAFT_R = 5.05
export const VOLUME_CAP_R = KNOB_CAP_R
// the volume knob sits 100 mm off the product camera's axis: its studs keep 0.22 inside the bands (not 0.1), so the
// slight parallax never shows them as a crumbly edge on the shadow side
export const VOLUME_KNURL = { ...KNURL, r: 4.6 }
/** the volume knob sits in a hole in its plinth */
export const VOLUME_HOLE_R = 5.55
/** the round on the volume shaft's top edge (the encoders keep a 0.3 chamfer) */
export const VOLUME_SHOULDER = 0.75
/** the indicator: a shallow, smooth spherical pit (te: a soft shaded pit about 1.0 across, not a dark hole). r = the
 *  bowl radius; the rim blends into the cap over a further `blend` */
export const VOLUME_DIMPLE = { r: 0.5, at: 2.0, depth: 0.2, blend: 0.16 }
/** the volume cap: edge round and crown (the top rises ~0.2 from the round to the centre) */
export const VOLUME_CAP = { edge: 0.5, crownEnd: 83 }

// ---------------------------------------------------------------- screen

export const DISPLAY = { w: 58, h: 29 }
export const GLASS_R = 1.0
/** the glass slab's top edge: a polished 45° chamfer, 0.3 across, flat faces of its own (te's crisp 1–2 px line where
 *  the softbox mirrors in it, L ≈ 109 just inside the gap) */
export const GLASS_CHAMFER = 0.3

// ---------------------------------------------------------------- speaker

/** 149 bores, 1.5 deep onto a dark backing. lip = the small round on each hole's top edge (te's lit crescent on the
 *  side facing the key); draft = how much the bore narrows to its bottom (a top view sees a sliver of the lit far wall) */
export const SPEAKER_HOLES = { n: 13, pitch: 2.018, r: 0.56, cut: 50.5, depth: 1.5, lip: 0.1, draft: 0.02 }

// ---------------------------------------------------------------- right strip (deck markings)

export const MIC = { X: sx(848.2), Y: 12.39, r: 0.55, depth: 1.0 }
/** the level meter: 14 separate windows in the aluminium (te: pitch 1.32 — 1.07 window, 0.25 web), each `depth` deep
 *  with its led segment as the floor `ledDrop` below the deck; the webs are aluminium at deck height, so the slot reads
 *  as a light dotted line, not a dark one */
export const VU_SLOT = {
  X: sx(848.2),
  Y0: 34.45,
  Y1: 52.8,
  w: 0.6,
  depth: 0.4,
  segments: 14,
  win: 1.07,
  web: 0.25,
  r: 0.27,
  ledDrop: 0.28,
}
export const CROSSHAIR = { Y: 39.8, X0: 275.0, X1: 284.0, w: 0.15 }
export const FIELD_TAG = { X0: 275.7, X1: 283.6, Y0: 91.7, Y1: 95.3, r: 0.6, stroke: 0.2 }
/** our own vertical wordmark, set where te prints its logotype and held to te's footprint: rotated 90° ccw, reading
 *  bottom → top, letters' tops toward −X. the ink is fitted inside the box X0–X1 (across: ascender ≤ 5.3) × Y0–Y1 (along,
 *  te's Y 73.6–88.4), starting at Y1 (its bottom end, above the tag); weight ≈ te's 0.4 strokes. a short word fills te's
 *  box at te's letter height — "field lab" would have to shrink to 3.2 tall to fit (the boxed "field" tag sits under it) */
export const STRIP_WORDMARK = {
  text: 'lab',
  X0: 276.8,
  X1: 282.3,
  Y0: 73.6,
  Y1: 88.4,
  asc: 5.3,
  weight: 230,
  tracking: 0.02,
}
/** 2.4 GHz antenna: a cream insert across the front rim under the D–E boundary, from the plate opening over the top
 *  edge, down the front face and round the bottom edge to the underside (te's front elevation: 1.07 wide, warm, down
 *  to the bottom). it sits `recess` below the aluminium in a slot `seam` wider each side, the seams `depth` deep: te's
 *  top shot shows a 1–2 px darker line along each side (L 153–169) */
export const ANTENNA = { X: 145.4, w: 1.1, seam: 0.05, recess: 0.05, depth: 0.14 }

// ---------------------------------------------------------------- right end face (ports), distances from the FRONT edge

export const PORT_PANEL = { f0: 7.3, f1: 95.8, h0: -1.3, h1: -8.8, r: 1.4, proud: 0.12 }
export const PORT_H = -5.0
/** the power nub: a cream slider sticking out 3.0, its outer end fully rounded (plan and section). te's side
 *  elevation (22.8 px/mm) puts it at H −2.4 → −7.0; the top master at Y 78.0 → 87.8 (f 15.3 → 25.1), ~1 mm plan corners */
export const POWER_SWITCH = { f0: 15.3, f1: 25.1, h0: -2.45, h1: -6.95, out: 3.0, round: 1.0, slot: 0.06 }
export const CHARGE_LED = { f: 28.6, r: 0.4 }
export const USB_C = { f: 43.6, w: 8.5, h: 3.0 }
export const JACKS = [59.3, 75.0]
export const JACK_R = 1.85

// ---------------------------------------------------------------- bottom

export const PANEL_INSET = 4.5
export const FEET = { r: 6.1, fromEnd: 36.4, fromEdge: 16.2 }
export const VELCRO = { r: 25.25, hole: 7.5, X: [80.5, 207.5], Y: 51.5, h: 1.4 }

/** press travel (mm) */
export const KEY_TRAVEL = 1.2
export const BUTTON_TRAVEL = 1.0
