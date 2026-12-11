// header pictograms, drawn in te's header units: every glyph is 58 units tall (te's icons span y 11→69 of
// the 980×80 header drawing) and as wide as it needs. each glyph is a set of solid primitives plus optional
// cut-outs, rendered two ways like te's header:
//   filled  → solid ink (te's "fill" variant, e.g. the store page)
//   outline → a 0.5-unit contour of the same silhouette (te's "outline" variant, e.g. the guide page)
// all drawings are our own; nothing is traced from te.
import { useId, type ReactElement, type ReactNode } from 'react'

interface IconProps {
  filled?: boolean
}

/** te's outline variant: a hairline contour 0.5 units wide, sitting just outside the silhouette */
const OUTLINE = 0.5
const H = 58

/**
 * renders `solid` (unioned) minus `cut`, either filled or as a contour.
 * the contour is the stroke of every primitive, masked so only the part outside the final silhouette shows —
 * that gives one clean outline around the union (no seams where primitives overlap) and around every hole.
 */
function Glyph({
  w,
  h = H,
  filled,
  solid,
  cut,
  className,
}: {
  w: number
  h?: number
  filled?: boolean
  solid: ReactNode
  cut?: ReactNode
  className?: string
}): ReactElement {
  const id = useId().replace(/:/g, '')
  const box = { x: -2, y: -2, width: w + 4, height: h + 4 }
  const notCut = cut ? (
    <mask id={`${id}n`} maskUnits="userSpaceOnUse" {...box}>
      <rect {...box} fill="#fff" />
      <g fill="#000">{cut}</g>
    </mask>
  ) : null
  if (filled) {
    return (
      <svg viewBox={`0 0 ${w} ${h}`} className={className} aria-hidden overflow="visible">
        {notCut && <defs>{notCut}</defs>}
        <g fill="currentColor" mask={cut ? `url(#${id}n)` : undefined}>
          {solid}
        </g>
      </svg>
    )
  }
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={className} aria-hidden overflow="visible">
      <defs>
        {notCut}
        {/* hide everything inside the final silhouette (solid minus cut) */}
        <mask id={`${id}o`} maskUnits="userSpaceOnUse" {...box}>
          <rect {...box} fill="#fff" />
          <g fill="#000">{solid}</g>
          {cut && <g fill="#fff">{cut}</g>}
        </mask>
        {cut && <clipPath id={`${id}c`}>{solid}</clipPath>}
      </defs>
      <g mask={`url(#${id}o)`} fill="none" stroke="currentColor" strokeWidth={OUTLINE * 2}>
        <g mask={cut ? `url(#${id}n)` : undefined}>{solid}</g>
        {cut && <g clipPath={`url(#${id}c)`}>{cut}</g>}
      </g>
    </svg>
  )
}

// ---------------------------------------------------------------- path helpers
const f = (n: number): string => String(Math.round(n * 1000) / 1000)
/** circle as a closed path (so it can share an evenodd path with holes) */
const circ = (cx: number, cy: number, r: number): string =>
  `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`
const box = (x: number, y: number, w: number, h: number): string => `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`
const poly = (pts: [number, number][]): string => 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L') + 'Z'
const polar = (cx: number, cy: number, r: number, deg: number): [number, number] => {
  const a = (deg * Math.PI) / 180
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]
}

// ---------------------------------------------------------------- compose: an eighth note
const NOTE_FLAG =
  'M17.8 1C18.6 8.4 26.4 12.6 25.9 22.6C25.6 27.2 23.8 30.4 21.6 33C23.1 28.4 23.5 24.2 21.7 20.6C20.5 18.2 19.1 16.8 17.8 16Z'

export function ComposeIcon({ filled }: IconProps): ReactElement {
  return (
    <Glyph
      w={26}
      filled={filled}
      solid={
        <>
          <ellipse cx={9} cy={49.2} rx={9} ry={6.5} transform="rotate(-22 9 49.2)" />
          <rect x={15.2} y={1} width={2.6} height={47.4} />
          <path d={NOTE_FLAG} />
        </>
      }
    />
  )
}

