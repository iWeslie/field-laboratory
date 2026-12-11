// generative cover art for a song: square svg in the op–1 / te graphic language.
// deterministic from spec.seed + spec.variant; works as a small tile and as a large detail image.
import { useMemo, type ReactElement } from 'react'
import type { CoverSpec } from '../../core/types'
import './cover.css'

// ---------------------------------------------------------------- prng + color helpers
/** mulberry32 */
function prng(seed: number): () => number {
  let a = (Math.floor(Math.abs(seed)) ^ 0x5f3759df) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Rand {
  (): number
  range(a: number, b: number): number
  int(a: number, b: number): number
  pick<T>(xs: readonly T[]): T
  chance(p: number): boolean
}

function rand(seed: number): Rand {
  const next = prng(seed)
  const r = (() => next()) as Rand
  r.range = (a, b) => a + (b - a) * next()
  r.int = (a, b) => Math.floor(a + (b - a + 1) * next())
  r.pick = (xs) => xs[Math.floor(next() * xs.length) % xs.length]
  r.chance = (p) => next() < p
  return r
}

// the field's encoders: blue · ochre · gray · orange (mirrors tokens.css --op-*)
const OP = { blue: '#3a7bff', green: '#d19a4a', white: '#a8a5a0', orange: '#ff5b1f' }
const LIGHT_BG = '#d0d1d2'
const DARK_BG = '#0f0e12'
const OP_SET = [OP.blue, OP.green, OP.white, OP.orange]

const NAMED: Record<string, string> = {
  ...OP,
  ochre: OP.green,
  gray: OP.white,
  grey: OP.white,
  // physical knob caps (tokens.css --cap-*)
  'cap-blue': '#1a1f35',
  'cap-ochre': '#9a714b',
  'cap-gray': '#7a7778',
  'cap-orange': '#d4481f',
  black: DARK_BG,
  ink: DARK_BG,
  paper: '#f0efea',
  silver: LIGHT_BG,
  red: '#b81d13',
  yellow: '#fab413',
  'te-blue': '#0071bb',
  'te-green': '#006837',
  'te-orange': '#f05a24',
  'te-black': DARK_BG,
  'te-white': '#f5f5f5',
  'op-blue': OP.blue,
  'op-green': OP.green,
  'op-white': OP.white,
  'op-orange': OP.orange,
}

/** songs stored before the field palette carry the original op–1 green: read it as ochre.
 *  (#f2f2f2 stays: it is also a valid neutral white ground and the dark-cover ink.) */
const LEGACY: Record<string, string> = { '#27c76f': OP.green }

/** accept hex, rgb(), op–1 names, css var names of our tokens, or palette indices */
function resolveColor(c: string): string | null {
  const s = String(c).trim().toLowerCase()
  if (!s) return null
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(s)) return LEGACY[s] ?? s
  if (/^(rgb|hsl)a?\(/.test(s)) return s
  const v = /^var\(\s*--([a-z0-9-]+)/.exec(s)
  if (v) return NAMED[v[1]] ?? null
  if (/^\d+$/.test(s)) return OP_SET[Number(s) % OP_SET.length]
  return NAMED[s] ?? null
}

function rgbOf(c: string): [number, number, number] | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(c)
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, (x) => x + x) : hex[1]
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
  }
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(c)
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

function lum(c: string): number {
  const rgb = rgbOf(c)
  if (!rgb) return 0.5
  return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255
}

/** chroma 0..1 — neutrals (greys, black, paper) are candidates for the background */
function chroma(c: string): number {
  const rgb = rgbOf(c)
  if (!rgb) return 1
  return (Math.max(...rgb) - Math.min(...rgb)) / 255
}

interface Palette {
  bg: string
  ink: string
  /** hairline color */
  soft: string
  dark: boolean
  accents: string[]
}

function palette(spec: CoverSpec, r: Rand): Palette {
  const resolved = (spec.colors ?? []).map(resolveColor).filter((c): c is string => !!c)
  // a leading neutral color is the ground; otherwise te's silver or black
  let bg: string
  if (resolved.length > 1 && chroma(resolved[0]) < 0.12) bg = resolved.shift()!
  else bg = r.chance(0.58) ? LIGHT_BG : DARK_BG
  const dark = lum(bg) < 0.45
  const ink = dark ? '#f2f2f2' : DARK_BG
  // drop accents that vanish on the ground (white on silver, black on black)
  let accents = resolved.filter((c) => c !== bg && Math.abs(lum(c) - lum(bg)) > 0.14)
  accents = [...new Set(accents)]
  for (const c of [OP.orange, OP.blue, OP.green, OP.white]) {
    if (accents.length >= 3) break
    if (!accents.includes(c) && Math.abs(lum(c) - lum(bg)) > 0.14) accents.push(c)
  }
  return { bg, ink, soft: dark ? 'rgba(242,242,242,0.26)' : 'rgba(15,14,18,0.24)', dark, accents }
}

