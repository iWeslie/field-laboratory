// live target: the field plays ONE focused track (monotimbral over midi). a beat before each section the
// player switches sound (focus → program change), lands on the engine page and works the encoders along the
// song's automation, dips into fx / envelope / mixer / master pages, mutes and pulls tape tricks.
//
// device bridge semantics this relies on: mode / track actions flash their own keys; in synth / drum mode a
// track action picks the page (T1 engine, T2 envelope, T3 fx, T4 lfo), in mixer mode T1 levels, T2 eq,
// T3 master fx; a focus action puts the screen on the new sound's engine page; master actions pull the screen
// to the master page.
import { ENCODER_LABEL, ENCODERS } from '../core/types'
import type { DeviceMode, EncoderColor, EncoderPage, FxId, SectionName, TrackKind } from '../core/types'
import {
  HOMING_STEPS,
  fxHome,
  gestureTwists,
  masterFxDef,
  masterHome,
  pageHome,
  pickGesture,
  trackFxDef,
} from './fxmoves'
import { dice, type Dice } from './prng'
import {
  TRACK_IDS,
  clamp01,
  cleanPoints,
  engineLabel,
  filterEncoder,
  laneValue,
  releaseEncoder,
  tName,
  type Idx,
} from './sheet'
import {
  BAR,
  LINE_GAP,
  MASTER_BASE,
  PAGE_BASE,
  dipBefore,
  easeIn,
  eqLane,
  isDropLike,
  laneMoves,
  preroll,
  ramp,
  type Ctx,
  type Sec,
} from './stage'

type VisitKind = 'fx' | 'envelope' | 'mixer' | 'master' | 'eq' | 'tape' | 'sequencer' | 'tempo'

interface Visit {
  kind: VisitKind
  from: number
  to: number
  content?: (v: Visit) => void
}

/** a stretch of song where one track is the device's live instrument */
interface Win {
  k: number
  sec: Sec
  track: Idx
  from: number
  to: number
  /** start of the entry press sequence (synth/drum → T1), null when the same sound simply carries on */
  pressAt: number | null
  compressed: boolean
  bodyFrom: number
  /** the body ends here: a tape trick, the next press sequence or the finale */
  tailFrom: number
  /** whatever happens at tailFrom moves the screen anyway (no need to step back to the engine page) */
  tailChangesView: boolean
  visits: Visit[]
  /** engine-page gestures, emitted in window order */
  gestures: (() => void)[]
  /** encoders a gesture owns in this window (nudges keep off them) */
  reserved: Set<EncoderColor>
}

interface Tail {
  trick: 'tapeStop' | 'reverse' | null
  /** step the trick key goes down */
  at: number
  /** steps the trick lasts */
  amount: number
  mute: Idx | null
  dropNext: boolean
}

/** a knob pushed away from where the sound lives; put back before the device leaves this sound */
interface Excursion {
  encoder: EncoderColor
  page: EncoderPage
  base: number
  /** keep it through the next downbeat when the same sound carries on (an opened filter into the drop) */
  keep: boolean
}

interface Knobs {
  values: Map<string, number>
  open: Excursion[][]
}

const PREFS: Record<SectionName, TrackKind[]> = {
  intro: ['drums', 'pad', 'chords', 'arp'],
  verse: ['bass', 'chords', 'pad'],
  chorus: ['lead', 'chords', 'arp'],
  build: ['lead', 'arp', 'pad'],
  drop: ['lead', 'drums', 'arp', 'bass'],
  break: ['pad', 'chords', 'arp'],
  bridge: ['chords', 'bass', 'pad'],
  outro: ['chords', 'pad', 'drums'],
}
const FILL_SECTIONS = new Set<SectionName>(['intro', 'verse', 'chorus', 'bridge'])
const PHRASE = 4 * BAR
/** nudges come in two-bar slots */
const SLOT = 2 * BAR

export function live(c: Ctx): void {
  const knobs: Knobs = { values: new Map(), open: [[], [], [], []] }
  const wins = planWindows(c)
  const tails = c.secs.map((sec) => planTail(c, sec, wins))
  layout(c, wins, tails)
  const swaps = planSwaps(c)

  // the device must already be on the right sound when the first note lands
  c.sheet.add(0, { type: 'focus', track: wins[0].track }, true)
  preroll(c, wins[0].track)

  for (const sec of c.secs) {
    const ws = wins.filter((w) => w.sec === sec)
    filterRides(c, ws)
    sectionGestures(c, knobs, sec, ws, tails, windowAt(wins, sec.to), swaps)
    muteFlicks(c, sec, ws)
    for (const w of ws) drumMoves(c, w)
  }

  wins.forEach((w, k) => {
    const prev = wins[k - 1]
    const changed = !prev || prev.track !== w.track
    if (prev && changed) c.sheet.add(w.from - 1, { type: 'focus', track: w.track })
    if (w.pressAt !== null) pressInto(c, w, changed, k === 0)
    emitVisits(c, w)
    for (const g of w.gestures) g()
    follow(c, knobs, w)
    closeWindow(c, knobs, w, wins[k + 1])
  })

  c.secs.forEach((sec, i) => emitTail(c, sec, tails[i]))
  emitSwaps(c, swaps)
}

// ---------------------------------------------------------------- windows

