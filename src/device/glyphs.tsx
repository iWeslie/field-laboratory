// key pictograms for the virtual op–1 field: our own line icons drawn to te's printed key legends
// (measured on the user-guide drawing, see docs/device-geometry.md). each is drawn around (0, 0) inside the
// r 15.57 cap, in svg units; strokes are hairlines (width from op1field.css, non-scaling).
// numerals and the short key words use a tiny stroke alphabet in te's geometric style instead of a font,
// so they read like the printed legends at every size.
// styling: .op1-g (stroke), .op1-gf (fill), .op1-gt (text), .op1-g-mic / .op1-g-rec (the orange-red legends).
import type { ReactElement } from 'react'

// ---------------------------------------------------------------- stroke alphabet

/** one glyph in a 10-unit-tall box (y 0 = cap line, y 10 = baseline), w = ink width */
interface StrokeGlyph {
  w: number
  d: string
  /** optical centre when the glyph stands alone (default w / 2) */
  c?: number
}

const R = 'A2.2 2.2 0 0 1'
const STROKE_FONT: Record<string, StrokeGlyph> = {
  '1': { w: 0, d: 'M0 0V10' },
  '2': { w: 8.24, d: `M0 3V1.8A1.8 1.8 0 0 1 1.8 0H6A2.24 2.2 0 0 1 8.24 2.2Q8.24 3.7 6.9 4.6L0 9.35V10H8.24` },
  '3': {
    w: 8.05,
    d: `M0 2.55V2.2${R} 2.2 0H5.85${R} 8.05 2.2V2.83${R} 5.85 5.03H2.4M5.85 5.03${R} 8.05 7.23V7.8${R} 5.85 10H2.2${R} 0 7.8V7.45`,
  },
  '4': { w: 9, d: 'M7 10V0L0 6.75H9', c: 5.1 },
  '5': { w: 8.05, d: `M7.8 0H0.3V4.6H5.85${R} 8.05 6.8V7.8${R} 5.85 10H0` },
  '6': {
    w: 8.05,
    d: 'M7.95 1.7A2.2 2.2 0 0 0 5.85 0H2.2A2.2 2.2 0 0 0 0 2.2V7.8A2.2 2.2 0 0 0 2.2 10H5.85A2.2 2.2 0 0 0 8.05 7.8V6.8A2.2 2.2 0 0 0 5.85 4.6H0',
  },
  '7': { w: 8.4, d: 'M0 0H8.4L1.6 10' },
  '8': {
    w: 8.05,
    d: `M2.45 0H5.6A2 2 0 0 1 7.6 2V2.6A2 2 0 0 1 5.6 4.6H2.45A2 2 0 0 1 0.45 2.6V2A2 2 0 0 1 2.45 0ZM2.2 4.6H5.85${R} 8.05 6.8V7.8${R} 5.85 10H2.2${R} 0 7.8V6.8${R} 2.2 4.6Z`,
  },
  I: { w: 0, d: 'M0 0V10' },
  N: { w: 6.6, d: 'M0 10V0L6.6 10V0' },
  O: { w: 6.4, d: 'M3.2 0A3.2 3.2 0 0 1 6.4 3.2V6.8A3.2 3.2 0 0 1 0 6.8V3.2A3.2 3.2 0 0 1 3.2 0Z' },
  U: { w: 6.4, d: 'M0 0V6.8A3.2 3.2 0 0 0 6.4 6.8V0' },
  T: { w: 7, d: 'M0 0H7M3.5 0V10' },
  M: { w: 8, d: 'M0 10V0L4 6.6L8 0V10' },
  C: { w: 6.4, d: 'M6.4 2.3A3.2 3.2 0 0 0 0 3.2V6.8A3.2 3.2 0 0 0 6.4 7.7' },
  Я: { w: 7, d: 'M7 10V0H2.6A2.6 2.6 0 0 0 2.6 5.2H7M3.6 5.2L0 10' },
}

