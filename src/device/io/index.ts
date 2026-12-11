// parity B11 + B12: the hooks the dispatcher calls at its `B11` / `B12` points, and the screens they bring up.
//   input key       tap: the input on / off through the track (in the sampler: prepare to sample) · shift: input screen
//                   (blue source, ochre stereo / mono or fm frequency (tap: scan), gray threshold, orange gain)
//   output key      tap: mixdown (T1 play · T2 stop · T3 side a / b · T4 record; shift + T1 saves the side as a wav)
//                   shift: com (T1 sys settings · T2 ctrl · T3 list · T4 mtp; the same T again goes back)
//   help            tap: quick help over the page · hold: the battery · shift: the guide (T1–T4 sections, blue pages)
//   shift + tape    the tape browser (8 tapes, styles, rename / load / new / clone / erase)
//   shift (held)    on the tape screen in free mode: the loop bpm
//   keys            velocity from the strike (com → sys → keyboard → velocity); sustain (midi cc 64) holds note offs
//   drop            on the sampler page: the lifted tape clip becomes the sample
import type { ButtonId, DeviceAction, DeviceMode, EncoderColor, ScreenView } from '../../core/types'
import { getFx } from '../../audio/fxapi'
import { INPUT_SOURCES, FM_STEP } from '../../audio/inputbus'
import { loadSamples } from '../../audio/samples'
import { browserOpen as presetBrowserOpen } from '../presets/browser' // B15
import { bus as eventBus } from '../../core/bus'
import { useApp } from '../../state/store'
import type { Gesture } from '../input'
import { input } from '../input'
import * as M from '../model'
import { addScreenOverlay } from '../screens/render'
import type { Frame } from '../screens/draw'
import {
  drawBattery,
  drawCom,
  drawCtrl,
  drawDim,
  drawGuide,
  drawHelp,
  drawInput,
  drawList,
  drawLoopBpm,
  drawOutput,
  drawSample,
  drawSys,
  type SysRow,
} from '../screens/io'
import { drawTapes } from '../screens/tapes'
import { drawMtpFiles } from '../screens/mtp' // B13
import { FX_PAL } from '../../fx/ui'
import { modeOfTrack } from '../presets/live'
import { screenPageFor, useDevice, useDeviceAnim } from '../state'
import { setCountInOn, useTape } from '../tape/store'
import { radioMix } from '../../audio/inputbus'
import { GUIDE, quickHelp } from './help'
import * as Exp from './export' // B13
import * as Mix from './mixdown'
import { deferOff, takeDeferred, wireMidiIn } from './midiin'
import {
  SETTINGS,
  STYLE_NAME,
  clockText,
  fmBand,
  loopBpm,
  passes,
  stepValue,
  valueText,
  type SysSettings,
} from './pure'
import * as Smp from './sampling'
import * as Src from './source'
import { io, patchCtrl, patchInput, patchSys, setScreen, useIo, type IoScreen } from './store'
import * as Tapes from './tapes'
import { keyVelocity, wireVelocity } from './velocity'
import * as Ctrl from './ctrlmode'
import { wireSync } from './sync'

export { keyVelocity, deferOff, takeDeferred }

type Press = Extract<Gesture, { kind: 'press' }>
type Release = Extract<Gesture, { kind: 'release' }>
type Hold = Extract<Gesture, { kind: 'hold' }>
type Turn = Extract<Gesture, { kind: 'turn' }>
type Tap = Extract<Gesture, { kind: 'encoderTap' }>
type Key = Extract<Gesture, { kind: 'key' }>

export interface IoHost {
  act(a: DeviceAction): void
  toSinks(a: DeviceAction): void
  play(): void
  stop(): void
}

let host: IoHost = { act: () => {}, toSinks: () => {}, play: () => {}, stop: () => {} }