const f = (n: number) => Math.round(n * 100) / 100

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
}

function arc(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const [x0, y0] = polar(cx, cy, r, a0)
  const [x1, y1] = polar(cx, cy, r, a1)
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0
  return `M${f(x0)} ${f(y0)}A${f(r)} ${f(r)} 0 ${large} 1 ${f(x1)} ${f(y1)}`
}

type Art = ReactElement[]

// ---------------------------------------------------------------- 0 · concentric encoder rings
function encoderRings(r: Rand, p: Palette): Art {
  const out: Art = []
  const R = r.range(27, 34)
  const cx = r.pick([50, 46, 54])
  const cy = r.pick([46, 44, 48])
  const v = r.range(0.25, 0.92)
  const cap = r.pick(p.accents)
  const arcC = r.pick(p.accents.filter((c) => c !== cap).concat(cap))
  // ticks over the 270° sweep
  const n = r.pick([24, 32, 40])
  let d = ''
  let dm = ''
  for (let i = 0; i <= n; i++) {
    const deg = -135 + (270 * i) / n
    const major = i % (n / 4) === 0
    const [x1, y1] = polar(cx, cy, R + (major ? 3 : 4.5), deg)
    const [x2, y2] = polar(cx, cy, R + 7, deg)
    if (major) dm += `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`
    else d += `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`
  }
  out.push(<path key="t" d={d} stroke={p.soft} strokeWidth={0.5} />)
  out.push(<path key="tm" d={dm} stroke={p.ink} strokeWidth={0.6} />)
  // concentric rings
  const rings = r.int(3, 6)
  for (let i = 0; i < rings; i++) {
    const rr = R - i * ((R * 0.6) / rings)
    out.push(
      <circle
        key={'r' + i}
        cx={cx}
        cy={cy}
        r={f(rr)}
        fill="none"
        stroke={i === 0 ? p.ink : p.soft}
        strokeWidth={i === 0 ? 0.6 : 0.4}
      />,
    )
  }
  // value arc on the outer ring
  out.push(<path key="a" d={arc(cx, cy, R, -135, -135 + 270 * v)} fill="none" stroke={arcC} strokeWidth={2.2} />)
  // cap + pointer
  const cr = R * 0.34
  out.push(<circle key="c" cx={cx} cy={cy} r={f(cr)} fill={cap} />)
  const [px, py] = polar(cx, cy, R * 0.78, -135 + 270 * v)
  out.push(
    <line key="p" x1={cx} y1={cy} x2={f(px)} y2={f(py)} stroke={p.ink} strokeWidth={1.1} strokeLinecap="round" />,
  )
  // the four encoders, tiny, bottom right
  if (r.chance(0.7)) {
    OP_SET.forEach((c, i) => {
      const x = 70 + i * 6
      const on = Math.abs(lum(c) - lum(p.bg)) > 0.14
      out.push(
        <circle
          key={'e' + i}
          cx={x}
          cy={90}
          r={2}
          fill={on ? c : 'none'}
          stroke={on ? 'none' : p.ink}
          strokeWidth={0.4}
        />,
      )
    })
  }
  return out
}

