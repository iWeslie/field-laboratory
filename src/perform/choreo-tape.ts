// tape target: the field plays back its own 4-track tape. the player mixes it live: tracks in and out with
// the arrangement, small rides per phrase, pans, master eq / fx sweeps, the master effect's own gestures
// (mixer → T3, cc 70–73), a loop in the break and a tape stop into the last drop. no focus switches (no notes
// reach the device) and no master effect swaps (the field has no cc for them).
import type { TrackKind } from '../core/types'
import { HOMING_STEPS, gestureTwists, masterFxDef, masterHome, pickGesture } from './fxmoves'
import { dice, type Dice } from './prng'
import { TRACK_IDS, tName, type Idx } from './sheet'
import {
  BAR,
  MASTER_BASE,
  dipBefore,
  easeIn,
  eqLane,
  isDropLike,
  laneMoves,
  preroll,
  ramp,
  songPan,
  songVolume,
  type Ctx,
  type Sec,
} from './stage'

type MixView = 'tape' | 'mixer' | 'master'

/** a screen the player goes to; mixer T1 = levels, T2 = eq, T3 = master fx (the screen shows 'master') */
interface ViewAt {
  at: number
  view: MixView
  page?: 0 | 1 | 2
}

type Range = [number, number]
const overlaps = (a: Range, b: Range): boolean => a[0] < b[1] && b[0] < a[1]

