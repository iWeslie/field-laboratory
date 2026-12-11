// docs/media/screens/NN-page-state.png — one still per page and per notable state (1440×900, the cursor hidden).
import { sleep } from '../lib.mjs'
import { seedSongs, noDownloads } from '../common.mjs'
import * as D from '../device.mjs'

export default async function shots(b, dir) {
  await noDownloads(b)
  await seedSongs(b, ['lo-fi tape', 'boom bap', 'synthwave', 'city pop', 'techno', 'chiptune'])
  let n = 0
  const shot = async (name) => {
    await b.eval('window.__mcHide && window.__mcHide(true)')
    await sleep(300)
    await b.shot(`${dir}/${String(++n).padStart(2, '0')}-${name}.png`)
  }

  // ---------------------------------------------------------------- home: the 3d device at three distances
  await b.goto('/', { wait: 2500 })
  await D.ready(b)
  await sleep(2500)
  await shot('home-3d-device')
  const t1 = await D.where(b, 't1')
  const t4 = await D.where(b, 't4')
  const scr = { x: (t1.x + t4.x) / 2, y: t1.y - 97 }
  await b.zoom(1.6, scr.x + 200, scr.y + 110, 0)
  await sleep(2000)
  await shot('home-3d-zoom')
  await b.zoom(2.6, scr.x + 60, scr.y + 20, 0)
  await sleep(2000)
  await shot('home-3d-screen-closeup')
  await b.zoom(1, 720, 450, 0)
  await b.scrollToEl('.hm-intro', 0, 0)
  await sleep(800)
  await shot('home-intro')

  // ---------------------------------------------------------------- the device screen through its modes (played)
  await b.scrollTo(0, 0)
  await sleep(500)
  const modes = [
    [
      'screen-synth',
      async () => {
        await D.tap(b, 'synth', { ms: 0 })
        await D.play(b, [0, 7, 12], { ms: 0 })
      },
    ],
    [
      'screen-drum',
      async () => {
        await D.tap(b, 'drum', { ms: 0 })
        await D.play(b, [0, 4, 2], { ms: 0 })
      },
    ],
    [
      'screen-tape',
      async () => {
        await D.tap(b, 'tape', { ms: 0 })
        await D.tap(b, 'play', { ms: 0, after: 1800 })
      },
    ],
    [
      'screen-mixer',
      async () => {
        await D.tap(b, 'mixer', { ms: 0, after: 1500 })
      },
    ],
    [
      'screen-tempo',
      async () => {
        await D.tap(b, 'stop', { ms: 0 })
        await D.tap(b, 'metronome', { ms: 0, after: 900 })
      },
    ],
  ]
  for (const [name, fn] of modes) {
    await fn()
    await b.zoom(2.4, scr.x + 120, scr.y + 40, 0)
    await sleep(1500)
    await shot(name)
    await b.zoom(1, 720, 450, 0)
  }

  // ---------------------------------------------------------------- compose
  await b.goto('/compose', { wait: 1500 })
  await shot('compose-styles')
  await b.scrollToEl('#generate', 90, 0)
  await sleep(600)
  await shot('compose-generator')
  await b.click('#generate button', { text: 'generate', exact: true, ms: 0, after: 2000 })
  await shot('compose-your-song')

  // ---------------------------------------------------------------- library
  await b.goto('/library', { wait: 1500 })
  await shot('library-grid')
  await b.click('a.lib-tile-image', { nth: 0, ms: 0, after: 1800 })
  await shot('song-detail')

  // ---------------------------------------------------------------- perform
  await b.goto('/perform', { wait: 2500 })
  await D.ready(b)
  await sleep(2000)
  await shot('perform-stage')
  await b.click('button.prl-go', { ms: 0, after: 300 })
  await b.scrollTo(0, 0)
  await sleep(7000)
  await shot('perform-show-running')
  await b.press('f', { after: 4000 })
  await shot('perform-show-mode')
  await b.press('f', { after: 800 })
  await b.scrollToEl('#macros', 80, 0)
  await sleep(1500)
  await shot('perform-macros-automation')
  await b.press('Space', { after: 500 })

  // ---------------------------------------------------------------- effects
  await b.goto('/fx', { wait: 2000 })
  await shot('fx-index')
  for (const id of ['cwo', 'terminal']) {
    await b.goto('/fx/' + id, { wait: 2000 })
    await b.tryClick('button.btn', { text: 'play', exact: true, ms: 0, after: 3000 })
    await shot('fx-' + id)
    await b.tryClick('button.btn', { text: 'stop', exact: true, ms: 0, after: 300 })
  }

  // ---------------------------------------------------------------- device (the line-drawing svg device, midi)
  await b.goto('/device', { wait: 1500 })
  await shot('device')
  await b.scrollToEl('#map-drums', 90, 0)
  for (const k of [0, 2, 6, 2]) await b.tryClick('button.dv-key', { nth: k, ms: 0, after: 250 })
  await b.scrollToEl('#monitor', 90, 0)
  await sleep(800)
  await shot('device-midi-monitor')

  // ---------------------------------------------------------------- guide, 404
  await b.goto('/guide', { wait: 1500 })
  await shot('guide')
  await b.goto('/no-such-page', { wait: 1500 })
  await shot('not-found')
}