const COM_PAGES: readonly IoScreen[] = ['sys', 'ctrl', 'list', 'mtp']
const MODE_KEYS = new Set<ButtonId>(['synth', 'drum', 'tape', 'mixer'])
const T_KEYS: Partial<Record<ButtonId, number>> = { t1: 0, t2: 1, t3: 2, t4: 3 }
const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0)
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/** turn detents: one step per this much knob travel */
const acc: Record<EncoderColor, number> = { blue: 0, green: 0, white: 0, orange: 0 }
function detents(c: EncoderColor, delta: number, size = 0.05): number {
  acc[c] += delta
  const n = Math.trunc(acc[c] / size)
  acc[c] -= n * size
  return n
}

export function screenOpen(): IoScreen | null {
  return io().screen
}

function close(): void {
  if (io().screen === 'tapes') Tapes.closeBrowser()
  setScreen(null)
}

function open(s: IoScreen): void {
  if (io().screen === 'tapes' && s !== 'tapes') Tapes.closeBrowser()
  setScreen(s)
}

// ---------------------------------------------------------------- presses

function pressOpen(g: Press, mode: DeviceMode): boolean {
  const s = io().screen
  const id = g.id
  const t = T_KEYS[id]
  switch (s) {
    case 'help':
      // any key closes the quick help (and does nothing else)
      close()
      return true
    case 'guide':
      if (t !== undefined) {
        useIo.setState({ guideSection: t, guidePage: 0 })
        return true
      }
      close()
      return !MODE_KEYS.has(id)
    case 'output':
      if (t === undefined) break
      if (t === 0) {
        if (g.shift) Mix.save()
        else Mix.play()
      } else if (t === 1) void Mix.stop()
      else if (t === 2) Mix.flip()
      else void Mix.record()
      return true
    case 'com':
      if (t === undefined) break
      open(COM_PAGES[t])
      return true
    case 'sys':
    case 'ctrl':
    case 'list':
    case 'mtp':
      if (t === undefined) break
      // the same T again goes back to com [M p.58]
      open(COM_PAGES[t] === s ? 'com' : COM_PAGES[t])
      return true
    case 'tapes':
      if (t === undefined) break
      Tapes.tap((['blue', 'green', 'white', 'orange'] as const)[t], g.shift)
      return true
    default:
      break
  }
  if (s && MODE_KEYS.has(id)) {
    // a mode key leaves our screen and does its own job
    close()
    return false
  }
  void mode
  return false
}

/** before the device's defaults: true = taken */
export function press(g: Press, mode: DeviceMode, view: ScreenView): boolean {
  const id = g.id
  void view
  // B14: ctrl mode — every key sends its cc; T2 again goes back to com, shift + com leaves
  if (Ctrl.ctrlOn() && !(id === 'com' && g.shift) && !(id === 't2' && !g.shift) && Ctrl.ctrlButton(id, true))
    return true
  if (id === 'help') {
    if (g.shift) {
      if (io().screen === 'guide') close()
      else {
        useIo.setState({ under: io().screen })
        open('guide')
      }
    }
    // a tap opens the quick help on release (a hold shows the battery instead)
    return true
  }
  if (id === 'mic') {
    if (g.shift) {
      if (io().screen === 'input') close()
      else open('input')
      void Src.engage()
      return true
    }
    if (io().screen === 'sample') {
      close()
      return true
    }
    if (Smp.sampleTarget(mode) && io().screen !== 'input') {
      Smp.prepare()
      return true
    }
    void Src.toggleInput()
    return true
  }
  if (id === 'com') {
    const s = io().screen
    if (g.shift) {
      if (s === 'com' || (s && COM_PAGES.includes(s))) close()
      else open('com')
      return true
    }
    if (s === 'output') close()
    else open('output')
    return true
  }
  if (id === 'tape' && g.shift) {
    if (io().screen === 'tapes') close()
    else {
      Tapes.openBrowser()
      open('tapes')
    }
    return true
  }
  if (pressOpen(g, mode)) return true
  // drop on the sampler page: the lifted tape clip is the sample (og)
  if (id === 'drop' && !g.shift && (mode === 'synth' || mode === 'drum') && !presetBrowserOpen()) {
    // B15: drop in the preset browser pastes a preset
    const target = Smp.sampleTarget(mode)
    if (target) {
      // B13: a clip with song takes is rendered to audio first
      if (Exp.clipHoldsNotes()) {
        void Exp.bounceClip().then((b) => b && Smp.assign(b, target))
        return true
      }
      const s = Smp.clipSample()
      if (s) {
        Smp.assign(s, target)
        return true
      }
    }
  }
  return false
}

