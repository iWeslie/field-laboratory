// the screen's one lettering system: a monoline skeleton face after the type in the field's 1.7 user guide,
// used by every effect screen and every device screen. our own drawing — measured off the guide's renders
// (effects pp. 23–28, eq/master p. 44, tempo p. 52), never traced:
//  · one constant pen: ~1 px for labels at any size, ~1.3 px for the big readouts (≥ 23 px tall)
//  · squarish capitals with rounded-rect bowls (r ≈ ¼ cap), wide figures with elliptic corners
//  · diagonals that meet the cap or base line end in a short vertical stub; everything is cut flat at both lines
//  · labels track at 0.30 cap (skeleton) with a small kerning table (LA, AV, RA…), figures at 0.19 with a few
//    optical bearings (1, 4, 5, 7, the point); a caller can override the tracking (the fazer teaser's tight set)
// every glyph is a few path ops on a unit grid (skeleton cap height 1, y down), compiled once; drawing allocates nothing.

type Ctx = CanvasRenderingContext2D

const FALLBACK_FONT = '"Inter Tight Variable", "Inter Tight", "Helvetica Neue", Helvetica, Arial, sans-serif'
const TAU = Math.PI * 2

// ---------------------------------------------------------------- glyph source
// [skeleton width, paths, left bearing, right bearing]. paths are separated by ';'. a path is a list of points
// "x,y" (sharp) · "x,y,r" (rounded corner, r along both edges) · "x,y,a,b" (elliptic: a along the incoming edge,
// b along the outgoing one); a trailing "z" closes it (start closed paths mid-edge). "d x,y" = a filled dot,
// "o x,y,r" = a stroked ring.
type Src = readonly [number, string, number?, number?]

