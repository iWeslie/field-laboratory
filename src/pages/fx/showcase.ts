// plays an FxGesture on the bench in real time: encoder moves in beats, eased, at the song tempo.
import type { FxParams } from '../../core/types'
import type { FxGesture } from '../../fx/types'

const ease = (x: number): number => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2)

export class GesturePlayer {
  private raf = 0
  private onEnd: (() => void) | null = null

  get running(): boolean {
    return this.raf !== 0
  }

  /** start a gesture. `get` reads the current params, `set` turns one encoder. `done` fires at the end or on cancel */
  play(
    g: FxGesture,
    bpm: number,
    get: () => FxParams,
    set: (index: 0 | 1 | 2 | 3, v: number) => void,
    done: () => void,
  ): void {
    this.cancel()
    const beatMs = 60000 / Math.max(30, Math.min(300, bpm || 120))
    const moves = [...g.moves]
      .sort((a, b) => a.atBeat - b.atBeat)
      .map((m) => ({ ...m, from: null as number | null, done: false }))
    const total = Math.max(g.beats, ...moves.map((m) => m.atBeat + m.beats), 0)
    const t0 = performance.now()
    this.onEnd = done
    const step = (now: number) => {
      const eb = (now - t0) / beatMs
      for (const m of moves) {
        if (m.done || eb < m.atBeat) continue
        if (m.from === null) m.from = get()[m.index]
        const u = m.beats > 0 ? Math.min(1, (eb - m.atBeat) / m.beats) : 1
        set(m.index, m.from + (m.to - m.from) * ease(u))
        if (u >= 1) m.done = true
      }
      if (eb >= total && moves.every((m) => m.done)) {
        this.raf = 0
        this.finish()
        return
      }
      this.raf = requestAnimationFrame(step)
    }
    this.raf = requestAnimationFrame(step)
  }

  cancel(): void {
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
    this.finish()
  }

  private finish(): void {
    const cb = this.onEnd
    this.onEnd = null
    cb?.()
  }
}