/** which track the player features in each section (sometimes two per long section) */
function planWindows(c: Ctx): Win[] {
  const wins: Win[] = []
  let prev: Idx | null = null
  for (const sec of c.secs) {
    const r = dice(c.seed, 'focus', sec.i)
    const first = featured(c, sec, sec.from, sec.to, prev, r, null) ?? prev ?? 0
    let split: number | null = null
    let second: Idx | null = null
    if (sec.bars >= 8 && r.chance(c.flair * 0.6)) {
      const at = sec.from + Math.floor(sec.bars / 2) * BAR
      second = featured(c, sec, at, sec.to, first, r, first)
      if (second !== null) split = at
    }
    wins.push(blankWin(wins.length, sec, first, sec.from, split ?? sec.to))
    if (split !== null && second !== null) wins.push(blankWin(wins.length, sec, second, split, sec.to))
    prev = wins[wins.length - 1].track
  }
  return wins
}

function blankWin(k: number, sec: Sec, track: Idx, from: number, to: number): Win {
  return {
    k,
    sec,
    track,
    from,
    to,
    pressAt: null,
    compressed: false,
    bodyFrom: from,
    tailFrom: to,
    tailChangesView: true,
    visits: [],
    gestures: [],
    reserved: new Set(),
  }
}

function featured(
  c: Ctx,
  sec: Sec,
  from: number,
  to: number,
  prev: Idx | null,
  r: Dice,
  exclude: Idx | null,
): Idx | null {
  const tracks = c.song.tracks
  const plays = (t: Idx): boolean => c.notes.empty || c.notes.has(t, from, to)
  const ok = (t: Idx): boolean => t !== exclude && !tracks[t].muted
  const cands: Idx[] = []
  for (const kind of PREFS[sec.name] ?? PREFS.verse) {
    for (const t of TRACK_IDS) if (tracks[t].kind === kind && ok(t) && plays(t) && !cands.includes(t)) cands.push(t)
  }
  if (!cands.length) {
    const busiest = TRACK_IDS.filter((t) => ok(t) && plays(t)).sort(
      (a, b) => c.notes.count(b, from, to) - c.notes.count(a, from, to),
    )
    cands.push(...busiest)
  }
  if (!cands.length) return null
  if (cands.length === 1) return cands[0]
  return r.chance(cands[0] === prev ? 0.5 : 0.68) ? cands[0] : cands[1]
}

function windowAt(wins: Win[], step: number): Win | undefined {
  return wins.find((w) => step >= w.from && step < w.to)
}

/** transition moves at the end of a section: a tape trick into the next one, a mute a bar before a drop */
function planTail(c: Ctx, sec: Sec, wins: Win[]): Tail {
  const E = sec.to
  const none: Tail = { trick: null, at: E - 4, amount: 4, mute: null, dropNext: false }
  const next = c.secs[sec.i + 1]
  if (!next) return none
  const r = dice(c.seed, 'tail', sec.i)
  const tail: Tail = { ...none, dropNext: isDropLike(next, sec) }
  const len = E - sec.from
  if (c.tricks && len >= BAR) {
    // the song's own tape stop (a tape-speed dip) is always played by hand
    const dip = dipBefore(c, E)
    if (dip && dip.start - 4 >= sec.from + 4) {
      tail.trick = 'tapeStop'
      tail.at = dip.start
      tail.amount = Math.min(8, Math.max(2, Math.round(E - dip.start)))
    } else if ((tail.dropNext || sec.name === 'break') && !songStopSoon(c, E) && r.chance(0.3 + c.flair * 0.5)) {
      tail.trick = 'tapeStop'
    } else if (!tail.dropNext && FILL_SECTIONS.has(sec.name) && r.chance(c.flair * 0.3)) {
      tail.trick = 'reverse'
    }
  }
  if (tail.dropNext && c.flair > 0.4 && len >= 2 * BAR && r.chance(0.4 + c.flair * 0.6)) {
    const busy = new Set<Idx | undefined>([windowAt(wins, E - 1)?.track, windowAt(wins, next.from)?.track])
    for (const kind of ['bass', 'chords', 'pad'] as TrackKind[]) {
      const t = TRACK_IDS.find(
        (x) =>
          c.song.tracks[x].kind === kind && !busy.has(x) && !c.song.tracks[x].muted && c.notes.has(x, E - BAR, E + BAR),
      )
      if (t !== undefined) {
        tail.mute = t
        break
      }
    }
  }
  return tail
}

/** the song stops its own tape within the next eight bars: no extra one by hand */
function songStopSoon(c: Ctx, E: number): boolean {
  return c.dips.some((d) => d.end > E + 1 && d.end <= E + 8 * BAR)
}

/** press timing, body bounds and hand-offs between windows */
function layout(c: Ctx, wins: Win[], tails: Tail[]): void {
  wins.forEach((w, k) => {
    const prev = wins[k - 1]
    if (k === 0) {
      w.pressAt = 4
      w.bodyFrom = Math.min(w.to, 7)
      return
    }
    const trickBefore = w.from === w.sec.from && w.sec.i > 0 && tails[w.sec.i - 1].trick !== null
    if (prev.track !== w.track || trickBefore) {
      w.compressed = trickBefore
      w.pressAt = Math.max(prev.from + 1, w.from - (trickBefore ? 2 : 4))
    }
    w.bodyFrom = w.from
  })
  wins.forEach((w, k) => {
    const next = wins[k + 1]
    const tail = w.to === w.sec.to ? tails[w.sec.i] : null
    if (!next) {
      w.tailFrom = c.L - 2
      w.tailChangesView = true
    } else if (tail?.trick) {
      w.tailFrom = tail.at - 4
      w.tailChangesView = true
    } else if (next.pressAt !== null) {
      w.tailFrom = next.pressAt
      w.tailChangesView = true
    } else {
      w.tailFrom = w.to
      w.tailChangesView = false
    }
    w.tailFrom = Math.max(w.bodyFrom, w.tailFrom)
  })
}

