// web midi connection to the op–1 field: ports, permission, timed output, input parsing and the transport
// sink that turns the timeline into what the (monotimbral) field understands. see docs/research/midi.md.
import { bus } from '../core/bus'
import type { ScheduledNote, TransportSink } from '../core/sink'
import type {
  AutomationTarget,
  DeviceAction,
  DeviceSettings,
  DrumVoice,
  EncoderColor,
  EncoderPage,
  MidiPortInfo,
  MidiRouting,
  MidiStatus,
  ScreenView,
  Song,
} from '../core/types'
import { useDevice } from '../device/state'
import { useApp } from '../state/store'
import { describeMessage } from './describe'
import { EchoGuard, InputTranslator, type InputContext } from './input'
import { MidiLog } from './log'
import {
  DEVICE_CC,
  DRUM_NOTES,
  DRUM_VOICES,
  GM_DRUM_NOTES,
  MASTER_PARAM_CC,
  MIXER_CC,
  isDrumProgram,
  isOp1Port,
  modeValueForProgram,
  programLabel,
  tempoToCC,
} from './op1map'
import { clamp7, isRealtimeTick, msg, parseMessage } from './parse'
import { TimedQueue, type QueueItem } from './queue'
import * as R from './routing'

/** B14: a filter every outgoing message passes (null = not sent; may rewrite the bytes) */
export type OutGate = (data: number[], at?: number) => number[] | null
let outGate: OutGate | null = null
export function setOutGate(g: OutGate | null): void {
  outGate = g
}

export interface MidiController {
  readonly supported: boolean
  readonly connected: boolean
  /** request access. prompt=false only succeeds if permission was already granted. updates useApp().midi */
  init(opts?: { prompt?: boolean }): Promise<MidiStatus>
  /** re-scan ports */
  refresh(): void
  /** null = auto (first connected op–1 port; other gear is never picked automatically) */
  selectOutput(id: string | null): void
  selectInput(id: string | null): void
  send(data: number[], atPerfMs?: number): void
  /** channel is 1..16 */
  noteOn(channel: number, note: number, velocity: number, atPerfMs?: number): void
  noteOff(channel: number, note: number, atPerfMs?: number): void
  cc(channel: number, controller: number, value: number, atPerfMs?: number): void
  /** -1..1 */
  pitchBend(channel: number, value: number, atPerfMs?: number): void
  /** program 0..127 (field: 0–7 synth slots, 8–15 drum slots) */
  programChange(channel: number, program: number, atPerfMs?: number): void
  clock(atPerfMs?: number): void
  start(atPerfMs?: number): void
  stop(atPerfMs?: number): void
  continue(atPerfMs?: number): void
  /** song position pointer, in 16th steps */
  songPosition(step: number, atPerfMs?: number): void
  /** all notes off / reset on every channel */
  panic(): void
  /** short audible test of a track's sound: program change to its slot (if enabled) + a phrase on deviceChannel */
  testTrack(trackIndex: 0 | 1 | 2 | 3): void
  /** fire one drum voice on the device (drum map check) */
  testDrum(voice: DrumVoice): void
  /** resolve the device note for a drum voice (settings.drumMap override, else DRUM_NOTES) */
  drumNote(voice: DrumVoice): number
  /** transport sink: notes -> channels per settings, cue/automation -> cc, clock + start/stop */
  readonly sink: TransportSink
}

// ---------------------------------------------------------------- tuning

/** the fallback pump sends queued messages this far ahead of now */
const PUMP_AHEAD_MS = 60
const PUMP_INTERVAL_MS = 25
/** continuous cc streams: one message per (channel, cc) per this many ms (~50/s) */
const CC_THROTTLE_MS = 20
/** a master cue owns its cc against automation lanes for this many steps, so a per-step macro burst (drum filter sweep) is never undercut */
const MASTER_HOLD_STEPS = 1.5
/** a macro note (stutter, roll, crash) whose note off never comes rings at most this many steps */
const CUE_NOTE_MAX_STEPS = 8
/** the tape loop trick repeats one beat, like the preview's looper */
const LOOP_STEPS = 4
/** encoder sweeps: at most this many messages per second */
const RAMP_RATE = 30
const DEFAULT_SLOTS: [number, number, number, number] = [8, 0, 1, 2]
/** a repeated request for the sound the device just got is ignored for this long */
const SAME_SOUND_MS = 1500

const now = (): number => performance.now()

interface Held {
  key: string
  channel: number
  note: number
  /** the timeline track the note belongs to (mute gate, per-track release) */
  track: number
  on: number
  off: number
  velocity: number
  item: QueueItem
  /** started by a macro note cue: only these are shortened by a noteOff cue */
  cue?: boolean
}

/** one scheduler tick's worth of timeline events, replayed in time order */
type Pending =
  | { kind: 'note'; at: number; n: ScheduledNote }
  | { kind: 'cue'; at: number; action: DeviceAction }
  | { kind: 'auto'; at: number; trackIndex: number; target: AutomationTarget; value: number }

interface CCState {
  lastT: number
  lastV: number
  pending: QueueItem | null
}

function errorText(err: unknown): string {
  const e = err as { name?: string; message?: string } | null
  if (e?.name === 'SecurityError' || e?.name === 'NotAllowedError') return 'midi permission denied'
  if (e?.name === 'NotSupportedError') return 'web midi is not available here'
  return (e?.message || String(err) || 'midi failed').toLowerCase()
}

function portInfo(port: MIDIPort): MidiPortInfo {
  const name = port.name?.trim() || 'unnamed port'
  return {
    id: port.id,
    name,
    manufacturer: port.manufacturer?.trim() || '',
    state: port.state === 'connected' ? 'connected' : 'disconnected',
    isOp1: isOp1Port(name),
  }
}

function listPorts<T extends MIDIPort>(map: ReadonlyMap<string, T> | { forEach(cb: (p: T) => void): void }): T[] {
  const out: T[] = []
  map.forEach((p: T) => out.push(p))
  return out
}

class WebMidi implements MidiController {
  private access: MIDIAccess | null = null
  private output: MIDIOutput | null = null
  private input: MIDIInput | null = null
  private pending: Promise<MidiStatus> | null = null
  private unsubscribe: (() => void) | null = null
  private watchingPermission = false
  private lastPortsKey = ''

  private queue = new TimedQueue()
  private pumpTimer: ReturnType<typeof setInterval> | null = null
  /** latest perf ms the transport has scheduled: queued messages up to here can no longer be cancelled */
  private horizon = 0

  private held = new Map<string, Held>()
  private ccs = new Map<string, CCState>()
  /** "ch:cc" -> perf ms an encoder sweep owns that cc until */
  private rampUntil = new Map<string, number>()

