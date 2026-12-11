// every recreated OP–1 field effect, in the order the field lists them.
import type { FxId, FxParams } from '../core/types'
import type { FxDef, RealFxId } from './types'
import { cwo } from './effects/cwo'
import { delay } from './effects/delay'
import { fazer } from './effects/fazer'
import { grid } from './effects/grid'
import { mother } from './effects/mother'
import { nitro } from './effects/nitro'
import { phone } from './effects/phone'
import { punch } from './effects/punch'
import { spring } from './effects/spring'
import { terminal } from './effects/terminal'

export const FX_DEFS: FxDef[] = [cwo, delay, fazer, grid, mother, nitro, phone, punch, spring, terminal]

export const FX_IDS: RealFxId[] = FX_DEFS.map((d) => d.id)

const BY_ID = new Map<string, FxDef>(FX_DEFS.map((d) => [d.id, d]))

/** null for 'none' or unknown ids */
export function getFxDef(id: FxId | string | null | undefined): FxDef | null {
  return id ? (BY_ID.get(id) ?? null) : null
}

export function defaultFxParams(id: FxId): FxParams {
  const d = getFxDef(id)
  return d ? [d.params[0].default, d.params[1].default, d.params[2].default, d.params[3].default] : [0.5, 0.5, 0.5, 0.5]
}

/** sanitise stored params (missing, wrong length, NaN) */
export function resolveFxParams(id: FxId, p: FxParams | null | undefined): FxParams {
  const d = defaultFxParams(id)
  if (!p || p.length !== 4) return d
  return p.map((v, i) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d[i])) as FxParams
}
