// a small time-sorted queue of outgoing messages that are not on the wire yet (note offs, cc sweeps,
// delayed re-syncs). chrome has no MIDIOutput.clear(), so anything that may need cancelling (stop, focus
// change, voice stealing, a newer sweep) waits here and is handed to output.send() just before it is due.

export type QueueTag = 'off' | 'cc' | 'ramp' | 'resync' | 'test'

export interface QueueItem {
  /** perf ms the message must play at */
  due: number
  data: number[]
  tag: QueueTag
  /** grouping key, e.g. "1:46" for a cc stream or "1:60" for a held note */
  key?: string
  /** called right after the message was handed to the output */
  onSend?: () => void
}

export class TimedQueue {
  private items: QueueItem[] = []

  get size(): number {
    return this.items.length
  }

  add(item: QueueItem): QueueItem {
    // keep sorted by due; equal dues keep insertion order
    let lo = 0
    let hi = this.items.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (this.items[mid].due <= item.due) lo = mid + 1
      else hi = mid
    }
    this.items.splice(lo, 0, item)
    return item
  }

  /** removes one specific item; true if it was still queued */
  cancel(item: QueueItem): boolean {
    const i = this.items.indexOf(item)
    if (i < 0) return false
    this.items.splice(i, 1)
    return true
  }

  /** removes every matching item, returns them */
  removeWhere(pred: (item: QueueItem) => boolean): QueueItem[] {
    const removed: QueueItem[] = []
    this.items = this.items.filter((it) => {
      if (!pred(it)) return true
      removed.push(it)
      return false
    })
    return removed
  }

  some(pred: (item: QueueItem) => boolean): boolean {
    return this.items.some(pred)
  }

  /** removes and returns the items due at or before `until`, in order */
  takeDue(until: number): QueueItem[] {
    let n = 0
    while (n < this.items.length && this.items[n].due <= until) n++
    return n === 0 ? [] : this.items.splice(0, n)
  }

  clear(): QueueItem[] {
    const all = this.items
    this.items = []
    return all
  }
}