export function tapeMix(c: Ctx): void {
  const { song, secs, voice } = c
  const locked = (t: Idx): boolean => !!song.tracks[t].muted
  const muted = c.initMuted.slice()
  /** volume moves already planned per track, so rides never fight */
  const rides: Range[][] = [[], [], [], []]
  let view: MixView = 'tape'

  const go = ({ at, view: next, page }: ViewAt): void => {
    if (view === next && next !== 'master') return
    if (next === 'tape') c.sheet.add(at, { type: 'mode', mode: 'tape' })
    else {
      if (view === 'tape') c.sheet.add(at, { type: 'mode', mode: 'mixer' })
      c.sheet.add(at + 0.5, { type: 'track', track: page ?? (next === 'master' ? 1 : 0) })
      if (next === 'master') c.sheet.add(at + 0.5, { type: 'screen', view: 'master' })
    }
    view = next
  }

  preroll(c, 0)

  // tracks that only come in later start muted; the player brings them in with the arrangement
  const first = secs[0]
  if (!c.notes.empty) {
    for (const t of TRACK_IDS) {
      if (!locked(t) && !first.active.includes(t) && c.notes.end(t) > 0) {
        c.initMuted[t] = true
        muted[t] = true
      }
    }
  }

  go({ at: 6, view: 'mixer' })
  const lead = first.active.find((t) => !locked(t))
  if (lead !== undefined && first.energy <= 0.6 && c.flair > 0.2) {
    const base = songVolume(song, lead)
    c.initVol[lead] = base * 0.6
    ramp(c, lead, 7, 7 + BAR, base * 0.6, base, 2)
    rides[lead].push([0, 7 + BAR])
    voice.say(6, `mixer. ${tName(lead)} up.`, 4)
  } else {
    voice.say(6, 'mixer.', 2)
  }

  let lastDrop = -1
  secs.forEach((sec, i) => {
    if (i > 0 && isDropLike(sec, secs[i - 1])) lastDrop = i
  })

  for (const sec of secs) {
    const prev = secs[sec.i - 1]
    const next = secs[sec.i + 1]
    const r = dice(c.seed, 'mix', sec.i)
    const S = sec.from
    const E = sec.to
    const dropLike = isDropLike(sec, prev)
    const vol = (t: Idx): number => songVolume(song, t)
    const views: ViewAt[] = []
    /** stretches with a non-mixer screen up */
    const busy: Range[] = []

    if (sec.i > 0) views.push({ at: S, view: 'mixer' })
    if (dropLike) voice.say(S, 'drop.', 9, 'accent')
    else if (prev?.name === 'break') voice.say(S, 'back in.', 6, 'accent')

    // tracks in and out with the arrangement
    if (prev) {
      for (const t of TRACK_IDS) {
        if (locked(t)) continue
        const now = sec.active.includes(t)
        const before = prev.active.includes(t)
        if (now && muted[t]) {
          if (dropLike) c.sheet.add(S, { type: 'mute', track: t, muted: false })
          else {
            c.sheet.volume(S - 1, t, vol(t) * 0.3)
            c.sheet.add(S - 1, { type: 'mute', track: t, muted: false })
            ramp(c, t, S + 1, S + BAR, vol(t) * 0.3, vol(t), 2)
            rides[t].push([S - 1, S + BAR])
          }
          muted[t] = false
          voice.say(S, `${tName(t)} in.`, 3)
        } else if (!now && before && !muted[t]) {
          c.sheet.add(S + 4, { type: 'mute', track: t, muted: true })
          muted[t] = true
          voice.say(S + 4, `${tName(t)} out.`, 2)
        }
      }
    }

    const pick = (kinds: TrackKind[]): Idx | undefined => {
      for (const kind of kinds) {
        const t = sec.active.find((x) => song.tracks[x].kind === kind && !locked(x) && !muted[x])
        if (t !== undefined) return t
      }
      return undefined
    }

    // the transition decides how much room the body has: a tape stop takes the screen at its end
    const dropNext = !!next && isDropLike(next, sec)
    let stopAt: number | null = null
    let stopAmount = 4
    if (next && c.tricks && E - S >= BAR) {
      const dip = dipBefore(c, E)
      if (dip && dip.start - 2 >= S + 4) {
        stopAt = dip.start
        stopAmount = Math.min(8, Math.max(2, Math.round(E - dip.start)))
      } else if (next.i === lastDrop && r.chance(0.6 + c.flair * 0.4)) {
        stopAt = E - 4
      }
    }
    const bodyEnd = stopAt !== null ? stopAt - 2 : E
    // the first section opens on the preroll (boot, tempo, tape, mixer at step 6)
    const bodyStart = sec.i === 0 ? 8 : S + 2

    switch (sec.name) {
      case 'build':
        buildSweeps(c, sec, bodyStart, bodyEnd, r, views, busy)
        break
      case 'break':
        breakMoves(c, sec, bodyEnd, r, views, busy, pick(['pad', 'chords', 'lead', 'arp']))
        masterMoment(c, sec, sec.from + 2, bodyEnd - 2, 0.3 + c.flair * 0.55, views, busy)
        break
      case 'drop':
      case 'chorus': {
        const t = pick(['lead', 'arp', 'chords'])
        if (t !== undefined && E - S >= BAR && r.chance(0.3 + c.flair * 0.5)) {
          ramp(c, t, S + 1, S + 5, vol(t), Math.min(1, vol(t) + 0.12), 2)
          c.sheet.volume(E - 2, t, vol(t))
          rides[t].push([S, E])
          voice.say(S + 1, `${tName(t)} up.`, 1)
        }
        break
      }
      default:
        break
    }
    // long sections: now and then the master effect gets a phrase of its own
    if (sec.name !== 'build' && sec.name !== 'break' && sec.bars >= 8 && c.flair > 0.4) {
      masterMoment(c, sec, S + 4 * BAR + 2, Math.min(bodyEnd - 2, S + 6 * BAR + 4), c.flair * 0.35, views, busy)
    }

    // the filter sweeps the field already plays (master eq): be seen on the eq page while they happen
    const lane = eqLane(c, null)
    if (lane) {
      for (const m of laneMoves(lane, bodyStart + 1, bodyEnd)) {
        // up to four bars on the eq page, then back to the faders
        const end = Math.min(m.to, m.from + 4 * BAR)
        const span: Range = [m.from - 1, end + 2]
        if (busy.some((b) => overlaps(b, span))) continue
        views.push({ at: span[0], view: 'master', page: 1 }, { at: end + 1, view: 'mixer' })
        busy.push(span)
        voice.say(m.from, m.rising ? 'filter up.' : 'filter down.', 4)
      }
    }

    // the last section fades away
    let fading = false
    if (!next && (sec.name === 'outro' || c.flair > 0.5)) {
      const span = Math.min(E - S, sec.name === 'outro' ? 8 * BAR : 2 * BAR)
      const from = E - span
      for (const t of TRACK_IDS) {
        if (locked(t) || muted[t]) continue
        ramp(c, t, from + t, c.L - 1, vol(t), 0, 4)
        rides[t].push([from, c.L])
      }
      voice.say(from, 'fade out.', 8)
      fading = true
    }

    if (!fading) phraseRides(c, sec, bodyEnd, r, rides, muted, locked)

    // mute the bass a bar before the drop, back on the downbeat
    if (dropNext && c.flair > 0.4 && E - S >= 2 * BAR && r.chance(0.5 + c.flair * 0.5)) {
      let b: Idx | undefined
      for (const kind of ['bass', 'chords', 'pad'] as TrackKind[]) {
        b = TRACK_IDS.find(
          (x) => song.tracks[x].kind === kind && !locked(x) && !muted[x] && c.notes.has(x, E - BAR, E + BAR),
        )
        if (b !== undefined) break
      }
      if (b !== undefined) {
        c.sheet.add(E - BAR, { type: 'mute', track: b, muted: true })
        c.sheet.add(E, { type: 'mute', track: b, muted: false })
        voice.say(E - BAR, `mute the ${song.tracks[b].kind}.`, 6)
      }
    }

    // a tape stop into the drop (the song's own, or by hand before the last one)
    if (stopAt !== null) {
      views.push({ at: stopAt - 2, view: 'tape' })
      c.sheet.press(stopAt, 'k4', Math.max(0.5, stopAmount - 0.5))
      c.sheet.add(stopAt, { type: 'tape', trick: 'tapeStop', amount: stopAmount })
      voice.say(stopAt, 'tape stop.', 7, 'accent')
    }

    for (const v of views.sort((a, b) => a.at - b.at)) go(v)
  }
}