// ---------------------------------------------------------------- library: two tape reels and the tape
/** one reel: disc, hub hole and three spoke windows. `spin` turns with the header's hover physics */
function reel(cy: number, phase: number): string {
  let d = circ(13, cy, 13) + circ(13, cy, 2.6)
  for (let i = 0; i < 3; i++) {
    const [x, y] = polar(13, cy, 7.4, phase + i * 120)
    d += circ(x, y, 3)
  }
  return d
}
const REEL_A = reel(13, -90)
const REEL_B = reel(45, -30)

export function LibraryIcon({ filled }: IconProps): ReactElement {
  return (
    <Glyph
      w={26}
      filled={filled}
      solid={
        <>
          <path d={REEL_A} fillRule="evenodd" className="spin" style={{ transformOrigin: '13px 13px' }} />
          <path d={REEL_B} fillRule="evenodd" className="spin spin-b" style={{ transformOrigin: '13px 45px' }} />
          <rect x={0} y={13} width={1.4} height={32} />
          <rect x={24.6} y={13} width={1.4} height={32} />
        </>
      }
    />
  )
}

// ---------------------------------------------------------------- perform: a microphone on a stand
const MIC_HEAD =
  'M10 0a9 9 0 0 1 9 9v9a9 9 0 0 1-18 0v-9a9 9 0 0 1 9-9Z' +
  [6.2, 9.6, 13, 16.4, 19.8].map((y) => box(5.2, y, 9.6, 1.6)).join('')

export function PerformIcon({ filled }: IconProps): ReactElement {
  return (
    <Glyph
      w={20}
      filled={filled}
      solid={
        <>
          <path d={MIC_HEAD} fillRule="evenodd" />
          <path d="M6.5 26.5h7l-1 6.5h-5Z" />
          <rect x={9.75} y={33} width={0.5} height={25} />
        </>
      }
    />
  )
}

// ---------------------------------------------------------------- effects: six effect glyphs in a 2×3 cluster
const C = 17 // cell size
const COLS = [0, 19.5]
const ROWS = [0, 20.5, 41]
const at = (d: string, col: number, row: number): ReactElement => (
  <path d={d} fillRule="evenodd" transform={`translate(${COLS[col]} ${ROWS[row]})`} />
)

/** delay: a note and its echoes */
const FX_DELAY = circ(4.6, 8.5, 4.6) + circ(11.6, 8.5, 2.7) + circ(15.5, 8.5, 1.5)
/** grid: 3×3 cells */
const FX_GRID = [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => box(c * 6.2, r * 6.2, 4.6, 4.6))).join('')
/** spring: two plates and the coil between them */
const FX_SPRING =
  box(0, 0, C, 1.6) +
  box(0, 15.4, C, 1.6) +
  [0.6, 4.1, 7.6, 11.1]
    .map((x) =>
      poly([
        [x, 15.4],
        [x + 2.1, 15.4],
        [x + 5.3, 1.6],
        [x + 3.2, 1.6],
      ]),
    )
    .join('')
/** punch: an eight-point burst */
const FX_PUNCH = poly(Array.from({ length: 16 }, (_, i) => polar(8.5, 8.5, i % 2 ? 4.1 : 8.5, -90 + i * 22.5)))
/** nitro: a bolt */
const FX_NITRO = poly([
  [11.2, 0],
  [2.4, 10.2],
  [8, 10.2],
  [5.4, 17],
  [14.6, 6.6],
  [9.2, 6.6],
  [13, 0],
])
/** terminal: a prompt cut out of a solid key */
const FX_TERM =
  'M1.6 0h13.8a1.6 1.6 0 0 1 1.6 1.6v13.8a1.6 1.6 0 0 1-1.6 1.6h-13.8a1.6 1.6 0 0 1-1.6-1.6v-13.8a1.6 1.6 0 0 1 1.6-1.6Z' +
  poly([
    [3.4, 4.4],
    [5, 3.2],
    [9.2, 7.2],
    [5, 11.2],
    [3.4, 10],
    [6.4, 7.2],
  ]) +
  box(9.4, 11.2, 4.6, 1.6)

