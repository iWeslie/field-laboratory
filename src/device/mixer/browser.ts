// the master effect browser (parity B8, mixer T3 [M p.44]): shift + T3 on the master fx page opens the effect list
// (the patch browser's grammar, screens/browser.ts); blue scrolls one row per detent, T3 or a blue tap puts the
// effect on the main mix, anything else closes it.
import type { FxId } from '../../core/types'
import { getFx } from '../../audio/fxapi'
import { type ListState, drawBrowser, follow } from '../screens/browser'
import { FX_IDS, listLabel, steps } from '../presets/pure'

interface Open {
  ids: FxId[]
  left: ListState
  acc: { v: number }
}

let cur: Open | null = null

export function masterBrowserOpen(): boolean {
  return cur !== null
}

export function openMasterBrowser(): void {
  const ids = [...FX_IDS]
  const id = getFx('master').id
  const sel = Math.max(0, ids.indexOf(id))
  const left: ListState = { items: ids.map(listLabel), sel, off: 0 }
  follow(left)
  cur = { ids, left, acc: { v: 0 } }
}

export function closeMasterBrowser(): void {
  cur = null
}

/** blue scrolls (other knobs do nothing while it is up) */
export function masterBrowserTurn(blue: boolean, delta: number): void {
  if (!cur || !blue) return
  const n = steps(cur.acc, delta)
  if (!n) return
  cur.left.sel = Math.max(0, Math.min(cur.ids.length - 1, cur.left.sel + n))
  follow(cur.left)
}

/** the effect under the cursor (closes the browser) */
export function confirmMasterBrowser(): FxId | null {
  const o = cur
  cur = null
  return o ? (o.ids[o.left.sel] ?? null) : null
}

/** a test / harness view */
export function masterBrowserSel(): FxId | null {
  return cur ? (cur.ids[cur.left.sel] ?? null) : null
}

export function drawMasterBrowser(ctx: CanvasRenderingContext2D): boolean {
  if (!cur) return false
  drawBrowser(ctx, { icon: 'fx', slot: 0, left: cur.left, right: null })
  return true
}