const SRC: Record<string, Src> = {
  A: [0.865, '0,1 0,.94 .405,0 .46,0 .865,.94 .865,1; .113,.68 .752,.68'],
  B: [0.72, '0,.47 .655,.47,.2 .655,0,.2 0,0 0,1 .72,1,.24 .72,.47,.24 0,.47'],
  C: [0.72, '.72,.3 .72,0,.25 0,0,.25 0,1,.25 .72,1,.25 .72,.7'],
  D: [0.72, '0,0 .72,0,.28 .72,1,.28 0,1 z'],
  E: [0.65, '.65,0 0,0 0,1 .65,1; 0,.5 .6,.5'],
  F: [0.645, '.645,0 0,0 0,1; 0,.51 .58,.51'],
  G: [0.75, '.75,.3 .75,0,.25 0,0,.25 0,1,.25 .75,1,.25 .75,.5 .42,.5; .75,.75 .75,1'],
  H: [0.655, '0,0 0,1; .655,0 .655,1; 0,.5 .655,.5'],
  I: [0, '0,0 0,1'],
  J: [0.62, '.62,0 .62,1,.25 0,1,.25 0,.7'],
  K: [0.72, '0,0 0,1; .72,0 .72,.06 0,.62; .28,.4 .72,.94 .72,1'],
  L: [0.605, '0,0 0,1 .605,1'],
  M: [0.765, '0,1 0,0 .35,.64 .415,.64 .765,0 .765,1'],
  N: [0.672, '0,1 0,0 .672,1 .672,0'],
  O: [0.715, '.36,0 .715,0,.25 .715,1,.25 0,1,.25 0,0,.25 z'],
  P: [0.723, '0,1 0,0 .723,0,.24 .723,.55,.24 0,.55'],
  Q: [0.715, '.36,0 .715,0,.25 .715,1,.25 0,1,.25 0,0,.25 z; .44,.66 .67,.93 .67,1'],
  R: [0.723, '0,1 0,0 .723,0,.24 .723,.53,.24 0,.53; .41,.53 .723,.93 .723,1'],
  S: [0.725, '.725,.3 .725,0,.25 0,0,.25 0,.42,.16,.2 .725,.58,.2,.16 .725,1,.25 0,1,.25 0,.7'],
  T: [0.723, '0,0 .723,0; .3615,0 .3615,1'],
  U: [0.723, '0,0 0,1,.25 .723,1,.25 .723,0'],
  V: [0.8, '0,0 0,.06 .37,1 .43,1 .8,.06 .8,0'],
  W: [0.845, '0,0 .2,1 .4225,0 .645,1 .845,0'],
  X: [0.723, '0,0 0,.06 .723,.94 .723,1; .723,0 .723,.06 0,.94 0,1'],
  Y: [0.678, '0,0 0,.06 .339,.52 .678,.06 .678,0; .339,.52 .339,1'],
  Z: [0.723, '0,0 .723,0 0,1 .723,1'],
  // figures: 0.775 wide with elliptic corners (taller than wide), stub-ended diagonals, a 5 whose stem runs on
  // past its bowl, a 6/9 pair, two stacked pills for the 8, a flagless 1
  '0': [0.775, '.3875,0 .775,0,.27,.34 .775,1,.34,.27 0,1,.27,.34 0,0,.34,.27 z'],
  '1': [0, '0,0 0,1', 0.08, 0.08],
  '2': [0.775, '0,.32 0,0,.24,.3 .775,0,.3,.26 .775,.5,.16,.2 0,.94 0,1 .775,1'],
  '3': [
    0.775,
    '0,.27 0,0,.22,.3 .775,0,.3,.22 .775,.5,.2,.24 .24,.5; .45,.5 .775,.5,.24,.22 .775,1,.24,.3 0,1,.3,.24 0,.73',
  ],
  '4': [0.85, '.7,1 .7,0 0,.62 0,.67 .85,.67', -0.07, -0.06],
  '5': [0.775, '.745,0 0,0 0,.765; 0,.64 0,.5,.12,.14 .775,.5,.28,.22 .775,1,.22,.28 0,1', 0, -0.05],
  '6': [0.775, '.775,.27 .775,0,.24,.3 0,0,.3,.3 0,1,.26,.3 .775,1,.3,.24 .775,.48,.24,.26 0,.48,.26,.2 0,.7'],
  '7': [0.775, '0,0 .775,0 .14,.94 .14,1', 0, -0.07],
  '8': [
    0.775,
    '.3875,0 .74,0,.24,.2 .74,.47,.2,.24 .035,.47,.24,.2 .035,0,.2,.24 z; .3875,.47 .775,.47,.28,.22 .775,1,.22,.28 0,1,.28,.22 0,.47,.22,.28 z',
  ],
  '9': [0.775, '.3875,0 .775,0,.3,.24 .775,.42,.1,.12 .12,.94 .12,1; .3875,0 0,0,.3,.24 0,.52,.22,.24 .62,.52'],
  '.': [0, 'd 0,.96', -0.03, -0.03],
  ':': [0, 'd 0,.3; d 0,.75'],
  '·': [0, 'd 0,.5'],
  ',': [0.1, '.1,.86 0,1.16'],
  "'": [0, '0,0 0,.28'],
  '"': [0.18, '0,0 0,.28; .18,0 .18,.28'],
  '!': [0, '0,0 0,.7; d 0,.96'],
  '?': [0.46, '0,.26 0,0,.2 .46,0,.2 .46,.42,.16 .23,.48,.08 .23,.7; d .23,.96'],
  '-': [0.45, '0,.52 .45,.52'],
  '–': [0.62, '0,.52 .62,.52'],
  '—': [0.9, '0,.52 .9,.52'],
  _: [0.7, '0,1 .7,1'],
  '+': [0.6, '0,.52 .6,.52; .3,.22 .3,.82'],
  '=': [0.6, '0,.38 .6,.38; 0,.66 .6,.66'],
  '×': [0.5, '0,.27 .5,.77; .5,.27 0,.77'],
  '*': [0.5, '.25,.08 .25,.52; 0,.18 .5,.42; .5,.18 0,.42'],
  '/': [0.5, '.5,0 0,1'],
  '\\': [0.5, '0,0 .5,1'],
  '|': [0, '0,-.08 0,1.08'],
  '%': [0.8, '.74,0 .06,1; o .16,.17,.15; o .64,.83,.15'],
  '°': [0.3, 'o .15,.15,.15'],
  '(': [0.24, '.24,-.04 0,-.04,.24 0,1.04,.24 .24,1.04'],
  ')': [0.24, '0,-.04 .24,-.04,.24 .24,1.04,.24 0,1.04'],
  '[': [0.22, '.22,-.04 0,-.04 0,1.04 .22,1.04'],
  ']': [0.22, '0,-.04 .22,-.04 .22,1.04 0,1.04'],
  '<': [0.5, '.5,.16 0,.52 .5,.88'],
  '>': [0.5, '0,.16 .5,.52 0,.88'],
  '^': [0.56, '0,.34 .28,0 .56,.34'],
  '#': [0.74, '.26,0 .18,1; .6,0 .52,1; 0,.33 .74,.33; 0,.67 .74,.67'],
  '&': [0.8, '.8,1 .12,.45,.12 .12,0,.12 .56,0,.12 .56,.3,.12 0,.62,.1 0,1,.2 .5,1,.2 .8,.62'],
  '♯': [0.6, '.2,0 .14,1; .48,0 .42,1; 0,.36 .6,.3; 0,.72 .6,.66'],
  '♭': [0.5, '0,0 0,1 .5,1,.22 .5,.45,.22 0,.45'],
}

