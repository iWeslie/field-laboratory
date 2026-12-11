// the sequencers' memory: synth and drum mode each keep their own seven sequencers (manual p.47: separate types
// and memory). the stored notes and settings persist like the rest of the device ([M p.5]); the run state does
// not. which one is selected and whether it is on lives in the device model (model.ts InstrumentModel).
import { ArpEngine, arpDefaults, type ArpData } from './arpeggio'
import { SEQ_IDS, type Engine, type SeqId } from './common'
import { EndlessEngine, endlessDefaults, type EndlessData } from './endless'
import { FingerEngine, fingerDefaults, type FingerData } from './finger'
import { HoldEngine, holdDefaults, type HoldData } from './hold'
import { PatternEngine, patternDefaults, type PatternData } from './pattern'
import { SketchEngine, sketchDefaults, type SketchData } from './sketch'
import { TombolaEngine, tombolaDefaults, type TombolaData } from './tombola'

export type SeqMode = 'synth' | 'drum'

export interface SeqSet {
  arpeggio: ArpEngine
  endless: EndlessEngine
  finger: FingerEngine
  hold: HoldEngine
  pattern: PatternEngine
  sketch: SketchEngine
  tombola: TombolaEngine
}

interface Stored {
  arpeggio?: ArpData
  endless?: EndlessData
  finger?: FingerData
  hold?: HoldData
  pattern?: PatternData
  sketch?: SketchData
  tombola?: TombolaData
}

const KEY = 'field-lab-seq'
const VERSION = 1

/** a stored object only replaces the defaults when it has every default field of the same type */
function fit<T extends object>(def: T, v: unknown): T {
  if (!v || typeof v !== 'object') return def
  const o = v as Record<string, unknown>
  for (const [k, d] of Object.entries(def)) {
    if (!(k in o)) return def
    if (Array.isArray(d) !== Array.isArray(o[k]) || typeof d !== typeof o[k]) return def
  }
  return { ...def, ...(o as Partial<T>) }
}

export function freshSet(mode: SeqMode, stored: Stored = {}): SeqSet {
  const drum = mode === 'drum'
  return {
    arpeggio: new ArpEngine(fit(arpDefaults(), stored.arpeggio)),
    endless: new EndlessEngine(fit(endlessDefaults(), stored.endless)),
    finger: new FingerEngine(fit(fingerDefaults(drum), stored.finger)),
    hold: new HoldEngine(fit(holdDefaults(), stored.hold)),
    pattern: new PatternEngine(fit(patternDefaults(), stored.pattern)),
    sketch: new SketchEngine(fit(sketchDefaults(), stored.sketch)),
    tombola: new TombolaEngine(fit(tombolaDefaults(), stored.tombola)),
  }
}

function storage(): Storage | null {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') return localStorage
  } catch {
    /* blocked */
  }
  return null
}

function load(): Record<SeqMode, Stored> {
  try {
    const raw = storage()?.getItem(KEY)
    if (!raw) return { synth: {}, drum: {} }
    const v = JSON.parse(raw) as { v?: number; synth?: Stored; drum?: Stored }
    if (v.v !== VERSION) return { synth: {}, drum: {} }
    return { synth: v.synth ?? {}, drum: v.drum ?? {} }
  } catch {
    return { synth: {}, drum: {} }
  }
}

const initial = load()
export const sets: Record<SeqMode, SeqSet> = {
  synth: freshSet('synth', initial.synth),
  drum: freshSet('drum', initial.drum),
}

let saveTimer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()
/** bumps on every stored change (tests, screens that cache) */
export let revision = 0

function dump(set: SeqSet): Stored {
  const out: Record<string, unknown> = {}
  for (const id of SEQ_IDS) out[id] = set[id].data
  return out as Stored
}

export function saveNow(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
  try {
    storage()?.setItem(KEY, JSON.stringify({ v: VERSION, synth: dump(sets.synth), drum: dump(sets.drum) }))
  } catch {
    /* full / blocked */
  }
}

function changed(): void {
  revision++
  for (const f of listeners) f()
  if (!storage()) return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(saveNow, 400)
}

for (const mode of ['synth', 'drum'] as const) for (const id of SEQ_IDS) sets[mode][id].onChange = changed

export function onSeqChange(f: () => void): () => void {
  listeners.add(f)
  return () => listeners.delete(f)
}

export function engineOf(mode: SeqMode, id: SeqId): Engine {
  return sets[mode][id] as Engine
}

/** back to the factory memory (tests) */
export function resetSeqMemory(): void {
  for (const mode of ['synth', 'drum'] as const) {
    const fresh = freshSet(mode)
    for (const id of SEQ_IDS) {
      const e = fresh[id] as Engine
      e.onChange = changed
      ;(sets[mode] as unknown as Record<SeqId, Engine>)[id] = e
    }
  }
  revision++
}
