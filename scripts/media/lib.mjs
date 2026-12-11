// media capture kit: a dedicated headless chrome driven over the chrome devtools protocol (node's global WebSocket,
// no npm packages). captures the page's own pixels only (Page.captureScreenshot), never the desktop.
//
//   const b = await launch({ base: 'http://localhost:5190' })
//   await b.goto('/')
//   await b.click('a.hdr-h', { text: 'compose', exact: true })
//   await b.shot('docs/media/screens/01-compose.png')
//   await b.close()
//
// every chrome runs with --mute-audio and a fresh profile in a temp folder (removed on close).
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'

export const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export const W = 1440
export const H = 900
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

// ------------------------------------------------------------------ the cursor drawn into the page
// a round dot that follows the (cdp-dispatched) pointer, shrinks while pressed and leaves a ripple on a click
const CURSOR_JS = `(() => {
  if (window.__mediaCursor) return; window.__mediaCursor = 1
  const add = () => {
    const st = document.createElement('style')
    st.textContent = '#__mc{position:fixed;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;' +
      'background:rgba(20,20,22,.28);border:1.5px solid rgba(255,255,255,.9);box-shadow:0 0 0 1px rgba(0,0,0,.35);' +
      'pointer-events:none;z-index:2147483647;transition:transform .12s ease,opacity .3s;opacity:0}' +
      '#__mc.dn{transform:scale(.72);background:rgba(255,94,0,.55)}' +
      '.__mr{position:fixed;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;border:2px solid rgba(255,94,0,.8);' +
      'pointer-events:none;z-index:2147483646;animation:__mr .45s ease-out forwards}' +
      '@keyframes __mr{to{transform:scale(2.6);opacity:0}}'
    document.documentElement.append(st)
    const c = document.createElement('div'); c.id = '__mc'; document.documentElement.append(c)
    const at = (e) => { c.style.transform = ''; c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; c.style.opacity = window.__mcHidden ? 0 : 1 }
    addEventListener('pointermove', at, true)
    addEventListener('pointerdown', (e) => { at(e); c.classList.add('dn')
      const r = document.createElement('div'); r.className = '__mr'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'
      document.documentElement.append(r); setTimeout(() => r.remove(), 500) }, true)
    addEventListener('pointerup', () => c.classList.remove('dn'), true)
    window.__mcHide = (h) => { window.__mcHidden = h; c.style.opacity = h ? 0 : 1 }
  }
  if (document.documentElement) add(); else addEventListener('DOMContentLoaded', add)
})()`

// ------------------------------------------------------------------ a simulated OP–1 field on web midi
// there is no real device in a recording: this stands in a web midi port pair named like the field, so the app's own
// connect flow, routing and midi monitor run exactly as with the hardware. sent bytes go nowhere (and are counted on
// window.__fakeMidiSent). permission reads 'granted' so nothing prompts.
const FAKE_MIDI_JS = `(() => {
  const port = (type, id) => ({ id, type, name: 'OP-1 Field', manufacturer: 'teenage engineering', version: '1.7.3',
    state: 'connected', connection: 'open', onstatechange: null, onmidimessage: null,
    open() { return Promise.resolve(this) }, close() { return Promise.resolve(this) },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true },
    send() { window.__fakeMidiSent = (window.__fakeMidiSent || 0) + 1 }, clear() {} })
  const access = { inputs: new Map([['fl-in', port('input', 'fl-in')]]), outputs: new Map([['fl-out', port('output', 'fl-out')]]),
    sysexEnabled: false, onstatechange: null, addEventListener() {}, removeEventListener() {} }
  Object.defineProperty(Navigator.prototype, 'requestMIDIAccess', { value: () => Promise.resolve(access), configurable: true })
  const q = navigator.permissions && navigator.permissions.query.bind(navigator.permissions)
  if (q) navigator.permissions.query = (d) => d && d.name === 'midi' ? Promise.resolve({ state: 'granted', onchange: null, addEventListener() {} }) : q(d)
})()`

