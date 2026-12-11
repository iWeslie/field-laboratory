// pointer interaction with the 3d device: raycast picking (falling back to the control's grid cell on the deck,
// so the gaps between caps still count like the svg's hit rects), multi-touch, sliding across keys, logic-style
// circular knob drags around the knob's projected centre (ui/rotary.ts), a dwell-gated wheel on knobs, hover cursor.
// a click on a knob without turning it is an encoder tap; alt = fine turns (shift is the device's shift); a
// right-click latches a button down for mouse chords. gestures are read by device/input.ts.
import * as THREE from 'three'
import type { ButtonId } from '../core/types'
import { BODY, BUTTON_BY_ID, ENC_RING_R, KEYS, VOLUME, type Rect } from '../device/layout'
import { startRotaryDrag, type RotaryDrag } from '../ui/rotary'
import type { Animator } from './anim'
import { registerSurface } from '../device/input'
import { clamp01, getVolume, type Controller } from './controls'
import { togglePower } from '../device/power'
import type { Control, OP1Model } from './types'

/** pointer must rest on a knob this long before the wheel turns it (page scrolls pass over freely) */
const WHEEL_DWELL_MS = 300
const WHEEL_GESTURE_MS = 350
/** px a pointer must travel on a knob before the drag turns it (a click stays a tap) */
const TURN_SLOP_PX = 3

type Gesture =
  | { kind: 'key' }
  | { kind: 'button'; id: ButtonId }
  | { kind: 'rotary'; control: Control; drag: RotaryDrag; x: number; y: number; moving: boolean }

export interface InteractionDeps {
  /** the element that receives pointer events (the canvas) */
  el: HTMLElement
  camera: () => THREE.Camera
  model: OP1Model
  ctl: Controller
  anim: Animator
  /** something changed: render */
  invalidate(): void
}

export interface Interaction {
  setEnabled(on: boolean): void
  /** the stage re-framed / the model moved */
  refresh(): void
  /** client coordinates of a control's centre (for tests / overlays) */
  project(c: Control): { x: number; y: number }
  /** the control under a client point */
  pick(x: number, y: number): Control | null
  dispose(): void
}

interface Cell {
  control: Control
  /** half extents in mm (x, z) */
  hx: number
  hz: number
  round: boolean
}

let pageWheelAt = -Infinity
let wheelWatchers = 0
const notePageWheel = (e: WheelEvent): void => {
  if (!e.defaultPrevented) pageWheelAt = performance.now()
}

