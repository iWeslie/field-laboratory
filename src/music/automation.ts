// automation lanes: filter sweeps into drops, encoder drift on T4, volume fades, tape-speed dips.
import type { AutomationLane, AutomationPoint, AutomationTarget, StyleId } from '../core/types'
import { STEPS_PER_BAR, clamp, endsOnDownbeat, q, type Ctx } from './ctx'
import type { Rng } from './rng'

type MakeId = () => string

/** sort, clamp and de-duplicate points (last write wins per step) */
function clean(points: AutomationPoint[], total: number): AutomationPoint[] {
  const byStep = new Map<number, AutomationPoint>()
  for (const p of points) {
    const step = q(clamp(p.step, 0, total))
    byStep.set(step, { step, value: q(clamp(p.value, 0, 1)), ...(p.curve ? { curve: p.curve } : {}) })
  }
  return [...byStep.values()].sort((a, b) => a.step - b.step)
}

function lane(
  id: string,
  trackIndex: number,
  target: AutomationTarget,
  points: AutomationPoint[],
  total: number,
): AutomationLane | null {
  const pts = clean(points, total)
  if (pts.length < 2) return null
  const moves = pts.some((p) => Math.abs(p.value - pts[0].value) > 0.01)
  return moves ? { id, trackIndex, target, points: pts } : null
}

const SWEEP_INTROS: StyleId[] = ['house', 'techno', 'dnb', 'synthwave']
const TAPE_STYLES: StyleId[] = ['lofi', 'boombap', 'synthwave', 'house', 'techno', 'dnb', 'glitch', 'citypop']
const SOFT_FADES: StyleId[] = ['ambient', 'lofi', 'synthwave', 'dnb', 'techno', 'house']

/** master low-pass: opens through builds, dips in breaks, rises through dj-style intros */
function filterLane(ctx: Ctx, rng: Rng): AutomationPoint[] {
  const pts: AutomationPoint[] = [{ step: 0, value: 1, curve: 'hold' }]
  ctx.sections.forEach((sec, i) => {
    const a = sec.startBar * STEPS_PER_BAR
    const b = sec.endBar * STEPS_PER_BAR
    if (sec.name === 'build') {
      const from = 0.18 + rng.next() * 0.15
      pts.push({ step: a, value: from, curve: 'exp' }, { step: b - 1, value: 1, curve: 'hold' })
    } else if (i === 0 && sec.name === 'intro' && SWEEP_INTROS.includes(ctx.styleId)) {
      pts[0] = { step: 0, value: 0.3, curve: 'linear' }
      pts.push({ step: b - 1, value: 1, curve: 'hold' })
    } else if (sec.name === 'break' && ctx.styleId !== 'ambient') {
      pts.push(
        { step: a, value: 0.55 + rng.next() * 0.15, curve: 'linear' },
        { step: b - 1, value: 0.9, curve: 'linear' },
        { step: b, value: 1, curve: 'hold' },
      )
    }
  })
  return pts
}

/** slow random walk for the blue encoder of T4, one point every 8 bars */
function encoderDrift(ctx: Ctx, start: number, rng: Rng): AutomationPoint[] {
  const pts: AutomationPoint[] = []
  let v = start
  for (let bar = 0; bar <= ctx.bars; bar += 8) {
    pts.push({ step: Math.min(bar, ctx.bars) * STEPS_PER_BAR, value: v, curve: 'linear' })
    const sec = ctx.sections.find((s) => bar >= s.startBar && bar < s.endBar)
    const target = sec ? 0.3 + sec.energy * 0.5 : v
    v = clamp(v + (target - v) * 0.5 + rng.jitter() * 0.12, 0.15, 0.9)
  }
  return pts
}

function volumeLane(ctx: Ctx): AutomationPoint[] {
  const total = ctx.bars * STEPS_PER_BAR
  const first = ctx.sections[0]
  const last = ctx.sections[ctx.sections.length - 1]
  const soft = SOFT_FADES.includes(ctx.styleId)
  const pts: AutomationPoint[] = []
  if (first && first.name === 'intro') {
    const len = Math.min(first.endBar - first.startBar, soft ? 4 : 2) * STEPS_PER_BAR
    pts.push({ step: 0, value: soft ? 0 : 0.45, curve: 'linear' }, { step: len, value: 1, curve: 'hold' })
  } else {
    pts.push({ step: 0, value: 1, curve: 'hold' })
  }
  if (last && last.name === 'outro') {
    const len = Math.min(last.endBar - last.startBar, soft ? 8 : 4) * STEPS_PER_BAR
    if (endsOnDownbeat(ctx)) {
      // the drums end on one big downbeat: dip gently and let the hit and crash ring at near-full level
      if (len > STEPS_PER_BAR)
        pts.push(
          { step: total - len, value: 1, curve: 'linear' },
          { step: total - STEPS_PER_BAR, value: 0.8, curve: 'hold' },
        )
    } else {
      pts.push({ step: total - len, value: 1, curve: 'linear' }, { step: total, value: 0, curve: 'hold' })
    }
  }
  return pts
}

/** the tape slows for a beat right before a drop, then snaps back */
function tapeLane(ctx: Ctx): AutomationPoint[] {
  const pts: AutomationPoint[] = [{ step: 0, value: 1, curve: 'hold' }]
  ctx.sections.forEach((sec, i) => {
    if (i === 0) return
    const prev = ctx.sections[i - 1]
    const big =
      sec.name === 'drop' ||
      (sec.name === 'chorus' && prev.name === 'build') ||
      (ctx.styleId === 'lofi' && prev.name === 'break')
    if (!big) return
    const at = sec.startBar * STEPS_PER_BAR
    pts.push(
      { step: at - 8, value: 1, curve: 'linear' },
      { step: at - 0.5, value: 0.55, curve: 'hold' },
      { step: at, value: 1, curve: 'hold' },
    )
  })
  return pts
}

/** slow pad breathing for ambient (T3 filter) */
function padBreath(ctx: Ctx, rng: Rng): AutomationPoint[] {
  const pts: AutomationPoint[] = []
  for (let bar = 0; bar <= ctx.bars; bar += 4) {
    pts.push({ step: bar * STEPS_PER_BAR, value: 0.55 + 0.3 * Math.sin(bar / 6 + rng.next()), curve: 'linear' })
  }
  return pts
}

export function generateAutomation(ctx: Ctx, t4Blue: number, rng: Rng, makeId: MakeId): AutomationLane[] {
  const total = ctx.bars * STEPS_PER_BAR
  const lanes: (AutomationLane | null)[] = [
    lane(makeId(), -1, { kind: 'filter' }, filterLane(ctx, rng.fork('filter')), total),
    lane(makeId(), 3, { kind: 'encoder', encoder: 'blue' }, encoderDrift(ctx, t4Blue, rng.fork('blue')), total),
    lane(makeId(), -1, { kind: 'volume' }, volumeLane(ctx), total),
    TAPE_STYLES.includes(ctx.styleId) ? lane(makeId(), -1, { kind: 'tapeSpeed' }, tapeLane(ctx), total) : null,
    ctx.styleId === 'ambient' ? lane(makeId(), 2, { kind: 'filter' }, padBreath(ctx, rng.fork('breath')), total) : null,
  ]
  return lanes.filter((l): l is AutomationLane => l !== null)
}
