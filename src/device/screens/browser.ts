// the field's list browsers (engine + preset, kit, effect), after the manual's pp. 9, 35 and 47: the mode icon
// and the big slot digit at the left, a blue list with the selected row on a gray bar in cream, a thin blue
// scroll line, an ochre list on the right with its own bar and scroll line. motion off te's overview
// (0:16.3–0:21, preset-browser frames): every encoder detent moves the cursor exactly one row; the list only
// scrolls (one row) when the cursor would leave the window; a step leaves one blended ghost frame (≤ 40 ms).
// the renderer plays one when the show swaps an engine or an effect: the cursor walks from the old entry to the
// new one at encoder pace, holds, then the screen cuts back.
import type { DeviceMode } from '../../core/types'
import { K, dot, fillRR, lbl, lblWidth, num, seg } from './kit'
import { modeIcon } from './overlays'

type Ctx = CanvasRenderingContext2D

/** the 1.7 manual's engine list (p.9): the thumb shows 9 of 15 rows — 13 engines and the two folders */
export const SYNTH_LIST = [
  'CLUSTER',
  'DIGITAL',
  'DIMENSION',
  'DNA',
  'DR WAVE',
  'DSYNTH',
  'FM',
  'PHASE',
  'PULSE',
  'SAMPLER',
  'STRING',
  'VOCODER',
  'VOLTAGE',
  'SNAPSHOT',
  'USER',
] as const
export const DRUM_LIST = ['DBOX', 'DRUM'] as const
export const FX_LIST = [
  'CWO',
  'DELAY',
  'FAZER',
  'GRID',
  'MOTHER',
  'NITRO',
  'PHONE',
  'PUNCH',
  'SPRING',
  'TERMINAL',
] as const
/** our own preset names (the field's factory names are te's) */
const PRESETS = [
  'BASIC',
  'BRIGHT',
  'DUSK',
  'FIELD',
  'GLASS',
  'HOLLOW',
  'KEYS',
  'LANTERN',
  'LEAD',
  'MOSS',
  'NIGHT',
  'ORBIT',
  'PLUCK',
  'QUIET',
  'RIVER',
  'SOFT',
  'STATIC',
  'TIDE',
  'VELVET',
  'WIRE',
  'ZERO',
] as const
const KITS = [
  'BOOM',
  'CLUB',
  'DUST',
  'ELECTRO',
  'GARAGE',
  'HOUSE',
  'METAL',
  'PAPER',
  'ROOM',
  'RUST',
  'SAND',
  'SHED',
  'SNAP',
  'STEP',
  'TAPE KIT',
  'TIN',
  'TRAIN',
  'WOOD',
  'YARD',
  'ZINC',
  'ZONE',
] as const

/** list entry for an engine / effect id */
export function listName(id: string): string {
  const s = id.trim().toLowerCase()
  if (s === 'drwave') return 'DR WAVE'
  if (s === 'drum sampler') return 'DRUM'
  return s.toUpperCase()
}

const ROWS = 9
const PITCH = 14.45
const TOP = 9.9
const CAP = 10.4
const SIZE = CAP / 0.7

/** blue list colours, ochre list colours (manual p.9) */
const BLUE = '#46688a'
const OCHRE = '#8a6a44'
const BAR = '#373b3b'
const BAR_R = '#23201b'
const TRACK = '#141a1f'
const SEL_INK = K.cream

export interface ListState {
  items: readonly string[]
  /** selected row (cursor) and the first row shown */
  sel: number
  off: number
  /** the preset / kit list keeps its selection on the top row and moves a row per detent (overview 0:18.80 →
   *  0:18.88: LEAD → HOLOCENE → GUITAR, the column shifting down one row each step) */
  pinTop?: boolean
}

/** keep the cursor inside the window, moving the window by as little as possible */
export function follow(l: ListState): void {
  if (l.pinTop) {
    l.off = l.sel
    return
  }
  if (l.sel < l.off) l.off = l.sel
  if (l.sel > l.off + ROWS - 1) l.off = l.sel - ROWS + 1
  l.off = Math.max(0, Math.min(l.off, Math.max(0, l.items.length - ROWS)))
}

/** B15: the selected row of a column being named (letter cursor) or about to be deleted (red bar) */
export interface RowMark {
  /** the letter cursor (renaming) */
  pos?: number
  /** the cursor's blink phase: false = the letter shows plain */
  blink?: boolean
  /** delete armed: the bar turns red */
  armed?: boolean
}

const ARMED = '#e55337'

/** the label's size: longer names [FW 1.6.7] shrink until they fit the bar */
function fitSize(s: string, w: number): number {
  let size = SIZE
  while (size > 8.5 && lblWidth(s, size) > w) size -= 0.5
  return size
}

