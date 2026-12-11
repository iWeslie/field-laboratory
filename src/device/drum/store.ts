// the drum layer's runtime state (parity B10): the selected key (the edit target [M p.36]), the zoom / fine tuning
// view, when a key was confirmed (the same key again) and when each shifted knob last moved. not persisted: the
// kit data itself lives in the preset (model.ts `kit`).
import { create } from 'zustand'

export interface DrumUi {
  key: number
  confirmAt: number
  zoom: 'in' | 'out' | null
  fine: boolean
  /** performance.now ms of the last shifted turn per encoder */
  shiftAt: [number, number, number, number]
}

export const useDrumUi = create<DrumUi>()(() => ({
  key: 0,
  confirmAt: -1e9,
  zoom: null,
  fine: false,
  shiftAt: [-1e9, -1e9, -1e9, -1e9],
}))

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now())

export function selectKey(k: number): void {
  const key = Math.max(0, Math.min(23, Math.round(k)))
  if (useDrumUi.getState().key !== key) useDrumUi.setState({ key })
}

export function confirmKey(): void {
  useDrumUi.setState({ confirmAt: now(), zoom: null })
}

export function toggleZoom(z: 'in' | 'out'): void {
  useDrumUi.setState({ zoom: useDrumUi.getState().zoom === z ? null : z })
}

export function toggleFine(): void {
  useDrumUi.setState({ fine: !useDrumUi.getState().fine })
}

export function noteShiftTurn(i: number): void {
  const shiftAt = [...useDrumUi.getState().shiftAt] as DrumUi['shiftAt']
  shiftAt[i] = now()
  useDrumUi.setState({ shiftAt })
}

/** a fresh kit / engine: back to the main view */
export function resetView(): void {
  useDrumUi.setState({ zoom: null, fine: false })
}

export function resetDrumUi(): void {
  useDrumUi.setState({ key: 0, confirmAt: -1e9, zoom: null, fine: false, shiftAt: [-1e9, -1e9, -1e9, -1e9] })
}