export function release(g: Release): void {
  if (Ctrl.ctrlButton(g.id, false)) return // B14: ctrl mode's cc 0
  if (g.id !== 'help') return
  if (io().battery) {
    useIo.setState({ battery: false })
    return
  }
  if (!g.tap || g.shift) return
  if (io().screen === 'help') close()
  else if (io().screen !== 'guide') {
    useIo.setState({ under: io().screen })
    setScreen('help')
  }
}

export function hold(g: Hold): boolean {
  if (Ctrl.ctrlOn()) return true // B14: ctrl mode — a held key only sends its cc
  if (g.id !== 'help') return false
  if (!io().battery) {
    useIo.setState({ battery: true })
    void readBattery()
  }
  return true
}

// ---------------------------------------------------------------- encoders

function sysRows(): { def: (typeof SETTINGS)[number]; rows: SysRow[] } {
  const def = SETTINGS[io().sysRow] ?? SETTINGS[0]
  const sys = sysValues()
  return { def, rows: def.params.map((p) => ({ label: p.label, value: valueText(p, sys[p.key]) })) }
}

/** the settings as shown: velocity from the device model, the out channel from the app's settings */
function sysValues(): SysSettings {
  const sys = io().sys
  let channel = sys.outChannel
  try {
    channel = useApp.getState().settings.deviceChannel
  } catch {
    /* no app store */
  }
  return {
    ...sys,
    velocity: M.useDeviceModel.getState().velocity,
    outChannel: channel,
    countIn: useTape.getState().countInOn,
  }
}

export function setSys<K extends keyof SysSettings>(key: K, value: SysSettings[K]): void {
  patchSys({ [key]: value } as Partial<SysSettings>)
  if (key === 'velocity') M.setVelocityMode(value as M.VelocityMode)
  if (key === 'countIn') setCountInOn(!!value)
  if (key === 'outChannel') {
    try {
      useApp.getState().updateSettings({ deviceChannel: value as number })
    } catch {
      /* no app store */
    }
  }
  if (key === 'country') {
    const [lo, hi] = fmBand(value as SysSettings['country'])
    patchInput({ mhz: clamp(io().input.mhz, lo, hi) })
  }
}

function sysTurn(g: Turn): void {
  const st = io()
  if (g.color === 'blue') {
    const n = detents('blue', g.delta, 0.06)
    if (n) useIo.setState({ sysRow: clamp(st.sysRow + n, 0, SETTINGS.length - 1), paramRow: 0 })
    return
  }
  const { def } = sysRows()
  if (g.color === 'green') {
    const n = detents('green', g.delta, 0.06)
    if (n && def.params.length) useIo.setState({ paramRow: clamp(st.paramRow + n, 0, def.params.length - 1) })
    return
  }
  if (g.color === 'orange') {
    const p = def.params[st.paramRow]
    if (!p) return
    const n = detents('orange', g.delta, p.range ? 0.025 : 0.06)
    if (!n) return
    const cur = sysValues()[p.key]
    setSys(p.key, stepValue(p, cur as never, n) as never)
  }
}

const listMeta = new Map<string, { timestamp: boolean }>()

function devices(): { name: string; connected: boolean }[] {
  try {
    const m = useApp.getState().midi
    const seen = new Map<string, boolean>()
    for (const p of [...m.inputs, ...m.outputs])
      seen.set(p.name, (seen.get(p.name) ?? false) || p.state === 'connected')
    return [...seen].map(([name, connected]) => ({ name, connected }))
  } catch {
    return []
  }
}

