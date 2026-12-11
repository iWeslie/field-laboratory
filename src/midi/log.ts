// throttled midi monitor feed: at most `max` entries per second per direction, the rest are counted and
// reported as one summary entry so a dense stream can never freeze the page.
import { bus } from '../core/bus'
import type { MidiLogEntry } from '../core/types'
import { describeMessage } from './describe'

export class MidiLog {
  private windowStart = -Infinity
  private count = 0
  private dropped = 0

  constructor(
    private dir: 'in' | 'out',
    private max = 60,
  ) {}

  /** log raw bytes (text built lazily, only when the entry is kept) */
  push(data: number[], t: number, text?: string): void {
    if (!this.admit(t)) return
    this.emit({ t, dir: this.dir, data, text: text ?? safeDescribe(data, this.dir) })
  }

  /** a free-form line (e.g. "panic", a clock summary) that bypasses the per-message budget */
  note(text: string, t: number, data: number[] = []): void {
    this.emit({ t, dir: this.dir, data, text })
  }

  private admit(t: number): boolean {
    const now = performance.now()
    if (now - this.windowStart >= 1000) {
      if (this.dropped > 0)
        this.emit({
          t,
          dir: this.dir,
          data: [],
          text: `+${this.dropped} more ${this.dir === 'out' ? 'sent' : 'received'} · not shown`,
        })
      this.windowStart = now
      this.count = 0
      this.dropped = 0
    }
    if (this.count >= this.max) {
      this.dropped++
      return false
    }
    this.count++
    return true
  }

  private emit(entry: MidiLogEntry): void {
    bus.emit(this.dir === 'out' ? 'midi:out' : 'midi:in', entry)
  }
}

function safeDescribe(data: number[], dir: 'in' | 'out'): string {
  try {
    return describeMessage(data, dir)
  } catch {
    return 'midi'
  }
}
