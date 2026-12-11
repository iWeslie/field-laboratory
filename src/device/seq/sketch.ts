// sketch (manual p.51): draw with the encoders, the drawing is the melody. a playhead sweeps the canvas left to
// right; wherever it crosses the line, the line's height is the pitch (up to three crossings sound together, a
// line that stays on one pitch holds the note). blue draw x · ochre draw y · gray move x · orange move y; shifted:
// erase (the pen rubs out what it passes) · use divider (sweep speed /4 … ×16, ×1 = one bar) · use grid (pitch
// snaps to the major scale, off = every semitone) · hold. a key plays the sketch transposed from c.
import { Engine, Latch, ROOT, clamp, forTicks, listValue, mod, stepIndex, type SeqCtx, type SeqNote } from './common'

export const SKETCH_COLS = 16
/** sweeps per bar */
export const DIVIDERS = [0.25, 0.5, 1, 2, 4, 8, 16] as const
export const DIVIDER_LABELS = ['/4', '/2', '×1', '×2', '×4', '×8', '×16'] as const
const SCALE = [0, 2, 4, 5, 7, 9, 11]
const ERASE_R = 0.035
/** semitones over the canvas height */
const RANGE = 24

export interface SketchData {
  /** polylines: x, y pairs in 0..1 (y down) */
  strokes: number[][]
  pen: [number, number]
  div: number
  grid: boolean
  hold: boolean
}

/** the manual's example drawing (p.51): a circle with three spokes, in canvas units */
export function sketchDefaults(): SketchData {
  const cx = 0.5
  const cy = 0.52
  const rx = 43 / 294
  const ry = 43 / 120
  const circle: number[] = []
  for (let i = 0; i <= 48; i++) {
    const a = -Math.PI / 2 + (i / 48) * Math.PI * 2
    circle.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry)
  }
  const d = Math.SQRT1_2
  return {
    strokes: [circle, [cx, cy - ry, cx, cy + ry], [cx - d * rx, cy + d * ry, cx, cy, cx + d * rx, cy + d * ry]],
    pen: [0.5, 0.5],
    div: 2,
    grid: true,
    hold: false,
  }
}

function snap(semis: number): number {
  const o = Math.floor(semis / 12)
  const r = semis - o * 12
  let best = SCALE[0]
  for (const s of SCALE) if (Math.abs(s - r) < Math.abs(best - r)) best = s
  if (Math.abs(12 - r) < Math.abs(best - r)) best = 12
  return o * 12 + best
}

export class SketchEngine extends Engine<SketchData> {
  readonly id = 'sketch' as const
  origin = 0
  run = false
  vel = 96
  private keys = new Latch()
  private penUp = true
  private cache: number[][] | null = null
  private cacheDrum = false

  /** steps per sweep */
  sweep(): number {
    return 16 / DIVIDERS[clamp(this.data.div, 0, DIVIDERS.length - 1)]
  }

  /** where the playhead is (0..1) at clock step s, or -1 */
  phase(s: number): number {
    if (!this.run) return -1
    const sw = this.sweep()
    return mod(s - this.origin, sw) / sw
  }

  /** pitch offsets (semitones from the root, or drum keys) per column */
  columns(drum: boolean): number[][] {
    if (this.cache && this.cacheDrum === drum) return this.cache
    this.cacheDrum = drum
    const cols: number[][] = []
    for (let c = 0; c < SKETCH_COLS; c++) {
      const x = (c + 0.5) / SKETCH_COLS
      const ys: number[] = []
      for (const s of this.data.strokes) {
        for (let i = 0; i + 3 < s.length; i += 2) {
          const x0 = s[i]
          const x1 = s[i + 2]
          if ((x0 <= x && x < x1) || (x1 <= x && x < x0))
            ys.push(s[i + 1] + ((x - x0) / (x1 - x0)) * (s[i + 3] - s[i + 1]))
        }
      }
      const keys: number[] = []
      for (const y of ys) {
        const v = drum
          ? Math.round((1 - clamp(y, 0, 1)) * 14)
          : this.data.grid
            ? snap(Math.round((0.5 - y) * RANGE))
            : Math.round((0.5 - y) * RANGE)
        if (!keys.includes(v)) keys.push(v)
      }
      cols.push(keys.sort((a, b) => b - a).slice(0, 3))
    }
    this.cache = cols
    return cols
  }