/** synth / drum key → T1 (engine page) → the engine name once the device is on that sound */
function pressInto(c: Ctx, w: Win, changed: boolean, first: boolean): void {
  if (w.pressAt === null) return
  const tr = c.song.tracks[w.track]
  const mode: DeviceMode = tr.kind === 'drums' ? 'drum' : 'synth'
  const d = w.compressed ? 0.5 : 1
  const at = w.pressAt
  c.sheet.add(at, { type: 'mode', mode })
  c.sheet.add(at + d, { type: 'track', track: 0 })
  c.sheet.add(changed && !first ? Math.max(at + d, w.from - 1) : at + d, {
    type: 'engine',
    track: w.track,
    engine: tr.engine,
  })
  if (!changed) return
  // the opening line owns the first bar; name the first sound right after it
  const when = first ? 1 + LINE_GAP : at
  c.voice.say(when, `${tName(w.track)} · ${tr.kind} · ${engineLabel(tr.engine)}.`, 5)
}

// ---------------------------------------------------------------- page visits

/** reserve a page visit inside a window's body; false when it doesn't fit */
function reserve(w: Win, kind: VisitKind, from: number, to: number, content?: (v: Visit) => void, minLen = 8): boolean {
  const a = Math.max(from, w.bodyFrom)
  const b = Math.min(to, w.tailFrom)
  if (b - a < minLen) return false
  if (w.visits.some((v) => a < v.to && v.from < b)) return false
  w.visits.push({ kind, from: a, to: b, content })
  return true
}

function enterVisit(c: Ctx, w: Win, v: Visit): void {
  const { sheet } = c
  const at = v.from
  switch (v.kind) {
    case 'fx':
      sheet.add(at, { type: 'track', track: 2 })
      sheet.add(at, { type: 'fx', track: w.track, fx: c.song.tracks[w.track].fx })
      break
    case 'envelope':
      sheet.add(at, { type: 'track', track: 1 })
      break
    case 'mixer':
      sheet.add(at, { type: 'mode', mode: 'mixer' })
      sheet.add(at + 0.5, { type: 'track', track: 0 })
      break
    case 'eq':
      sheet.add(at, { type: 'mode', mode: 'mixer' })
      sheet.add(at + 0.5, { type: 'track', track: 1 })
      sheet.add(at + 0.5, { type: 'screen', view: 'master' })
      break
    case 'master':
      sheet.add(at, { type: 'mode', mode: 'mixer' })
      sheet.add(at + 0.5, { type: 'track', track: 2 })
      sheet.add(at + 0.5, { type: 'screen', view: 'master' })
      break
    case 'tape':
      sheet.add(at, { type: 'mode', mode: 'tape' })
      break
    case 'sequencer':
      sheet.add(at, { type: 'screen', view: 'sequencer' })
      break
    case 'tempo':
      sheet.add(at, { type: 'screen', view: 'tempo' })
      break
  }
}

/** back to the instrument's engine page */
function exitVisit(c: Ctx, w: Win, v: Visit): void {
  let at = v.to
  if (v.kind === 'mixer' || v.kind === 'master' || v.kind === 'eq' || v.kind === 'tape') {
    c.sheet.add(at, { type: 'mode', mode: c.song.tracks[w.track].kind === 'drums' ? 'drum' : 'synth' })
    at += 0.5
  }
  c.sheet.add(at, { type: 'track', track: 0 })
}

function emitVisits(c: Ctx, w: Win): void {
  const vs = [...w.visits].sort((a, b) => a.from - b.from)
  vs.forEach((v, i) => {
    enterVisit(c, w, v)
    v.content?.(v)
    const next = vs[i + 1]
    const handedOff = (next !== undefined && next.from <= v.to) || (v.to >= w.tailFrom && w.tailChangesView)
    if (!handedOff) exitVisit(c, w, v)
  })
}

// ---------------------------------------------------------------- knobs

const knobKey = (t: Idx, page: EncoderPage, e: EncoderColor): string => `${t}:${page}:${e}`

function knob(c: Ctx, k: Knobs, t: Idx, page: EncoderPage, e: EncoderColor): number {
  const v = k.values.get(knobKey(t, page, e))
  if (v !== undefined) return v
  if (page === 'engine') return clamp01(c.song.tracks[t].encoders?.[e] ?? PAGE_BASE.engine)
  // effect pages rest where the song keeps its effect (fx: the track's patch fx, masterFx: the master's)
  return pageHome(c.song, page, t, e) ?? PAGE_BASE[page]
}

function turn(
  c: Ctx,
  k: Knobs,
  step: number,
  t: Idx,
  e: EncoderColor,
  value: number,
  seconds: number,
  page: EncoderPage,
): void {
  c.sheet.twist(step, e, value, seconds, page)
  k.values.set(knobKey(t, page, e), clamp01(value))
}