const LIST_ROWS = ['CLOCK', 'NOTES', 'OTHER', 'TIMESTAMP'] as const

function listRows(): SysRow[] {
  const sys = io().sys
  const d = devices()[io().listRow]
  const ts = d ? (listMeta.get(d.name)?.timestamp ?? false) : false
  return [
    { label: 'CLOCK', value: sys.clock },
    { label: 'NOTES', value: sys.notes },
    { label: 'OTHER', value: sys.other },
    { label: 'TIMESTAMP', value: ts ? 'ON' : 'OFF' },
  ]
}

function listTurn(g: Turn): void {
  const st = io()
  if (g.color === 'blue') {
    const n = detents('blue', g.delta, 0.06)
    if (n) useIo.setState({ listRow: clamp(st.listRow + n, 0, Math.max(0, devices().length - 1)) })
  } else if (g.color === 'green') {
    const n = detents('green', g.delta, 0.06)
    if (n) useIo.setState({ listParam: clamp(st.listParam + n, 0, LIST_ROWS.length - 1) })
  } else if (g.color === 'orange') {
    const n = detents('orange', g.delta, 0.06)
    if (!n) return
    const row = LIST_ROWS[st.listParam]
    if (row === 'TIMESTAMP') {
      const d = devices()[st.listRow]
      if (d) listMeta.set(d.name, { timestamp: n > 0 })
      return
    }
    const key = row.toLowerCase() as 'clock' | 'notes' | 'other'
    const def = SETTINGS[2].params.find((p) => p.key === key)!
    setSys(key, stepValue(def, io().sys[key] as never, n) as never)
  }
}

function inputTurn(g: Turn): void {
  const inp = io().input
  switch (g.color) {
    case 'blue': {
      const n = detents('blue', g.delta, 0.08)
      if (n) {
        const i = clamp(INPUT_SOURCES.indexOf(inp.source) + n, 0, INPUT_SOURCES.length - 1)
        patchInput({ source: INPUT_SOURCES[i] })
        Src.syncMonitor()
        // the mic is asked for inside this gesture, once the line / mic source is picked
        if (INPUT_SOURCES[i] === 'line') void Src.engage()
      }
      return
    }
    case 'green': {
      if (inp.source === 'radio') {
        const n = detents('green', g.delta, g.shift ? 0.04 : 0.012)
        if (n) {
          const [lo, hi] = fmBand(io().sys.country)
          patchInput({ mhz: Math.round(clamp(inp.mhz + n * FM_STEP, lo, hi) * 100) / 100 })
        }
      } else {
        const n = detents('green', g.delta, 0.08)
        if (n) patchInput({ mono: n > 0 })
      }
      return
    }
    case 'white':
      patchInput({ threshold: clamp(inp.threshold + g.delta, 0, 1) })
      return
    default:
      patchInput({ gainDb: Math.round(clamp(inp.gainDb + g.delta * 48, -24, 24) * 10) / 10 })
  }
}

