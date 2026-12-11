// the preview's five effect slots seen as one bank (tracks 0..3 + master): state kept before the audio context
// exists, swaps / params / bypass at a context time, and onFxChange notifications (fxhub.ts). the engine owns
// the graph and hands the bank its live channels; fxapi.ts drives the bank through the engine (FxHost).
import type { FxId, FxParams } from '../core/types'
import { getFxDef, resolveFxParams } from '../fx/registry'
import type { FxProbe } from '../fx/types'
import { type FxSlotState, type FxTarget, emitFx, slotIndex } from './fxhub'
import type { FxSlot } from './fxslot'
import type { Master } from './master'
import type { TrackChannel } from './track'

export const FX_TARGETS: FxTarget[] = [0, 1, 2, 3, 'master']

const noFx = (): FxSlotState => ({ id: 'none', params: [0.5, 0.5, 0.5, 0.5], bypass: false })

/** what the bank needs from the engine (live getters: the graph is rebuilt when a context closes) */
export interface FxBankHost {
  readonly ctx: AudioContext | null
  readonly tracks: readonly TrackChannel[]
  readonly master: Master | null
  /** pre-context track state: its `fx` mirrors the slot id */
  setPendingTrackFx(track: number, id: FxId): void
}

export class FxBank {
  /** slot settings before the context exists: tracks 0..3, master 4 (also the seed of a rebuilt graph) */
  readonly pending: FxSlotState[] = FX_TARGETS.map(noFx)

  constructor(private readonly host: FxBankHost) {}

  slot(target: FxTarget): FxSlot | null {
    const h = this.host
    if (!h.ctx) return null
    return (target === 'master' ? h.master?.fx : h.tracks[target]?.fx) ?? null
  }

  /** live state (mid-ramp params); the pending state before the context exists */
  state(target: FxTarget): FxSlotState {
    const live = this.slot(target)
    if (live) return live.state()
    const p = this.pending[slotIndex(target)] ?? noFx()
    return { id: p.id, params: [...p.params] as FxParams, bypass: p.bypass }
  }

  /** copy the live slots into `pending` (a closed context is about to be replaced) */
  snapshot(): void {
    for (const target of FX_TARGETS) this.pending[slotIndex(target)] = this.state(target)
  }

  /** swap a slot's effect at `t` (same effect: params only) and tell the listeners */
  apply(target: FxTarget, id: FxId, params: FxParams | undefined, t: number): void {
    const next: FxId = getFxDef(id) ? id : 'none'
    const live = this.slot(target)
    let changed: boolean
    if (live)
      changed = target === 'master' ? live.setFx(next, params, t) : this.host.tracks[target].setFx(next, t, params)
    else {
      const p = this.pending[slotIndex(target)]
      const same = p.id === next
      const q = resolveFxParams(next, params ?? (same ? p.params : undefined))
      changed = !same || q.some((v, i) => v !== p.params[i])
      p.id = next
      p.params = q
      if (target !== 'master') this.host.setPendingTrackFx(target, next)
    }
    if (changed) this.announce(target, t)
  }

  params(target: FxTarget, params: FxParams, t: number, rampSec?: number): void {
    const live = this.slot(target)
    let changed: boolean
    if (live) changed = live.setParams(params, t, rampSec)
    else {
      const p = this.pending[slotIndex(target)]
      const q = resolveFxParams(p.id, params)
      changed = q.some((v, i) => v !== p.params[i])
      p.params = q
    }
    if (changed) this.announce(target, t)
  }

  bypass(target: FxTarget, on: boolean, t: number): void {
    const live = this.slot(target)
    let changed: boolean
    if (live) changed = live.setBypass(on, t)
    else {
      const p = this.pending[slotIndex(target)]
      changed = p.bypass !== on
      p.bypass = on
    }
    if (changed) this.announce(target, t)
  }

  /** build effects that were waiting for their worklets */
  refresh(t: number): void {
    for (const target of FX_TARGETS) this.slot(target)?.refresh(t)
  }

  probe(target: FxTarget): FxProbe | null {
    try {
      return this.slot(target)?.probe() ?? null
    } catch {
      return null
    }
  }

  level(target: FxTarget): number {
    const s = this.slot(target)
    return s && this.host.ctx?.state === 'running' ? s.level() : 0
  }

  /** onFxChange: the slot's target state, delivered when a change scheduled ahead is heard */
  announce(target: FxTarget, t: number): void {
    const live = this.slot(target)
    const ctx = this.host.ctx
    emitFx(target, live ? live.target() : this.state(target), ctx ? (t - ctx.currentTime) * 1000 : 0)
  }
}
