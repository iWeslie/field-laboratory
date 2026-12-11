// screens of the preset layer (parity B5/B6), our own vector drawings after the manual:
//  · play mode (hold shift on the envelope page, manual p.22): four text rows in the encoder colours —
//    PLAY MODE · PORTAMENTO · BEND RANGE · VOLUME, values in a second column; geometry measured off p.22
//  · SAVING (hold 1–8 for 2 s, manual p.10): a cream-framed capsule over the engine screen, a blue slot badge
//    (digit + the synth meander) and a black panel with a red starburst spinner and SAVING
//  · the octave pill (← / →): the manual draws no indicator; ours is the UNDO pill's grammar with the octave
//  · LFO OFF (T4 again): the FX OFF pill's grammar over the dimmed lfo page
// the data comes from the preset layer (device/presets) through a source it sets, so the screens stay pure.
import { K, dot, fillRR, lbl, num } from './kit'
import { dimScreen, drawOffPill, modeIcon, pill } from './overlays'
import type { Frame } from './draw'

type Ctx = CanvasRenderingContext2D

export interface PlayModeView {
  mode: string
  portamento: number
  bend: number
  volume: number
}

export interface PresetScreenSource {
  /** the play mode page of the focused track's sound (null: no preset there) */
  playMode(focus: number): PlayModeView | null
  /** the lfo the T4 page shows (null: the song's) and whether it is on */
  lfo(focus: number): { name: string | null; on: boolean }
  /** SAVING: the slot (1–8) and when it started (ms) */
  saving(): { slot: number; mode: string; at: number } | null
  /** the octave pill: value and when (ms) */
  octave(): { value: number; at: number } | null
  /** draw the open browser (shift + 1–8 / T1 / T3 / T4); false when none is up */
  browser(ctx: Ctx, now: number): boolean
}

let source: PresetScreenSource = {
  playMode: () => null,
  lfo: () => ({ name: null, on: true }),
  saving: () => null,
  octave: () => null,
  browser: () => false,
}

export function setPresetScreenSource(s: PresetScreenSource): void {
  source = s
}

export function presetLfo(focus: number): { name: string | null; on: boolean } {
  try {
    return source.lfo(focus)
  } catch {
    return { name: null, on: true }
  }
}

// ---------------------------------------------------------------- play mode (p.22)

const ROW_Y = [48, 69.2, 90.4, 110.9] as const
const ROW_INK = [K.blue, K.ochre, K.cream, K.red] as const
const LABEL_X = 52.8
const VALUE_X = 200.1
const SIZE = 22
const SQUEEZE = 0.8

/** the play mode page; false when the focused sound has none (the envelope draws as usual) */
export function drawPlayMode(ctx: Ctx, f: Frame): boolean {
  const v = source.playMode(f.s.focus)
  if (!v) return false
  const rows: [string, string][] = [
    ['PLAY MODE', v.mode.toUpperCase()],
    ['PORTAMENTO', String(v.portamento)],
    ['BEND RANGE', `${v.bend} NOTE`],
    ['VOLUME', String(v.volume)],
  ]
  rows.forEach(([label, value], i) => {
    // the turned row brightens a touch
    ctx.globalAlpha = f.pt[i] > 0.1 ? 1 : 0.86
    // the manual's capitals are narrower than our monoline: same cap height, 0.8 of the width
    for (const [text, x] of [
      [label, LABEL_X],
      [value, VALUE_X],
    ] as const) {
      ctx.save()
      ctx.translate(x, 0)
      ctx.scale(SQUEEZE, 1)
      lbl(ctx, text, 0, ROW_Y[i], ROW_INK[i], SIZE, 'left', 200)
      ctx.restore()
    }
  })
  ctx.globalAlpha = 1
  return true
}

// ---------------------------------------------------------------- SAVING (p.10)

const SAVING_MS = 1400
const SPOKES = 8

function drawSaving(ctx: Ctx, slot: number, mode: string, age: number): void {
  // capsule frame 77.4 … 242, 56.3 … 97.5 (measured off p.10)
  fillRR(ctx, 77.4, 56.3, 164.6, 41.2, 9, K.cream)
  fillRR(ctx, 121.6, 59.8, 117, 34.2, 5.5, K.bg)
  // the slot badge: a blue disc with the slot digit over the mode's icon
  dot(ctx, 99, 77, 17.6, '#5a7da1')
  num(ctx, String(slot), 99, 63.6, 12.6, K.cream, 'center', 1.1)
  modeIcon(ctx, mode === 'drum' ? 'drum' : 'synth', 99, 86.6, K.cream, 1)
  // the red starburst spinner: one spoke bright, the rest fading behind it
  const head = Math.floor(age / 90) % SPOKES
  for (let i = 0; i < SPOKES; i++) {
    const a = (i / SPOKES) * Math.PI * 2
    const k = ((head - i + SPOKES) % SPOKES) / SPOKES
    ctx.globalAlpha = 1 - k * 0.8
    ctx.strokeStyle = '#e52817'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(149.2 + Math.cos(a) * 3, 77 + Math.sin(a) * 3)
    ctx.lineTo(149.2 + Math.cos(a) * 7.5, 77 + Math.sin(a) * 7.5)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  lbl(ctx, 'SAVING', 164.3, 82.6, K.cream, 15.7, 'left', 200)
}

// ---------------------------------------------------------------- octave pill (our own)

const OCTAVE_MS = 900

function drawOctave(ctx: Ctx, value: number): void {
  const [ix, px] = pill(ctx, { cx: 160, cy: 80, panelW: 92, frame: K.cream, square: '#3d5978' })
  num(ctx, `${value > 0 ? '+' : ''}${value}`, ix, 69.5, 18, K.cream, 'center', 1.25)
  lbl(ctx, 'OCTAVE', px, 85.2, K.cream, 13.9, 'center', 200)
}

/** the open browser stands in for the page (false: none) */
export function drawOpenBrowser(ctx: Ctx, now: number): boolean {
  try {
    return source.browser(ctx, now)
  } catch {
    return false
  }
}

/** the moments over any screen: SAVING, the octave pill */
export function drawPresetOverlays(ctx: Ctx, f: Frame): void {
  const sv = source.saving()
  if (sv && f.now - sv.at >= 0 && f.now - sv.at < SAVING_MS) drawSaving(ctx, sv.slot, sv.mode, f.now - sv.at)
  const oc = source.octave()
  if (oc && f.now - oc.at >= 0 && f.now - oc.at < OCTAVE_MS) drawOctave(ctx, oc.value)
}

/** LFO OFF over the dimmed lfo page */
export function drawLfoOff(ctx: Ctx): void {
  dimScreen(ctx, 0.45)
  drawOffPill(ctx, 'LFO OFF')
}