  private outLog = new MidiLog('out')
  private inLog = new MidiLog('in')
  private echo = new EchoGuard()
  private translator = new InputTranslator()

  // playback
  private song: Song | null = null
  private running = false
  private lastStep = 0
  private lastStepAt = 0
  private stepMs = 125
  private view: ScreenView | null = null
  /** what we last told the device to play: program number and drum/synth mode */
  private program: number | null = null
  private drumMode: boolean | null = null
  private programAt = -Infinity
  private clockLogAt = -Infinity
  private batch: Pending[] = []
  private batchQueued = false
  private selfRouting = false
  private warned = new Set<string>()
  /** timeline tracks muted by cues while playing: their notes never reach the device */
  private muted = new Set<number>()
  /** perf ms (before latency) of clock pulses already handed to the port. they can't be taken back. */
  private clockSent: number[] = []
  /** how many upcoming clock pulses must not be sent (old pulses still on the wire after a relocate) */
  private clockSkip = 0

  readonly sink: TransportSink = {
    id: 'midi',
    start: (song, step, perfMs) => this.guard('start', () => this.onStart(song, step, perfMs)),
    stop: (perfMs) => this.guard('stop', () => this.onStop(perfMs)),
    step: (step, perfMs, stepMs) => this.guard('step', () => this.onStep(step, perfMs, stepMs)),
    note: (n, perfMs) => this.defer({ kind: 'note', at: perfMs, n }),
    cue: (action, perfMs) => this.defer({ kind: 'cue', at: perfMs, action }),
    automation: (trackIndex, target, value, perfMs) =>
      this.defer({ kind: 'auto', at: perfMs, trackIndex, target, value }),
    tempo: (bpm, perfMs) => this.guard('tempo', () => this.onTempo(bpm, perfMs)),
  }