function column(
  ctx: Ctx,
  l: ListState,
  x: number,
  barX0: number,
  barX1: number,
  ink: string,
  bar: string,
  scrollX: number,
  scrollInk: string,
  mark?: RowMark,
): void {
  for (let r = 0; r < ROWS; r++) {
    const i = l.off + r
    if (i >= l.items.length) break
    const top = TOP + r * PITCH
    const sel = i === l.sel
    const m = sel ? mark : undefined
    if (sel) fillRR(ctx, barX0, top - 1.75, barX1 - barX0, CAP + 3.5, 0.4, m?.armed ? ARMED : bar)
    const text = l.items[i]
    const size = fitSize(m?.pos !== undefined ? text.padEnd(m.pos + 1, ' ') : text, barX1 - x - 2)
    lbl(ctx, text, x, top + CAP, sel ? SEL_INK : ink, size, 'left', 200)
    if (m?.pos !== undefined && m.blink) {
      // the naming cursor: the letter under it inverted on a cream block (a space shows as an empty block)
      const before = text.slice(0, m.pos)
      const ch = text[m.pos] ?? ' '
      const cx = x + (before ? lblWidth(before, size) + size * 0.12 : 0)
      const cw = Math.max(size * 0.5, ch === ' ' ? size * 0.5 : lblWidth(ch, size))
      fillRR(ctx, cx - 0.8, top - 1, cw + 1.6, CAP + 2, 0.4, SEL_INK)
      if (ch !== ' ') lbl(ctx, ch, cx, top + CAP, K.bg, size, 'left', 200)
    }
  }
  // scroll line: the thumb covers the shown share of the list
  const y0 = 9
  const y1 = 137.5
  seg(ctx, scrollX, y0, scrollX, y1, TRACK, 1)
  const n = Math.max(1, l.items.length)
  const a = l.off / n
  const b = Math.min(1, (l.off + ROWS) / n)
  // a list that fits shows no thumb (p.35's two drum engines)
  if (n > ROWS) seg(ctx, scrollX, y0 + a * (y1 - y0), scrollX, y0 + b * (y1 - y0), scrollInk, 1)
}

export interface BrowserSpec {
  /** icon: a mode's, or the effect / lfo / sequencer key's */
  icon: DeviceMode | 'fx' | 'lfo' | 'seq'
  /** big slot digit under the icon, 0 = none */
  slot: number
  left: ListState
  right: ListState | null
  /** B15: the row being named / armed for delete, per column */
  leftMark?: RowMark
  rightMark?: RowMark
  /** B15: a short word in the gutter under the slot digit (COPY, PASTE, NEW, NAME …) and its colour */
  note?: { text: string; ink: string } | null
}

/** one browser frame */
export function drawBrowser(ctx: Ctx, b: BrowserSpec): void {
  if (b.icon === 'seq') {
    // the sequencer key's dots (manual p.47): one low, one up, two low to the right
    for (const [x, y] of [
      [12.3, 17.7],
      [17.9, 12.5],
      [23.4, 17.7],
      [29, 17.7],
    ])
      dot(ctx, x, y, 1.55, BLUE)
  } else if (b.icon === 'fx' || b.icon === 'lfo') lbl(ctx, b.icon.toUpperCase(), 20.5, 20.6, BLUE, 12, 'center', 200)
  else modeIcon(ctx, b.icon, 20.8, 15.6, BLUE, 0.85)
  if (b.slot > 0) num(ctx, String(b.slot), 20.7, 24.7, 20.2, SEL_INK, 'center', 1)
  column(ctx, b.left, 79.3, 73.1, 182.4, BLUE, BAR, 185.3, BLUE, b.leftMark)
  if (b.right) column(ctx, b.right, 199.9, 198.1, 304.2, OCHRE, BAR_R, 308.6, OCHRE, b.rightMark)
  if (b.note) lbl(ctx, b.note.text, 6, 134, b.note.ink, 8.5, 'left', 200)
}

/** the right-hand list for an engine: its presets (synth) or kits (drum), the first one loaded */
export function presetList(mode: 'synth' | 'drum'): ListState {
  return { items: mode === 'drum' ? KITS : PRESETS, sel: 0, off: 0, pinTop: true }
}

// ---------------------------------------------------------------- the walk

/** encoder pace while browsing (overview 0:18.72–0:19.08: three rows in 0.36 s) */
export const STEP_S = 0.12
const LEAD_S = 0.28
const HOLD_S = 0.7
/** how long a ghost of the previous step stays (one 25 fps frame) */
const GHOST_S = 0.04

export interface BrowserWalk {
  spec: BrowserSpec
  from: number
  to: number
  /** performance.now() ms the browser came up */
  t0: number
  /** the cursor drawn last frame, when it moved */
  shown: number
  movedAt: number
  prev: ListState
}

export function startWalk(spec: BrowserSpec, from: number, to: number, now: number): BrowserWalk {
  spec.left.sel = from
  follow(spec.left)
  return { spec, from, to, t0: now, shown: from, movedAt: -1e9, prev: { ...spec.left } }
}

/** total time on screen */
export function walkSeconds(w: BrowserWalk): number {
  return LEAD_S + Math.abs(w.to - w.from) * STEP_S + HOLD_S
}

/** draw the walk at `now`; false when it is over (the caller cuts back to the screen) */
export function drawWalk(ctx: Ctx, w: BrowserWalk, now: number): boolean {
  const t = (now - w.t0) / 1000
  if (t > walkSeconds(w)) return false
  const dir = Math.sign(w.to - w.from)
  const steps = Math.min(Math.abs(w.to - w.from), Math.max(0, Math.floor((t - LEAD_S) / STEP_S) + 1))
  const cur = w.from + dir * steps
  const l = w.spec.left
  if (cur !== w.shown) {
    w.prev = { ...l }
    l.sel = cur
    follow(l)
    w.shown = cur
    w.movedAt = now
  }
  if ((now - w.movedAt) / 1000 < GHOST_S) {
    // the lcd's one blended frame: the old rows faintly under the new ones
    ctx.globalAlpha = 0.4
    drawBrowser(ctx, { ...w.spec, left: w.prev })
    ctx.globalAlpha = 1
  }
  drawBrowser(ctx, w.spec)
  return true
}