/** a word in the stroke alphabet, centred on x = 0, cap line at `top`, `h` units tall, `track` units between glyphs */
function Word({ text, h, top, track = 0.35 }: { text: string; h: number; top: number; track?: number }): ReactElement {
  const s = h / 10
  const glyphs = [...text].map((ch) => STROKE_FONT[ch]).filter(Boolean)
  // a lone glyph centres on its optical centre; a word on its ink box. bars ("1"/"I") get side bearings in words.
  const bearing = (g: StrokeGlyph): number => (g.w === 0 && glyphs.length > 1 ? h * 0.12 : 0)
  const widths = glyphs.map((g) => g.w * s + bearing(g) * 2)
  const total = widths.reduce((a, b) => a + b, 0) + track * h * (glyphs.length - 1)
  let x = glyphs.length === 1 ? -(glyphs[0].c ?? glyphs[0].w / 2) * s : -total / 2
  return (
    <g>
      {glyphs.map((g, i) => {
        const gx = x + bearing(g)
        x += widths[i] + track * h
        return <path key={i} className="op1-g" d={g.d} transform={`translate(${r2(gx)} ${r2(top)}) scale(${r2(s)})`} />
      })}
    </g>
  )
}

const r2 = (v: number): number => Math.round(v * 1000) / 1000

/** keys 1–8: a numeral over the tape-trick legend */
function SoundKey({ n, children }: { n: string; children?: ReactElement | ReactElement[] }): ReactElement {
  return (
    <g>
      <Word text={n} h={7.7} top={-8.5} />
      {children}
    </g>
  )
}

/** the key-1–8 legend words: 5.5 tall, tracked out */
function Legend({ text }: { text: string }): ReactElement {
  return <Word text={text} h={5.5} top={3.1} track={0.36} />
}

// ---------------------------------------------------------------- pictograms

