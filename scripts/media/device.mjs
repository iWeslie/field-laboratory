// driving the playable 3d OP–1 field on a page the way a hand would: the pointer goes to a control's projected
// centre (the view's own `project`, exposed in dev builds on window.__op3views) and presses / drags there, so every
// gesture runs through the app's real input layer.
import { sleep } from './lib.mjs'

const VIEW = `[...(window.__op3views ?? [])].filter((v) => v.loopState().cssW > 0).at(-1)`

/** client coordinates of a control: { kind: 'key', index } | { kind: 'button', id } | { kind: 'encoder', color } |
 *  { kind: 'volume' } | { kind: 'power' }; shorthands: 'k:5', 'synth', 'blue', 'power' */
export function control(c) {
  if (typeof c !== 'string') return c
  if (c.startsWith('k:')) return { kind: 'key', index: Number(c.slice(2)) }
  if (['blue', 'green', 'white', 'orange'].includes(c)) return { kind: 'encoder', color: c }
  if (c === 'volume' || c === 'power') return { kind: c }
  return { kind: 'button', id: c }
}

export async function where(b, c) {
  // a busy page can be between frames (or re-mounting its view): ask again for a moment before giving up
  for (let i = 0; i < 20; i++) {
    const p = await b.eval(
      `(() => { const v = ${VIEW}; if (!v) return null; return v.project(${JSON.stringify(control(c))}) })()`,
    )
    if (p) return p
    await sleep(150)
  }
  throw new Error('no 3d control ' + JSON.stringify(control(c)))
}

/** wait until a 3d view is up and has drawn */
export async function ready(b, ms = 15000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    const ok = await b.eval(`(() => { const v = ${VIEW}; return !!v && v.stats.renders > 2 })()`)
    if (ok) return true
    await sleep(200)
  }
  console.warn('  (3d view not ready)')
  return false
}

/** press a control with the pointer (hold = ms down) */
export async function tap(b, c, { hold = 130, ms = 380, after = 320 } = {}) {
  const p = await where(b, c)
  if (!p) throw new Error('no control ' + JSON.stringify(c))
  await b.moveTo(p.x, p.y, ms)
  await sleep(60)
  await b.down()
  await sleep(hold)
  await b.up()
  await sleep(after)
}

/** press and keep holding (returns the release) */
export async function hold(b, c, { ms = 450 } = {}) {
  const p = await where(b, c)
  await b.moveTo(p.x, p.y, ms)
  await sleep(80)
  await b.down()
  return async () => {
    await b.up()
    await sleep(200)
  }
}

/** play a run of keys (indexes 0..23) with the pointer, `gap` ms apart */
export async function play(b, keys, { gap = 220, hold = 140, ms = 90 } = {}) {
  for (const k of keys) {
    const t0 = Date.now()
    const p = await where(b, 'k:' + k)
    await b.moveTo(p.x, p.y, ms)
    await b.down()
    await sleep(hold)
    await b.up()
    await sleep(Math.max(0, gap - (Date.now() - t0)))
  }
}

/** turn an encoder by `deg` degrees (+ = clockwise) with a circular drag around its centre */
export async function turn(b, color, deg, { ms = 900, r = 34, start = -90 } = {}) {
  const c = await where(b, color)
  if (!c) throw new Error('no encoder ' + color)
  const pt = (a) => ({ x: c.x + r * Math.cos((a * Math.PI) / 180), y: c.y + r * Math.sin((a * Math.PI) / 180) })
  const p0 = pt(start)
  await b.moveTo(p0.x, p0.y, 450)
  await sleep(80)
  await b.down()
  // paced by the wall clock (a busy page gets fewer, larger steps; the turn still takes `ms`)
  const t0 = Date.now()
  for (;;) {
    const t = Math.min(1, (Date.now() - t0) / ms)
    const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
    const p = pt(start + deg * e)
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, buttons: 1, button: 'left' })
    b.mouse = p
    if (t >= 1) break
    await sleep(16)
  }
  await sleep(60)
  await b.up()
  await sleep(150)
}

/** give the device the computer keyboard (a click on the speaker grille: not a control) */
export async function focus(b) {
  const s = await where(b, 'k:0')
  const h = await where(b, 'help')
  // the grille sits left of the help key, above the first column of buttons
  await b.moveTo(h.x - (s ? 70 : 70), h.y + 10, 400)
  await b.down()
  await sleep(60)
  await b.up()
  await sleep(200)
}