export function turn(g: Turn, page: string, mode: DeviceMode): boolean {
  const s = io().screen
  void page
  void mode
  if (!s) return false
  switch (s) {
    case 'input':
      inputTurn(g)
      break
    case 'sample':
      if (g.color === 'white' || g.color === 'orange') inputTurn(g)
      break
    case 'output':
      if (g.color === 'blue') {
        const n = detents('blue', g.delta, 0.08)
        if (n) Mix.selectOutput(n > 0 ? 1 : 0)
      }
      break
    case 'sys':
      sysTurn(g)
      break
    case 'list':
      listTurn(g)
      break
    case 'ctrl': {
      // B14: the encoders send cc 1–4; shift + turn sets the page [M p.57]
      if (!g.shift) {
        Ctrl.ctrlTurn(g.color, g.delta)
        break
      }
      const c = io().ctrl
      const n = detents(g.color, g.delta, 0.06)
      if (!n) break
      if (g.color === 'blue') patchCtrl({ channel: clamp(c.channel + n, 1, 16) })
      else if (g.color === 'green') patchCtrl({ absolute: n > 0 })
      else if (g.color === 'white') patchCtrl({ octave: clamp(c.octave + n, -4, 4) })
      break
    }
    case 'tapes':
      Tapes.turn(g.color, g.delta)
      break
    case 'mtp': // B13
      Exp.mtpTurn(g.color, g.delta)
      break
    case 'guide':
      if (g.color === 'blue') {
        const n = detents('blue', g.delta, 0.08)
        const sec = GUIDE[io().guideSection]
        if (n && sec) useIo.setState({ guidePage: clamp(io().guidePage + n, 0, sec.pages.length - 1) })
      }
      break
    case 'help':
      close()
      return false
    default:
      break
  }
  return true
}

export function encoderTap(g: Tap, page: string, mode: DeviceMode): boolean {
  const s = io().screen
  void page
  void mode
  if (!s) return false
  switch (s) {
    case 'input':
      if (g.color === 'green' && io().input.source === 'radio') Src.scan()
      break
    case 'output':
      if (g.color === 'blue') {
        if (g.shift) Mix.save()
        else Mix.play()
      } else if (g.color === 'green') void Mix.stop()
      else if (g.color === 'white') Mix.flip()
      else void Mix.record()
      break
    case 'com':
      if (g.color === 'blue') useIo.setState({ advertise: !io().advertise })
      else if (g.color === 'orange') useIo.setState({ charging: !io().charging })
      break
    case 'tapes':
      Tapes.tap(g.color, g.shift)
      break
    case 'mtp': // B13: blue / ochre copy the file, orange ejects
      if (g.color === 'orange') open('com')
      else if (g.color !== 'white') void Exp.mtpCopy()
      break
    case 'ctrl':
      if (!g.shift) Ctrl.ctrlTap(g.color) // B14
      break
    case 'help':
      close()
      break
    default:
      break
  }
  return true
}

// ---------------------------------------------------------------- keys

/** a musical key: sampling takes it; the quick help closes */
export function key(g: Key): boolean {
  const s = io().screen
  // B14: ctrl mode — the keys send notes, the device stays silent
  if (s === 'ctrl' || (!g.down && Ctrl.ctrlHolds(g.index))) {
    Ctrl.ctrlKey(g.index, g.down)
    return true
  }
  if (s === 'sample') {
    const mode = useDevice.getState().mode
    const target = Smp.sampleTarget(mode)
    if (g.down && target) Smp.keyDown(g.index, target)
    else if (!g.down) void Smp.keyUp(g.index)
    return true
  }
  if (s === 'help' && g.down) close()
  return false
}

// ---------------------------------------------------------------- screens

let batteryPct: number | null = null

async function readBattery(): Promise<void> {
  try {
    const nav = navigator as unknown as { getBattery?: () => Promise<{ level: number }> }
    if (nav.getBattery) batteryPct = Math.round((await nav.getBattery()).level * 100)
  } catch {
    batteryPct = null
  }
}

const monitor: { type: string; ch: string; a: string; b: string }[] = []
const lamps = { clock: 0, sense: 0, sysex: 0 }