// ---------------------------------------------------------------- compiler
// op stream per glyph: 0 M x y · 1 L x y · 2 C x1 y1 x2 y2 x y · 3 Z · 4 D x y (dot) · 5 O x y r (ring)
const OP_M = 0
const OP_L = 1
const OP_C = 2
const OP_Z = 3
const OP_D = 4
const OP_O = 5

interface Glyph {
  w: number
  ops: Float32Array
  lb: number
  rb: number
  digit: boolean
  /** only dots: its ink half-width is the dot radius, not half the pen */
  dotOnly: boolean
  /** reaches below the base line (comma) */
  desc: boolean
}

function compilePath(src: string, out: number[]): void {
  const t = src.trim()
  if (t.startsWith('d ')) {
    const [x, y] = t.slice(2).split(',').map(Number)
    out.push(OP_D, x, y)
    return
  }
  if (t.startsWith('o ')) {
    const [x, y, r] = t.slice(2).split(',').map(Number)
    out.push(OP_O, x, y, r)
    return
  }
  const toks = t.split(/\s+/)
  const closed = toks[toks.length - 1] === 'z'
  if (closed) toks.pop()
  const pts = toks.map((s) => s.split(',').map(Number))
  const n = pts.length
  out.push(OP_M, pts[0][0], pts[0][1])
  for (let i = 1; i < n + (closed ? 1 : 0); i++) {
    const p = pts[i % n]
    if (i < n && p.length > 2) {
      const prev = pts[i - 1]
      const next = pts[(i + 1) % n]
      if (i === n - 1 && !closed) {
        out.push(OP_L, p[0], p[1])
        continue
      }
      const a = p[2]
      const b = p.length > 3 ? p[3] : p[2]
      let ix = p[0] - prev[0]
      let iy = p[1] - prev[1]
      let ox = next[0] - p[0]
      let oy = next[1] - p[1]
      const il = Math.hypot(ix, iy) || 1
      const ol = Math.hypot(ox, oy) || 1
      ix /= il
      iy /= il
      ox /= ol
      oy /= ol
      // a circular arc's control distance as a fraction of its tangent length, for this turn angle
      const turn = Math.acos(Math.max(-1, Math.min(1, ix * ox + iy * oy)))
      const f = turn > 1e-3 ? ((4 / 3) * Math.tan(turn / 4)) / Math.tan(turn / 2) : 0.5523
      const sx = p[0] - ix * a
      const sy = p[1] - iy * a
      const ex = p[0] + ox * b
      const ey = p[1] + oy * b
      out.push(OP_L, sx, sy, OP_C, sx + ix * a * f, sy + iy * a * f, ex - ox * b * f, ey - oy * b * f, ex, ey)
    } else {
      out.push(OP_L, p[0], p[1])
    }
  }
  if (closed) out.push(OP_Z)
}

const ASCII: (Glyph | null)[] = new Array<Glyph | null>(128).fill(null)
const OTHER = new Map<string, Glyph>()
for (const [ch, [w, src, lb, rb]] of Object.entries(SRC)) {
  const ops: number[] = []
  const parts = src.split(';')
  for (const p of parts) compilePath(p, ops)
  const g: Glyph = {
    w,
    ops: new Float32Array(ops),
    lb: lb ?? 0,
    rb: rb ?? 0,
    digit: ch >= '0' && ch <= '9',
    dotOnly: parts.every((p) => p.trim().startsWith('d ')),
    desc: ch === ',',
  }
  const code = ch.charCodeAt(0)
  if (ch.length === 1 && code < 128) ASCII[code] = g
  else OTHER.set(ch, g)
}

// ---------------------------------------------------------------- metrics
// tracking between glyph skeletons (cap units): labels 0.30, figures 0.19 (measured off the guide's screens)
const TRACK_LABEL = 0.3
const TRACK_FIGURES = 0.19
/** a word space adds this much to the tracking */
const SPACE = 0.4