export function EffectsIcon({ filled }: IconProps): ReactElement {
  return (
    <Glyph
      w={36.5}
      filled={filled}
      solid={
        <>
          {at(FX_DELAY, 0, 0)}
          {at(FX_GRID, 1, 0)}
          {at(FX_SPRING, 0, 1)}
          {at(FX_PUNCH, 1, 1)}
          {at(FX_NITRO, 0, 2)}
          {at(FX_TERM, 1, 2)}
        </>
      }
    />
  )
}

// ---------------------------------------------------------------- device: a usb plug on its cable
const PLUG_TIP = 'M5.6 0h4.8a1.1 1.1 0 0 1 1.1 1.1v9.4h-7v-9.4a1.1 1.1 0 0 1 1.1-1.1Z' + box(6.4, 2.6, 3.2, 1.5)
const PLUG_BODY = 'M1.6 10.5h12.8a1.6 1.6 0 0 1 1.6 1.6v21.4h-16v-21.4a1.6 1.6 0 0 1 1.6-1.6Z'

/** `lit`: the plug's status window shows a live connection (te's bag shows the cart count the same way) */
export function DeviceIcon({ filled, lit }: IconProps & { lit?: boolean }): ReactElement {
  return (
    <span className={'ico-plug' + (lit ? ' is-lit' : '')}>
      <Glyph
        w={16}
        filled={filled}
        solid={
          <>
            <path d={PLUG_TIP} fillRule="evenodd" />
            <path d={PLUG_BODY} />
            <path d="M4.6 33.5h6.8l-1 6h-4.8Z" />
            <rect x={7.75} y={39.5} width={0.5} height={18.5} />
          </>
        }
        cut={<circle cx={8} cy={18.5} r={2.6} />}
      />
      <svg viewBox="0 0 16 58" className="ico-plug-led" aria-hidden>
        <circle cx={8} cy={18.5} r={2.6} />
      </svg>
    </span>
  )
}

// ---------------------------------------------------------------- guide: a manual with its ribbon
export function GuideIcon({ filled }: IconProps): ReactElement {
  return (
    <Glyph
      w={30}
      filled={filled}
      solid={
        <>
          <rect x={0} y={0} width={30} height={50.5} />
          <path d="M18.5 50h6.5v8l-3.25-2.8L18.5 58Z" />
        </>
      }
      cut={
        <>
          <rect x={4.2} y={-1} width={1.3} height={52.5} />
          <rect x={10} y={8.5} width={15.5} height={2.2} />
          <rect x={10} y={13.7} width={11} height={2.2} />
        </>
      }
    />
  )
}

// ---------------------------------------------------------------- the field lab mark: two encoders on a rail
/** not a te logo: our own mark, 58 units square like the height of te's */
export function Mark({ filled = true }: IconProps = {}): ReactElement {
  return (
    <Glyph
      w={58}
      filled={filled}
      className="mark"
      solid={
        <>
          <path d={circ(15, 15, 15) + circ(15, 15, 4.6)} fillRule="evenodd" />
          <circle cx={43} cy={43} r={15} />
          <rect x={29 - 14} y={29 - 4.6} width={28} height={9.2} transform="rotate(45 29 29)" />
        </>
      }
      cut={<rect x={43 - 1.8} y={43 - 12} width={3.6} height={12} rx={0} transform="rotate(45 43 43)" />}
    />
  )
}

/** te's mobile menu glyph: three dots in a column */
export function MenuDots(): ReactElement {
  return (
    <svg viewBox="0 0 30 150" aria-hidden>
      <circle cx={15} cy={20} r={15} fill="currentColor" />
      <circle cx={15} cy={75} r={15} fill="currentColor" />
      <circle cx={15} cy={130} r={15} fill="currentColor" />
    </svg>
  )
}

/** thin close cross for the mobile menu */
export function CloseCross(): ReactElement {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M4 4L20 20M20 4L4 20" fill="none" stroke="currentColor" strokeWidth={1.5} />
    </svg>
  )
}

/** te's discreet right chevron (mobile footer rows) */
export function Chevron(): ReactElement {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" />
    </svg>
  )
}