// ------------------------------------------------------------------ cdp connection
class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url)
    this.id = 0
    this.pending = new Map()
    this.handlers = new Map()
    this.ws.onmessage = (e) => {
      const m = JSON.parse(e.data)
      if (m.id && this.pending.has(m.id)) {
        const { res, rej } = this.pending.get(m.id)
        this.pending.delete(m.id)
        if (m.error) rej(new Error(m.error.message + ' ' + (m.error.data ?? '')))
        else res(m.result)
      } else if (m.method) for (const h of this.handlers.get(m.method) ?? []) h(m.params)
    }
  }
  open() {
    return new Promise((r, j) => {
      this.ws.onopen = r
      this.ws.onerror = j
    })
  }
  send(method, params = {}) {
    return new Promise((res, rej) => {
      const id = ++this.id
      this.pending.set(id, { res, rej })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }
  on(method, h) {
    if (!this.handlers.has(method)) this.handlers.set(method, new Set())
    this.handlers.get(method).add(h)
    return () => this.handlers.get(method).delete(h)
  }
}

// ------------------------------------------------------------------ keys
const KEYDEF = {
  Enter: { key: 'Enter', code: 'Enter', vk: 13, text: '\r' },
  Backspace: { key: 'Backspace', code: 'Backspace', vk: 8 },
  Escape: { key: 'Escape', code: 'Escape', vk: 27 },
  Space: { key: ' ', code: 'Space', vk: 32, text: ' ' },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', vk: 38 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', vk: 40 },
  Shift: { key: 'Shift', code: 'ShiftLeft', vk: 16 },
  Tab: { key: 'Tab', code: 'Tab', vk: 9 },
  Comma: { key: ',', code: 'Comma', vk: 188, text: ',' },
  Period: { key: '.', code: 'Period', vk: 190, text: '.' },
  Slash: { key: '/', code: 'Slash', vk: 191, text: '/' },
  Minus: { key: '-', code: 'Minus', vk: 189, text: '-' },
  Semicolon: { key: ';', code: 'Semicolon', vk: 186, text: ';' },
  Quote: { key: "'", code: 'Quote', vk: 222, text: "'" },
  BracketLeft: { key: '[', code: 'BracketLeft', vk: 219, text: '[' },
  Slash2: { key: '?', code: 'Slash', vk: 191, text: '?' },
}
function keyDef(k) {
  if (KEYDEF[k]) return KEYDEF[k]
  if (/^Key[A-Z]$/.test(k)) return { key: k[3].toLowerCase(), code: k, vk: k.charCodeAt(3), text: k[3].toLowerCase() }
  if (/^Digit[0-9]$/.test(k)) return { key: k[5], code: k, vk: k.charCodeAt(5), text: k[5] }
  if (k.length === 1 && /[a-z]/i.test(k))
    return { key: k, code: 'Key' + k.toUpperCase(), vk: k.toUpperCase().charCodeAt(0), text: k }
  if (k.length === 1 && /[0-9]/.test(k)) return { key: k, code: 'Digit' + k, vk: k.charCodeAt(0), text: k }
  if (k === '?') return KEYDEF.Slash2
  throw new Error('unknown key ' + k)
}

// ------------------------------------------------------------------ the browser
export async function launch({
  base = 'http://localhost:5190',
  port = 9400 + Math.floor(Math.random() * 400),
  fakeMic = true,
  fakeMidi = false,
  profile,
} = {}) {
  const dir = profile ?? mkdtempSync(join(tmpdir(), 'media-chrome-'))
  mkdirSync(dir, { recursive: true })
  const args = [
    '--headless=new',
    '--mute-audio', // never audible: the owner is at the computer
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${dir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-sync',
    '--hide-scrollbars',
    '--use-angle=metal',
    '--enable-gpu-rasterization',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--force-color-profile=srgb',
    `--window-size=${W},${H}`,
    '--lang=en-US',
  ]
  // a synthetic microphone, so the tuner / input pages have something; no permission dialog. the tone is an A2
  // (110 Hz) made here with ffmpeg; without it chrome's fake device beeps
  if (fakeMic) {
    args.push('--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream')
    try {
      const wav = join(dir, 'a2.wav')
      execFileSync('ffmpeg', [
        '-y',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=110:duration=120:sample_rate=48000',
        '-af',
        'volume=0.5',
        '-ac',
        '1',
        wav,
      ])
      args.push('--use-file-for-fake-audio-capture=' + wav)
    } catch {
      /* the beep will do */
    }
  }
  args.push('about:blank')
  const proc = spawn(CHROME, args, { stdio: ['ignore', 'ignore', 'ignore'] })
  let list = null
  for (let i = 0; i < 60 && !list; i++) {
    await sleep(250)
    try {
      list = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
    } catch {
      /* not up yet */
    }
  }
  if (!list) throw new Error('chrome did not start')
  const page = list.find((t) => t.type === 'page')
  const cdp = new Cdp(page.webSocketDebuggerUrl)
  await cdp.open()
  await cdp.send('Page.enable')
  await cdp.send('Runtime.enable')
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: CURSOR_JS })
  if (fakeMidi) await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE_MIDI_JS })
  const b = new Browser(cdp, proc, dir, base, !profile)
  await b.viewport()
  cdp.on('Runtime.exceptionThrown', (p) =>
    b.errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text),
  )
  return b
}