// ---------------------------------------------------------------- 1 · tape reels + tape line
function tapeReels(r: Rand, p: Palette): Art {
  const out: Art = []
  const R = r.range(16, 19)
  const y = r.range(38, 44)
  const lx = 50 - R - r.range(3, 6)
  const rx = 50 + R + r.range(3, 6)
  // how much tape sits on each reel (one fills as the other empties)
  const t = r.range(0.15, 0.85)
  const packL = R * (0.42 + 0.55 * (1 - t))
  const packR = R * (0.42 + 0.55 * t)
  const hub = r.pick(p.accents)
  const tapeC = r.pick(p.accents.filter((c) => c !== hub).concat(hub))
  const rot = r.range(0, 120)
  const reel = (cx: number, pack: number, k: string, spin: number) => {
    out.push(<circle key={k + 'p'} cx={f(cx)} cy={f(y)} r={f(pack)} fill={p.soft} />)
    out.push(<circle key={k + 'o'} cx={f(cx)} cy={f(y)} r={f(R)} fill="none" stroke={p.ink} strokeWidth={0.5} />)
    for (let i = 0; i < 3; i++) {
      const [hx, hy] = polar(cx, y, R * 0.36, spin + i * 120)
      out.push(
        <circle key={k + 'h' + i} cx={f(hx)} cy={f(hy)} r={f(R * 0.12)} fill={p.bg} stroke={p.ink} strokeWidth={0.4} />,
      )
    }
    out.push(<circle key={k + 'c'} cx={f(cx)} cy={f(y)} r={f(R * 0.13)} fill={hub} />)
  }
  reel(lx, packL, 'l', rot)
  reel(rx, packR, 'r', rot + 40)
  // tape path: off each pack, down around two guides, across the head
  const gy = y + R + r.range(12, 18)
  const g1 = lx - R * 0.55
  const g2 = rx + R * 0.55
  const d = `M${f(lx - packL)} ${f(y)}L${f(g1)} ${f(gy)}L${f(g2)} ${f(gy)}L${f(rx + packR)} ${f(y)}`
  out.push(<path key="tape" d={d} fill="none" stroke={tapeC} strokeWidth={1.1} strokeLinejoin="round" />)
  out.push(<circle key="g1" cx={f(g1)} cy={f(gy)} r={1.6} fill={p.bg} stroke={p.ink} strokeWidth={0.5} />)
  out.push(<circle key="g2" cx={f(g2)} cy={f(gy)} r={1.6} fill={p.bg} stroke={p.ink} strokeWidth={0.5} />)
  // play head + position ticks under the tape
  out.push(<rect key="head" x={f(50 - 3)} y={f(gy + 1.6)} width={6} height={3} fill={p.ink} />)
  let ticks = ''
  for (let x = 12; x <= 88; x += 4) ticks += `M${x} ${f(gy + 7)}v${x % 16 === 12 ? 2.4 : 1.2}`
  out.push(<path key="ticks" d={ticks} stroke={p.soft} strokeWidth={0.4} />)
  return out
}

// ---------------------------------------------------------------- 2 · dot grid, euclidean rhythms lit
function euclid(k: number, n: number, rot: number): boolean[] {
  const out: boolean[] = []
  for (let i = 0; i < n; i++) out.push(((i + rot) * k) % n < k)
  return out
}

function dotGrid(r: Rand, p: Palette): Art {
  const out: Art = []
  const n = r.pick([8, 12, 16])
  const m = 12
  const gap = (100 - m * 2) / (n - 1)
  const dot = n === 16 ? 0.45 : 0.6
  const lit = n === 16 ? 1.6 : n === 12 ? 2.1 : 2.8
  let base = ''
  const rows = new Set<number>()
  const want = r.int(3, Math.min(6, n - 2))
  while (rows.size < want) rows.add(r.int(0, n - 1))
  const elems: Art = []
  for (let row = 0; row < n; row++) {
    const y = m + row * gap
    const pattern = rows.has(row) ? euclid(r.int(2, Math.max(3, Math.floor(n * 0.6))), n, r.int(0, n - 1)) : null
    const c = pattern ? r.pick(p.accents) : ''
    for (let col = 0; col < n; col++) {
      const x = m + col * gap
      if (pattern?.[col]) elems.push(<circle key={`${row}-${col}`} cx={f(x)} cy={f(y)} r={lit} fill={c} />)
      else base += `M${f(x - dot)} ${f(y)}a${dot} ${dot} 0 1 0 ${dot * 2} 0a${dot} ${dot} 0 1 0 ${-dot * 2} 0`
    }
  }
  out.push(<path key="base" d={base} fill={p.soft} />)
  out.push(...elems)
  // a single playhead column, like a step sequencer frozen mid-bar
  if (r.chance(0.65)) {
    const col = r.int(0, n - 1)
    const x = m + col * gap
    out.push(
      <line
        key="ph"
        x1={f(x)}
        y1={m - gap / 2}
        x2={f(x)}
        y2={f(m + (n - 1) * gap + gap / 2)}
        stroke={p.ink}
        strokeWidth={0.4}
      />,
    )
  }
  return out
}

