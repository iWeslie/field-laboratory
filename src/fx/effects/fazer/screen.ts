// fazer screen: the hidden phaser's alien scene, placed line by line off the live screen (1.6 press shot + the
// device in K), opening with the unlock the field plays (intro.ts). left: a salmon readout with its tag, the
// believer on his chair holding up a toy craft; top: the navy phaser firing a magenta beam into a ring and a
// squiggle; centre: a drop line onto an adult and a child; right: the glyph panel, the hovering saucer.
// motion, as filmed (docs/research/anim-effects.md §0, §10):
//   blue frequency → the top-left number, per detent (bare, "38" / "3"), old digits ghost one frame
//   gray speed → the squiggle runs right and packs tighter, 1.5 periods at rest → a solid hatched bar at the top;
//               turning it into the top drops the saucer's tractor beam for ~2.5 s
//   ochre feedback, orange depth (+ speed, frequency) → the panel's alien readouts, per detent
//   the saucer sways down-right and back on a 1.5 s cycle (depth sets how far); everything else is still
import type { FxDef, FxScreenState } from '../../types'
import { drawIntro, INTRO_END, WIPE0, WIPE1 } from './intro'
import { staticLayer } from './parts'
import { hover, newMem, panelReadouts, readout, saucer, squiggle, squiggleRate, tractor, type FazerMem } from './scene'

// the field plays the unlock once (K 2:09); every later opening is a hard cut onto the scene like any other
// screen. a screen whose clock starts past the intro (the idle tiles) neither plays nor uses it up.
let unlocked = false
const plays = new WeakMap<FazerMem, boolean>()

function introShowing(m: FazerMem, t: number): boolean {
  let p = plays.get(m)
  if (p === undefined) {
    p = !unlocked && t < INTRO_END
    plays.set(m, p)
  }
  if (p && t >= INTRO_END) unlocked = true
  return p && t < INTRO_END
}

function memOf(s: FxScreenState): FazerMem {
  let m = s.mem.fazer as FazerMem | undefined
  if (!m) {
    m = newMem(s.params)
    s.mem.fazer = m
  }
  return m
}

function scene(g: CanvasRenderingContext2D, s: FxScreenState, m: FazerMem): void {
  const [pf, , psp, pd] = s.params
  const t = s.t
  staticLayer(g, m)
  readout(g, m, pf, t)
  panelReadouts(g, m, s.params, t)
  // squiggle phase: its own clock, so it runs at the filmed pace for the encoder (not the lfo's phase)
  m.ph = (m.ph + Math.max(0, Math.min(0.1, s.dt)) * squiggleRate(psp)) % 1
  squiggle(g, psp, m.ph)
  const [x, y] = hover(t, pd)
  tractor(g, m, psp, t, x, y)
  saucer(g, x, y)
}

export function drawFazer(def: FxDef, g: CanvasRenderingContext2D, s: FxScreenState): void {
  void def
  const m = memOf(s)
  const t = s.t
  if (!introShowing(m, t)) {
    scene(g, s, m)
    return
  }
  if (t < WIPE0) {
    drawIntro(g, t)
    return
  }
  // the wipe: the scene slides in over the text from the left edge, two frames
  const edge = (320 * (t - WIPE0)) / (WIPE1 - WIPE0)
  g.save()
  g.beginPath()
  g.rect(edge, 0, 320 - edge, 160)
  g.clip()
  drawIntro(g, t)
  g.restore()
  g.save()
  g.beginPath()
  g.rect(0, 0, edge, 160)
  g.clip()
  scene(g, s, m)
  g.restore()
}
