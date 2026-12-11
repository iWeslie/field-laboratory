// loads the effects' AudioWorklet modules once per AudioContext and builds FxInstances safely: 'none', unknown
// ids, missing worklets or a throwing create() give a passthrough; every real instance is wrapped with the
// output safety stage (src/audio/safety.ts: nan scrub, dc block, soft clip at ~-1 dbfs).
import { SAFETY_WORKLET, createSafetyStage } from '../audio/safety'
import type { FxId, FxParams } from '../core/types'
import { FX_DEFS, getFxDef, resolveFxParams } from './registry'
import type { FxInstance } from './types'

interface Load {
  promise: Promise<void>
  done: boolean
  /** module urls that failed to load on this context */
  failed: Set<string>
}

const loads = new WeakMap<BaseAudioContext, Load>()
const warned = new Set<string>()
const passthroughs = new WeakSet<FxInstance>()

function warnOnce(key: string, ...args: unknown[]): void {
  if (warned.has(key)) return
  warned.add(key)
  console.warn(...args)
}

/** every worklet module url the registered effects ask for (deduplicated) */
export function fxWorkletUrls(): string[] {
  return [...new Set(FX_DEFS.flatMap((d) => d.worklets ?? []))]
}

/** load every effect's AudioWorklet module (idempotent per context). resolves even if some fail. */
export function loadFxWorklets(ctx: BaseAudioContext): Promise<void> {
  const hit = loads.get(ctx)
  if (hit) return hit.promise
  const st: Load = { promise: Promise.resolve(), done: false, failed: new Set() }
  loads.set(ctx, st)
  const urls = [SAFETY_WORKLET, ...fxWorkletUrls()]
  const wl = (ctx as { audioWorklet?: AudioWorklet }).audioWorklet
  if (!wl || typeof wl.addModule !== 'function') {
    for (const u of urls) st.failed.add(u)
    st.done = true
    warnOnce('no-worklet', '[fx] audio worklets are not available here: effects that need them pass the signal dry')
    return st.promise
  }
  const add = (url: string): Promise<void> => {
    try {
      return wl.addModule(url)
    } catch (err) {
      return Promise.reject(err)
    }
  }
  // a dropped request (busy server, reload mid-fetch) would leave the effect dry for the whole context:
  // retry a fetched module once, cache-busted (data: urls can't fail that way)
  const retry = (url: string): Promise<void> =>
    /^data:/.test(url)
      ? Promise.reject(new Error('no retry'))
      : new Promise<void>((r) => setTimeout(r, 300)).then(() => add(`${url}${url.includes('?') ? '&' : '?'}retry=1`))
  const one = (url: string): Promise<void> =>
    add(url)
      .catch((first: unknown) => retry(url).catch(() => Promise.reject(first)))
      .then(
        () => undefined,
        (err: unknown) => {
          st.failed.add(url)
          console.warn(`[fx] worklet failed to load: ${url}`, err)
        },
      )
  st.promise = Promise.all(urls.map(one)).then(() => {
    st.done = true
  })
  return st.promise
}

/** true once loadFxWorklets finished for this context */
export function fxReady(ctx: BaseAudioContext): boolean {
  return loads.get(ctx)?.done ?? false
}

/** can `id` be built with its real dsp on this context right now (worklets loaded, none failed)? false for
 *  'none' and unknown ids. effects without worklets are always buildable. */
export function fxBuildable(ctx: BaseAudioContext, id: FxId): boolean {
  const def = getFxDef(id)
  if (!def) return false
  const need = def.worklets ?? []
  if (!need.length) return true
  const st = loads.get(ctx)
  return !!st?.done && !need.some((u) => st.failed.has(u))
}

/** true for the passthrough createFxInstance hands out instead of a real effect */
export function isFxPassthrough(inst: FxInstance): boolean {
  return passthroughs.has(inst)
}

function passthrough(ctx: BaseAudioContext): FxInstance {
  const g = ctx.createGain()
  const inst: FxInstance = {
    input: g,
    output: g,
    set: () => undefined,
    dispose: () => {
      try {
        g.disconnect()
      } catch {
        /* gone */
      }
    },
  }
  passthroughs.add(inst)
  return inst
}

const isNode = (n: unknown): n is AudioNode => !!n && typeof (n as AudioNode).connect === 'function'

/** build an effect instance; 'none', unknown ids or a failing create() return a passthrough instance */
export function createFxInstance(
  ctx: BaseAudioContext,
  id: FxId,
  params: FxParams,
  opts: { bpm: number; master: boolean },
): FxInstance {
  const def = getFxDef(id)
  if (!def) return passthrough(ctx)
  if (!fxBuildable(ctx, id)) {
    warnOnce(`unbuilt:${id}`, `[fx] ${id}: worklet not loaded (yet), passing the signal dry`)
    return passthrough(ctx)
  }
  const bpm = Number.isFinite(opts.bpm) && opts.bpm > 0 ? Math.max(20, Math.min(400, opts.bpm)) : 120
  let inst: FxInstance
  try {
    inst = def.create({ ctx, bpm, master: !!opts.master }, resolveFxParams(id, params))
    if (!isNode(inst?.input) || !isNode(inst?.output)) throw new Error('create() returned no input / output node')
  } catch (err) {
    warnOnce(`create:${id}`, `[fx] ${id}: create failed, passing the signal dry`, err)
    return passthrough(ctx)
  }
  const st = loads.get(ctx)
  const safety = createSafetyStage(ctx, !!st?.done && !st.failed.has(SAFETY_WORKLET))
  inst.output.connect(safety.input)
  const guard = (what: string, fn: () => void) => {
    try {
      fn()
    } catch (err) {
      warnOnce(`${what}:${id}`, `[fx] ${id}: ${what} failed`, err)
    }
  }
  return {
    input: inst.input,
    output: safety.output,
    set: (p, at, ramp) => guard('set', () => inst.set(resolveFxParams(id, p), at, ramp)),
    setTempo: inst.setTempo ? (b, at) => guard('tempo', () => inst.setTempo!(b, at)) : undefined,
    probe: inst.probe
      ? () => {
          try {
            return inst.probe!() ?? null
          } catch {
            return null
          }
        }
      : undefined,
    dispose: () => {
      guard('dispose', () => inst.dispose())
      safety.dispose()
    },
  }
}