// ---------------------------------------------------------------- 3 · bold geometric circles
function geometric(r: Rand, p: Palette): Art {
  const out: Art = []
  const n = r.pick([2, 2, 3])
  const m = 10
  const s = (100 - m * 2) / n
  const cells: { x: number; y: number }[] = []
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) cells.push({ x: m + i * s, y: m + j * s })
  const accentCells = new Set<number>([r.int(0, cells.length - 1)])
  if (r.chance(0.6)) accentCells.add(r.int(0, cells.length - 1))
  const shapes = ['disc', 'half', 'half', 'quarter', 'quarter', 'ring', 'square', 'empty'] as const
  cells.forEach((c, i) => {
    let shape = r.pick(shapes)
    if (accentCells.has(i) && (shape === 'empty' || shape === 'ring')) shape = 'disc'
    const fill = accentCells.has(i) ? r.pick(p.accents) : p.ink
    const rot = r.int(0, 3) * 90
    const cx = c.x + s / 2
    const cy = c.y + s / 2
    const k = 'g' + i
    const tf = `rotate(${rot} ${f(cx)} ${f(cy)})`
    const inset = s * 0.06
    const rr = s / 2 - inset
    if (shape === 'disc') out.push(<circle key={k} cx={f(cx)} cy={f(cy)} r={f(rr)} fill={fill} />)
    else if (shape === 'ring')
      out.push(<circle key={k} cx={f(cx)} cy={f(cy)} r={f(rr - 0.4)} fill="none" stroke={p.ink} strokeWidth={0.8} />)
    else if (shape === 'square')
      out.push(
        <rect
          key={k}
          x={f(c.x + inset)}
          y={f(c.y + inset)}
          width={f(s - inset * 2)}
          height={f(s - inset * 2)}
          fill={fill}
        />,
      )
    else if (shape === 'half') {
      // flat side on the cell's bottom edge
      const by = c.y + s - inset
      out.push(
        <path
          key={k}
          d={`M${f(cx - rr)} ${f(by)}A${f(rr)} ${f(rr)} 0 0 1 ${f(cx + rr)} ${f(by)}Z`}
          fill={fill}
          transform={tf}
        />,
      )
    } else if (shape === 'quarter') {
      const x0 = c.x + inset
      const y0 = c.y + s - inset
      const q = s - inset * 2
      out.push(
        <path
          key={k}
          d={`M${f(x0)} ${f(y0)}V${f(y0 - q)}A${f(q)} ${f(q)} 0 0 1 ${f(x0 + q)} ${f(y0)}Z`}
          fill={fill}
          transform={tf}
        />,
      )
    }
  })
  // hairline cell grid
  let grid = ''
  for (let i = 0; i <= n; i++) grid += `M${f(m + i * s)} ${m}V${100 - m}M${m} ${f(m + i * s)}H${100 - m}`
  out.unshift(<path key="grid" d={grid} stroke={p.soft} strokeWidth={0.3} fill="none" />)
  return out
}

// ---------------------------------------------------------------- 4 · stacked waveforms
function waveforms(r: Rand, p: Palette): Art {
  const out: Art = []
  const lines = r.int(13, 20)
  const top = 20
  const bottom = 84
  const gap = (bottom - top) / (lines - 1)
  const kind = r.pick(['sine', 'saw', 'square', 'fm'] as const)
  const freq = r.range(2, 4.5)
  const center = r.range(35, 65)
  const width = r.range(10, 20)
  const accentRows = new Set<number>([r.int(Math.floor(lines * 0.3), lines - 2)])
  if (r.chance(0.5)) accentRows.add(r.int(1, lines - 1))
  const wave = (ph: number) => {
    const s = Math.sin(ph)
    if (kind === 'saw') return ((((ph / (2 * Math.PI)) % 1) + 1) % 1) * 2 - 1
    if (kind === 'square') return Math.tanh(s * 4)
    if (kind === 'fm') return Math.sin(ph + 2.2 * Math.sin(ph * 0.5))
    return s
  }
  for (let i = 0; i < lines; i++) {
    const y0 = top + i * gap
    const amp = gap * (0.5 + 2.1 * Math.sin((Math.PI * (i + 1)) / (lines + 1)))
    const phase = r.range(0, Math.PI * 2)
    let d = ''
    for (let x = 10; x <= 90; x += 0.8) {
      const env = Math.exp(-((x - center) ** 2) / (2 * width * width))
      const y = y0 - amp * env * (0.5 + 0.5 * wave((x / 80) * freq * Math.PI * 2 + phase))
      d += (d ? 'L' : 'M') + f(x) + ' ' + f(y)
    }
    const accent = accentRows.has(i)
    // fill with the ground below each line so nearer lines occlude farther ones
    out.push(<path key={'f' + i} d={`${d}L90 ${f(y0 + gap)}L10 ${f(y0 + gap)}Z`} fill={p.bg} />)
    out.push(
      <path
        key={'l' + i}
        d={d}
        fill="none"
        stroke={accent ? r.pick(p.accents) : p.ink}
        strokeWidth={accent ? 0.9 : 0.4}
        strokeLinejoin="round"
      />,
    )
  }
  return out
}