/** draw the pictogram for a glyph key (see layout.ts BUTTONS) */
export function Glyph({ name }: { name: string }): ReactElement | null {
  switch (name) {
    case 'blank':
      return null

    case 'help':
      // speech bubble: a flat stadium with a short drip-like tail
      return (
        <path
          className="op1-g"
          d="M0 6.85V4.6Q0 3.35 -1.2 3.35H-2.75A4 4 0 0 1 -2.75 -4.65H2.75A4 4 0 0 1 2.75 3.35H1.2Q0 3.35 0 4.6"
        />
      )

    case 'metronome':
      return (
        <g>
          <path className="op1-g" d="M-0.95 -5.4H0.85L4.4 5.2H-4.35Z" />
          <path className="op1-g" d="M0 3.3L4.78 -3.54" />
          <circle className="op1-gf" cx={4.78} cy={-3.54} r={1.14} />
        </g>
      )

    case 'mic':
      // input: a pin (the built-in mic), printed orange-red on the unit
      return (
        <g className="op1-g-mic">
          <path className="op1-g" d="M-4.75 4.7L2.25 -2.3" />
          <circle className="op1-gf" cx={2.25} cy={-2.3} r={2.2} />
        </g>
      )

    case 'com':
      // output: ⊙ over "COM"
      return (
        <g>
          <circle className="op1-g" cx={0} cy={-5.4} r={3.8} />
          <circle className="op1-gf" cx={0} cy={-5.4} r={1.14} />
          <Word text="COM" h={5.6} top={1.9} track={0.42} />
        </g>
      )

    case 'synth':
      // a meander: six half turns between two short stems
      return (
        <path
          className="op1-g"
          d="M-8.25 1.23V1.83A1.375 1.375 0 0 0 -5.5 1.83V-1.96A1.375 1.375 0 0 1 -2.75 -1.96V1.83A1.375 1.375 0 0 0 0 1.83V-1.96A1.375 1.375 0 0 1 2.75 -1.96V1.83A1.375 1.375 0 0 0 5.5 1.83V-1.96A1.375 1.375 0 0 1 8.25 -1.96V-1.27"
        />
      )

    case 'drum':
      // a drum seen from above with its stick standing in the middle
      return (
        <g>
          <circle className="op1-g" cx={0} cy={-0.1} r={4.56} />
          <path className="op1-g" d="M0 -0.1V6.5" />
          <rect className="op1-gf" x={-1.14} y={-1.27} width={2.28} height={2.28} rx={0.3} />
        </g>
      )

    case 'tape':
      // two reels and the tape along their bottoms
      return (
        <g>
          <circle className="op1-g" cx={-4.2} cy={-0.05} r={3.04} />
          <circle className="op1-g" cx={4.2} cy={-0.05} r={3.04} />
          <path className="op1-g" d="M-4.2 2.99H4.2" />
        </g>
      )

    case 'mixer':
      // four level bars on one baseline
      return <path className="op1-g" d="M-3.5 3V-2.25M-1.15 3V-5M1.2 3V-0.75M3.5 3V-2.25" />

    case 't1':
      return <Word text="1" h={15.3} top={-7.7} />
    case 't2':
      return <Word text="2" h={15.3} top={-7.7} />
    case 't3':
      return <Word text="3" h={15.3} top={-7.7} />
    case 't4':
      return <Word text="4" h={15.3} top={-7.7} />

    case 'k1':
      return (
        <SoundKey n="1">
          <Legend text="IN" />
        </SoundKey>
      )
    case 'k2':
      return (
        <SoundKey n="2">
          <Legend text="OUT" />
        </SoundKey>
      )
    case 'k3':
      // loop: a closed track with an arrowhead riding its top edge
      return (
        <SoundKey n="3">
          <path className="op1-g" d="M-3 3.3H3A2.35 2.35 0 0 1 3 8H-3A2.35 2.35 0 0 1 -3 3.3Z" />
          <path className="op1-gf op1-g" d="M-1.25 3.3L1.25 1.85V4.75Z" />
        </SoundKey>
      )
    case 'k4':
      // tape stop: the reels with the tape slowing off the right one
      return (
        <SoundKey n="4">
          <circle className="op1-g" cx={-3.75} cy={6} r={2.44} />
          <circle className="op1-g" cx={3} cy={6} r={2.44} />
          <path className="op1-g" d="M-3.75 8.44H3M5.7 3A4.15 4.15 0 0 1 7.2 6.1" />
        </SoundKey>
      )
    case 'k5':
      return (
        <SoundKey n="5">
          <Legend text="Я" />
        </SoundKey>
      )
    case 'k6':
      // chop: four dots
      return (
        <SoundKey n="6">
          <g>
            {[-4.35, -1.45, 1.45, 4.35].map((x) => (
              <circle key={x} className="op1-gf" cx={x} cy={6} r={0.78} />
            ))}
          </g>
        </SoundKey>
      )
    case 'k7':
      return (
        <SoundKey n="7">
          <Legend text="MI" />
        </SoundKey>
      )
    case 'k8':
      return (
        <SoundKey n="8">
          <Legend text="M2" />
        </SoundKey>
      )

    case 'sequencer':
      // four dots, one lifted
      return (
        <g>
          {[
            [-5.7, 1.2],
            [-1.85, -2.65],
            [1.85, 1.2],
            [5.65, 1.2],
          ].map(([x, y]) => (
            <circle key={x} className="op1-gf" cx={x} cy={y} r={1.14} />
          ))}
        </g>
      )

    case 'lift':
      // arrow up off a line
      return <path className="op1-g" d="M-4.65 4.86H4.7M0 3V-5.7M-4.6 -1.12L0 -5.7L4.6 -1.12" />
    case 'drop':
      // arrow down onto a line
      return <path className="op1-g" d="M-4.65 4.86H4.7M0 -6V3M-4.7 -1.7L0 3L4.7 -1.7" />
    case 'split':
      // scissors, handles left
      return (
        <g>
          <circle className="op1-g" cx={-4} cy={-2.85} r={1.78} />
          <circle className="op1-g" cx={-4} cy={3} r={1.78} />
          <path className="op1-g" d="M-2.4 -2.08L7.3 2.6M-2.4 2.21L7.3 -2.6" />
        </g>
      )

    case 'record':
      return <circle className="op1-g-rec" cx={0} cy={0} r={4.1} />
    case 'play':
      return <path className="op1-gf op1-g op1-g-play" d="M-2.65 -3.85L4.85 0L-2.65 3.85Z" />
    case 'stop':
      return <rect className="op1-gf op1-g-stop" x={-3.65} y={-3.65} width={7.3} height={7.3} rx={0.45} />

    case 'left':
      return <path className="op1-g" d="M5.3 0H-4.7M0 -4.7L-4.7 0L0 4.7" />
    case 'right':
      return <path className="op1-g" d="M-5.1 0H4.9M0.2 -4.7L4.9 0L0.2 4.7" />
    case 'shift':
      // the guide drawing prints "Shift", the unit itself "shift": css shows the one for the look
      return (
        <g>
          <text className="op1-gt op1-gt-word op1-gt-guide" x={0} y={0.3}>
            Shift
          </text>
          <text className="op1-gt op1-gt-word op1-gt-unit" x={0} y={0.3}>
            shift
          </text>
        </g>
      )

    default:
      return null
  }
}