/** eq low cut and master fx 1 rising through a build, both released on the downbeat */
function buildSweeps(c: Ctx, sec: Sec, start: number, bodyEnd: number, r: Dice, views: ViewAt[], busy: Range[]): void {
  const E = sec.to
  const eq = r.chance(0.3 + c.flair * 0.7)
  const fx = r.chance(0.2 + c.flair * 0.8)
  if ((!eq && !fx) || bodyEnd - start < 8) return
  const release = E < c.L
  views.push({ at: start, view: 'master', page: eq ? 1 : 2 })
  busy.push([start, E])
  if (eq) {
    const a = start + 1
    const end = Math.max(a + 2, bodyEnd - 2)
    for (let x = a; x <= end; x += 2) c.sheet.master(x, 'eqLow', 0.5 - 0.38 * ((x - a) / Math.max(1, end - a)))
    if (release) c.sheet.master(E, 'eqLow', MASTER_BASE.eqLow)
    c.voice.say(start, 'eq sweep.', 5)
  }
  if (fx) {
    const from = Math.max(start + 1, bodyEnd - 2 * BAR)
    const end = Math.max(from + 2, bodyEnd - 1)
    if (eq) views.push({ at: from - 1, view: 'master', page: 2 })
    // with a master effect, half the time the build is one of its own gestures instead of the fx1 riser
    if (
      dice(c.seed, 'tapefx', sec.i).chance(0.5) &&
      masterGesture(c, from, bodyEnd, dice(c.seed, 'tapefxg', sec.i), 5) !== null
    )
      return
    for (let x = from; x <= end; x += 2) {
      c.sheet.master(x, 'fx1', MASTER_BASE.fx1 + (0.88 - MASTER_BASE.fx1) * easeIn((x - from) / (end - from)))
    }
    if (release) c.sheet.master(E, 'fx1', MASTER_BASE.fx1)
    c.voice.say(from, 'master · fx1.', 3)
  }
}