export function createInteraction(d: InteractionDeps): Interaction {
  const { el, model, ctl, anim } = d
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const hits: THREE.Intersection[] = []
  const v3 = new THREE.Vector3()
  const gestures = new Map<number, Gesture>()
  const buttonPointers = new Map<ButtonId, Set<number>>()
  let enabled = false
  let hover: Control | null = null
  let hoverSince = 0
  let hoverRaf = 0
  let hoverXY: { x: number; y: number } | null = null
  let unregister: (() => void) | null = null

  // ------------------------------------------------------------ deck cells (fallback picking)
  const mm = model.size.w / BODY.w
  const cells: Cell[] = []
  const rectCell = (control: Control, r: Rect): Cell => ({
    control,
    hx: (r.w / 2) * mm,
    hz: (r.h / 2) * mm,
    round: false,
  })
  for (const k of KEYS) cells.push(rectCell({ kind: 'key', index: k.index }, k))
  for (const id of model.buttons.keys()) {
    const b = BUTTON_BY_ID[id]
    if (b) cells.push(rectCell({ kind: 'button', id }, b))
  }
  for (const color of Object.keys(model.encoders) as (keyof OP1Model['encoders'])[])
    cells.push({ control: { kind: 'encoder', color }, hx: ENC_RING_R * mm, hz: ENC_RING_R * mm, round: true })
  cells.push({ control: { kind: 'volume' }, hx: (VOLUME.r + 4) * mm, hz: (VOLUME.r + 4) * mm, round: true })
  // control centres in world space: refreshed when the stage re-frames (the model could be moved)
  let centres: THREE.Vector3[] = []
  const deck = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const refresh = (): void => {
    model.root.updateMatrixWorld()
    centres = cells.map((c) => model.centerOf(c.control).clone())
    const deckY = centres.length ? centres.reduce((a, c) => a + c.y, 0) / centres.length : 0
    deck.constant = -deckY
  }
  refresh()

  const toNdc = (x: number, y: number): boolean => {
    const r = el.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) return false
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1)
    return true
  }

  const controlOf = (o: THREE.Object3D | null): Control | null => {
    for (let p = o; p; p = p.parent) {
      const c = model.controlOf(p)
      if (c) return c
      if (p === model.root) break
    }
    return null
  }

  /** the camera's world matrices are only refreshed by a render: a pick can come first (hidden tab, first frame) */
  const camera = (): THREE.Camera => {
    const cam = d.camera()
    cam.updateMatrixWorld()
    return cam
  }

  function pick(x: number, y: number): Control | null {
    if (!toNdc(x, y)) return null
    model.root.updateMatrixWorld()
    ray.setFromCamera(ndc, camera())
    hits.length = 0
    ray.intersectObjects(model.pickables, true, hits)
    for (const h of hits) {
      const c = controlOf(h.object)
      if (c) return c
    }
    // between the caps: the cell the ray lands in on the deck
    if (!ray.ray.intersectPlane(deck, v3)) return null
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]
      const dx = v3.x - centres[i].x
      const dz = v3.z - centres[i].z
      if (c.round ? dx * dx + dz * dz <= c.hx * c.hx : Math.abs(dx) <= c.hx && Math.abs(dz) <= c.hz) return c.control
    }
    return null
  }

  function project(c: Control): { x: number; y: number } {
    const r = el.getBoundingClientRect()
    v3.copy(model.centerOf(c)).project(camera())
    return { x: r.left + ((v3.x + 1) / 2) * r.width, y: r.top + ((1 - v3.y) / 2) * r.height }
  }

  // ------------------------------------------------------------ keys / buttons

  const syncLocalKeys = (): void => {
    const held = new Set<number>()
    for (const [pid, g] of gestures) {
      if (g.kind !== 'key') continue
      const k = ctl.keyHeldBy(pid)
      if (k !== undefined) held.add(k)
    }
    for (let i = 0; i < model.keys.length; i++) anim.setLocalKey(i, held.has(i))
    d.invalidate()
  }

  const buttonDown = (id: ButtonId, pid: number): void => {
    let set = buttonPointers.get(id)
    if (!set) buttonPointers.set(id, (set = new Set()))
    const first = set.size === 0
    set.add(pid)
    if (first) {
      anim.setLocalButton(id, true)
      ctl.button(id, true)
      d.invalidate()
    }
  }
  const buttonUp = (id: ButtonId, pid: number): void => {
    const set = buttonPointers.get(id)
    if (!set?.delete(pid) || set.size > 0) return
    anim.setLocalButton(id, false)
    ctl.button(id, false)
    d.invalidate()
  }

  const valueOf = (c: Control): number =>
    c.kind === 'encoder' ? ctl.encoderValue(c.color) : c.kind === 'volume' ? getVolume() : 0
  const turn = (c: Control, v: number, dragging: boolean): void => {
    if (c.kind === 'encoder') ctl.encoder(c.color, v, dragging)
    else if (c.kind === 'volume') ctl.volume(v)
    d.invalidate()
  }

  const end = (pid: number): void => {
    const g = gestures.get(pid)
    if (!g) return
    gestures.delete(pid)
    if (g.kind === 'key') {
      ctl.keyRelease(pid)
      syncLocalKeys()
    } else if (g.kind === 'button') buttonUp(g.id, pid)
    else {
      if (g.control.kind === 'encoder') ctl.encoderUp(g.control.color)
      setCursor(null)
    }
  }

  const endAll = (): void => {
    for (const pid of [...gestures.keys()]) end(pid)
    ctl.releaseAll()
    syncLocalKeys()
  }

  // ------------------------------------------------------------ cursor

  const setCursor = (c: Control | null): void => {
    const grabbing = [...gestures.values()].some((g) => g.kind === 'rotary')
    el.style.cursor = grabbing ? 'grabbing' : !c ? '' : c.kind === 'encoder' || c.kind === 'volume' ? 'grab' : 'pointer' // B16: power = pointer
  }
  const sameControl = (a: Control | null, b: Control | null): boolean => {
    if (!a || !b) return a === b
    if (a.kind !== b.kind) return false
    switch (a.kind) {
      case 'key':
        return a.index === (b as typeof a).index
      case 'button':
        return a.id === (b as typeof a).id
      case 'encoder':
        return a.color === (b as typeof a).color
      default:
        return true
    }
  }
  const updateHover = (): void => {
    hoverRaf = 0
    if (!hoverXY) return
    const c = pick(hoverXY.x, hoverXY.y)
    if (!sameControl(c, hover)) {
      hover = c
      hoverSince = performance.now()
    }
    setCursor(c)
  }

  // ------------------------------------------------------------ events

  const onDown = (e: PointerEvent): void => {
    if (!enabled) return
    if (e.button === 2) {
      // right-click: latch a button down (or let it go) — chords with one mouse
      const c = pick(e.clientX, e.clientY)
      if (c?.kind === 'button') {
        e.preventDefault()
        ctl.latch(c.id)
        d.invalidate()
      }
      return
    }
    if (e.button !== 0) return
    const c = pick(e.clientX, e.clientY)
    if (!c) return
    e.preventDefault()
    try {
      el.setPointerCapture(e.pointerId)
    } catch {
      /* synthetic pointer */
    }
    end(e.pointerId)
    if (c.kind === 'power') {
      // B16: the power switch flips on a click
      togglePower()
      d.invalidate()
      return
    }
    if (c.kind === 'key') {
      gestures.set(e.pointerId, { kind: 'key' })
      ctl.keyPress(c.index, e.pointerId)
      syncLocalKeys()
    } else if (c.kind === 'button') {
      gestures.set(e.pointerId, { kind: 'button', id: c.id })
      buttonDown(c.id, e.pointerId)
    } else {
      const { x, y } = project(c)
      gestures.set(e.pointerId, {
        kind: 'rotary',
        control: c,
        drag: startRotaryDrag({ cx: x, cy: y, x: e.clientX, y: e.clientY, value: valueOf(c) }),
        x: e.clientX,
        y: e.clientY,
        moving: false,
      })
      if (c.kind === 'encoder') ctl.encoderDown(c.color)
      hover = c
      hoverSince = performance.now() - WHEEL_DWELL_MS // grabbed: the wheel is ours right away
      setCursor(c)
    }
  }

  const onMove = (e: PointerEvent): void => {
    if (!enabled) return
    const g = gestures.get(e.pointerId)
    if (!g) {
      if (e.pointerType === 'mouse' && e.buttons === 0) {
        hoverXY = { x: e.clientX, y: e.clientY }
        if (!hoverRaf) hoverRaf = requestAnimationFrame(updateHover)
      }
      return
    }
    if (g.kind === 'key') {
      // glide: the key under the finger plays, leaving the keyboard lets go
      const c = pick(e.clientX, e.clientY)
      const held = ctl.keyHeldBy(e.pointerId)
      if (c?.kind === 'key') ctl.keyPress(c.index, e.pointerId)
      else if (held !== undefined) ctl.keyLeave(held, e.pointerId)
      if (ctl.keyHeldBy(e.pointerId) !== held) syncLocalKeys()
    } else if (g.kind === 'rotary') {
      // the knob may have moved on screen (scroll, resize) since the drag began
      // a click is a tap: the knob only turns once the pointer has travelled a little
      if (!g.moving && Math.hypot(e.clientX - g.x, e.clientY - g.y) < TURN_SLOP_PX) return
      g.moving = true
      const p = project(g.control)
      g.drag.setCenter(p.x, p.y)
      const before = g.drag.value
      // alt = fine (shift belongs to the device)
      const next = clamp01(g.drag.move(e.clientX, e.clientY, e.altKey))
      if (next !== before) turn(g.control, next, true)
    }
  }

  const onUp = (e: PointerEvent): void => {
    const was = gestures.get(e.pointerId)
    end(e.pointerId)
    // a mouse let go of a knob: the cursor goes back to what is under it now
    if (was?.kind === 'rotary' && e.pointerType === 'mouse' && e.type === 'pointerup') {
      hoverXY = { x: e.clientX, y: e.clientY }
      updateHover()
    }
  }

  const onLeave = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse' || gestures.has(e.pointerId)) return
    hoverXY = null
    hover = null
    setCursor(null)
  }

  const onWheel = (e: WheelEvent): void => {
    if (!enabled || e.ctrlKey || !e.cancelable) return
    const now = performance.now()
    if (now - pageWheelAt < WHEEL_GESTURE_MS) return // a page scroll is passing over the device
    const dragging = [...gestures.values()].find((g) => g.kind === 'rotary')
    const c = dragging?.kind === 'rotary' ? dragging.control : hover
    if (!c || (c.kind !== 'encoder' && c.kind !== 'volume')) return
    if (!dragging && now - hoverSince < WHEEL_DWELL_MS) return
    e.preventDefault()
    const dd = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
    turn(c, clamp01(valueOf(c) - dd * unit * (e.altKey ? 0.00025 : 0.0015)), true)
  }

  // a touch that lands on a control must not scroll the page (the canvas keeps touch-action for the rest)
  const onTouchStart = (e: TouchEvent): void => {
    if (!enabled) return
    for (const t of Array.from(e.changedTouches)) {
      if (pick(t.clientX, t.clientY)) {
        if (e.cancelable) e.preventDefault()
        return
      }
    }
  }

  const onContext = (e: Event): void => {
    if (enabled) e.preventDefault()
  }
  const onBlur = (): void => endAll()

  const listen = (on: boolean): void => {
    const f = on ? 'addEventListener' : 'removeEventListener'
    el[f]('pointerdown', onDown as EventListener)
    el[f]('pointermove', onMove as EventListener)
    el[f]('pointerup', onUp as EventListener)
    el[f]('pointercancel', onUp as EventListener)
    el[f]('lostpointercapture', onUp as EventListener)
    el[f]('pointerleave', onLeave as EventListener)
    el[f]('contextmenu', onContext)
    if (on) {
      el.addEventListener('wheel', onWheel, { passive: false })
      el.addEventListener('touchstart', onTouchStart, { passive: false })
      window.addEventListener('blur', onBlur)
      if (wheelWatchers++ === 0) window.addEventListener('wheel', notePageWheel, { passive: true })
    } else {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('blur', onBlur)
      if (--wheelWatchers === 0) window.removeEventListener('wheel', notePageWheel)
    }
  }

  return {
    setEnabled(on) {
      if (on === enabled) return
      enabled = on
      listen(on)
      unregister?.()
      unregister = on ? registerSurface(el) : null
      if (!on) {
        endAll()
        if (hoverRaf) cancelAnimationFrame(hoverRaf)
        hoverRaf = 0
        hover = null
        el.style.cursor = ''
      }
    },
    project,
    pick,
    refresh,
    dispose() {
      if (enabled) {
        enabled = false
        listen(false)
        endAll()
      }
      unregister?.()
      unregister = null
      if (hoverRaf) cancelAnimationFrame(hoverRaf)
      el.style.cursor = ''
    },
  }
}