// ---------------------------------------------------------------- 5 · keyboard stripes
function keyboard(r: Rand, p: Palette, titled: boolean): Art {
  const out: Art = []
  // op–1 keys run f..e; black keys sit on the boundaries in 3-2 groups
  const keys = r.pick([7, 10, 14])
  const m = 8
  const w = (100 - m * 2) / keys
  const top = r.range(44, 56)
  const bottom = titled ? 86 : 100 + w
  const blackY = top - w * 0.9
  const pressed = new Set<number>()
  const chord = r.int(2, 4)
  const root = r.int(0, Math.max(0, keys - 6))
  for (let i = 0; i < chord; i++) pressed.add(Math.min(keys - 1, root + i * 2))
  const accent = r.pick(p.accents)
  for (let i = 0; i < keys; i++) {
    const x = m + i * w + w * 0.08
    const kw = w * 0.84
    const on = pressed.has(i)
    out.push(
      <rect
        key={'w' + i}
        x={f(x)}
        y={f(top)}
        width={f(kw)}
        height={f(bottom - top)}
        rx={f(kw / 2)}
        fill={on ? accent : 'none'}
        stroke={on ? 'none' : p.ink}
        strokeWidth={0.5}
      />,
    )
  }
  // black keys: after f g a (3) then c d (2): boundaries 1,2,3 | 5,6 within each 7
  const blackAfter = [1, 2, 3, 5, 6]
  const hit = r.int(0, keys - 1)
  for (let i = 1; i < keys; i++) {
    if (!blackAfter.includes(i % 7)) continue
    const x = m + i * w
    out.push(
      <circle key={'b' + i} cx={f(x)} cy={f(blackY)} r={f(w * 0.3)} fill={i === hit ? r.pick(p.accents) : p.ink} />,
    )
  }
  // a few horizontal stripes above, like a screen of envelope lines
  const stripes = r.int(2, 5)
  for (let i = 0; i < stripes; i++) {
    const y = 14 + i * r.range(3, 5)
    const x2 = m + r.range(25, 84)
    out.push(
      <line
        key={'s' + i}
        x1={m}
        y1={f(y)}
        x2={f(x2)}
        y2={f(y)}
        stroke={i === 0 ? p.ink : p.soft}
        strokeWidth={i === 0 ? 1.4 : 0.5}
      />,
    )
  }
  return out
}

// ---------------------------------------------------------------- component
const VARIANTS = 6

function compose(spec: CoverSpec, titled: boolean): { p: Palette; art: Art } {
  const seed = Number.isFinite(spec.seed) ? spec.seed : 0
  const variant = ((Math.floor(spec.variant) % VARIANTS) + VARIANTS) % VARIANTS || 0
  const r = rand(seed * 7 + variant * 1013)
  const p = palette(spec, r)
  const art =
    variant === 0
      ? encoderRings(r, p)
      : variant === 1
        ? tapeReels(r, p)
        : variant === 2
          ? dotGrid(r, p)
          : variant === 3
            ? geometric(r, p)
            : variant === 4
              ? waveforms(r, p)
              : keyboard(r, p, titled)
  return { p, art }
}

/** generative square cover art; pass `title` for the tiny caption bottom-left */
export function Cover({
  spec,
  title,
  className,
}: {
  spec: CoverSpec
  title?: string
  className?: string
}): ReactElement {
  const colorsKey = (spec.colors ?? []).join('|')
  const titled = !!title
  // keyed on the spec's content, not its identity (songs are re-created on every store update)
  const { p, art } = useMemo(() => compose(spec, titled), [spec.variant, spec.seed, colorsKey, titled])
  const code = 'no.' + String(Math.abs(Math.floor(spec.seed || 0)) % 10000).padStart(4, '0')
  return (
    <svg
      className={'cover' + (className ? ' ' + className : '')}
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label={title ? `cover art · ${title}` : 'cover art'}
    >
      <rect width="100" height="100" fill={p.bg} />
      {art}
      {title && (
        <g className="cover-label" fill={p.ink}>
          <text x="6" y="95">
            {title.length > 34 ? title.slice(0, 33) + '…' : title}
          </text>
          <text x="94" y="95" textAnchor="end" opacity={0.6}>
            {code}
          </text>
        </g>
      )}
    </svg>
  )
}