  get supported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function'
  }

  get connected(): boolean {
    return !!this.access && !!this.output && this.output.state === 'connected'
  }

  // ------------------------------------------------------------ access

  init(opts: { prompt?: boolean } = {}): Promise<MidiStatus> {
    const prompt = opts.prompt ?? true
    const { setMidi } = useApp.getState()
    if (!this.supported) {
      setMidi({ status: 'unsupported', error: null })
      return Promise.resolve('unsupported')
    }
    if (this.access) {
      if (useApp.getState().midi.status !== 'ready') setMidi({ status: 'ready', error: null })
      this.resolvePorts()
      return Promise.resolve('ready')
    }
    if (this.pending) return this.pending
    this.pending = this.requestAccess(prompt).finally(() => {
      this.pending = null
    })
    return this.pending
  }

  private async requestAccess(prompt: boolean): Promise<MidiStatus> {
    const { setMidi } = useApp.getState()
    if (!prompt) {
      const state = await this.permissionState()
      if (state === 'denied') {
        setMidi({ status: 'denied', error: 'midi is blocked for this site in the browser settings' })
        return 'denied'
      }
      if (state !== 'granted') {
        if (useApp.getState().midi.status !== 'ready') setMidi({ status: 'idle', error: null })
        return 'idle'
      }
    }
    setMidi({ status: 'requesting', error: null })
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false })
      this.attach(access)
      setMidi({ status: 'ready', error: null })
      this.resolvePorts()
      return 'ready'
    } catch (err) {
      setMidi({ status: 'denied', error: errorText(err), activeOutputId: null, activeInputId: null })
      return 'denied'
    }
  }

  /** 'granted' | 'denied' | 'prompt' | 'unknown' without ever showing a prompt */
  private async permissionState(): Promise<string> {
    try {
      const perms = navigator.permissions
      if (!perms?.query) return 'unknown'
      const status = await perms.query({ name: 'midi' as PermissionName })
      if (!this.watchingPermission && status.state === 'prompt') {
        // granted later from the site settings: connect without asking again
        this.watchingPermission = true
        status.onchange = () => {
          if (status.state === 'granted' && !this.access) void this.init({ prompt: false })
        }
      }
      return status.state
    } catch {
      return 'unknown'
    }
  }

  private attach(access: MIDIAccess): void {
    this.access = access
    access.onstatechange = () => this.guard('statechange', () => this.resolvePorts())
    if (this.unsubscribe) return
    this.unsubscribe = useApp.subscribe((s, prev) => {
      if (s.settings.outputId !== prev.settings.outputId || s.settings.inputId !== prev.settings.inputId) {
        this.guard('settings', () => this.resolvePorts())
      }
      if (
        s.settings.deviceChannel !== prev.settings.deviceChannel ||
        s.settings.trackChannels !== prev.settings.trackChannels
      ) {
        this.guard('channel', () => this.releaseAll(now()))
      }
      if (s.routing !== prev.routing) this.guard('routing', () => this.onRoutingChange(s.routing, prev.routing))
    })
  }

  refresh(): void {
    this.resolvePorts()
  }

  selectOutput(id: string | null): void {
    useApp.getState().updateSettings({ outputId: id })
    this.resolvePorts()
  }

  selectInput(id: string | null): void {
    useApp.getState().updateSettings({ inputId: id })
    this.resolvePorts()
  }

  /** re-scan, pick the active ports (saved choice if connected, else the first op–1), publish to the store */
  private resolvePorts(): void {
    const access = this.access
    if (!access) return
    const st = useApp.getState().settings
    const outPorts = listPorts<MIDIOutput>(access.outputs)
    const inPorts = listPorts<MIDIInput>(access.inputs)
    const outputs = outPorts.map(portInfo)
    const inputs = inPorts.map(portInfo)
    const outId = R.resolvePort(outputs, st.outputId)
    const inId = R.resolvePort(inputs, st.inputId)
    this.bindOutput(outPorts.find((p) => p.id === outId) ?? null)
    this.bindInput(inPorts.find((p) => p.id === inId) ?? null)
    const patch = { outputs, inputs, activeOutputId: outId, activeInputId: inId }
    const key = JSON.stringify(patch)
    if (key !== this.lastPortsKey) {
      this.lastPortsKey = key
      useApp.getState().setMidi(patch)
    }
  }

  private bindOutput(port: MIDIOutput | null): void {
    if (port === this.output) return
    const old = this.output
    if (old) {
      // release what is sounding on the old port while it may still be reachable
      if (old.state === 'connected') {
        this.cancelTest()
        this.releaseAll(now())
      }
      this.outLog.note(
        `${portInfo(old).name.toLowerCase()} · ${old.state === 'connected' ? 'released' : 'disconnected'}`,
        now(),
      )
    }
    this.output = port
    this.resetOutputState()
    if (!port) return
    this.outLog.note(`${portInfo(port).name.toLowerCase()} · connected`, now())
    if (this.running) this.resync()
  }

  private bindInput(port: MIDIInput | null): void {
    if (port === this.input) return
    if (this.input) this.input.onmidimessage = null
    this.input = port
    this.translator.reset()
    if (port) port.onmidimessage = (e: MIDIMessageEvent) => this.guard('input', () => this.onMessage(e))
  }

  /** forget everything that only made sense for the previous port */
  private resetOutputState(): void {
    this.queue.clear()
    this.held.clear()
    this.ccs.clear()
    this.rampUntil.clear()
    this.program = null
    this.drumMode = null
    // pulses sent to a previous port never reach this one
    this.clockSent = []
    this.clockSkip = 0
    this.syncTimer()
  }

  /** a device came (back) mid-song: pick the sound again and line its tape up with the timeline */
  private resync(): void {
    const st = useApp.getState().settings
    const r = useApp.getState().routing
    const t = now()
    if (st.sendTempo && this.song)
      this.transmit(msg.cc(this.deviceChannel(), DEVICE_CC.tempo, tempoToCC(this.song.bpm)))
    if ((r.mode === 'focus' || r.mode === 'record') && st.sendProgramChange) this.selectSound(r.track)
    if (st.sendClock) {
      // the next step() sends the first clock this port hears: start the device right there
      const step = Math.max(0, Math.round(this.lastStep + 1))
      const at = Math.max(t, this.lastStepAt + this.stepMs)
      this.transmit(msg.spp(step), at - 2)
      this.transmit(msg.continue(), at - 1)
      this.relocate(at - 1)
    }
  }

  /** a start / continue at `at` re-zeroes the device: every pulse already on the wire after it will be
   *  counted, so the same number of new pulses must not be sent */
  private relocate(at: number): void {
    const cut = now() - 5
    this.clockSent = this.clockSent.filter((t) => t > cut)
    this.clockSkip = this.clockSent.filter((t) => t > at).length
  }

  // ------------------------------------------------------------ output

  /** hand bytes to the port (timestamped, latency compensated) + log. false when nothing was sent. */
  private transmit(data: number[], at?: number, log = true): boolean {
    const out = this.output
    if (!out || out.state !== 'connected') return false
    // B14: the virtual device's midi OUT filters (clock / notes / other) and spp origin
    if (outGate) {
      const d = outGate(data, at)
      if (!d) return false
      data = d
    }
    const t0 = now()
    const lat = this.latency()
    const ts = at === undefined || !Number.isFinite(at) ? undefined : at + lat
    try {
      if (ts === undefined || ts <= t0) out.send(data)
      else out.send(data, ts)
    } catch (err) {
      this.warnOnce('send', err)
      return false
    }
    if (!isRealtimeTick(data)) {
      const t = ts === undefined ? t0 : Math.max(t0, ts)
      this.echo.note(data, t)
      if (log) this.outLog.push(data, t)
    }
    return true
  }

  send(data: number[], atPerfMs?: number): void {
    if (!Array.isArray(data) && !ArrayBuffer.isView(data)) return
    const bytes = Array.from(data as ArrayLike<number>, (b) => Number(b) & 0xff)
    if (bytes.length === 0) return
    this.track(bytes)
    this.transmit(bytes, atPerfMs)
  }

  noteOn(channel: number, note: number, velocity: number, atPerfMs?: number): void {
    this.transmit(msg.noteOn(channel, note, velocity), atPerfMs)
  }

  noteOff(channel: number, note: number, atPerfMs?: number): void {
    this.transmit(msg.noteOff(channel, note), atPerfMs)
  }

  cc(channel: number, controller: number, value: number, atPerfMs?: number): void {
    const data = msg.cc(channel, controller, value)
    this.track(data)
    this.transmit(data, atPerfMs)
  }

  pitchBend(channel: number, value: number, atPerfMs?: number): void {
    this.transmit(msg.bend(channel, value), atPerfMs)
  }

  programChange(channel: number, program: number, atPerfMs?: number): void {
    const data = msg.program(channel, program)
    this.track(data)
    this.transmit(data, atPerfMs)
  }

  clock(atPerfMs?: number): void {
    this.transmit(msg.clock(), atPerfMs)
  }

  start(atPerfMs?: number): void {
    this.transmit(msg.start(), atPerfMs)
  }

  stop(atPerfMs?: number): void {
    this.transmit(msg.stop(), atPerfMs)
  }

  continue(atPerfMs?: number): void {
    this.transmit(msg.continue(), atPerfMs)
  }

  songPosition(step: number, atPerfMs?: number): void {
    this.transmit(msg.spp(step), atPerfMs)
  }

  /** remember which sound / mode the device was told to use (also for messages sent by other modules) */
  private track(data: number[]): void {
    const type = data[0] & 0xf0
    if (type === 0xc0 && (data[0] & 0x0f) + 1 === this.deviceChannel()) {
      const p = data[1] & 0x7f
      this.program = p
      this.programAt = now()
      if (p <= 15) this.drumMode = isDrumProgram(p)
    } else if (type === 0xb0 && data[1] === DEVICE_CC.mode) {
      this.drumMode = (data[2] ?? 0) >= 64
    }
  }

  // ------------------------------------------------------------ queue

  private schedule(item: QueueItem): QueueItem {
    this.queue.add(item)
    this.syncTimer()
    return item
  }

  /** send every queued message due by `until` */
  private pump(until: number): void {
    for (const it of this.queue.takeDue(until)) {
      this.transmit(it.data, it.due)
      it.onSend?.()
    }
    this.syncTimer()
  }

  /** after a transport callback: everything up to what the transport has scheduled can go out now */
  private pumpScheduled(): void {
    this.pump(Math.max(now() + PUMP_AHEAD_MS, this.horizon))
  }

  private syncTimer(): void {
    if (this.queue.size > 0 && !this.pumpTimer) {
      this.pumpTimer = setInterval(() => this.guard('pump', () => this.pump(now() + PUMP_AHEAD_MS)), PUMP_INTERVAL_MS)
    } else if (this.queue.size === 0 && this.pumpTimer) {
      clearInterval(this.pumpTimer)
      this.pumpTimer = null
    }
  }

  private see(perfMs: number): void {
    if (Number.isFinite(perfMs) && perfMs > this.horizon) this.horizon = perfMs
  }

  // ------------------------------------------------------------ settings helpers

  private settings(): DeviceSettings {
    return useApp.getState().settings
  }

  private deviceChannel(): number {
    const c = this.settings().deviceChannel
    return Number.isInteger(c) && c >= 1 && c <= 16 ? c : 1
  }

  private trackChannel(track: number): number {
    const c = this.settings().trackChannels?.[track]
    return typeof c === 'number' && Number.isInteger(c) && c >= 1 && c <= 16 ? c : track + 1
  }

  private slot(track: number): number {
    const p = this.settings().slots?.[track]
    return typeof p === 'number' && Number.isInteger(p) && p >= 0 && p <= 127 ? p : (DEFAULT_SLOTS[track] ?? 0)
  }

  private latency(): number {
    const l = this.settings().midiLatencyMs
    return Number.isFinite(l) ? Math.max(-500, Math.min(500, l)) : 0
  }

  drumNote(voice: DrumVoice): number {
    const o = this.settings().drumMap?.[voice]
    if (typeof o === 'number' && Number.isInteger(o) && o >= 0 && o <= 127) return o
    return DRUM_NOTES[voice] ?? DRUM_NOTES.kick
  }

  /** is the device's live instrument a drum kit right now (as far as we know) */
  private drumFocus(): boolean {
    if (this.drumMode !== null) return this.drumMode
    return isDrumProgram(this.slot(useApp.getState().routing.track))
  }

  private stepAt(perfMs: number): number {
    return this.lastStep + (perfMs - this.lastStepAt) / Math.max(1, this.stepMs)
  }

  // ------------------------------------------------------------ notes

  /** cc 93 + program change for a track's slot. the same program again within a moment is skipped:
   *  routing changes, the tape session and transport start may all ask for it, and every reload of a slot
   *  is audible on the device. */
  private selectSound(track: number, at?: number, force = false): void {
    const ch = this.deviceChannel()
    const program = this.slot(track)
    if (!force && program === this.program && now() - this.programAt < SAME_SOUND_MS) return
    if (program <= 15) this.cc(ch, DEVICE_CC.mode, modeValueForProgram(program), at === undefined ? undefined : at - 1)
    this.programChange(ch, program, at)
  }

  /** the channel a track's notes go out on: every track on its own channel in 'all' (multitimbral gear),
   *  else the device channel (the field's one live instrument) */
  private noteChannel(track: number): number {
    return useApp.getState().routing.mode === 'all' ? this.trackChannel(track) : this.deviceChannel()
  }

  /** the note number a timeline note becomes. other gear in 'all' mode gets general midi drums: the
   *  op–1 kit keys (53–76) mean nothing there. */
  private deviceNote(n: { track: number; kind: ScheduledNote['kind']; pitch: number; drum?: DrumVoice }): number {
    const st = this.settings()
    const octave = this.song?.tracks[n.track]?.octave ?? 0
    const gm = useApp.getState().routing.mode === 'all' && !(this.output && portInfo(this.output).isOp1)
    const drum = gm ? (v: DrumVoice) => GM_DRUM_NOTES[v] ?? this.drumNote(v) : (v: DrumVoice) => this.drumNote(v)
    return R.deviceNoteNumber(n, octave, st.transpose, drum)
  }

  /** a note on `ch` with its note off queued. returns what is now held, or null when the hit merged into a
   *  note already sounding, lost the voice cap or could not be sent. */
  private playNote(n: ScheduledNote, perfMs: number, ch: number): Held | null {
    const note = this.deviceNote(n)
    const velocity = Math.max(1, Math.min(127, Math.round(n.velocity) || 1))
    const off = R.noteOffTime(perfMs, n.durationMs)
    const key = `${ch}:${note}`

    // same key still sounding into this note: a duplicate hit merges, otherwise cut the old one first
    const prev = this.held.get(key)
    if (prev) {
      if (Math.abs(prev.on - perfMs) < 1) {
        if (off > prev.off) this.moveOff(prev, off)
        return null
      }
      this.cut(prev, perfMs - 1)
    }

    // the field has ~6 voices: drop the quietest (newest on a tie). counted per channel, so every part of
    // multitimbral gear gets its own six.
    const sounding = [...this.held.values()].filter((h) => h.channel === ch && h.on <= perfMs && h.off > perfMs)
    const victim = R.pickVoiceToDrop(sounding, { on: perfMs, velocity })
    if (victim === 'incoming') return null
    if (typeof victim === 'number') this.cut(sounding[victim], perfMs - 1)

    if (!this.transmit(msg.noteOn(ch, note, velocity), perfMs)) return null
    const held: Held = {
      key,
      channel: ch,
      note,
      track: n.track,
      on: perfMs,
      off,
      velocity,
      item: null as unknown as QueueItem,
    }
    held.item = this.offItem(held)
    this.held.set(key, held)
    return held
  }

  private offItem(h: Held): QueueItem {
    const item: QueueItem = {
      due: h.off,
      data: msg.noteOff(h.channel, h.note),
      tag: 'off',
      key: h.key,
      onSend: () => {
        if (this.held.get(h.key)?.item === item) this.held.delete(h.key)
      },
    }
    return this.schedule(item)
  }

  private moveOff(h: Held, off: number): void {
    this.queue.cancel(h.item)
    h.off = off
    h.item = this.offItem(h)
  }

  /** end a held note early (never before it started, never after its own off) */
  private cut(h: Held, at: number): void {
    this.queue.cancel(h.item)
    this.held.delete(h.key)
    this.transmit(msg.noteOff(h.channel, h.note), Math.max(Math.min(at, h.off), h.on + 1))
  }

  /** note off for everything we hold, at `at` */
  private releaseAll(at: number): void {
    for (const h of [...this.held.values()]) this.cut(h, at)
    this.held.clear()
    this.syncTimer()
  }

  /** note off for one timeline track's held notes, at `at` (a mute cue) */
  private releaseTrack(track: number, at: number): void {
    for (const h of [...this.held.values()]) if (h.track === track) this.cut(h, at)
    this.syncTimer()
  }

  // ------------------------------------------------------------ cc helpers

  /** a continuous cc value: skipped when unchanged, coalesced to one message per CC_THROTTLE_MS */
  private sendValue(ch: number, controller: number, value: number, at: number, force = false): void {
    const key = `${ch}:${controller}`
    const v = clamp7(value)
    const st = this.ccs.get(key)
    if (!force && st) {
      if (st.lastV === v && !st.pending) return
      if (at - st.lastT < CC_THROTTLE_MS) {
        if (st.pending) {
          if (v === st.lastV) {
            this.queue.cancel(st.pending)
            st.pending = null
          } else st.pending.data[2] = v
        } else {
          const item: QueueItem = {
            due: st.lastT + CC_THROTTLE_MS,
            data: msg.cc(ch, controller, v),
            tag: 'cc',
            key,
            onSend: () => {
              st.lastT = item.due
              st.lastV = item.data[2]
              st.pending = null
            },
          }
          st.pending = this.schedule(item)
        }
        return
      }
    }
    if (st?.pending) this.queue.cancel(st.pending)
    if (this.transmit(msg.cc(ch, controller, v), at)) this.ccs.set(key, { lastT: at, lastV: v, pending: null })
  }

  /** a one-shot switch cc (jump, loop toggle, tape stop / play): always sent, never deduplicated */
  private trigger(controller: number, at?: number): void {
    this.transmit(msg.cc(this.deviceChannel(), controller, 127), at)
  }

  private cancelRamps(pred: (key: string) => boolean): void {
    this.queue.removeWhere((it) => (it.tag === 'ramp' || it.tag === 'cc') && !!it.key && pred(it.key))
    for (const [key, st] of this.ccs) if (st.pending && pred(key)) st.pending = null
    for (const key of [...this.rampUntil.keys()]) if (pred(key)) this.rampUntil.delete(key)
    this.syncTimer()
  }

  /** best guess of where an encoder sits before a sweep: what we last sent, else what the screen shows */
  private sweepFrom(key: string, encoder: EncoderColor): number {
    const st = this.ccs.get(key)
    if (st) return st.pending ? st.pending.data[2] : st.lastV
    try {
      const v = useDevice.getState().encoders[encoder]
      if (Number.isFinite(v)) return R.value01ToCC(v)
    } catch {
      /* device store not ready */
    }
    return 64
  }

  private encoderCue(a: Extract<DeviceAction, { type: 'encoder' }>, perfMs: number): void {
    const page: EncoderPage = a.page ?? R.pageForView(this.view)
    const controller = R.encoderCueCC(page, a.encoder, this.drumFocus())
    if (controller === null) return
    const ch = this.deviceChannel()
    const key = `${ch}:${controller}`
    const target = R.value01ToCC(a.value)
    const durMs = Math.max(0, Number(a.duration) || 0) * 1000
    const from = this.sweepFrom(key, a.encoder)
    this.cancelRamps((k) => k === key)
    if (durMs <= 0) {
      this.sendValue(ch, controller, target, perfMs, true)
      return
    }
    const st: CCState = this.ccs.get(key) ?? { lastT: perfMs, lastV: from, pending: null }
    this.ccs.set(key, st)
    for (const s of R.rampSteps(from, target, durMs, RAMP_RATE)) {
      const due = perfMs + s.dt
      this.schedule({
        due,
        data: msg.cc(ch, controller, s.value),
        tag: 'ramp',
        key,
        onSend: () => {
          st.lastT = due
          st.lastV = s.value
        },
      })
    }
    this.rampUntil.set(key, perfMs + durMs)
  }

  private rampOwns(key: string, at: number): boolean {
    const until = this.rampUntil.get(key)
    if (until === undefined) return false
    if (at <= until) return true
    this.rampUntil.delete(key)
    return false
  }

  // ------------------------------------------------------------ transport sink

  /** notes, cues and automation of one scheduler tick are collected and handled together right after it */
  private defer(item: Pending): void {
    if (!Number.isFinite(item.at)) item.at = now()
    this.batch.push(item)
    if (this.batchQueued) return
    this.batchQueued = true
    queueMicrotask(() => this.flushBatch())
  }

  /** the transport hands over a step's notes before its cues. replaying the tick in time order with cues
   *  first (by a 1 ms margin) means a focus switch on a section boundary already owns that boundary's notes,
   *  and nothing of the old track starts on the new sound. */
  private flushBatch(): void {
    this.batchQueued = false
    const items = this.batch
    this.batch = []
    if (items.length === 0) return
    const order = (p: Pending): number => p.at - (p.kind === 'cue' ? 1 : 0)
    items.sort((a, b) => order(a) - order(b))
    for (const it of items) {
      if (it.kind === 'note') this.guard('note', () => this.onNote(it.n, it.at))
      else if (it.kind === 'cue') this.guard('cue', () => this.onCue(it.action, it.at))
      else this.guard('automation', () => this.onAutomation(it.trackIndex, it.target, it.value, it.at))
    }
    this.guard('pump', () => this.pumpScheduled())
  }

  private onStart(song: Song, step: number, perfMs: number): void {
    const restart = this.running
    this.song = song
    this.running = true
    this.lastStep = step - 1
    this.stepMs = 60000 / (Math.max(20, song.bpm || 120) * 4)
    this.lastStepAt = perfMs - this.stepMs
    this.view = null
    this.batch = []
    this.see(perfMs)
    this.releaseAll(perfMs)
    this.cancelRamps(() => true)
    this.muted.clear()
    this.queue.removeWhere((it) => it.tag === 'resync')
    if (!this.output) return

    const st = this.settings()
    const r = useApp.getState().routing
    const ch = this.deviceChannel()
    if (st.sendTempo) this.sendValue(ch, DEVICE_CC.tempo, tempoToCC(song.bpm), perfMs - 4, true)
    // the sound loads while the lookahead runs out
    if ((r.mode === 'focus' || r.mode === 'record') && st.sendProgramChange) this.selectSound(r.track)
    if (st.sendClock) {
      // started again without a stop (seek): the device has to stop before it can relocate
      if (restart) this.transmit(msg.stop(), perfMs - 3)
      if (step <= 0) this.transmit(msg.start(), perfMs - 1)
      else {
        this.transmit(msg.spp(Math.round(step)), perfMs - 2)
        this.transmit(msg.continue(), perfMs - 1)
      }
      // a seek / stop → play: the previous stream's pulses are still on the wire
      this.relocate(perfMs - 1)
    } else if (r.mode === 'tape' && st.sendCC) {
      // no clock: drive the tape with its own cc
      if (step <= 0) this.trigger(DEVICE_CC.jumpStart, perfMs - 2)
      this.trigger(DEVICE_CC.tapePlay, perfMs - 1)
    } else if (r.mode === 'record') {
      this.outLog.note('send clock is off · an armed recording only starts on midi start', perfMs)
    }
    this.pumpScheduled()
  }

  private onStop(perfMs: number): void {
    const wasRunning = this.running
    this.running = false
    const t = Number.isFinite(perfMs) ? perfMs : now()
    this.cancelRamps(() => true)
    this.queue.removeWhere((it) => it.tag === 'resync')
    this.batch = []
    this.muted.clear()
    // pulses already sent stay in clockSent: the next start has to count them
    this.clockSkip = 0
    this.releaseAll(t)
    if (!this.output) return
    const st = this.settings()
    const r = useApp.getState().routing
    if (st.sendClock) this.transmit(msg.stop(), t)
    else if (wasRunning && r.mode === 'tape' && st.sendCC) this.trigger(DEVICE_CC.tapeStop, t)
    const dc = this.deviceChannel()
    this.transmit(msg.cc(dc, DEVICE_CC.allNotesOff, 0), t + 1)
    if (r.mode === 'all') {
      // multitimbral gear: every part's channel too
      const chs = new Set([0, 1, 2, 3].map((i) => this.trackChannel(i)))
      chs.delete(dc)
      for (const ch of chs) this.transmit(msg.cc(ch, DEVICE_CC.allNotesOff, 0), t + 1)
    }
  }

  private onStep(step: number, perfMs: number, stepMs: number): void {
    const jumped = this.running && Math.abs(step - (this.lastStep + 1)) > 0.5
    if (stepMs > 0 && Number.isFinite(stepMs)) this.stepMs = stepMs
    this.lastStep = step
    this.lastStepAt = perfMs
    this.see(perfMs)
    if (!this.output) return
    const st = this.settings()
    if (st.sendClock) {
      // loop / seek: relocate the device the midi way (stop, spp, continue on the next clock)
      if (jumped) {
        // a pending loop trick / tape stop resume would pull the device back to the old spot
        this.queue.removeWhere((it) => it.tag === 'resync')
        this.syncTimer()
        this.transmit(msg.stop(), perfMs - 3)
        this.transmit(msg.spp(Math.max(0, Math.round(step))), perfMs - 2)
        this.transmit(msg.continue(), perfMs - 1)
        this.relocate(perfMs - 1)
      }
      // pulses go straight to the port (timestamped), so they can't be cancelled: keep count of them
      const pulse = this.stepMs / 6
      const cut = now() - 5
      if (this.clockSent.length > 24) this.clockSent = this.clockSent.filter((t) => t > cut)
      for (let k = 0; k < 6; k++) {
        const at = perfMs + k * pulse
        if (this.clockSkip > 0) {
          this.clockSkip--
          continue
        }
        if (this.transmit(msg.clock(), at)) this.clockSent.push(at)
      }
      const t = now()
      if (t - this.clockLogAt >= 1000) {
        this.clockLogAt = t
        this.outLog.note(`clock · 24 ppqn · ${Math.round(60000 / (this.stepMs * 4))} bpm`, perfMs, [0xf8])
      }
    }
    this.pumpScheduled()
  }

  private onNote(n: ScheduledNote, perfMs: number): void {
    this.see(perfMs)
    if (!this.output) return
    // a muted track stays silent on the device too (cut, drop, lift & drop in a live show)
    if (this.muted.has(n.track)) return
    const r = useApp.getState().routing
    if (R.noteReachesDevice(r.mode, r.track, n.track)) this.playNote(n, perfMs, this.noteChannel(n.track))
  }

  private onCue(action: DeviceAction, perfMs: number): void {
    this.see(perfMs)
    // screen + mode cues only steer which page later encoder twists land on
    if (action.type === 'screen') {
      this.view = action.view
      return
    }
    if (action.type === 'mode') {
      this.view = action.mode
      return
    }
    if (action.type === 'mute' && this.running) this.muteGate(action.track, action.muted, perfMs)
    if (!this.output) return
    const st = this.settings()
    switch (action.type) {
      case 'focus':
        this.focusCue(action.track, perfMs)
        break
      case 'encoder':
        if (st.sendCC) this.encoderCue(action, perfMs)
        break
      case 'volume':
        if (st.sendCC)
          this.sendValue(this.trackChannel(action.track), MIXER_CC.volume, R.value01ToCC(action.value), perfMs)
        break
      case 'mute':
        if (st.sendCC)
          this.sendValue(this.trackChannel(action.track), MIXER_CC.mute, action.muted ? 127 : 0, perfMs, true)
        break
      case 'pan':
        if (st.sendCC) this.sendValue(this.trackChannel(action.track), MIXER_CC.pan, R.panToCC(action.value), perfMs)
        break
      case 'master': {
        const controller = MASTER_PARAM_CC[action.param]
        if (!st.sendCC || controller === undefined) break
        const ch = this.deviceChannel()
        this.sendValue(ch, controller, R.value01ToCC(action.value), perfMs)
        // automation lanes on the same cc (master filter lane -> cc 92) stay quiet while master cues keep coming
        const key = `${ch}:${controller}`
        const until = perfMs + MASTER_HOLD_STEPS * this.stepMs
        if (until > (this.rampUntil.get(key) ?? -Infinity)) this.rampUntil.set(key, until)
        break
      }
      case 'tape':
        if (action.trick === 'loop') this.loopCue(action.amount, perfMs)
        else if (action.trick === 'tapeStop') this.tapeStopCue(action.amount, perfMs)
        break
      case 'noteOn':
      case 'noteOff':
        this.noteCue(action, perfMs)
        break
      case 'jump':
        if (!st.sendCC) break
        if (action.to === 'start') this.trigger(DEVICE_CC.jumpStart, perfMs)
        else if (action.to === 'end') this.trigger(DEVICE_CC.jumpEnd, perfMs)
        break
      case 'fx':
      case 'masterFx':
        // the field has no cc to pick an effect: only its four params travel (encoder cues on the 'fx' page →
        // cc 54–57, 'masterFx' page → cc 70–73, see encoderCue). the swap stays in the preview and on screen
        break
      default:
        break
    }
  }

  /** the device's one live instrument moves to another track */
  private focusCue(track: 0 | 1 | 2 | 3, perfMs: number): void {
    const r = useApp.getState().routing
    if (r.mode !== 'focus' || !r.follow || r.track === track) return
    this.releaseAll(perfMs)
    // sweeps on the old instrument's own pages stop here
    const ch = this.deviceChannel()
    this.cancelRamps((k) => {
      const [c, cc] = k.split(':').map(Number)
      return c === ch && cc >= 46 && cc <= 61
    })
    this.selfRouting = true
    try {
      useApp.getState().setRouting({ track })
    } finally {
      this.selfRouting = false
    }
    if (this.settings().sendProgramChange) this.selectSound(track, perfMs - 1)
  }

  /** tape playback only: stop the tape now, pick it up `amount` steps later in sync with the timeline */
  private tapeStopCue(amount: number | undefined, perfMs: number): void {
    if (useApp.getState().routing.mode !== 'tape') return
    const st = this.settings()
    const steps = Math.max(0.5, Math.min(64, Number(amount) || 4))
    const resumeAt = perfMs + steps * this.stepMs
    if (st.sendClock) {
      const resumeStep = Math.max(0, Math.round(this.stepAt(perfMs) + steps))
      this.transmit(msg.stop(), perfMs)
      this.schedule({ due: resumeAt - 2, data: msg.spp(resumeStep), tag: 'resync' })
      this.schedule({ due: resumeAt - 1, data: msg.continue(), tag: 'resync' })
    } else if (st.sendCC) {
      this.trigger(DEVICE_CC.tapeStop, perfMs)
      this.schedule({ due: resumeAt, data: msg.cc(this.deviceChannel(), DEVICE_CC.tapePlay, 127), tag: 'resync' })
    }
  }

  /** mixer mutes also gate the live notes: the device's instrument is not on its tape mixer, so cc 9 alone
   *  would leave it playing. the notes it already holds of that track end at the mute. */
  private muteGate(track: number, muted: boolean, perfMs: number): void {
    if (!muted) {
      this.muted.delete(track)
      return
    }
    this.muted.add(track)
    const r = useApp.getState().routing
    if (R.noteReachesDevice(r.mode, r.track, track)) this.releaseTrack(track, perfMs)
  }

  /** tape playback with clock only: loop the beat before the playhead by relocating the device every beat
   *  (stop · spp · continue), then put it back on the timeline. no loop cc (88 is a blind toggle that
   *  latches on the device and loops whatever markers it has), so nothing can stay stuck in loop mode. */
  private loopCue(amount: number | undefined, perfMs: number): void {
    if (useApp.getState().routing.mode !== 'tape' || !this.settings().sendClock) return
    const s0 = Math.max(0, Math.round(this.stepAt(perfMs)))
    // a loop already running is replaced (or ended) here
    const removed = this.queue.removeWhere((it) => it.tag === 'resync' && it.key === 'loop')
    this.syncTimer()
    const jumpTo = (at: number, step: number): void => {
      this.schedule({ due: at - 3, data: msg.stop(), tag: 'resync', key: 'loop' })
      this.schedule({ due: at - 2, data: msg.spp(Math.max(0, Math.round(step))), tag: 'resync', key: 'loop' })
      this.schedule({ due: at - 1, data: msg.continue(), tag: 'resync', key: 'loop' })
    }
    if (!(Number(amount) > 0)) {
      // off: only when our loop still has a resync to come. otherwise it already ended (or never began)
      if (removed.length > 0) {
        this.transmit(msg.stop(), perfMs - 3)
        this.transmit(msg.spp(s0), perfMs - 2)
        this.transmit(msg.continue(), perfMs - 1)
      }
      return
    }
    const L = LOOP_STEPS
    const steps = Math.max(L, Math.min(64, Number(amount)))
    const from = Math.max(0, s0 - L)
    for (let k = 0; k * L < steps; k++) jumpTo(perfMs + k * L * this.stepMs, from)
    // back on the timeline when the loop ends, even if no off cue ever comes
    jumpTo(perfMs + steps * this.stepMs, s0 + steps)
  }

  /** macro key presses (stutter, riser roll, drop crash) on the device's live instrument. they go through
   *  playNote, so voice cap, merging and the queued note off all apply: nothing can hang. */
  private noteCue(action: Extract<DeviceAction, { type: 'noteOn' | 'noteOff' }>, perfMs: number): void {
    const r = useApp.getState().routing
    // never print macro notes onto the tape
    if (r.mode === 'tape' || r.mode === 'record') return
    if (!R.noteReachesDevice(r.mode, r.track, action.track) || !Number.isFinite(action.pitch)) return
    const kind = this.song?.tracks[action.track]?.kind ?? (action.track === 0 ? 'drums' : 'lead')
    const ch = this.noteChannel(action.track)
    if (action.type === 'noteOn') {
      if (this.muted.has(action.track)) return
      const vs = this.settings().velocityScale
      const velocity = action.velocity * (Number.isFinite(vs) ? Math.max(0, Math.min(1.5, vs)) : 1)
      const n: ScheduledNote = {
        track: action.track,
        kind,
        pitch: action.pitch,
        velocity,
        drum: action.drum,
        durationMs: CUE_NOTE_MAX_STEPS * this.stepMs,
      }
      const h = this.playNote(n, perfMs, ch)
      if (h) h.cue = true
      return
    }
    const note = this.deviceNote({ track: action.track, kind, pitch: action.pitch, drum: action.drum })
    const h = this.held.get(`${ch}:${note}`)
    // only a note a cue started is shortened: a song note on the same key keeps its length
    if (h?.cue && perfMs < h.off) this.moveOff(h, Math.max(h.on + 10, perfMs - 2))
  }

  private onAutomation(trackIndex: number, target: AutomationTarget, value: number, perfMs: number): void {
    this.see(perfMs)
    if (!this.output || !this.settings().sendCC || !Number.isFinite(value)) return
    const r = useApp.getState().routing
    const route = R.automationRoute(r.mode, r.track, trackIndex, target, this.drumFocus())
    if (!route) return
    const ch = route.kind === 'volume' ? this.trackChannel(route.track) : this.deviceChannel()
    if (this.rampOwns(`${ch}:${route.cc}`, perfMs)) return
    const v = route.kind === 'eqHigh' ? R.eqHighForFilter(value) : R.value01ToCC(value)
    this.sendValue(ch, route.cc, v, perfMs)
  }

  private onTempo(bpm: number, perfMs: number): void {
    if (Number.isFinite(bpm) && bpm > 0) {
      // keep the step clock estimate until the next step() reports the real one
      this.stepMs = 60000 / (bpm * 4)
      if (this.song) this.song = { ...this.song, bpm }
    }
    this.see(perfMs)
    if (!this.output || !this.settings().sendTempo || !(bpm > 0)) return
    this.sendValue(this.deviceChannel(), DEVICE_CC.tempo, tempoToCC(bpm), perfMs)
    this.pumpScheduled()
  }

  /** focus picked by hand (device page, tape session): release the old track, load the new sound */
  private onRoutingChange(next: MidiRouting, prev: MidiRouting): void {
    if (this.selfRouting) return
    if (next.mode === prev.mode && next.track === prev.track) return
    this.releaseAll(now())
    if (!this.output) return
    const live = next.mode === 'focus' || next.mode === 'record'
    const changed = next.track !== prev.track || (prev.mode !== 'focus' && prev.mode !== 'record')
    if (live && changed && this.settings().sendProgramChange) this.selectSound(next.track)
  }

  // ------------------------------------------------------------ input

  private onMessage(e: MIDIMessageEvent): void {
    const raw = e.data
    if (!raw || raw.length === 0) return
    const data = Array.from(raw)
    const t = now()
    // B14: the virtual device's midi in (clock, transport, notes) hears every message, at its arrival time
    const at = Number.isFinite(e.timeStamp) && Math.abs(e.timeStamp - t) < 1000 ? e.timeStamp : t
    if (isRealtimeTick(data)) {
      if (data[0] === 0xf8) bus.emit('midi:raw', { data, t: at })
      return
    }
    const echo = this.echo.isEcho(data, t)
    this.inLog.push(data, t, echo ? `${describeMessage(data, 'in')} · echo` : undefined)
    if (echo) return
    bus.emit('midi:raw', { data, t: at }) // B14
    const action = this.translator.translate(parseMessage(data), t, this.inputContext())
    if (action) bus.emit('device:input', action)
  }

  private inputContext(): InputContext {
    const routing = useApp.getState().routing
    const drum = this.drumMode ?? isDrumProgram(this.slot(routing.track))
    return {
      track: routing.track,
      drumFor: (note) => (drum ? DRUM_VOICES.find((v) => this.drumNote(v) === note) : undefined),
    }
  }

  // ------------------------------------------------------------ utilities

  panic(): void {
    // what is still outstanding: note ons already handed to the port (up to the horizon) still need their
    // offs, and those must never land before the ons
    const queued = this.queue.clear()
    const held = [...this.held.values()]
    const tail = Math.max(now() + PUMP_AHEAD_MS, this.horizon) + 2
    this.syncTimer()
    this.held.clear()
    this.ccs.clear()
    this.rampUntil.clear()
    this.batch = []
    const out = this.output
    if (!out || out.state !== 'connected') return
    const t = now()
    const dc = this.deviceChannel()
    // the essentials go out immediately (this also runs from beforeunload)
    this.transmit(msg.stop(), undefined, false)
    this.transmit(msg.cc(dc, DEVICE_CC.allNotesOff, 0), undefined, false)
    let k = 1
    for (let ch = 1; ch <= 16; ch++) {
      if (ch !== dc) this.transmit(msg.cc(ch, DEVICE_CC.allNotesOff, 0), t + 0.25 * k++, false)
      this.transmit(msg.cc(ch, 120, 0), t + 0.25 * k++, false)
    }
    for (let n = 0; n < 128; n++) this.transmit(msg.noteOff(dc, n), t + 0.25 * k++, false)
    // the sweep above can come before notes that are already scheduled: end each of those after its own on
    const heldItems = new Set(held.map((h) => h.item))
    for (const h of held) this.transmit(msg.noteOff(h.channel, h.note), Math.max(t, h.on + 1), false)
    for (const it of queued) if (!heldItems.has(it) && (it.data[0] & 0xf0) === 0x80) this.transmit(it.data, tail, false)
    this.transmit(msg.cc(dc, DEVICE_CC.allNotesOff, 0), tail, false)
    this.outLog.note(`panic · all notes off · 128 note offs on ch${dc} · 16 channels`, t)
  }

  testTrack(trackIndex: 0 | 1 | 2 | 3): void {
    if (!this.output) return
    this.cancelTest()
    const st = this.settings()
    const ch = this.deviceChannel()
    const program = this.slot(trackIndex)
    let t0 = now() + 30
    if (st.sendProgramChange) {
      this.selectSound(trackIndex, undefined, true)
      t0 += 60 // give the patch a moment to load
    }
    const kind = this.song?.tracks[trackIndex]?.kind
    const drums = st.sendProgramChange ? isDrumProgram(program) : (this.drumMode ?? kind === 'drums')
    const bpm = Math.max(70, Math.min(160, this.song?.bpm ?? 120))
    const stepMs = 60000 / (bpm * 4)
    const phrase = drums ? this.drumPhrase() : arpPhrase(trackIndex === 1 || kind === 'bass' ? 48 : 60)
    for (const p of phrase) {
      const on = t0 + p.step * stepMs
      this.schedule({ due: on, data: msg.noteOn(ch, p.note, p.velocity), tag: 'test' })
      this.schedule({ due: on + Math.max(20, p.length * stepMs - 4), data: msg.noteOff(ch, p.note), tag: 'test' })
    }
    const label = programLabel(program)
    this.outLog.note(`test T${trackIndex + 1}${st.sendProgramChange && label ? ` · ${label}` : ''}`, now())
    this.pump(now() + PUMP_AHEAD_MS)
  }

  testDrum(voice: DrumVoice): void {
    if (!this.output) return
    const ch = this.deviceChannel()
    const note = this.drumNote(voice)
    let at = now()
    // make sure the device is in drum mode (a no-op when it already is)
    if (this.settings().sendCC) {
      this.cc(ch, DEVICE_CC.mode, 127)
      at += 40
    }
    this.schedule({ due: at, data: msg.noteOn(ch, note, 110), tag: 'test' })
    this.schedule({ due: at + 250, data: msg.noteOff(ch, note), tag: 'test' })
    this.pump(now() + PUMP_AHEAD_MS)
  }

  /** a previous test phrase is cut short: its pending note offs go out now, its notes never play */
  private cancelTest(): void {
    const removed = this.queue.removeWhere((it) => it.tag === 'test')
    for (const it of removed) if ((it.data[0] & 0xf0) === 0x80) this.transmit(it.data)
    this.syncTimer()
  }

  private drumPhrase(): PhraseNote[] {
    const hit = (step: number, voice: DrumVoice, velocity: number): PhraseNote => ({
      step,
      note: this.drumNote(voice),
      velocity,
      length: 1,
    })
    return [
      hit(0, 'kick', 118),
      hit(0, 'hatClosed', 80),
      hit(2, 'hatClosed', 60),
      hit(4, 'snare', 108),
      hit(4, 'hatClosed', 76),
      hit(6, 'hatClosed', 60),
      hit(7, 'kick', 84),
      hit(8, 'kick', 112),
      hit(8, 'hatClosed', 78),
      hit(10, 'kick', 92),
      hit(10, 'hatClosed', 60),
      hit(12, 'snare', 110),
      hit(12, 'hatClosed', 76),
      hit(14, 'hatOpen', 82),
    ]
  }

  private guard(where: string, fn: () => void): void {
    try {
      fn()
    } catch (err) {
      this.warnOnce(where, err)
    }
  }

  private warnOnce(where: string, err: unknown): void {
    if (this.warned.has(where)) return
    this.warned.add(where)
    console.warn(`[midi] ${where} failed`, err)
  }
}

interface PhraseNote {
  step: number
  note: number
  velocity: number
  length: number
}

/** a maj7 arpeggio up and down in 8ths, last note held */
function arpPhrase(base: number): PhraseNote[] {
  const shape = [0, 4, 7, 11, 12, 11, 7, 4]
  return shape.map((iv, i) => ({
    step: i * 2,
    note: base + iv,
    velocity: i === 0 ? 104 : 84 + (i % 2) * 8,
    length: i === shape.length - 1 ? 2 : 1.6,
  }))
}

export const midi: MidiController = new WebMidi()