// label kerning (cap units, added to the tracking): the guide's face tucks diagonals under open arms and
// against each other ("DELAY", "RANGE", "TOTAL", "WAVE"…). figures are never kerned.
const KERN = new Map<number, number>()
for (const [pair, v] of Object.entries({
  LA: -0.18,
  LT: -0.16,
  LV: -0.14,
  LW: -0.1,
  LY: -0.16,
  AT: -0.12,
  AV: -0.13,
  AW: -0.09,
  AY: -0.13,
  TA: -0.12,
  VA: -0.13,
  WA: -0.09,
  YA: -0.13,
  RA: -0.12,
  FA: -0.1,
  PA: -0.1,
  RT: -0.06,
  RV: -0.06,
  RY: -0.06,
  TO: -0.04,
  OT: -0.04,
  KO: -0.04,
  TJ: -0.1,
  FJ: -0.1,
  PJ: -0.08,
  'L-': -0.1,
  'T.': -0.12,
  'F.': -0.1,
  'P.': -0.1,
  'V.': -0.1,
  'Y.': -0.1,
  'L’': -0.2,
}))
  KERN.set(pair.charCodeAt(0) * 65536 + pair.charCodeAt(1), v)
const upper = (c: number): number => (c >= 97 && c <= 122 ? c - 32 : c)

function glyphAt(s: string, i: number): Glyph | null {
  let code = s.charCodeAt(i)
  if (code >= 97 && code <= 122) code -= 32
  if (code < 128) return ASCII[code]
  return OTHER.get(s[i]) ?? null
}

/** the field's pen for a given ink cap height: ~1 px for labels, rising to 1.3 px for the big readouts, thinner
 *  for tiny type (the guide's 4 px marks are drawn at ~0.65) */
export function pen(cap: number): number {
  if (cap <= 7) return Math.max(0.45, 0.16 + 0.12 * cap)
  if (cap <= 17) return 1
  return Math.min(1.3, 1 + 0.05 * (cap - 17))
}

/** dot radius (period, colon) for a skeleton scale k and pen lw */
const dotR = (k: number, lw: number): number => Math.max(0.72 * lw, 0.04 * (k + lw))

export interface TypeOpts {
  /** where x sits on the ink box (default left) */
  align?: CanvasTextAlign
  /** pen width px (default pen(cap)) */
  lw?: number
  /** figure spacing (tight digit pairs, the big readouts) instead of label tracking */
  figures?: boolean
  /** tracking between glyphs in cap units (default 0.30 labels, 0.19 figures) */
  track?: number
}

let measurer: Ctx | null = null
function fallbackWidth(ch: string, cap: number): number {
  if (!measurer && typeof document !== 'undefined') measurer = document.createElement('canvas').getContext('2d')
  if (!measurer) return cap * 0.7
  measurer.font = `300 ${cap / 0.72}px ${FALLBACK_FONT}`
  return measurer.measureText(ch).width
}

// one layout walker shared by measure and draw. calls visit(glyph | null, char index, skeleton origin x) per
// printable character (relative to the ink's left edge) and returns the ink width.
type Visit = (g: Glyph | null, i: number, ox: number) => void
function walk(
  s: string,
  k: number,
  lw: number,
  figures: boolean,
  cap: number,
  visit: Visit | null,
  trackOverride?: number,
): number {
  const track = trackOverride ?? (figures ? TRACK_FIGURES : TRACK_LABEL)
  const half = lw / 2
  const rd = dotR(k, lw)
  let x = 0 // right ink edge of the previous glyph (or the running pen position before any glyph)
  let gap = 0 // pending skeleton gap (cap units)
  let prevRb = 0
  let prev = 0 // previous character (upper-cased) for kerning; 0 after a space
  let started = false
  for (let i = 0; i < s.length; i++) {
    const code = upper(s.charCodeAt(i))
    if (code === 32) {
      gap += started ? SPACE : SPACE + track
      prev = 0
      continue
    }
    if (prev && !figures) gap += KERN.get(prev * 65536 + code) ?? 0
    prev = code
    const g = glyphAt(s, i)
    const pad = g ? (g.dotOnly ? rd : half) : 0
    let ox: number
    if (!started) {
      ox = x + gap * k + pad
      started = true
    } else {
      // skeleton-to-skeleton spacing: (tracking + bearings) · k, measured between the glyphs' skeleton edges
      ox = x - half + (track + gap + prevRb + (g ? g.lb : 0)) * k - half + pad
      if (!g) ox = x + (track + gap) * k - lw
    }
    if (g) {
      if (visit) visit(g, i, ox)
      x = ox + g.w * k + pad
      prevRb = g.rb
    } else {
      const fw = fallbackWidth(s[i], cap)
      if (visit) visit(null, i, ox)
      x = ox + fw
      prevRb = 0
    }
    gap = 0
  }
  return x + gap * k
}