/** loop a bar (tape screen), and let a pad drift across the stereo field */
function breakMoves(
  c: Ctx,
  sec: Sec,
  bodyEnd: number,
  r: Dice,
  views: ViewAt[],
  busy: Range[],
  drift: Idx | undefined,
): void {
  const S = sec.from
  const E = sec.to
  const loopAt = S + BAR
  if (c.tricks && loopAt + BAR + 2 <= bodyEnd - 2 && r.chance(0.5 + c.flair * 0.5)) {
    views.push({ at: loopAt - 4, view: 'tape' }, { at: loopAt + BAR + 2, view: 'mixer' })
    busy.push([loopAt - 4, loopAt + BAR + 3])
    c.sheet.add(loopAt, { type: 'tape', trick: 'loop', amount: BAR })
    c.sheet.add(loopAt + BAR, { type: 'tape', trick: 'loop', amount: 0 })
    c.voice.say(loopAt, 'loop a bar.', 4)
  }
  if (drift !== undefined && E - S >= 2 * BAR && r.chance(c.flair * 0.7)) {
    const base = songPan(c.song, drift)
    const amp = 0.25 + 0.35 * c.flair
    for (let x = S + 2; x < E - 4; x += 4)
      c.sheet.pan(x, drift, base + amp * Math.sin((2 * Math.PI * (x - S)) / (4 * BAR)))
    c.sheet.pan(E - 2, drift, base)
    c.voice.say(S + 2, 'pan.', 1)
  }
}

/** per four-bar phrase, maybe lean on one fader a little and bring it back */
function phraseRides(
  c: Ctx,
  sec: Sec,
  bodyEnd: number,
  r: Dice,
  rides: Range[][],
  muted: boolean[],
  locked: (t: Idx) => boolean,
): void {
  if (c.flair <= 0) return
  for (let p = sec.from; p + 4 * BAR <= bodyEnd; p += 4 * BAR) {
    if (!r.chance(0.2 + c.flair * 0.4)) continue
    const span: Range = [p + 2, p + 4 * BAR - 2]
    const pool = sec.active.filter((t) => !locked(t) && !muted[t] && !rides[t].some((x) => overlaps(x, span)))
    if (!pool.length) continue
    const t = r.pick(pool)
    const base = songVolume(c.song, t)
    const up = base < 0.85 && r.chance(0.5)
    const peak = up ? Math.min(1, base + 0.1) : Math.max(0, base - 0.12)
    ramp(c, t, span[0], span[0] + 8, base, peak, 2)
    ramp(c, t, span[1] - 8, span[1], peak, base, 2)
    rides[t].push(span)
    c.voice.say(span[0], `${tName(t)} ${up ? 'up' : 'down'}.`, 1)
  }
}

/** one of the master effect's showcase gestures from `at` on the master fx page (twists on cc 70–73), every
 *  knob home by `to`. the caller puts the screen there. returns where it ends, null when nothing fits */
function masterGesture(c: Ctx, at: number, to: number, r: Dice, prio: number): number | null {
  const def = masterFxDef(c.song)
  const home = masterHome(c.song)
  if (!def || !home || c.flair <= 0) return null
  const g = pickGesture(def, to - at, r)
  if (!g) return null
  const room = Math.min(to - at, g.beats * 4 + HOMING_STEPS)
  for (const x of gestureTwists(def, g, home, at, room, c.stepSec).twists)
    c.sheet.twist(x.step, x.encoder, x.value, x.seconds, 'masterFx')
  c.voice.say(at, g.narrate, prio)
  return at + room
}

/** mixer → T3 for a master gesture somewhere in [from, to) that no other screen claims, then back to the
 *  faders */
function masterMoment(
  c: Ctx,
  sec: Sec,
  from: number,
  to: number,
  chance: number,
  views: ViewAt[],
  busy: Range[],
): void {
  if (!masterFxDef(c.song) || to - from < 8) return
  const r = dice(c.seed, 'tapemoment', sec.i)
  if (!r.chance(chance)) return
  // the first stretch of at least two bars between the busy ones
  let a = from
  for (const b of [...busy].sort((x, y) => x[0] - y[0])) {
    if (b[1] <= a) continue
    if (b[0] - a >= 2 * BAR) break
    a = Math.max(a, b[1] + 1)
  }
  const b = Math.min(to, ...busy.filter((x) => x[0] >= a).map((x) => x[0] - 1))
  if (b - a < 8) return
  const end = masterGesture(c, a + 1, b, r, 4)
  if (end === null) return
  views.push({ at: a, view: 'master', page: 2 }, { at: end, view: 'mixer' })
  busy.push([a, end + 1])
}