class Browser {
  constructor(cdp, proc, dir, base, ownDir) {
    this.cdp = cdp
    this.proc = proc
    this.dir = dir
    this.base = base
    this.ownDir = ownDir
    this.mouse = { x: W / 2, y: H / 2 }
    this.errors = []
    this.rec = null
  }
  send(m, p) {
    return this.cdp.send(m, p)
  }

  /** viewport: css size + scale factor; `scale` > 1 zooms the page in around (0,0) like a pinch (Emulation scale) */
  async viewport({ width = W, height = H, dsf = 1 } = {}) {
    this.dsf = dsf
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dsf, mobile: false })
  }
  /** zoom the frame onto a page point (css px, viewport coordinates) by `scale` — a compositor viewport override the page
   *  never sees (layout, pointer maths and the app stay as they are); scale 1 = back to the plain frame */
  async zoom(scale, cx = W / 2, cy = H / 2, ms = 900) {
    const from = this._zoom ?? { scale: 1, cx: W / 2, cy: H / 2 }
    const sy = await this.eval('scrollY')
    const t0 = Date.now()
    for (let done = false; !done;) {
      const u = ms ? Math.min(1, (Date.now() - t0) / ms) : 1
      done = u >= 1
      const t = ease(u)
      // interpolate the visible rectangle, not the scale, so the move reads as one straight camera push
      const rect = (z) => {
        const w = W / z.scale
        const h = H / z.scale
        return { x: Math.max(0, Math.min(W - w, z.cx - w / 2)), y: Math.max(0, Math.min(H - h, z.cy - h / 2)), w, h }
      }
      const a = rect(from)
      const b = rect({ scale, cx, cy })
      const w = a.w + (b.w - a.w) * t
      const x = a.x + (b.x - a.x) * t
      const y = a.y + (b.y - a.y) * t
      const s = W / w
      if (done && scale === 1)
        await this.send('Emulation.setDeviceMetricsOverride', {
          width: W,
          height: H,
          deviceScaleFactor: this.dsf ?? 1,
          mobile: false,
        })
      else
        await this.send('Emulation.setDeviceMetricsOverride', {
          width: W,
          height: H,
          deviceScaleFactor: this.dsf ?? 1,
          mobile: false,
          viewport: { x, y: y + sy, width: W / s, height: H / s, scale: s },
        })
      if (!done) await sleep(30)
    }
    this._zoom = scale === 1 ? null : { scale, cx, cy }
  }

  async eval(expr, awaitPromise = true) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise, returnByValue: true })
    if (r.exceptionDetails)
      throw new Error(
        'eval: ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text) + '\n' + expr.slice(0, 200),
      )
    return r.result.value
  }

  async goto(path, { wait = 1200 } = {}) {
    const url = path.startsWith('http') ? path : this.base + path
    const loaded = new Promise((r) => {
      const off = this.cdp.on('Page.loadEventFired', () => {
        off()
        r()
      })
    })
    await this.send('Page.navigate', { url })
    await Promise.race([loaded, sleep(15000)])
    await this.eval('document.fonts ? document.fonts.ready.then(() => 1) : 1')
    await sleep(wait)
    await this.moveTo(this.mouse.x, this.mouse.y, 0)
  }

  /** in-app navigation (react-router), like clicking a link, without a page load */
  async nav(path, wait = 900) {
    await this.eval(
      `(() => { history.pushState({}, '', ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent('popstate')); return 1 })()`,
    )
    await sleep(wait)
  }

  // ---------------------------------------------------------------- pointer
  async moveTo(x, y, ms = 600) {
    // paced by the wall clock: a slow page gets fewer steps, never a longer move
    const from = { ...this.mouse }
    const t0 = Date.now()
    for (;;) {
      const u = ms ? Math.min(1, (Date.now() - t0) / ms) : 1
      const t = ease(u)
      const px = from.x + (x - from.x) * t
      const py = from.y + (y - from.y) * t
      await this.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: px,
        y: py,
        buttons: this._buttons ?? 0,
        button: this._buttons ? 'left' : 'none',
      })
      if (u >= 1) break
      await sleep(16)
    }
    this.mouse = { x, y }
  }
  async down(button = 'left') {
    this._buttons = button === 'left' ? 1 : 2
    await this.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: this.mouse.x,
      y: this.mouse.y,
      button,
      buttons: this._buttons,
      clickCount: 1,
    })
  }
  async up(button = 'left') {
    this._buttons = 0
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: this.mouse.x,
      y: this.mouse.y,
      button,
      buttons: 0,
      clickCount: 1,
    })
  }
  async clickAt(x, y, { ms = 600, hold = 90, button = 'left', pause = 120 } = {}) {
    await this.moveTo(x, y, ms)
    await sleep(pause)
    await this.down(button)
    await sleep(hold)
    await this.up(button)
  }
  async drag(x0, y0, x1, y1, ms = 800) {
    await this.moveTo(x0, y0, 500)
    await this.down()
    await sleep(80)
    await this.moveTo(x1, y1, ms)
    await sleep(60)
    await this.up()
  }
  async wheel(dy, n = 1, gap = 60) {
    for (let i = 0; i < n; i++) {
      await this.send('Input.dispatchMouseEvent', {
        type: 'mouseWheel',
        x: this.mouse.x,
        y: this.mouse.y,
        deltaX: 0,
        deltaY: dy,
      })
      await sleep(gap)
    }
  }

  /** the centre of the first element matching a css selector (optionally with its text containing `text`), scrolled
   *  into view first (smoothly) when it is off screen. returns null when missing */
  async locate(sel, { text, exact = false, scroll = true, nth = 0, block = 'center' } = {}) {
    const label = `(e.innerText || e.textContent || e.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim().toLowerCase()`
    const want = JSON.stringify(String(text ?? '').toLowerCase())
    const find = `(() => { const all = [...document.querySelectorAll(${JSON.stringify(sel)})]
      .filter((e) => ${text ? (exact ? `${label} === ${want}` : `${label}.includes(${want})`) : 'true'})
      .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 })
      const e = all[${nth}]; if (!e) return null; const r = e.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top, bottom: r.bottom, w: r.width, h: r.height, sy: scrollY } })()`
    let r = await this.eval(find)
    if (!r) return null
    if (scroll && (r.top < 70 || r.bottom > H - 30)) {
      const target = block === 'start' ? r.sy + r.top - 110 : r.sy + r.top + r.h / 2 - H / 2
      await this.scrollTo(target)
      r = await this.eval(find)
    }
    return r
  }
  async click(sel, opts = {}) {
    const r = await this.locate(sel, opts)
    if (!r) throw new Error('not found: ' + sel + (opts.text ? ' / ' + opts.text : ''))
    await this.clickAt(r.x + (opts.dx ?? 0), r.y + (opts.dy ?? 0), opts)
    await sleep(opts.after ?? 500)
    return r
  }
  async tryClick(sel, opts = {}) {
    try {
      return await this.click(sel, opts)
    } catch (e) {
      console.warn('  (skip) ' + e.message)
      return null
    }
  }
  async hover(sel, opts = {}) {
    const r = await this.locate(sel, opts)
    if (r) await this.moveTo(r.x, r.y, opts.ms ?? 600)
    await sleep(opts.after ?? 500)
    return r
  }

  /** scroll an element (css selector) to the top of the frame */
  async scrollToEl(sel, offset = 110, ms) {
    const y = await this.eval(
      `(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.getBoundingClientRect().top + scrollY : null })()`,
    )
    if (y == null) return console.warn('  (no ' + sel + ')')
    await this.scrollTo(y - offset, ms)
  }

  /** smooth page scroll (eased, in the page's own frames) */
  async scrollTo(y, ms) {
    const cur = await this.eval('scrollY')
    const max = await this.eval('Math.max(0, document.documentElement.scrollHeight - innerHeight)')
    const to = Math.max(0, Math.min(max, y))
    const dist = Math.abs(to - cur)
    if (dist < 2) return
    const dur = ms ?? Math.min(2200, 450 + dist * 0.6)
    await this.eval(`new Promise((res) => { const a = scrollY, b = ${to}, d = ${dur}, t0 = performance.now()
      const e = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
      const f = (now) => { const t = Math.min(1, (now - t0) / d); window.scrollTo({ top: a + (b - a) * e(t), behavior: 'instant' }); t < 1 ? requestAnimationFrame(f) : res(1) }
      requestAnimationFrame(f) })`)
    await sleep(150)
  }
  async scrollBy(dy, ms) {
    const cur = await this.eval('scrollY')
    await this.scrollTo(cur + dy, ms)
  }
  /** scroll slowly through the whole page (or to `to`), pausing a little at each screen */
  async scrollThrough({ step = 620, pause = 900, to } = {}) {
    const max = to ?? (await this.eval('Math.max(0, document.documentElement.scrollHeight - innerHeight)'))
    let y = await this.eval('scrollY')
    while (y < max - 2) {
      y = Math.min(max, y + step)
      await this.scrollTo(y, 1100)
      await sleep(pause)
    }
  }

  // ---------------------------------------------------------------- keyboard
  async keyDown(k, modifiers = 0) {
    const d = keyDef(k)
    await this.send('Input.dispatchKeyEvent', {
      type: d.text ? 'keyDown' : 'rawKeyDown',
      key: d.key,
      code: d.code,
      windowsVirtualKeyCode: d.vk,
      nativeVirtualKeyCode: d.vk,
      text: d.text,
      unmodifiedText: d.text,
      modifiers,
    })
  }
  async keyUp(k, modifiers = 0) {
    const d = keyDef(k)
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: d.key,
      code: d.code,
      windowsVirtualKeyCode: d.vk,
      nativeVirtualKeyCode: d.vk,
      modifiers,
    })
  }
  async press(k, { hold = 110, after = 350, modifiers = 0 } = {}) {
    await this.keyDown(k, modifiers)
    await sleep(hold)
    await this.keyUp(k, modifiers)
    await sleep(after)
  }
  /** shift held around fn (the device's shift while a playable device is on the page) */
  async withShift(fn) {
    await this.keyDown('Shift')
    await sleep(120)
    try {
      await fn()
    } finally {
      await this.keyUp('Shift')
      await sleep(150)
    }
  }
  async type(text, gap = 70) {
    for (const ch of text) {
      if (ch === ' ') await this.press('Space', { hold: 30, after: gap })
      else (await this.send('Input.insertText', { text: ch }), await sleep(gap))
    }
  }

  // ---------------------------------------------------------------- stills
  /** a png of the frame (the page only), quantized to a 256-colour palette by ffmpeg to keep it small */
  async shot(file, { clip } = {}) {
    mkdirSync(dirname(file), { recursive: true })
    const r = await this.send('Page.captureScreenshot', {
      format: 'png',
      ...(clip ? { clip: { ...clip, scale: 1 } } : {}),
      captureBeyondViewport: false,
    })
    const raw = file.replace(/\.png$/, '') + '.raw.png'
    writeFileSync(raw, Buffer.from(r.data, 'base64'))
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      raw,
      '-vf',
      'split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=sierra2_4a',
      '-compression_level',
      '9',
      '-pred',
      'mixed',
      file,
    ])
    rmSync(raw)
    console.log('  shot ' + file + ' ' + (statSync(file).size / 1024).toFixed(0) + ' KB')
  }

  async close() {
    try {
      await this.send('Browser.close')
    } catch {
      /* gone */
    }
    await sleep(500)
    try {
      this.proc.kill('SIGKILL')
    } catch {
      /* gone */
    }
    if (this.ownDir && existsSync(this.dir)) rmSync(this.dir, { recursive: true, force: true })
  }
}
