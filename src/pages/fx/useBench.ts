// the bench's live state: which slot it owns, the four params, a/b bypass, encoder recency, the screen feed.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FxParams } from '../../core/types'
import { bus } from '../../core/bus'
import { transport } from '../../audio/transport'
import { fxInputLevel, fxProbe, getFx, setFxBypass, setFxParams, type FxTarget } from '../../audio/fxapi'
import { defaultFxParams, resolveFxParams } from '../../fx/registry'
import type { FxDef } from '../../fx/types'
import { benchApply, benchRestore, retargetExternal, inputTrack, sendFxCC } from './bench'
import type { ScreenFeed } from './screen'

/** last params per effect for this session, so hopping between effects keeps your settings */
const lastParams = new Map<string, FxParams>()
const TOUCH_MS = 1500

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

function initialParams(def: FxDef, target: FxTarget): FxParams {
  try {
    const slot = getFx(target)
    if (slot.id === def.id) return resolveFxParams(def.id, slot.params)
  } catch {
    /* fxapi not ready */
  }
  return lastParams.get(def.id) ?? defaultFxParams(def.id)
}

export interface Bench {
  target: FxTarget
  setTarget: (t: FxTarget) => void
  params: FxParams
  /** live params (for timers and gestures, never stale) */
  get: () => FxParams
  /** turn one encoder (0..1). marks it touched, mirrors to midi */
  setParam: (i: number, v: number) => void
  /** jump to a whole set (preset). every encoder counts as touched */
  setAll: (p: FxParams) => void
  bypass: boolean
  setBypass: (on: boolean) => void
  /** per-frame screen data (cheap, no react) */
  feed: () => ScreenFeed
  /** current tempo of whatever plays (120 when nothing does) */
  bpm: () => number
}

export function useBench(def: FxDef, initialTarget: FxTarget): Bench {
  const [target, setTargetState] = useState<FxTarget>(initialTarget)
  const [bypass, setBypassState] = useState(false)
  const [st, setSt] = useState(() => ({ id: def.id, params: initialParams(def, initialTarget) }))
  let params = st.params
  if (st.id !== def.id) {
    params = initialParams(def, target)
    setSt({ id: def.id, params })
  }

  const live = useRef({ def, target, params, bypass })
  live.current = { def, target, params, bypass }
  const touchedAt = useRef<[number, number, number, number]>([-1e9, -1e9, -1e9, -1e9])
  const feedBuf = useRef<ScreenFeed>({
    params: [0.5, 0.5, 0.5, 0.5],
    touched: [0, 0, 0, 0],
    level: 0,
    probe: null,
    bpm: 120,
    playing: false,
    master: false,
  })

  // the slot is the bench's while the page is open: give it back on target change / leave
  useEffect(() => () => benchRestore(target), [target])
  // put this effect into the slot (also after an effect hop)
  useEffect(() => {
    const l = live.current
    benchApply(l.target, l.def.id, l.params, l.bypass)
    retargetExternal(inputTrack(l.target))
  }, [def.id, target])
  // playback (re)configures the slots from its song: take ours back as soon as it starts
  useEffect(
    () =>
      bus.on('transport:state', ({ playing }) => {
        if (!playing) return
        window.setTimeout(() => {
          const l = live.current
          benchApply(l.target, l.def.id, l.params, l.bypass)
        }, 0)
      }),
    [],
  )

  const commit = useCallback((next: FxParams, ramp?: number) => {
    const l = live.current
    lastParams.set(l.def.id, next)
    live.current = { ...l, params: next }
    setSt({ id: l.def.id, params: next })
    try {
      setFxParams(l.target, next, ramp)
    } catch {
      /* fxapi not ready */
    }
  }, [])

  const setParam = useCallback(
    (i: number, v: number) => {
      const l = live.current
      const c = clamp01(v)
      if (i < 0 || i > 3 || l.params[i] === c) return
      const next = [...l.params] as FxParams
      next[i] = c
      touchedAt.current[i] = performance.now()
      commit(next)
      sendFxCC(l.target, i, c)
    },
    [commit],
  )

  const setAll = useCallback(
    (p: FxParams) => {
      const l = live.current
      const next = resolveFxParams(l.def.id, p)
      const now = performance.now()
      for (let i = 0; i < 4; i++) {
        touchedAt.current[i] = now - i * 120
        sendFxCC(l.target, i, next[i])
      }
      commit(next, 0.08)
    },
    [commit],
  )

  const setBypass = useCallback((on: boolean) => {
    setBypassState(on)
    live.current = { ...live.current, bypass: on }
    try {
      setFxBypass(live.current.target, on)
    } catch {
      /* fxapi not ready */
    }
  }, [])

  const setTarget = useCallback((t: FxTarget) => setTargetState(t), [])
  const get = useCallback(() => live.current.params, [])

  const bpm = useCallback(() => {
    try {
      return transport.song?.bpm ?? 120
    } catch {
      return 120
    }
  }, [])

  const feed = useCallback((): ScreenFeed => {
    const l = live.current
    const f = feedBuf.current
    const now = performance.now()
    for (let i = 0; i < 4; i++) f.touched[i] = Math.max(0, 1 - (now - touchedAt.current[i]) / TOUCH_MS)
    f.params = l.params
    f.master = l.target === 'master'
    f.bypass = l.bypass
    f.bpm = bpm()
    try {
      f.playing = transport.playing
      f.level = clamp01(fxInputLevel(l.target))
      f.probe = l.bypass ? null : fxProbe(l.target, l.def.id)
    } catch {
      f.playing = false
      f.level = 0
      f.probe = null
    }
    return f
  }, [bpm])

  useLayoutEffect(() => {
    feedBuf.current.params = params
  }, [params])

  return { target, setTarget, params, get, setParam, setAll, bypass, setBypass, feed, bpm }
}