function noteMidi(d: number[]): void {
  const st = d[0]
  if (st === 0xfa || st === 0xfb || st === 0xfc || st === 0xf8) return void (lamps.clock = now())
  if (st === 0xfe) return void (lamps.sense = now())
  if (st === 0xf0) return void (lamps.sysex = now())
  if (st >= 0xf0) return
  const type = st & 0xf0
  const ch = String((st & 0x0f) + 1).padStart(2, '0')
  const names: Record<number, string> = {
    0x80: 'NOTE OFF',
    0x90: 'NOTE ON',
    0xa0: 'AFTERTOUCH',
    0xb0: 'CC',
    0xc0: 'PROGRAM',
    0xd0: 'PRESSURE',
    0xe0: 'BEND',
  }
  let name = names[type] ?? 'MIDI'
  let a = String(d[1] ?? '')
  let b = String(d[2] ?? '')
  if (type === 0x90 && (d[2] ?? 0) === 0) name = 'NOTE OFF'
  if (type === 0xe0) {
    a = String((((d[2] ?? 64) << 7) | (d[1] ?? 0)) - 8192)
    b = ''
  }
  if (type === 0xc0 || type === 0xd0) b = ''
  monitor.push({ type: name, ch, a, b })
  if (monitor.length > 40) monitor.shift()
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function drawIoScreen(ctx: CanvasRenderingContext2D, f: Frame): boolean {
  Tapes.applyStyle()
  const st = io()
  const s = st.screen
  if (!s) return false
  const full = (): void => {
    ctx.fillStyle = FX_PAL.bg
    ctx.fillRect(0, 0, 320, 160)
  }
  const inp = st.input
  switch (s) {
    case 'help': {
      const d = useDevice.getState()
      const page = screenPageFor(d.view, d.mode, useDeviceAnim.getState().masterPage)
      const t = d.focus as M.TrackIndex
      const mode = modeOfTrack(t) ?? (t === 0 ? 'drum' : 'synth')
      const fx = page === 'masterFx' ? getFx('master').id : getFx(t).id
      drawHelp(
        ctx,
        quickHelp(page, {
          engine: M.currentPreset(mode).engine ?? useDeviceAnim.getState().engines[t],
          fx: fx === 'none' ? null : fx,
          mode,
          io: st.under,
        }),
      )
      return true
    }
    case 'guide': {
      full()
      const sec = GUIDE[st.guideSection] ?? GUIDE[0]
      drawGuide(ctx, f, {
        sections: GUIDE.map((g) => g.name),
        section: st.guideSection,
        page: st.guidePage,
        pages: sec.pages.length,
        lines: sec.pages[st.guidePage] ?? [],
      })
      return true
    }
    case 'input':
      full()
      drawInput(ctx, f, {
        source: INPUT_SOURCES.indexOf(inp.source),
        mono: inp.mono,
        mhz: inp.mhz,
        threshold: inp.threshold,
        gainDb: inp.gainDb,
        level: Src.level(),
        on: st.inputOn,
        signal: radioMix(inp.mhz).signal,
        scanAt: st.scanAt,
      })
      return true
    case 'sample': {
      full()
      const r = Smp.recording()
      drawSample(ctx, f, {
        recording: r.on,
        sec: r.sec,
        maxSec: Smp.SAMPLE_MAX_SEC,
        key: r.key ?? 0,
        level: Src.level(),
        threshold: inp.threshold,
      })
      return true
    }
    case 'output': {
      full()
      const v = Mix.mixdownView()
      drawOutput(ctx, f, v, clockText(v.seconds))
      return true
    }
    case 'com':
      full()
      drawCom(ctx, f, { advertise: st.advertise, charging: st.charging })
      return true
    case 'sys': {
      full()
      const { def, rows } = sysRows()
      const d = new Date()
      const special =
        def.name === 'CLOCK' ? 'clock' : def.name === 'BATTERY' ? 'battery' : def.name === 'MONITOR' ? 'monitor' : null
      if (special === 'battery' && batteryPct === null) void readBattery()
      const t = now()
      drawSys(ctx, f, {
        settings: SETTINGS.map((x) => x.name),
        row: st.sysRow,
        param: st.paramRow,
        rows: special ? null : rows,
        special,
        date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
        time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
        battery: batteryPct === null ? '–' : `${batteryPct}%`,
        monitor,
        lamps: { clock: t - lamps.clock < 300, sense: t - lamps.sense < 600, sysex: t - lamps.sysex < 300 },
      })
      return true
    }
    case 'ctrl':
    case 'mtp':
      full()
      drawCtrl(ctx, f, st.ctrl, s === 'mtp')
      if (s === 'mtp') drawMtpFiles(ctx, Exp.mtpView(), f) // B13
      return true
    case 'list': {
      full()
      const ds = devices()
      drawList(ctx, f, {
        devices: ds.map((x) => x.name.toUpperCase()),
        row: Math.min(st.listRow, Math.max(0, ds.length - 1)),
        param: st.listParam,
        rows: listRows(),
        connected: !!ds[st.listRow]?.connected,
      })
      return true
    }
    case 'tapes': {
      full()
      const ui = Tapes.browserUi()
      const slots = Tapes.tapeSlots()
      const cur = M.useDeviceModel.getState().tape.tape
      const lanes = Tapes.lanesOf(ui.cursor)
      const len = Math.max(1, Tapes.tapeEndOf(ui.cursor), 64)
      drawTapes(ctx, f, {
        rows: slots.map((x, i) => ({ name: x.name, loaded: i === cur, used: i === cur || !!x.saved })),
        cursor: ui.cursor,
        style: slots[ui.cursor].style,
        styleName: STYLE_NAME[slots[ui.cursor].style],
        lanes: [0, 1, 2, 3].map((l) =>
          (lanes?.[l] ?? []).map((t) => [t.start / len, (t.start + t.len) / len] as const),
        ),
        rename: ui.rename ? ui.rename.pos : null,
        flash: ui.flash,
        flashAge: now() - ui.flashAt,
      })
      return true
    }
    default:
      return false
  }
}

/** over everything: the loop bpm while shift is held on the tape screen, the battery, the brightness */
function drawAlways(ctx: CanvasRenderingContext2D, f: Frame): boolean {
  const st = io()
  const d = f.s
  const m = M.useDeviceModel.getState()
  if (!st.screen && (d.view === 'tape' || d.view === 'idle') && m.tempo.sync === 'free' && input.shiftActive()) {
    const { loop } = m.tape
    const len = loop.in !== null && loop.out !== null ? loop.out - loop.in : 0
    drawLoopBpm(ctx, loop.on ? loopBpm(len, m.tempo.bpm, m.tape.speed) : null)
  }
  if (st.battery) drawBattery(ctx, batteryPct)
  drawDim(ctx, st.sys.brightness)
  return true
}

// ---------------------------------------------------------------- wiring

let wired = false

export function wireIo(h: IoHost): void {
  host = h
  if (wired) return
  wired = true
  Src.wireSource()
  Smp.wireDrop(() => useDevice.getState().mode)
  Exp.wireExport() // B13
  wireVelocity()
  wireMidiIn({ act: (a) => host.act(a), play: () => host.play() }, () => {
    try {
      return useApp.getState().settings.deviceChannel
    } catch {
      return 1
    }
  })
  Tapes.wireTapes({ act: (a) => host.act(a), toSinks: (a) => host.toSinks(a), stop: () => host.stop() })
  // B14: midi sync (clock, transport, link, OUT filters); leaving ctrl mode lets go of what it holds
  wireSync({ play: () => host.play(), stop: () => host.stop() })
  useIo.subscribe((st, prev) => {
    if (prev.screen === 'ctrl' && st.screen !== 'ctrl') Ctrl.ctrlLeave()
  })
  void loadSamples()
  // the count-in setting lives on the tape (the sys page writes it there)
  setCountInOn(io().sys.countIn)
  addScreenOverlay(drawIoScreen)
  addScreenOverlay(drawAlways, true)
  eventBus.on('midi:in', (e) => {
    if (Array.isArray(e?.data) && e.data.length && passes(io().sys.other, 'in')) noteMidi(e.data)
  })
}

/** tests */
export function resetIo(): void {
  useIo.setState({ screen: null, under: null, battery: false, inputOn: false })
}