/** ink width of `s` drawn with drawText at ink cap height `cap` */
export function textWidth(s: string, cap: number, o?: TypeOpts): number {
  const lw = o?.lw ?? pen(cap)
  return walk(s, Math.max(0.01, cap - lw), lw, o?.figures ?? false, cap, null, o?.track)
}

// draw state for the visitor (module scope so drawing allocates no closures)
let dCtx: Ctx | null = null
let dX = 0
let dTop = 0
let dK = 1
let dRd = 1
let dCap = 1
let dStr = ''
let dDots = 0
/** the ink's base line (periods sit on it) */
let dBase = 0
const DOTS = new Float32Array(256)

function visitDraw(g: Glyph | null, i: number, ox: number): void {
  const ctx = dCtx as Ctx
  const x0 = dX + ox
  if (!g) {
    ctx.font = `300 ${dCap / 0.72}px ${FALLBACK_FONT}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(dStr[i], x0, dTop + dCap)
    return
  }
  const o = g.ops
  const k = dK
  const t = dTop
  let j = 0
  while (j < o.length) {
    const op = o[j]
    if (op === OP_M) {
      ctx.moveTo(x0 + o[j + 1] * k, t + o[j + 2] * k)
      j += 3
    } else if (op === OP_L) {
      ctx.lineTo(x0 + o[j + 1] * k, t + o[j + 2] * k)
      j += 3
    } else if (op === OP_C) {
      ctx.bezierCurveTo(
        x0 + o[j + 1] * k,
        t + o[j + 2] * k,
        x0 + o[j + 3] * k,
        t + o[j + 4] * k,
        x0 + o[j + 5] * k,
        t + o[j + 6] * k,
      )
      j += 7
    } else if (op === OP_Z) {
      ctx.closePath()
      j += 1
    } else if (op === OP_D) {
      if (dDots < DOTS.length) {
        // a period sits on the base line, other dots are centred on their mark
        const cy = o[j + 2] >= 0.9 ? dBase - 1.5 * dRd : t + o[j + 2] * k
        DOTS[dDots++] = x0 + o[j + 1] * k
        DOTS[dDots++] = cy
      }
      j += 3
    } else {
      const cx = x0 + o[j + 1] * k
      const cy = t + o[j + 2] * k
      const r = o[j + 3] * k
      ctx.moveTo(cx + r, cy)
      ctx.arc(cx, cy, r, 0, TAU)
      j += 4
    }
  }
}

/**
 * draw `s` in the screen face. (x, top) is the ink box's top-left (top-right / top-centre by align), `cap` the ink
 * cap height in px (the stroke's outer edges sit on the cap and base lines). returns the ink width.
 */
export function drawText(
  ctx: Ctx,
  s: string,
  x: number,
  top: number,
  cap: number,
  color: string,
  o?: TypeOpts,
): number {
  const lw = o?.lw ?? pen(cap)
  const k = Math.max(0.01, cap - lw)
  const figures = o?.figures ?? false
  const width = walk(s, k, lw, figures, cap, null, o?.track)
  const align = o?.align ?? 'left'
  const left = align === 'right' || align === 'end' ? x - width : align === 'center' ? x - width / 2 : x
  let desc = false
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 44) desc = true
  ctx.save()
  // everything is cut flat at the cap and base lines (miter spikes of N, M, V, W, Z…)
  ctx.beginPath()
  ctx.rect(left - cap, top, width + cap * 2, cap + (desc ? k * 0.25 : 0))
  ctx.clip()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = lw
  ctx.lineCap = 'butt'
  ctx.lineJoin = 'miter'
  ctx.miterLimit = 4
  dCtx = ctx
  dX = left
  dTop = top + lw / 2
  dK = k
  dCap = cap
  dStr = s
  dRd = dotR(k, lw)
  dBase = top + cap
  dDots = 0
  ctx.beginPath()
  walk(s, k, lw, figures, cap, visitDraw, o?.track)
  ctx.stroke()
  if (dDots) {
    ctx.beginPath()
    for (let i = 0; i < dDots; i += 2) {
      ctx.moveTo(DOTS[i] + dRd, DOTS[i + 1])
      ctx.arc(DOTS[i], DOTS[i + 1], dRd, 0, TAU)
    }
    ctx.fill()
  }
  ctx.restore()
  dCtx = null
  return width
}