/** put pushed knobs back before the device leaves this sound (cc after a program change hits the next one) */
function closeWindow(c: Ctx, k: Knobs, w: Win, next: Win | undefined): void {
  const t = w.track
  const open = k.open[t]
  if (!open.length) return
  if (!next || next.track !== t) {
    const at = Math.max(w.bodyFrom, w.tailFrom - 0.5)
    for (const x of open) turn(c, k, at, t, x.encoder, x.base, 0.12, x.page)
    k.open[t] = []
    return
  }
  for (const x of open) if (!x.keep) turn(c, k, next.from, t, x.encoder, x.base, 0.15, x.page)
  k.open[t] = open.filter((x) => x.keep)
}

// ---------------------------------------------------------------- lanes + nudges

interface LaneTarget {
  encoder: EncoderColor
  page: EncoderPage
  points: ReturnType<typeof cleanPoints>
}

/** encoder lanes of track t (engine page), or its fx lane (fx page, orange = mix). filter lanes are not here:
 *  the midi routing plays them as the master eq, see filterRides */
function laneTargets(c: Ctx, t: Idx, page: 'engine' | 'fx'): LaneTarget[] {
  const out: LaneTarget[] = []
  for (const lane of Array.isArray(c.song.automation) ? c.song.automation : []) {
    if (!lane || lane.trackIndex !== t) continue
    let encoder: EncoderColor | null = null
    if (page === 'engine' && lane.target.kind === 'encoder') encoder = lane.target.encoder
    else if (page === 'fx' && lane.target.kind === 'fx') encoder = 'orange'
    if (!encoder || out.some((x) => x.encoder === encoder)) continue
    const points = cleanPoints(lane.points)
    if (points.length) out.push({ encoder, page, points })
  }
  return out
}

interface Key {
  s: number
  v: number
}

