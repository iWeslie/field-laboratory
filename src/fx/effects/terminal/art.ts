// the terminal page's frame (field guide p. 28): the blue-black monitor panel, the corner readouts set flush left
// at 14.4 / flush right at 302.4 in the page's own lettering sizes, and the twelve-bar mix ladder. all positions
// measured off the guide at 10 px per unit.
import { FX_PAL, fxDigits, fxLabel, mix } from '../../ui'

export const INK = {
  /** the monitor panel the page sits in */
  panel: '#000005',
  /** wireframe + readout figures */
  line: '#a2a4a6',
  /** the listing on the tube (model ≥ 4.4); greener as the model drops (device footage) */
  text: '#4c7497',
  textTeal: '#4c8b7e',
  textGreen: '#54a265',
  badge: '#6f797e',
  led: '#8a2225',
  khz: '#3c6087',
  model: '#545e69',
  mix: '#dc3c2a',
  rung: '#999c9a',
} as const

/** lettering on this page: label caps 7.2, figures 23.1 tall and set 4 % wider than the shared face */
const LABEL_CAP = 7.2
const FIG_CAP = 23.1
const FIG_SX = 1.04
/** label ink tops (top row, bottom row) and the figures' ink top 13.9 below a label's */
export const ROW_TOP = 14.3
export const ROW_BOTTOM = 100.0
const FIG_DY = 13.9
export const LEFT = 14.4
export const RIGHT = 302.4

/** a corner readout: label over a decimal value. touched (0..1) brightens the figures */
export function readout(
  g: CanvasRenderingContext2D,
  label: string,
  value: string,
  x: number,
  top: number,
  color: string,
  touched: number,
  align: 'left' | 'right',
): void {
  fxLabel(g, label, x, top + LABEL_CAP, color, LABEL_CAP / 0.7, align)
  const ink = touched > 0.05 ? mix(INK.line, FX_PAL.white, touched) : INK.line
  g.save()
  g.translate(x, 0)
  g.scale(FIG_SX, 1)
  fxDigits(g, value, 0, top + FIG_DY, FIG_CAP, ink, align)
  g.restore()
}

/** the mix ladder: "MIX" (ink 72.0–79.3) over twelve 9.5 × 1.2 rungs every 4.25 from 89.0, lit from the bottom */
export function mixLadder(g: CanvasRenderingContext2D, v: number): void {
  fxLabel(g, 'mix', RIGHT, 72.0 + LABEL_CAP, INK.mix, LABEL_CAP / 0.7, 'right')
  const n = 12
  const lit = Math.min(n, Math.floor(v * n + 1e-6))
  for (let i = 0; i < n; i++) {
    g.fillStyle = n - 1 - i < lit ? INK.mix : INK.rung
    g.fillRect(290.0, 89.0 + i * 4.25, 9.5, 1.2)
  }
}

/** the khz readout: kHz with one decimal, plain hz below 1 khz (device: "690", "100") */
export function rateText(hz: number): [string, string] {
  if (hz < 999.5) return ['hz', String(Math.round(hz))]
  return ['khz', (hz / 1000).toFixed(1)]
}