  private touched(): void {
    this.cache = null
    this.changed()
  }

  keyDown(k: number, vel: number, c: SeqCtx): boolean {
    if (!this.data.strokes.some((s) => s.length >= 4)) return false
    const fresh = !this.run
    this.keys.press(k, this.data.hold)
    this.vel = vel
    if (fresh) this.origin = c.tape ? 0 : c.next
    this.run = true
    return true
  }

  keyUp(k: number): void {
    this.keys.release(k)
    if (this.run && !this.keys.active(this.data.hold).length) {
      this.run = false
      this.now.all = true
    }
  }

  running(): boolean {
    return this.run
  }

  collect(from: number, to: number, c: SeqCtx, out: SeqNote[]): void {
    if (!this.run) return
    const a = this.keys.active(this.data.hold)
    const tr = c.drum || !a.length ? 0 : a[a.length - 1] - ROOT
    const cols = this.columns(c.drum)
    const unit = this.sweep() / SKETCH_COLS
    forTicks(from, to, this.origin, unit, 0.5, (n, at) => {
      const col = mod(n, SKETCH_COLS)
      const prev = cols[mod(col - 1, SKETCH_COLS)]
      for (const v of cols[col]) {
        if (col > 0 && prev.includes(v)) continue
        let run = 1
        while (run < SKETCH_COLS - col && cols[col + run].includes(v)) run++
        out.push({ at, len: run * unit * 0.98, key: c.drum ? v : ROOT + v + tr, vel: this.vel })
      }
    })
  }

  private draw(): void {
    const [x, y] = this.data.pen
    const s = this.data.strokes
    if (this.penUp || !s.length) {
      s.push([x, y])
      this.penUp = false
    } else s[s.length - 1].push(x, y)
  }

  private erase(): void {
    const [x, y] = this.data.pen
    const next: number[][] = []
    for (const s of this.data.strokes) {
      let cur: number[] = []
      for (let i = 0; i + 1 < s.length; i += 2) {
        if (Math.hypot(s[i] - x, (s[i + 1] - y) * 0.5) < ERASE_R) {
          if (cur.length >= 4) next.push(cur)
          cur = []
        } else cur.push(s[i], s[i + 1])
      }
      if (cur.length >= 4) next.push(cur)
    }
    this.data.strokes = next
    this.penUp = true
  }

  turn(i: number, shift: boolean, delta: number): number {
    const d = this.data
    if (i === 0 || (i === 1 && !shift)) {
      const axis = i === 0 ? 0 : 1
      d.pen[axis] = clamp(d.pen[axis] + delta, 0, 1)
      if (i === 0 && shift) this.erase()
      else this.draw()
      this.touched()
      return d.pen[axis]
    }
    const n = this.knobs.take(`${i}${shift}`, delta)
    if (i === 1) {
      if (n) {
        d.div = stepIndex(d.div, n, DIVIDERS.length)
        this.touched()
      }
      return listValue(d.div, DIVIDERS.length)
    }
    if (shift) {
      if (i === 2) {
        if (n && d.grid !== n > 0) {
          d.grid = n > 0
          this.touched()
        }
        return d.grid ? 1 : 0
      }
      if (n && d.hold !== n > 0) {
        d.hold = n > 0
        if (!d.hold) {
          this.keys.unhold()
          if (!this.keys.down.length && this.run) {
            this.run = false
            this.now.all = true
          }
        }
        this.changed()
      }
      return d.hold ? 1 : 0
    }
    // move x / y: the whole drawing slides (the pen with it)
    const axis = i === 2 ? 0 : 1
    for (const s of d.strokes) for (let j = axis; j < s.length; j += 2) s[j] += delta
    d.pen[axis] = clamp(d.pen[axis] + delta, 0, 1)
    this.penUp = true
    this.touched()
    return d.pen[axis]
  }

  knobs4(shift: boolean): [number, number, number, number] {
    const d = this.data
    if (shift) return [d.pen[0], listValue(d.div, DIVIDERS.length), d.grid ? 1 : 0, d.hold ? 1 : 0]
    return [d.pen[0], d.pen[1], d.pen[0], d.pen[1]]
  }

  holding(): boolean {
    return this.data.hold
  }

  stop(): void {
    this.keys.clear()
    this.run = false
    this.now.all = true
  }

  rebase(d: number, tape: boolean): void {
    this.origin = tape ? 0 : this.origin + d
  }
}