/** greedy line simplification: fewest keyframes within `tol`, segments at least `minLen` steps */
function simplify(pts: Key[], tol: number, minLen: number): Key[] {
  if (pts.length <= 2) return pts
  const out: Key[] = [pts[0]]
  let i0 = 0
  for (let j = 2; j < pts.length; j++) {
    const a = pts[i0]
    const b = pts[j]
    let ok = true
    for (let k = i0 + 1; k < j; k++) {
      const t = (pts[k].s - a.s) / (b.s - a.s)
      if (Math.abs(a.v + (b.v - a.v) * t - pts[k].v) > tol) {
        ok = false
        break
      }
    }
    if (!ok && pts[j - 1].s - a.s >= minLen) {
      out.push(pts[j - 1])
      i0 = j - 1
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

interface Twist {
  step: number
  encoder: EncoderColor
  value: number
  delta: number
}

const bigger = (a: Twist | null, b: Twist | null): Twist | null => (!a ? b : !b ? a : b.delta > a.delta ? b : a)

/** twist one encoder along an automation lane over [a, b) */
function followSpan(c: Ctx, k: Knobs, t: Idx, lane: LaneTarget, a: number, b: number): Twist | null {
  if (b - a < 2) return null
  const pts: Key[] = []
  for (let x = a; x < b; x += 1) pts.push({ s: x, v: clamp01(laneValue(lane.points, x)) })
  pts.push({ s: b, v: clamp01(laneValue(lane.points, b)) })
  const keys = simplify(pts, 0.04, 2)
  let cur = knob(c, k, t, lane.page, lane.encoder)
  let best: Twist | null = null
  let start = a
  // dial in to wherever the lane is when the hand arrives
  if (Math.abs(keys[0].v - cur) > 0.06) {
    turn(c, k, a, t, lane.encoder, keys[0].v, 0.15, lane.page)
    best = bigger(best, { step: a, encoder: lane.encoder, value: keys[0].v, delta: Math.abs(keys[0].v - cur) })
    cur = keys[0].v
    start = a + 0.5
  }
  for (let i = 1; i < keys.length; i++) {
    const p0 = keys[i - 1]
    const p1 = keys[i]
    if (Math.abs(p1.v - cur) < 0.015) continue
    const at = Math.max(p0.s, start)
    if (at >= p1.s) continue
    turn(c, k, at, t, lane.encoder, p1.v, (p1.s - at) * c.stepSec, lane.page)
    best = bigger(best, { step: at, encoder: lane.encoder, value: p1.v, delta: Math.abs(p1.v - cur) })
    cur = p1.v
  }
  return best
}

/** engine-page time of a window: the body minus page visits (a beat to settle after each) */
function freeSpans(w: Win): [number, number][] {
  const spans: [number, number][] = []
  let x = w.bodyFrom
  for (const v of [...w.visits].sort((a, b) => a.from - b.from)) {
    if (v.from > x) spans.push([x, v.from])
    x = Math.max(x, v.to + 1)
  }
  if (w.tailFrom > x) spans.push([x, w.tailFrom])
  return spans
}

/** follow the track's encoder lanes, then add the player's own small moves on the other knobs */
function follow(c: Ctx, k: Knobs, w: Win): void {
  const lanes = laneTargets(c, w.track, 'engine')
  const spans = freeSpans(w)
  let best: Twist | null = null
  for (const lane of lanes) for (const [a, b] of spans) best = bigger(best, followSpan(c, k, w.track, lane, a, b))
  const owned = new Set<EncoderColor>([...w.reserved, ...lanes.map((l) => l.encoder)])
  best = bigger(best, nudges(c, k, w, spans, owned))
  if (best && best.delta >= 0.15)
    c.voice.say(best.step, `${ENCODER_LABEL[best.encoder]} → ${Math.round(best.value * 100)}.`, 3)
}

/** every two bars, maybe lean on one knob of the sound and bring it home (synth tracks only: the drum engine
 *  page is per-key pitch / loop points, not something to ride) */
function nudges(c: Ctx, k: Knobs, w: Win, spans: [number, number][], owned: Set<EncoderColor>): Twist | null {
  const t = w.track
  if (c.song.tracks[t].kind === 'drums' || c.flair <= 0) return null
  const free = ENCODERS.filter((e) => !owned.has(e))
  if (!free.length) return null
  const r = dice(c.seed, 'nudge', w.k)
  let best: Twist | null = null
  let last: EncoderColor | null = null
  for (const [a, b] of spans) {
    for (let p = a; p + SLOT <= b; p += SLOT) {
      if (!r.chance(0.25 + c.flair * 0.45)) continue
      // a different knob than last time when there is a choice
      const pool = free.length > 1 ? free.filter((e) => e !== last) : free
      const e = r.pick(pool)
      last = e
      const home = knob(c, k, t, 'engine', e)
      const size = r.range(0.08, 0.2) * (0.6 + c.flair * 0.6)
      const up = home + size <= 0.95 && (home - size < 0.05 || r.chance(0.5))
      const value = clamp01(up ? home + size : home - size)
      const t0 = p + r.int(1, 4)
      const out = r.int(4, 10)
      const back = t0 + out + r.int(2, 8)
      const ret = Math.max(2, Math.min(8, p + SLOT - 1 - back))
      if (back + ret > p + SLOT) continue
      turn(c, k, t0, t, e, value, out * c.stepSec, 'engine')
      turn(c, k, back, t, e, home, ret * c.stepSec, 'engine')
      best = bigger(best, { step: t0, encoder: e, value, delta: Math.abs(value - home) })
    }
  }
  return best
}

// ---------------------------------------------------------------- section gestures

/** filter sweeps the device hears as its master eq (master lane, or the live track's): the player is seen
 *  starting them on the eq page (two bars at most, then back to the sound). no cues of its own: the automation
 *  already drives eq high. */
function filterRides(c: Ctx, ws: Win[]): void {
  for (const w of ws) {
    const lane = eqLane(c, w.track)
    if (!lane) continue
    for (const m of laneMoves(lane, w.bodyFrom, w.tailFrom)) {
      const to = Math.min(m.to + 1, m.from + 2 * BAR)
      reserve(w, 'eq', m.from - 1, to, (v) => c.voice.say(v.from, m.rising ? 'filter up.' : 'filter down.', 4))
    }
  }
}

/** long, loud sections: pull a supporting track out for the last half bar of a phrase, back on the one */
function muteFlicks(c: Ctx, sec: Sec, ws: Win[]): void {
  if ((sec.name !== 'drop' && sec.name !== 'chorus') || sec.bars < 8 || c.flair <= 0.2) return
  const r = dice(c.seed, 'flick', sec.i)
  // the last phrase belongs to the transition
  for (let p = sec.from + PHRASE; p < sec.to - PHRASE / 2; p += PHRASE) {
    if (!r.chance(c.flair * 0.45)) continue
    const live = windowAt(ws, p - 1)?.track
    let pick: Idx | undefined
    for (const kind of ['bass', 'chords', 'lead', 'pad', 'arp'] as TrackKind[]) {
      pick = TRACK_IDS.find(
        (t) => t !== live && c.song.tracks[t].kind === kind && !c.song.tracks[t].muted && c.notes.has(t, p - 8, p + 8),
      )
      if (pick !== undefined) break
    }
    if (pick === undefined) continue
    c.sheet.add(p - 8, { type: 'mute', track: pick, muted: true })
    c.sheet.add(p, { type: 'mute', track: pick, muted: false })
    c.voice.say(p - 8, `${c.song.tracks[pick].kind} out.`, 4)
  }
}

/** drum windows have no engine knobs worth riding: hop to the fx page and lean on the drum fx instead */
function drumMoves(c: Ctx, w: Win): void {
  const tr = c.song.tracks[w.track]
  if (tr.kind !== 'drums' || !tr.fx || tr.fx === 'none' || c.flair <= 0) return
  const r = dice(c.seed, 'drums', w.k)
  const g = dice(c.seed, 'drumfx', w.k)
  const k: Knobs = { values: new Map(), open: [[], [], [], []] }
  for (let p = w.from; p + PHRASE <= w.to; p += PHRASE) {
    if (!r.chance(0.35 + c.flair * 0.45)) continue
    const from = p + BAR - 4
    const e: EncoderColor = r.chance(0.5) ? 'white' : 'orange'
    // one of the effect's own gestures, or a lean on one knob and back
    if (g.chance(0.55) && fxGesture(c, k, w, 'fx', from, from + 2 * BAR, g, 2)) continue
    reserve(w, 'fx', from, from + 2 * BAR, (v) => {
      const base = knob(c, k, w.track, 'fx', e)
      const peak = clamp01(base + r.range(0.2, 0.35))
      const mid = Math.round((v.from + v.to) / 2)
      c.sheet.twist(v.from + 0.5, e, peak, (mid - v.from - 0.5) * c.stepSec, 'fx')
      c.sheet.twist(mid + 2, e, base, Math.max(0.1, (v.to - mid - 3) * c.stepSec), 'fx')
      c.voice.say(v.from, `${tr.fx} · ${ENCODER_LABEL[e]} → ${Math.round(peak * 100)}.`, 2)
    })
  }
}

function sectionGestures(
  c: Ctx,
  k: Knobs,
  sec: Sec,
  ws: Win[],
  tails: Tail[],
  after: Win | undefined,
  swaps: Swap[],
): void {
  if (!ws.length) return
  const r = dice(c.seed, 'gesture', sec.i)
  const prev = c.secs[sec.i - 1]
  const first = ws[0]
  const last = ws[ws.length - 1]
  const S = sec.from
  const E = sec.to
  const half = S + Math.max(1, Math.floor(sec.bars / 2)) * BAR
  const dropLike = isDropLike(sec, prev)
  // a filter sweep already carries the end of this section
  let preDropDone = last.visits.some((v) => v.kind === 'eq' && v.to >= last.tailFrom - 4)

  if (dropLike) c.voice.say(S, 'drop.', 9, 'accent')
  else if (prev?.name === 'break') c.voice.say(S, 'back in.', 6, 'accent')

  switch (sec.name) {
    case 'build': {
      // the master moment of a build: the fx1 riser, or (with a master effect) one of its own gestures
      if (c.flair > 0.1 && r.chance(0.35 + c.flair * 0.6)) {
        const m = dice(c.seed, 'buildfx', sec.i)
        const from = Math.max(S, E - 2 * BAR)
        if (m.chance(0.5) && fxGesture(c, k, last, 'masterFx', from, E, m, 4, swaps)) preDropDone = true
        else if (masterSweep(c, last, from, E, after)) preDropDone = true
      }
      if (sec.bars >= 4 && r.chance(c.flair * 0.8)) mixerRide(c, windowAt(ws, half) ?? first, half, E, r)
      filterOpen(c, k, first, r)
      break
    }
    case 'drop':
      if (r.chance(0.2 + c.flair * 0.7)) releaseDip(c, k, first, S + 2)
      break
    case 'break':
      if (c.tricks && sec.bars >= 2 && r.chance(0.25 + c.flair * 0.5))
        loopTrick(c, windowAt(ws, half - 4) ?? first, half - 4)
      breakFx(c, k, sec, ws, swaps)
      break
    case 'outro':
      if (sec.i === c.secs.length - 1 && r.chance(0.5 + c.flair * 0.5)) {
        fadeOut(c, last, Math.max(S + Math.min(BAR, (E - S) / 4), E - 8 * BAR))
        break
      }
      fills(c, sec, ws, r)
      break
    default:
      if (dropLike && r.chance(0.2 + c.flair * 0.5)) releaseDip(c, k, first, S + 2)
      else fills(c, sec, ws, r)
      break
  }

  if (tails[sec.i].dropNext && !preDropDone && c.flair > 0.15 && r.chance(c.flair * 0.8))
    fxSwell(c, k, last, Math.max(S, E - 2 * BAR))
}

/** verse / chorus / intro colour: a short fx page visit, the odd sequencer or metronome flash */
function fills(c: Ctx, sec: Sec, ws: Win[], r: Dice): void {
  const S = sec.from
  if (sec.bars >= 4 && r.chance(c.flair * 0.35)) {
    const w = windowAt(ws, S + BAR) ?? ws[0]
    fxVisit(c, w, Math.max(w.from, S + BAR))
  }
  if (r.chance(c.flair * 0.3)) {
    const w = r.pick(ws)
    const bars = Math.max(1, Math.floor((w.to - w.from) / BAR))
    const at = w.from + r.int(0, bars - 1) * BAR + 8
    const kind: VisitKind = r.chance(0.5) ? 'sequencer' : 'tempo'
    reserve(w, kind, at, at + 4, (v) => c.voice.say(v.from, kind === 'sequencer' ? 'sequencer.' : 'click.', 1), 4)
  }
}

/** master fx 1 climbs through the end of the build (only while the master page is up), released on the
 *  downbeat */
function masterSweep(c: Ctx, w: Win, from: number, E: number, after: Win | undefined): boolean {
  return reserve(w, 'master', from, w.tailFrom, (v) => {
    const base = MASTER_BASE.fx1
    const end = Math.max(v.from + 2, v.to - 1)
    for (let x = v.from + 1; x <= end; x += 2)
      c.sheet.master(x, 'fx1', base + (0.88 - base) * easeIn((x - v.from) / (end - v.from)))
    c.voice.say(v.from, 'master · fx1.', 3)
    // the song ends here: the stop restores it
    if (E >= c.L || !after) return
    c.sheet.master(E, 'fx1', base)
    // a master move pulls the screen to the master page: keep the instrument the drop is played on
    c.sheet.add(E, { type: 'screen', view: c.song.tracks[after.track].kind === 'drums' ? 'drum' : 'synth' })
  })
}

/** mixer page: push a supporting track up into the drop */
function mixerRide(c: Ctx, w: Win, at: number, E: number, r: Dice): void {
  const pool = TRACK_IDS.filter((t) => t !== w.track && !c.song.tracks[t].muted && c.notes.has(t, at, E))
  if (!pool.length) return
  const t = pool.includes(0) ? 0 : r.pick(pool)
  reserve(w, 'mixer', at, at + BAR, (v) => {
    const base = c.initVol[t]
    ramp(c, t, v.from + 1, v.from + 9, base, Math.min(1, base + 0.15), 2)
    c.sheet.volume(E, t, base)
    c.voice.say(v.from, `mixer. ${tName(t)} up.`, 3)
  })
}

/** the slow filter open across a build (only when no lane already drives that knob) */
function filterOpen(c: Ctx, k: Knobs, w: Win, r: Dice): void {
  const t = w.track
  const tr = c.song.tracks[t]
  if (tr.kind === 'drums') return
  const enc = filterEncoder(tr)
  if (laneTargets(c, t, 'engine').some((x) => x.encoder === enc) || !r.chance(0.3 + c.flair * 0.7)) return
  const nextVisit = w.visits.filter((v) => v.from >= w.bodyFrom).reduce((m, v) => Math.min(m, v.from), Infinity)
  const a = w.bodyFrom + 1
  const b = Math.min(w.tailFrom, nextVisit) - 1
  if (b - a < 8) return
  w.reserved.add(enc)
  w.gestures.push(() => {
    const cur = knob(c, k, t, 'engine', enc)
    const low = Math.min(cur, 0.22)
    if (cur - low > 0.05) turn(c, k, a, t, enc, low, 0.2, 'engine')
    turn(c, k, a + 1, t, enc, 0.9, (b - a - 1) * c.stepSec, 'engine')
    k.open[t].push({ encoder: enc, page: 'engine', base: cur, keep: true })
    c.voice.say(a + 1, `${ENCODER_LABEL[enc]} → 90.`, 3)
  })
}

/** envelope page: shorten the release so the drop punches */
function releaseDip(c: Ctx, k: Knobs, w: Win, at: number): void {
  const t = w.track
  const enc = releaseEncoder(c.song.tracks[t])
  reserve(w, 'envelope', at, at + BAR, (v) => {
    const base = knob(c, k, t, 'envelope', enc)
    turn(c, k, v.from + 0.5, t, enc, 0.15, 0.35, 'envelope')
    k.open[t].push({ encoder: enc, page: 'envelope', base, keep: false })
    c.voice.say(v.from, 'short release.', 3)
  })
}

/** fx page before a drop: one of the effect's showcase gestures, every knob home by the downbeat */
function fxSwell(c: Ctx, k: Knobs, w: Win, from: number): void {
  fxGesture(c, k, w, 'fx', from, w.tailFrom, dice(c.seed, 'swell', w.k), 4)
}

/** two bars on the fx page: follow an fx lane, else one of the effect's gestures (or a gentle swell of its
 *  orange knob and back) */
function fxVisit(c: Ctx, w: Win, from: number): void {
  const t = w.track
  const fx = c.song.tracks[t].fx
  if (!fx || fx === 'none') return
  // fx-page knobs are tracked per visit: they start from where the song keeps the effect
  const k: Knobs = { values: new Map(), open: [[], [], [], []] }
  const lane = laneTargets(c, t, 'fx')[0]
  if (!lane && fxGesture(c, k, w, 'fx', from, from + 2 * BAR, dice(c.seed, 'fxfill', w.k), 2)) return
  reserve(w, 'fx', from, from + 2 * BAR, (v) => {
    if (lane) followSpan(c, k, t, lane, v.from + 0.5, v.to - 0.5)
    else {
      const base = knob(c, k, t, 'fx', 'orange')
      const mid = (v.from + v.to) / 2
      turn(c, k, v.from + 0.5, t, 'orange', clamp01(base + 0.3), (mid - v.from - 0.5) * c.stepSec, 'fx')
      turn(c, k, mid, t, 'orange', base, (v.to - mid - 0.5) * c.stepSec, 'fx')
    }
    c.voice.say(v.from, `fx · ${fx}.`, 2)
  })
}

// ---------------------------------------------------------------- effect gestures

/** a stretch where the master runs another effect ({type:'masterFx'} swap, swapped back at its end) */
interface Swap {
  from: number
  to: number
  fx: FxId
}

/** master effects a drop may swap to for a section (gentle at their defaults) */
const SWAP_TO: FxId[] = ['grid', 'mother', 'spring']

/** the first free stretch of at least `min` steps in a window's body between `from` and `to` */
function gapIn(w: Win, from: number, to: number, min: number): [number, number] | null {
  let a = Math.max(from, w.bodyFrom)
  const b = Math.min(to, w.tailFrom)
  for (const v of [...w.visits].sort((x, y) => x.from - y.from)) {
    if (v.to + 1 <= a) continue
    if (v.from >= b) break
    if (v.from - a >= min) return [a, v.from]
    a = Math.max(a, v.to + 1)
  }
  return b - a >= min ? [a, b] : null
}

/**
 * open the effect page of the live sound (T3 → fx) or the master fx (mixer → T3) and play one of the
 * effect's showcase gestures, narrated with its own line. every knob it moves is home before the visit ends,
 * so nothing is left bent when the device moves to another sound. false when nothing fits.
 */
function fxGesture(
  c: Ctx,
  k: Knobs,
  w: Win,
  page: 'fx' | 'masterFx',
  from: number,
  to: number,
  r: Dice,
  prio: number,
  swaps: Swap[] = [],
): boolean {
  if (c.flair <= 0) return false
  const master = page === 'masterFx'
  const def = master ? masterFxDef(c.song) : trackFxDef(c.song, w.track)
  if (!def || (master ? !masterHome(c.song) : !fxHome(c.song, w.track))) return false
  // the page takes a moment to open: T3 on the sound, or mixer then T3
  const lead = master ? 1 : 0.5
  const gap = gapIn(w, from, to, lead + 0.5 + 4 + HOMING_STEPS)
  if (!gap) return false
  if (master && swaps.some((s) => gap[0] < s.to && s.from < gap[1])) return false
  const g = pickGesture(def, gap[1] - gap[0] - lead - 0.5, r)
  if (!g) return false
  const need = Math.min(gap[1] - gap[0], lead + 0.5 + g.beats * 4 + HOMING_STEPS)
  const kt: Idx = master ? 0 : w.track
  return reserve(
    w,
    master ? 'master' : 'fx',
    gap[0],
    gap[0] + need,
    (v) => {
      const home = ENCODERS.map((e) => knob(c, k, kt, page, e)) as [number, number, number, number]
      const plan = gestureTwists(def, g, home, v.from + lead, v.to - v.from - lead - 0.5, c.stepSec)
      for (const x of plan.twists) turn(c, k, x.step, kt, x.encoder, x.value, x.seconds, page)
      c.voice.say(v.from, g.narrate, prio)
    },
    Math.min(need, 8),
  )
}

/** breaks: the player leans into an effect, the live sound's or the master's */
function breakFx(c: Ctx, k: Knobs, sec: Sec, ws: Win[], swaps: Swap[]): void {
  const r = dice(c.seed, 'breakfx', sec.i)
  if (c.flair <= 0.1 || !r.chance(0.3 + c.flair * 0.55)) return
  const w = ws[0]
  const own = !!trackFxDef(c.song, w.track)
  const master = !!masterFxDef(c.song) && (!own || r.chance(0.4))
  for (const x of ws) if (fxGesture(c, k, x, master ? 'masterFx' : 'fx', sec.from + 2, sec.to, r, 4, swaps)) return
}

/** high flair: a drop (or a big chorus) runs on another master effect, swapped back as the section ends.
 *  the field has no cc for its master effect: this is the preview's and the screen's moment */
function planSwaps(c: Ctx): Swap[] {
  const def = masterFxDef(c.song)
  if (!def || c.flair < 0.7) return []
  const out: Swap[] = []
  for (const sec of c.secs) {
    const prev = c.secs[sec.i - 1]
    if (!prev || sec.i === c.secs.length - 1 || sec.to >= c.L || sec.bars < 4) continue
    if (!isDropLike(sec, prev) && sec.name !== 'chorus') continue
    const r = dice(c.seed, 'swap', sec.i)
    if (!r.chance((c.flair - 0.6) * 1.2)) continue
    out.push({ from: sec.from, to: sec.to, fx: r.pick(SWAP_TO.filter((x) => x !== def.id)) })
    if (out.length >= 2) break
  }
  return out
}

function emitSwaps(c: Ctx, swaps: Swap[]): void {
  const home = masterFxDef(c.song)
  if (!home) return
  for (const s of swaps) {
    c.sheet.add(s.from, { type: 'masterFx', fx: s.fx })
    c.sheet.add(s.to, { type: 'masterFx', fx: home.id })
    c.voice.say(s.from + BAR, `master fx · ${s.fx}.`, 3)
  }
}

/** tape mode: loop on for two beats, then off (loop cues come in pairs: amount > 0 on, 0 off) */
function loopTrick(c: Ctx, w: Win, at: number): void {
  reserve(
    w,
    'tape',
    at,
    at + 14,
    (v) => {
      const hit = v.from + 4
      c.sheet.add(hit, { type: 'tape', trick: 'loop', amount: 8 })
      c.sheet.add(hit + 8, { type: 'tape', trick: 'loop', amount: 0 })
      c.voice.say(hit, 'loop.', 4)
    },
    14,
  )
}

/** mixer page: everything down to a whisper by the end */
function fadeOut(c: Ctx, w: Win, from: number): void {
  reserve(w, 'mixer', from, w.tailFrom, (v) => {
    const end = Math.max(v.from + 2, c.L - 2)
    for (const t of TRACK_IDS) {
      if (c.song.tracks[t].muted) continue
      const base = c.initVol[t]
      ramp(c, t, v.from + 1 + t, end, base, base * 0.3, 4)
    }
    c.voice.say(v.from, 'fade out.', 8)
  })
}

function emitTail(c: Ctx, sec: Sec, tail: Tail): void {
  const { sheet } = c
  const E = sec.to
  if (tail.trick) {
    const stop = tail.trick === 'tapeStop'
    sheet.add(tail.at - 4, { type: 'mode', mode: 'tape' })
    // hold the key while the trick runs (the tape action alone would only flash it)
    sheet.press(tail.at, stop ? 'k4' : 'k5', Math.max(0.5, tail.amount - 0.5))
    sheet.add(tail.at, { type: 'tape', trick: tail.trick, amount: tail.amount })
    c.voice.say(tail.at, stop ? 'tape stop.' : 'reverse.', stop ? 7 : 4, stop ? 'accent' : 'info')
  }
  if (tail.mute !== null) {
    sheet.add(E - BAR, { type: 'mute', track: tail.mute, muted: true })
    sheet.add(E, { type: 'mute', track: tail.mute, muted: false })
    c.voice.say(E - BAR, `mute the ${c.song.tracks[tail.mute].kind}.`, 6)
  }
}
