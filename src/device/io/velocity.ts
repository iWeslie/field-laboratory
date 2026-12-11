// how hard a key was hit (parity B12, velocity modes [FW 1.3.2]): the pointer that pressed it — pen / touch
// pressure where the browser reports it, else where on the key it landed (towards the front edge = harder), else
// how fast the pointer came in (the 3d device's keys). the computer keyboard has no strike: it plays at the curve's
// three-quarter point. com → sys → keyboard → velocity picks the curve (off = one fixed velocity, as before).
import * as M from '../model'
import { FIXED_VELOCITY, strikeOf, velocityOf } from './pure'

const RECENT_MS = 120

let last: { at: number; strike: number } | null = null
const trail: { x: number; y: number; t: number }[] = []

function speed(now: number): number | null {
  const pts = trail.filter((p) => now - p.t < 60)
  if (pts.length < 2) return null
  const a = pts[0]
  const b = pts[pts.length - 1]
  const dt = Math.max(1, b.t - a.t)
  return Math.hypot(b.x - a.x, b.y - a.y) / dt
}

function onMove(e: PointerEvent): void {
  trail.push({ x: e.clientX, y: e.clientY, t: e.timeStamp || performance.now() })
  if (trail.length > 12) trail.shift()
}

function onDown(e: PointerEvent): void {
  const t = performance.now()
  let yFrac: number | null = null
  const el = e.target as Element | null
  if (el && typeof el.getBoundingClientRect === 'function' && !(el instanceof HTMLCanvasElement)) {
    const r = el.getBoundingClientRect()
    // only a key-sized target (not the whole device / page)
    if (r.height > 8 && r.height < 260 && r.width < 120) yFrac = (e.clientY - r.top) / r.height
  }
  last = {
    at: t,
    strike: strikeOf({ pressure: e.pressure, pointerType: e.pointerType, yFrac, speed: speed(e.timeStamp || t) }),
  }
}

let wired = false

export function wireVelocity(): void {
  if (wired || typeof window === 'undefined') return
  wired = true
  window.addEventListener('pointermove', onMove, { passive: true, capture: true })
  window.addEventListener('pointerdown', onDown, { passive: true, capture: true })
}

/** the velocity of a key that just went down */
export function keyVelocity(): number {
  const mode = M.useDeviceModel.getState().velocity
  if (mode === 'off') return FIXED_VELOCITY
  const t = typeof performance !== 'undefined' ? performance.now() : 0
  const strike = last && t - last.at < RECENT_MS ? last.strike : 0.75
  return velocityOf(mode, strike)
}

/** tests */
export function setStrike(strike: number | null): void {
  last = strike === null ? null : { at: performance.now(), strike }
}
