// the 'fx' page: hosts the recreated effect screens (src/fx/effects/*). each frame it builds an FxScreenState
// for the effect on the focused track (T3 in synth / drum mode) or on the master bus (mixer → T3) and lets
// the effect draw itself in 0..146; the host draws the encoder bars below.
import type { FxId, FxParams } from '../../core/types'
import { ENCODERS } from '../../core/types'
import { fxInputLevel, fxProbe, getFx, type FxSlotState, type FxTarget } from '../../audio/fxapi'
import { getFxDef, resolveFxParams } from '../../fx/registry'
import type { FxScreenState } from '../../fx/types'
import { pageRecency, pageTouched, pageValueAt, seedPage, type ScreenPage } from '../anim'
import { CONTENT_BOTTOM, W, clamp, scratch, type Frame, type ScreenMemory } from './draw'
import { K, dashed, lbl, strokeRR } from './kit'
import { dimScreen, drawFxOff } from './overlays'

type Ctx = CanvasRenderingContext2D

interface FxHost {
  state: FxScreenState
  params: FxParams
  touched: [number, number, number, number]
  /** per effect + slot scratch memory handed to the effect */
  mems: Map<string, Record<string, unknown>>
  t0: number
  key: string
  shownAt: number
  failed: string
  /** FX OFF: when the slot went off / came back on (ms), and the scene clock frozen while it is off */
  offAt: number
  onAt: number
  frozenT: number
}

function host(m: ScreenMemory): FxHost {
  return scratch(m, 'fx', () => {
    const params: FxParams = [0.5, 0.5, 0.5, 0.5]
    const touched: [number, number, number, number] = [0, 0, 0, 0]
    const state: FxScreenState = {
      t: 0,
      dt: 0,
      params,
      touched,
      level: 0,
      probe: null,
      bpm: 120,
      playing: false,
      master: false,
      mem: {},
    }
    return {
      state,
      params,
      touched,
      mems: new Map(),
      t0: -1,
      key: '',
      shownAt: 0,
      failed: '',
      offAt: -1,
      onAt: -1e12,
      frozenT: 0,
    }
  })
}

function safeSlot(target: FxTarget): FxSlotState | null {
  try {
    return getFx(target)
  } catch {
    return null
  }
}

/** the effect the page depicts: track fx (cue override → song → live slot) or the master fx */
export function fxIdFor(f: Frame, master: boolean): FxId {
  if (master) {
    const id = (f.anim.masterFx as FxId | null) || f.song?.masterFx?.id
    if (id && id !== 'none') return id
    return safeSlot('master')?.id ?? 'none'
  }
  const t = f.s.focus
  const id = (f.anim.fxs[t] as FxId | null) || f.song?.tracks?.[t]?.fx || (f.s.fxName as FxId) || 'none'
  if (id && id !== 'none' && getFxDef(id)) return id
  return safeSlot(t)?.id ?? 'none'
}

/** the slot's own params (live audio first, then the song), before any recent knob twist */
function baseParams(f: Frame, master: boolean, id: FxId, target: FxTarget): FxParams {
  const slot = safeSlot(target)
  if (slot && slot.id === id) return resolveFxParams(id, slot.params)
  const stored = master ? f.song?.masterFx?.params : f.song?.tracks?.[f.s.focus]?.fxParams
  return resolveFxParams(id, stored)
}

function inputLevel(f: Frame, target: FxTarget): number {
  let lv = 0
  try {
    lv = fxInputLevel(target)
  } catch {
    lv = 0
  }
  if (Number.isFinite(lv) && lv > 0.002) return clamp(lv)
  // no preview audio (device-only, or the context is asleep): follow the notes instead
  return target === 'master' ? f.level : clamp(f.levels[target] * 0.9)
}

export function drawFxPage(ctx: Ctx, f: Frame, m: ScreenMemory, master: boolean): void {
  const h = host(m)
  const target: FxTarget = master ? 'master' : f.s.focus
  const page: ScreenPage = master ? 'masterFx' : 'fx'
  const id = fxIdFor(f, master)
  const def = getFxDef(id)
  if (h.t0 < 0) h.t0 = f.now
  const key = `${target}:${id}`
  if (key !== h.key) {
    h.key = key
    h.shownAt = f.now
  }

  // params: a fresh twist on this page wins, otherwise the slot's own values
  const base = baseParams(f, master, id, target)
  for (let i = 0; i < 4; i++) {
    const c = ENCODERS[i]
    seedPage(page, c, base[i], false, f.now)
    const w = pageRecency(page, c, f.now)
    const v = w > 0 ? pageValueAt(page, c, f.now) : 0
    h.params[i] = clamp(base[i] + (v - base[i]) * w)
    h.touched[i] = pageTouched(page, c, f.now)
    f.pv[i] = h.params[i]
    f.pt[i] = h.touched[i]
  }

  if (!def) {
    drawEmpty(ctx, f, master)
    return
  }
  let mem = h.mems.get(key)
  if (!mem) {
    mem = {}
    h.mems.set(key, mem)
  }
  // FX OFF (T3 toggled, the slot bypassed): the scene freezes and dims under the pill until it comes back on
  const off = !!safeSlot(target)?.bypass
  if (off && h.offAt < 0) {
    h.offAt = f.now
    h.frozenT = (f.now - h.t0) / 1000
  } else if (!off && h.offAt >= 0) {
    h.offAt = -1
    h.onAt = f.now
    // the scene clock resumes where it froze
    h.t0 = f.now - h.frozenT * 1000
  }
  const st = h.state
  st.t = off ? h.frozenT : (f.now - h.t0) / 1000
  st.dt = off ? 0 : f.dt
  st.level = off ? 0 : inputLevel(f, target)
  try {
    st.probe = fxProbe(target, id)
  } catch {
    st.probe = null
  }
  st.bpm = f.s.bpm > 0 ? f.s.bpm : 120
  st.playing = f.s.playing
  st.master = master
  st.mem = mem

  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, W, CONTENT_BOTTOM)
  ctx.clip()
  try {
    def.draw(ctx, st)
  } catch (err) {
    // a broken effect screen must not take the oled down; log once per effect
    if (h.failed !== id) console.error(`[op1 screen] fx '${id}' draw failed`, err)
    h.failed = id
  }
  ctx.restore()
  ctx.globalAlpha = 1
  ctx.setLineDash([])
  if (off) {
    dimScreen(ctx, 0.45)
    drawFxOff(ctx)
  } else if (f.now - h.onAt < 70) {
    // back on: the scene is bright at once, the pill fades over ≈ 2 frames
    drawFxOff(ctx, 1 - (f.now - h.onAt) / 70)
  }
}

/** t3 with no effect loaded: an empty slot */
function drawEmpty(ctx: Ctx, f: Frame, master: boolean): void {
  const x = 112
  const y = 40
  strokeRR(ctx, x, y, 96, 52, 4, K.slateDark, 1)
  ctx.globalAlpha = 0.9
  dashed(ctx, x + 10, y + 26, x + 86, y + 26, K.tick, 2, 3)
  ctx.globalAlpha = 1
  lbl(ctx, 'NO EFFECT', W / 2, y + 22, K.value, 8, 'center')
  lbl(ctx, master ? 'MASTER FX' : `T${f.s.focus + 1} FX`, W / 2, y + 40, K.label, 6.5, 'center')
  lbl(ctx, 'SHIFT + T3', W / 2, 120, K.slate, 6.5, 'center')
}
