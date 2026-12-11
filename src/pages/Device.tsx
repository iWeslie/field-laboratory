// /device — connection, mapping and monitor for the OP–1 field, set like te's OP–1 field guide page:
// title row → live line drawing → "notice. read this first." (setup) → index → sections with "back to index" + 36u titles → panic.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent, ReactElement, ReactNode } from 'react'
import { ENCODERS, ENCODER_LABEL } from '../core/types'
import type {
  DeviceAction,
  DeviceSettings,
  DrumVoice,
  MidiLogEntry,
  MidiPortInfo,
  MidiRouting,
  MidiStatus,
} from '../core/types'
import { bus } from '../core/bus'
import { DEFAULT_SETTINGS, useApp, type MidiConnectionState } from '../state/store'
import { midi } from '../midi/midi'
import * as op1map from '../midi/op1map'
import { BUTTON_CC, DRUM_NOTES, ENCODER_CC, KEY_BASE_NOTE, MIN_FIRMWARE, MIN_FIRMWARE_SHORT } from '../midi/op1map'
import { describeMessage } from '../midi/describe'
import { noteName } from '../music/theory'
import { OP1Field } from '../device/OP1Field'
import { useDevice } from '../device/state'
import { stopAll } from '../perform/live'
import { Button, Chip, Kbd, Segmented, Select, Slider, SpecTable, Status, Toggle } from '../ui/components/kit'
import { toast } from '../ui/components/Toast'
import { usePageTheme } from '../ui/hooks'
import './guide.css'
import './device.css'

// te's guide paper
const THEME = { bg: '#f0efea' }

type TrackIndex = 0 | 1 | 2 | 3
const TRACKS: TrackIndex[] = [0, 1, 2, 3]
const TRACK_ROLE = ['drums', 'bass', 'chords', 'lead'] as const
/** te's guides index fills each row with the product colour; a track row takes its encoder cap's colour */
const TRACK_ROW = ['var(--cap-blue)', 'var(--cap-ochre)', 'var(--cap-gray)', 'var(--cap-orange)'] as const

/** the 24 drum keys F3–E5 */
const DRUM_LOW = KEY_BASE_NOTE
const DRUM_KEYS = 24

const AUTO = '__auto__'

/** the three sections under the index, each opened like te's "what's in the box": big title, small hint right */
const SECTIONS = [
  { id: 'connect', label: 'connect', hint: 'plug in, allow midi, pick the ports' },
  { id: 'mapping', label: 'mapping', hint: 'what the console sends where' },
  { id: 'monitor', label: 'monitor', hint: 'every midi message, in and out' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']

/** the index: every section and group in reading order, two columns of 18u links */
const INDEX: { to: string; label: string }[] = [
  { to: 'setup', label: 'read this first' },
  { to: 'connect', label: 'connect' },
  { to: 'ports', label: 'outputs and inputs' },
  { to: 'mapping', label: 'mapping' },
  { to: 'map-device', label: 'device channel' },
  { to: 'map-tracks', label: 'tracks and sound slots' },
  { to: 'map-options', label: 'options' },
  { to: 'map-drums', label: 'drum map' },
  { to: 'map-reference', label: 'cc reference' },
  { to: 'monitor', label: 'monitor' },
  { to: 'panic', label: 'panic' },
]

// ---------------------------------------------------------------- helpers

/** run a midi call; a stub, a vanished port or a closed context must never take the page down */
function attempt(label: string, fn: () => void): boolean {
  try {
    fn()
    return true
  } catch (err) {
    console.error(`[device] ${label} failed`, err)
    toast(`${label} failed.`, 'error')
    return false
  }
}

function midiSupported(): boolean {
  try {
    return !!midi?.supported
  } catch {
    return false
  }
}

const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

/** note name with middle C = C4; falls back locally if the theory module is unavailable */
function noteLabel(pitch: number): string {
  try {
    const n = noteName(pitch)
    if (typeof n === 'string' && n) return n
  } catch {
    /* theory not ready: local fallback */
  }
  const p = Math.round(pitch)
  return PITCH_NAMES[((p % 12) + 12) % 12] + (Math.floor(p / 12) - 1)
}

function keyLabel(note: number): string {
  const key = note - DRUM_LOW + 1
  return key >= 1 && key <= DRUM_KEYS ? `${noteLabel(note)} · key ${key}` : `${noteLabel(note)} · out of range`
}

function hex(data: number[]): string {
  const bytes = data.length > 12 ? data.slice(0, 12) : data
  const s = bytes.map((b) => (b & 0xff).toString(16).padStart(2, '0')).join(' ')
  return data.length > 12 ? s + ' …' : s
}

function describeSafe(data: number[]): string {
  try {
    return describeMessage(data)
  } catch {
    return ''
  }
}

function seconds(t: number): string {
  return (Math.max(0, t) / 1000).toFixed(3)
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function jumpTo(id: string): void {
  document.getElementById(id)?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
}

/** in-page anchor that scrolls smoothly but keeps a real href (middle-click, copy link) */
function Anchor({ to, className, children }: { to: string; className?: string; children: ReactNode }): ReactElement {
  const onClick = (e: MouseEvent<HTMLAnchorElement>): void => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    jumpTo(to)
  }
  return (
    <a href={'#' + to} className={className} onClick={onClick}>
      {children}
    </a>
  )
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeLocal(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage blocked: the checklist just won't remember */
  }
}

// ---------------------------------------------------------------- cc reference (read from op1map, tolerant)

// op1map owns the cc tables. its page / mixer / device tables may be shaped as plain records; we read them by
// normalized key and fall back to the documented fw 1.7 values so the reference never shows blanks.
const OP1 = op1map as unknown as Readonly<Record<string, unknown>>

const norm = (k: string): string => k.toLowerCase().replace(/[^a-z0-9]/g, '')

function ccTable(name: string): Map<string, number> {
  const out = new Map<string, number>()
  const t = OP1[name]
  if (!t || typeof t !== 'object') return out
  for (const [k, v] of Object.entries(t as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 127) out.set(norm(k), v)
  }
  return out
}

function ccPick(t: Map<string, number>, keys: string[], fallback: number): number {
  for (const k of keys) {
    const v = t.get(norm(k))
    if (v !== undefined) return v
  }
  return fallback
}

interface CcRef {
  fn: string
  ja?: string
  /** cc numbers in order; colored by encoder when `encoders` */
  ccs: number[]
  names?: string[]
  encoders?: boolean
  ch: 'device' | 'mixer'
}

function buildReference(): CcRef[] {
  const page = ccTable('PAGE_CC_BASE')
  const mixer = ccTable('MIXER_CC')
  const dev = ccTable('DEVICE_CC')
  const four = (base: number): number[] => [base, base + 1, base + 2, base + 3]
  const tapeStop = ccPick(dev, ['tapeStop', 'stop'], 104)
  return [
    { fn: 'engine params 1–4', ccs: four(ccPick(page, ['engine'], 46)), encoders: true, ch: 'device' },
    { fn: 'envelope', ccs: four(ccPick(page, ['envelope', 'env'], 50)), names: ['a', 'd', 's', 'r'], ch: 'device' },
    { fn: 'patch fx 1–4', ccs: four(ccPick(page, ['fx', 'patchFx'], 54)), encoders: true, ch: 'device' },
    { fn: 'lfo 1–4', ccs: four(ccPick(page, ['lfo'], 58)), encoders: true, ch: 'device' },
    { fn: 'master fx 1–4', ccs: four(ccPick(page, ['masterFx', 'master'], 70)), encoders: true, ch: 'device' },
    {
      fn: 'master eq',
      ccs: [0, 1, 2].map((i) => ccPick(page, ['eq', 'masterEq'], 90) + i),
      names: ['low', 'mid', 'high'],
      ch: 'device',
    },
    {
      fn: 'mixer',
      ja: 'ミキサー',
      ccs: [ccPick(mixer, ['volume', 'vol'], 7), ccPick(mixer, ['mute'], 9), ccPick(mixer, ['pan'], 10)],
      names: ['volume', 'mute', 'pan'],
      ch: 'mixer',
    },
    { fn: 'tempo', ccs: [ccPick(dev, ['tempo', 'bpm'], 80)], ch: 'device' },
    { fn: 'jump to start', ccs: [ccPick(dev, ['jumpStart', 'tapeJumpStart', 'start'], 84)], ch: 'device' },
    { fn: 'loop on / off', ccs: [ccPick(dev, ['loopToggle', 'loop'], 88)], ch: 'device' },
    {
      fn: 'tape stop · play',
      ccs: [tapeStop, ccPick(dev, ['tapePlay', 'play'], 105)],
      names: ['stop', 'play'],
      ch: 'device',
    },
    { fn: 'all notes off', ccs: [ccPick(dev, ['allNotesOff', 'panic'], 123)], ch: 'device' },
  ]
}

const REFERENCE = buildReference()

// ---------------------------------------------------------------- drum voices

const DRUM_VOICE_LABEL: Record<DrumVoice, { name: string; short: string }> = {
  kick: { name: 'kick', short: 'bd' },
  kick2: { name: 'kick 2', short: 'bd2' },
  snare: { name: 'snare', short: 'sd' },
  snare2: { name: 'snare 2', short: 'sd2' },
  rim: { name: 'rim', short: 'rim' },
  clap: { name: 'clap', short: 'cp' },
  hatClosed: { name: 'closed hat', short: 'ch' },
  hatOpen: { name: 'open hat', short: 'oh' },
  tomLow: { name: 'low tom', short: 'lt' },
  tomHigh: { name: 'high tom', short: 'ht' },
  shaker: { name: 'shaker', short: 'sh' },
  ride: { name: 'ride', short: 'rd' },
  crash: { name: 'crash', short: 'cr' },
  perc: { name: 'perc', short: 'pc' },
  fx: { name: 'fx', short: 'fx' },
}
const DRUM_VOICES = Object.keys(DRUM_VOICE_LABEL) as DrumVoice[]

/** default device note for a voice from op1map, or null while the map is empty */
function defaultDrumNote(voice: DrumVoice): number | null {
  const n = (DRUM_NOTES as Partial<Record<DrumVoice, number>> | undefined)?.[voice]
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

function drumNoteFor(voice: DrumVoice, map: DeviceSettings['drumMap']): number | null {
  const o = map?.[voice]
  return typeof o === 'number' && Number.isFinite(o) ? o : defaultDrumNote(voice)
}

const DRUM_KEY_NOTES = Array.from({ length: DRUM_KEYS }, (_, i) => DRUM_LOW + i)

// ---------------------------------------------------------------- connection model

interface Connection {
  /** the output we are sending to, if it is plugged in */
  out: MidiPortInfo | null
  inp: MidiPortInfo | null
  /** any OP–1 port is plugged in */
  op1Present: boolean
  /** ready to send */
  live: boolean
  /** the active output is an OP–1 */
  onOp1: boolean
}

function connectionOf(m: MidiConnectionState): Connection {
  const out = m.outputs.find((p) => p.id === m.activeOutputId && p.state === 'connected') ?? null
  const inp = m.inputs.find((p) => p.id === m.activeInputId && p.state === 'connected') ?? null
  const op1Present = [...m.outputs, ...m.inputs].some((p) => p.isOp1 && p.state === 'connected')
  const live = m.status === 'ready' && out !== null
  return { out, inp, op1Present, live, onOp1: live && !!out?.isOp1 }
}

interface StatusCopy {
  line: string
  sub: ReactNode
  badge: { on: boolean; tone: 'green' | 'orange' | 'blue'; text: string }
}

function statusCopy(m: MidiConnectionState, c: Connection, s: DeviceSettings): StatusCopy {
  switch (m.status) {
    case 'unsupported': {
      const secure = typeof window === 'undefined' || window.isSecureContext !== false
      return {
        line: 'web midi is not available in this browser. use chrome or edge.',
        sub: secure
          ? 'everything else still works here: compose, preview, and the mapping below is saved for when you switch.'
          : 'web midi also needs a secure page: open the console on https or localhost.',
        badge: { on: false, tone: 'green', text: 'unavailable' },
      }
    }
    case 'requesting':
      return {
        line: 'waiting for permission…',
        sub: 'allow midi in the browser prompt.',
        badge: { on: true, tone: 'blue', text: 'requesting' },
      }
    case 'denied':
      return {
        line: 'permission denied.',
        sub: (
          <>
            to undo it: click the site icon left of the address bar → <em>site settings</em> → <em>midi devices</em> →
            allow. then reload this page.
          </>
        ),
        badge: { on: false, tone: 'green', text: 'blocked' },
      }
    case 'ready':
      return readyCopy(m, c, s)
    default:
      return {
        line: 'not connected.',
        sub: (
          <>
            plug in your OP–1 field over usb-c, then connect. first time?{' '}
            <Anchor to="setup" className="dv-link">
              read the setup
            </Anchor>
            .
          </>
        ),
        badge: { on: false, tone: 'green', text: 'offline' },
      }
  }
}

function readyCopy(m: MidiConnectionState, c: Connection, s: DeviceSettings): StatusCopy {
  const savedGone = s.outputId !== null && !m.outputs.some((p) => p.id === s.outputId && p.state === 'connected')
  const gone = savedGone ? ' your saved output is unplugged: set output to auto or plug it back in.' : ''
  if (c.onOp1 && c.out) {
    return {
      line: 'connected to OP–1.',
      sub: `sending to “${c.out.name}” on ch ${s.deviceChannel}${c.inp ? `, listening to “${c.inp.name}”` : ''}.`,
      badge: { on: true, tone: 'green', text: 'online' },
    }
  }
  if (!c.op1Present) {
    const fallback = c.out
      ? `sending to “${c.out.name}” for now.`
      : m.outputs.length === 0
        ? 'no midi outputs at all.'
        : ''
    return {
      line: 'no OP–1 field found. plug it in over usb-c.',
      sub: (fallback + gone).trim() || 'it shows up here the moment it is plugged in.',
      badge: { on: true, tone: 'orange', text: 'no device' },
    }
  }
  if (c.out) {
    return {
      line: `connected to ${c.out.name}.`,
      sub: 'an OP–1 is plugged in too. set output to auto, or pick it below.' + gone,
      badge: { on: true, tone: 'orange', text: 'other port' },
    }
  }
  return {
    line: 'OP–1 found.',
    sub: ('pick it as the output below.' + gone).trim(),
    badge: { on: true, tone: 'orange', text: 'idle' },
  }
}

// ---------------------------------------------------------------- small pieces

/** te spec-style row: label (+ hint) left, controls right */
function MapRow({
  label,
  hint,
  children,
  className,
}: {
  label: ReactNode
  hint?: ReactNode
  children: ReactNode
  className?: string
}): ReactElement {
  return (
    <div className={'dv-row' + (className ? ' ' + className : '')}>
      <div className="dv-row-label">
        <span>{label}</span>
        {hint && <span className="dv-hint">{hint}</span>}
      </div>
      <div className="dv-row-ctl">{children}</div>
    </div>
  )
}

function Group({
  id,
  title,
  ja,
  right,
  children,
}: {
  id?: string
  title: string
  ja?: string
  right?: ReactNode
  children: ReactNode
}): ReactElement {
  return (
    <div className="dv-group" id={id}>
      <div className="dv-group-head">
        <span>
          {title}
          {ja && (
            <span className="dv-ja" lang="ja">
              {' '}
              {ja}
            </span>
          )}
        </span>
        {right && <span className="dv-group-right">{right}</span>}
      </div>
      {children}
    </div>
  )
}

/** "test" button that answers with a short "sent" */
function TestButton({
  onTest,
  disabled,
  label = 'test',
  quiet = false,
}: {
  onTest: () => boolean
  disabled: boolean
  label?: string
  /** a plain text button, for te's coloured index rows */
  quiet?: boolean
}): ReactElement {
  const [sent, setSent] = useState(false)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const click = (): void => {
    if (!onTest()) return
    setSent(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setSent(false), 700)
  }
  if (quiet) {
    return (
      <button
        type="button"
        className={'dv-test-quiet' + (sent ? ' is-sent' : '')}
        disabled={disabled}
        title={disabled ? 'connect your OP–1 field first' : undefined}
        onClick={click}
      >
        {sent ? 'sent' : label}
      </button>
    )
  }
  return (
    <Button
      size="sm"
      tone={sent ? 'blue' : 'black'}
      block={false}
      className="dv-test"
      disabled={disabled}
      title={disabled ? 'connect your OP–1 field first' : undefined}
      onClick={click}
    >
      {sent ? 'sent' : label}
    </Button>
  )
}

/** "back to index" right-aligned, then the 36u title with its 9u hint on the right */
function SectionTitle({ id }: { id: SectionId }): ReactElement {
  const s = SECTIONS.find((x) => x.id === id) ?? SECTIONS[0]
  return (
    <>
      <p className="gd-back dv-back">
        <Anchor to="index" className="gd-back-a">
          back to index
        </Anchor>
      </p>
      <div className="gd-sechead">
        <h2 className="gd-sechead-t" id={s.id + '-title'}>
          {s.label}
        </h2>
        <p className="gd-hint">{s.hint}</p>
      </div>
    </>
  )
}

// ---------------------------------------------------------------- 1 · connect

function PortList({
  kind,
  ports,
  selected,
  activeId,
  onSelect,
}: {
  kind: 'output' | 'input'
  ports: MidiPortInfo[]
  selected: string | null
  activeId: string | null
  onSelect: (id: string | null) => void
}): ReactElement {
  const savedMissing = selected !== null && !ports.some((p) => p.id === selected)
  const options: { value: string; label: string }[] = [
    { value: AUTO, label: 'auto (first OP–1)' },
    ...ports.map((p) => ({ value: p.id, label: p.name + (p.state === 'connected' ? '' : ' (unplugged)') })),
  ]
  if (savedMissing && selected) options.push({ value: selected, label: 'saved port (not found)' })

  return (
    <div className="dv-ports">
      <div className="dv-ports-head">
        <span>
          {kind === 'output' ? 'outputs' : 'inputs'}
          <span className="dv-ja" lang="ja">
            {' '}
            {kind === 'output' ? '出力' : '入力'}
          </span>
        </span>
        <span className="muted tnum">{ports.length}</span>
      </div>
      <label className="dv-ports-select">
        <span className="dv-hint">{kind === 'output' ? 'send to' : 'listen to'}</span>
        <Select<string> value={selected ?? AUTO} options={options} onChange={(v) => onSelect(v === AUTO ? null : v)} />
      </label>
      <ul className="dv-portlist" role="radiogroup" aria-label={kind + 's'}>
        {ports.length === 0 && (
          <li role="none" className="dv-port-empty">
            no {kind}s.
          </li>
        )}
        {ports.map((p) => {
          const active = p.id === activeId && p.state === 'connected'
          const plugged = p.state === 'connected'
          return (
            <li key={p.id} role="none">
              <button
                type="button"
                role="radio"
                aria-checked={active}
                disabled={!plugged}
                className={'dv-port' + (active ? ' is-active' : '') + (plugged ? '' : ' is-gone')}
                onClick={() => onSelect(p.id)}
              >
                <i className="dv-radio" aria-hidden />
                <span className="dv-port-name">
                  {p.name}
                  {p.isOp1 && <Chip>OP–1</Chip>}
                  {active && selected === null && <span className="dv-port-auto">auto</span>}
                </span>
                <span className="dv-port-maker">{p.manufacturer || '—'}</span>
                <span className="dv-port-state">{plugged ? 'connected' : 'unplugged'}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function ConnectSection(): ReactElement {
  const m = useApp((s) => s.midi)
  const settings = useApp((s) => s.settings)
  const routing = useApp((s) => s.routing)
  const updateSettings = useApp((s) => s.updateSettings)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const c = connectionOf(m)
  const status: MidiStatus = m.status === 'unsupported' || !midiSupported() ? 'unsupported' : m.status
  const copy = statusCopy({ ...m, status }, c, settings)

  const connect = useCallback(async () => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      const result = await midi.init({ prompt: true })
      const now = connectionOf(useApp.getState().midi)
      if (result === 'ready') {
        if (now.onOp1) toast('OP–1 field connected.', 'success')
        else if (now.op1Present) toast('OP–1 found. pick it as the output.', 'info')
        else toast('midi ready. no OP–1 field found yet.', 'info')
      } else if (result === 'denied') {
        toast('midi permission denied.', 'error')
      } else if (result === 'unsupported') {
        toast('web midi is not available in this browser.', 'error')
      }
    } catch (err) {
      console.error('[device] midi init failed', err)
      toast('could not open midi. try again.', 'error')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [])

  const chooseOutput = (id: string | null): void => {
    updateSettings({ outputId: id })
    attempt('select output', () => midi.selectOutput(id))
  }
  const chooseInput = (id: string | null): void => {
    updateSettings({ inputId: id })
    attempt('select input', () => midi.selectInput(id))
  }
  const rescan = (): void => {
    if (attempt('rescan', () => midi.refresh())) toast('ports rescanned.', 'info')
  }

  const plays =
    routing.mode === 'all'
      ? 'every track · own channels'
      : routing.follow
        ? `T${routing.track + 1} · auto-follow`
        : `T${routing.track + 1}`

  return (
    <section className="dv-section" id="connect" aria-labelledby="connect-title">
      <SectionTitle id="connect" />
      <div className="dv-connect">
        <div className="dv-connect-main">
          <div aria-live="polite">
            <Status on={copy.badge.on} tone={copy.badge.tone}>
              {copy.badge.text}
            </Status>
            <p className="dv-statusline fs-30 thin">{copy.line}</p>
            {copy.sub && <p className="dv-sub">{copy.sub}</p>}
          </div>

          <div className="dv-connect-actions">
            {status === 'idle' && (
              <Button onClick={() => void connect()} disabled={busy}>
                connect.
              </Button>
            )}
            {status === 'requesting' && <Button disabled>waiting…</Button>}
            {status === 'denied' && (
              <>
                <Button onClick={() => window.location.reload()}>reload page</Button>
                <Button tone="outline" onClick={() => void connect()} disabled={busy}>
                  try again
                </Button>
              </>
            )}
            {status === 'ready' && (
              <Button tone="outline" size="sm" block={false} onClick={rescan}>
                rescan ports
              </Button>
            )}
          </div>
          {m.error && status !== 'unsupported' && <p className="dv-error">{m.error.toLowerCase()}</p>}
        </div>

        <div className="dv-connect-side">
          <SpecTable
            rows={[
              { label: 'status', value: status },
              { label: 'output', value: c.out ? c.out.name : '—' },
              { label: 'input', value: c.inp ? c.inp.name : '—' },
              { label: 'device channel', value: `ch ${settings.deviceChannel}` },
              { label: 'device plays', value: plays },
              { label: 'clock', value: settings.sendClock ? 'sent · midi sync' : 'off' },
            ]}
          />
        </div>
      </div>

      {status === 'ready' ? (
        <div className="dv-portgrid" id="ports">
          <PortList
            kind="output"
            ports={m.outputs}
            selected={settings.outputId}
            activeId={m.activeOutputId}
            onSelect={chooseOutput}
          />
          <PortList
            kind="input"
            ports={m.inputs}
            selected={settings.inputId}
            activeId={m.activeInputId}
            onSelect={chooseInput}
          />
        </div>
      ) : (
        <p className="dv-ports-off" id="ports">
          {status === 'unsupported'
            ? 'no ports: this browser has no web midi.'
            : 'ports appear here once midi is connected.'}
        </p>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- 2 · mapping

const CHANNEL_OPTIONS = Array.from({ length: 16 }, (_, i) => ({ value: i + 1, label: `ch ${i + 1}` }))

const SLOT_OPTIONS: { value: number; label: string }[] = [
  ...Array.from({ length: 8 }, (_, i) => ({ value: i, label: `synth slot ${i + 1} · pc ${i}` })),
  ...Array.from({ length: 8 }, (_, i) => ({ value: 8 + i, label: `drum slot ${i + 1} · pc ${8 + i}` })),
]

/** the program for a track, tolerant of malformed persisted settings */
function programAt(s: DeviceSettings, track: TrackIndex): number {
  const p = s.slots?.[track]
  return typeof p === 'number' && Number.isInteger(p) && p >= 0 && p <= 127 ? p : DEFAULT_SETTINGS.slots[track]
}

function slotOptions(current: number): { value: number; label: string }[] {
  return SLOT_OPTIONS.some((o) => o.value === current)
    ? SLOT_OPTIONS
    : [...SLOT_OPTIONS, { value: current, label: `pc ${current}` }]
}

function slotHint(track: TrackIndex, program: number): string | null {
  const drum = program >= 8 && program <= 15
  if (track === 0 && !drum) return 'T1 carries drum notes: pick a drum slot.'
  if (track !== 0 && drum) return 'drum slot: melodic notes will land on drum keys.'
  return null
}

type RouteChoice = 'auto' | 't0' | 't1' | 't2' | 't3' | 'all'
const ROUTE_OPTIONS: { value: RouteChoice; label: string }[] = [
  { value: 'auto', label: 'auto-follow the performance' },
  { value: 't0', label: 'T1 · drums' },
  { value: 't1', label: 'T2 · bass' },
  { value: 't2', label: 'T3 · chords' },
  { value: 't3', label: 'T4 · lead' },
  { value: 'all', label: 'every track on its own channel (multitimbral gear)' },
]

function routeChoice(r: MidiRouting): RouteChoice {
  if (r.mode === 'all') return 'all'
  if (r.follow) return 'auto'
  return `t${r.track}` as RouteChoice
}

function routeFor(choice: RouteChoice): Partial<MidiRouting> {
  if (choice === 'all') return { mode: 'all' }
  if (choice === 'auto') return { mode: 'focus', follow: true }
  return { mode: 'focus', follow: false, track: Number(choice.slice(1)) as TrackIndex }
}

type BoolSetting = { [K in keyof DeviceSettings]: DeviceSettings[K] extends boolean ? K : never }[keyof DeviceSettings]

function boolPatch(key: BoolSetting, value: boolean): Partial<DeviceSettings> {
  const patch: Partial<DeviceSettings> = {}
  patch[key] = value
  return patch
}

function signed(v: number, unit: string): string {
  return `${v > 0 ? '+' : ''}${v} ${unit}`
}

function TrackRow({
  track,
  settings,
  live,
  all,
}: {
  track: TrackIndex
  settings: DeviceSettings
  live: boolean
  all: boolean
}): ReactElement {
  const updateSettings = useApp((s) => s.updateSettings)
  const program = programAt(settings, track)
  const hint = slotHint(track, program)
  const mixerCh = settings.trackChannels?.[track] ?? track + 1
  const setSlot = (v: number): void => {
    const slots = TRACKS.map((t) => (t === track ? v : programAt(settings, t))) as DeviceSettings['slots']
    updateSettings({ slots })
  }
  return (
    <div className="dv-track" style={{ ['--dv-row' as string]: TRACK_ROW[track] }}>
      <div className="dv-track-name">
        <span>T{track + 1}</span>
        <span className="dv-track-role">{TRACK_ROLE[track]}</span>
      </div>
      <div className="dv-track-slot">
        <span className="dv-bare">
          <Select<number> value={program} options={slotOptions(program)} onChange={setSlot} />
        </span>
        {hint && <span className="dv-hint dv-warn">{hint}</span>}
      </div>
      <div className="dv-track-mixer">
        <span className="dv-ro">ch {mixerCh}</span>
        <span className="dv-hint">{all ? 'notes + mixer · cc 7 / 9 / 10' : 'mixer · cc 7 / 9 / 10'}</span>
      </div>
      <div className="dv-track-test">
        <TestButton quiet disabled={!live} onTest={() => attempt(`test T${track + 1}`, () => midi.testTrack(track))} />
      </div>
    </div>
  )
}

function DrumMap({ drumMap, live }: { drumMap: DeviceSettings['drumMap']; live: boolean }): ReactElement {
  const updateSettings = useApp((s) => s.updateSettings)
  const [hover, setHover] = useState<DrumVoice | null>(null)
  const overrides = DRUM_VOICES.filter((v) => typeof drumMap?.[v] === 'number')

  const byNote = useMemo(() => {
    const map = new Map<number, DrumVoice[]>()
    for (const v of DRUM_VOICES) {
      const n = drumNoteFor(v, drumMap)
      if (n === null) continue
      map.set(n, [...(map.get(n) ?? []), v])
    }
    return map
  }, [drumMap])

  const setNote = (voice: DrumVoice, note: number): void => {
    const next = { ...(drumMap ?? {}) }
    if (note === defaultDrumNote(voice)) delete next[voice]
    else next[voice] = note
    updateSettings({ drumMap: next })
  }
  const reset = (): void => {
    updateSettings({ drumMap: {} })
    toast('drum map reset to defaults.', 'info')
  }
  const test = (voice: DrumVoice): boolean =>
    attempt(`test ${DRUM_VOICE_LABEL[voice].name}`, () => midi.testDrum(voice))

  return (
    <Group
      id="map-drums"
      title="drum map"
      ja="ドラム"
      right={
        overrides.length > 0 ? (
          <button type="button" className="dv-link" onClick={reset}>
            reset to defaults
          </button>
        ) : (
          <span className="muted">defaults</span>
        )
      }
    >
      {/* the 24 drum keys, F3–E5, like the field's two-octave keyboard */}
      <div className="dv-keys" role="group" aria-label="drum keys">
        {DRUM_KEY_NOTES.map((note, i) => {
          const voices = byNote.get(note) ?? []
          const lit = hover !== null && voices.includes(hover)
          const first = voices[0]
          const label = first ? DRUM_VOICE_LABEL[first].short + (voices.length > 1 ? `+${voices.length - 1}` : '') : ''
          return (
            <button
              key={note}
              type="button"
              className={'dv-key' + (first ? ' is-set' : '') + (lit ? ' is-lit' : '')}
              disabled={!first || !live}
              title={`${keyLabel(note)}${voices.length ? ' · ' + voices.map((v) => DRUM_VOICE_LABEL[v].name).join(', ') : ''}`}
              onClick={() => first && test(first)}
            >
              <span className="dv-key-n tnum">{i + 1}</span>
              <span className="dv-key-v">{label}</span>
            </button>
          )
        })}
      </div>

      <div className="dv-table dv-drums" role="table" aria-label="drum map">
        <div className="dv-thead" role="row">
          <span role="columnheader">voice</span>
          <span role="columnheader">key</span>
          <span role="columnheader" className="desktop-only">
            note
          </span>
          <span role="columnheader" className="sr-only">
            test
          </span>
        </div>
        {DRUM_VOICES.map((voice) => {
          const note = drumNoteFor(voice, drumMap)
          const custom = typeof drumMap?.[voice] === 'number'
          const shared = note !== null && (byNote.get(note)?.length ?? 0) > 1
          const options = DRUM_KEY_NOTES.map((n) => ({ value: n, label: keyLabel(n) }))
          if (note === null) options.unshift({ value: -1, label: '—' })
          else if (!DRUM_KEY_NOTES.includes(note)) options.push({ value: note, label: keyLabel(note) })
          return (
            <div
              className="dv-tr"
              role="row"
              key={voice}
              onMouseEnter={() => setHover(voice)}
              onMouseLeave={() => setHover((h) => (h === voice ? null : h))}
            >
              <span role="cell" className="dv-drum-name">
                {DRUM_VOICE_LABEL[voice].name}
                {custom && <i className="dv-custom" title="custom" aria-label="custom" />}
              </span>
              <span role="cell" className="dv-bare">
                <Select<number> value={note ?? -1} options={options} onChange={(n) => n >= 0 && setNote(voice, n)} />
              </span>
              <span role="cell" className="dv-drum-note tnum desktop-only">
                {note === null ? '—' : note}
                {shared && <span className="dv-warn"> · shared</span>}
              </span>
              <span role="cell" className="dv-drum-test">
                <TestButton quiet disabled={!live || note === null} onTest={() => test(voice)} />
              </span>
            </div>
          )
        })}
      </div>
    </Group>
  )
}

function Reference({ deviceChannel }: { deviceChannel: number }): ReactElement {
  return (
    <Group
      id="map-reference"
      title="reference · cc we send"
      ja="リファレンス"
      right={<span className="muted">fw {MIN_FIRMWARE_SHORT}+</span>}
    >
      <div className="dv-table dv-ref" role="table" aria-label="cc reference">
        <div className="dv-thead" role="row">
          <span role="columnheader">function</span>
          <span role="columnheader">cc</span>
          <span role="columnheader">channel</span>
        </div>
        {REFERENCE.map((r) => (
          <div className="dv-tr" role="row" key={r.fn}>
            <span role="cell">
              {r.fn}
              {r.ja && (
                <span className="dv-ja" lang="ja">
                  {' '}
                  {r.ja}
                </span>
              )}
            </span>
            <span role="cell" className="dv-ccs">
              {r.ccs.map((cc, i) => (
                <span className="dv-cc" key={i}>
                  {r.encoders && (
                    <i
                      className="dv-cc-dot"
                      style={{ background: `var(--op-${ENCODERS[i]})` }}
                      title={ENCODER_LABEL[ENCODERS[i]]}
                    />
                  )}
                  <span className="tnum">{cc}</span>
                  {r.names?.[i] && <span className="muted"> {r.names[i]}</span>}
                </span>
              ))}
            </span>
            <span role="cell" className="muted">
              {r.ch === 'mixer' ? 'ch 1–4 = T1–T4' : `ch ${deviceChannel}`}
            </span>
          </div>
        ))}
        <div className="dv-tr" role="row">
          <span role="cell">program change</span>
          <span role="cell" className="dv-ccs">
            <span className="dv-cc">
              <span className="tnum">0–7</span>
              <span className="muted"> synth</span>
            </span>
            <span className="dv-cc">
              <span className="tnum">8–15</span>
              <span className="muted"> drum</span>
            </span>
          </span>
          <span role="cell" className="muted">
            ch {deviceChannel}
          </span>
        </div>
      </div>
      <p className="dv-hint dv-legend">
        {ENCODERS.map((e) => (
          <span key={e} className="dv-legend-item">
            <i className="dv-cc-dot" style={{ background: `var(--op-${e})` }} />
            {ENCODER_LABEL[e]}
          </span>
        ))}
        <span>encoder order on every page</span>
      </p>
    </Group>
  )
}

function MappingSection(): ReactElement {
  const settings = useApp((s) => s.settings)
  const routing = useApp((s) => s.routing)
  const updateSettings = useApp((s) => s.updateSettings)
  const setRouting = useApp((s) => s.setRouting)
  const live = connectionOf(useApp((s) => s.midi)).live
  const sessionBusy = routing.mode === 'record' || routing.mode === 'tape'
  const channel =
    Number.isInteger(settings.deviceChannel) && settings.deviceChannel >= 1 && settings.deviceChannel <= 16
      ? settings.deviceChannel
      : 1

  const toggles: { key: BoolSetting; label: string; hint: string }[] = [
    {
      key: 'sendProgramChange',
      label: 'send program change',
      hint: 'switch the device sound when the focus track changes.',
    },
    { key: 'sendClock', label: 'send clock', hint: 'midi clock + start / stop. the field must be in midi sync.' },
    { key: 'sendCC', label: 'send cc', hint: 'encoder, mixer and master automation.' },
    { key: 'sendTempo', label: 'send tempo (cc 80)', hint: 'for when the field is not following clock.' },
    {
      key: 'previewAudio',
      label: 'preview audio while connected',
      hint: 'the browser plays the tracks the device does not.',
    },
  ]

  return (
    <section className="dv-section" id="mapping" aria-labelledby="mapping-title">
      <SectionTitle id="mapping" />

      <Group id="map-device" title="device" ja="デバイス">
        <MapRow label="device channel" hint="must match COM → T1 sys → midi on the device.">
          <div className="dv-narrow">
            <Select<number>
              value={channel}
              options={CHANNEL_OPTIONS}
              onChange={(v) => updateSettings({ deviceChannel: v })}
            />
          </div>
        </MapRow>
        <MapRow
          label="device plays"
          hint={
            sessionBusy
              ? 'a tape session is driving the device right now.'
              : routing.mode === 'all'
                ? 'every track on its own channel (the mixer channels below): for multitimbral gear, not the field.'
                : 'the field is monotimbral: one track at a time, the browser plays the rest.'
          }
        >
          <div className="dv-wide">
            <Select<RouteChoice>
              value={routeChoice(routing)}
              options={ROUTE_OPTIONS}
              disabled={sessionBusy}
              onChange={(v) => setRouting(routeFor(v))}
            />
          </div>
        </MapRow>
      </Group>

      <Group
        id="map-tracks"
        title="tracks"
        ja="トラック"
        right={<span className="muted">sound slot · mixer · test</span>}
      >
        <div className="dv-tracks">
          {TRACKS.map((t) => (
            <TrackRow key={t} track={t} settings={settings} live={live} all={routing.mode === 'all'} />
          ))}
        </div>
      </Group>

      <Group id="map-options" title="options" ja="オプション">
        <div className="dv-toggles">
          {toggles.map((t) => (
            <div className="dv-toggle" key={t.key}>
              <Toggle
                checked={settings[t.key]}
                onChange={(v) => {
                  // a pass / tape playback runs on the clock it started with
                  if (t.key === 'sendClock' && sessionBusy) {
                    toast('a tape session is running on the clock. end it first.', 'info')
                    return
                  }
                  updateSettings(boolPatch(t.key, v))
                }}
                label={t.label}
              />
              <span className="dv-hint">
                {t.key === 'sendClock' && sessionBusy ? 'locked while a tape session runs.' : t.hint}
              </span>
            </div>
          ))}
        </div>
        <MapRow label="transpose" hint="shifts every note we send.">
          <Slider
            value={settings.transpose}
            min={-24}
            max={24}
            step={1}
            onChange={(v) => updateSettings({ transpose: Math.round(v) })}
            format={(v) => signed(v, 'st')}
          />
        </MapRow>
        <MapRow label="velocity scale" hint="1.00 = as composed.">
          <Slider
            value={settings.velocityScale}
            min={0.5}
            max={1.5}
            step={0.05}
            onChange={(v) => updateSettings({ velocityScale: Math.round(v * 100) / 100 })}
            format={(v) => `×${v.toFixed(2)}`}
          />
        </MapRow>
        <MapRow label="latency" hint="delays midi to line up with the browser audio.">
          <Slider
            value={settings.midiLatencyMs}
            min={0}
            max={60}
            step={1}
            onChange={(v) => updateSettings({ midiLatencyMs: Math.round(v) })}
            format={(v) => `${v} ms`}
          />
        </MapRow>
      </Group>

      <DrumMap drumMap={settings.drumMap} live={live} />
      <Reference deviceChannel={settings.deviceChannel} />
    </section>
  )
}

// ---------------------------------------------------------------- 3 · setup

const SETUP_KEY = 'field-lab:device-setup'

interface SetupStep {
  title: ReactNode
  body: ReactNode
}

const SETUP: SetupStep[] = [
  {
    title: `firmware ${MIN_FIRMWARE} or later.`,
    body: (
      <p>
        program change and the cc table arrived in {MIN_FIRMWARE}. older firmware ignores them and only plays notes.
      </p>
    ),
  },
  {
    title: 'usb-c to the computer.',
    body: <p>a data cable, straight in. skip bluetooth midi: it drops out after a while and leaves notes hanging.</p>,
  },
  {
    title: (
      <>
        <Kbd>shift</Kbd> + <Kbd>output</Kbd> (COM) → T1 sys → midi.
      </>
    ),
    body: (
      <>
        <p>channel 1 (or whatever you set in mapping) · clock: in (or both) · notes: in · other: in.</p>
        <p>avoid “both” everywhere. the field echoes what it hears and you get a feedback loop.</p>
      </>
    ),
  },
  {
    title: (
      <>
        <Kbd>metronome</Kbd> → ochre encoder → midi sync.
      </>
    ),
    body: <p>the field only follows our clock, start and stop in midi sync. in beat match it ignores them.</p>,
  },
  {
    title: 'turn the sequencer off.',
    body: (
      <p>
        incoming notes act like key presses and would trigger the active sequencer. press the sequencer key until it is
        off.
      </p>
    ),
  },
  {
    title: 'tape sessions: arm the track yourself.',
    body: (
      <p>
        there is no midi for record-arm or track select. pick the track and press <Kbd>shift</Kbd> + <Kbd>record</Kbd>;
        our midi start begins the take.
      </p>
    ),
  },
]

function SetupSection(): ReactElement {
  const [done, setDone] = useState<boolean[]>(() => {
    const saved = readLocal<unknown>(SETUP_KEY, [])
    return SETUP.map((_, i) => Array.isArray(saved) && saved[i] === true)
  })
  const toggle = (i: number): void => {
    setDone((prev) => {
      const next = prev.map((d, j) => (j === i ? !d : d))
      writeLocal(SETUP_KEY, next)
      return next
    })
  }
  const count = done.filter(Boolean).length

  // te's "notice. read this first." band: full-bleed hairlines, a centred 36u title, 9u text in 215u columns
  return (
    <section className="gd-notice dv-notice" id="setup" aria-labelledby="setup-title">
      <h2 className="gd-notice-title" id="setup-title">
        notice. read this first.
      </h2>
      <ol className="gd-notice-cols">
        {SETUP.map((step, i) => (
          <li className={'gd-notice-col dv-step' + (done[i] ? ' is-done' : '')} key={i}>
            <p className="dv-step-t">
              <span className="dv-step-n tnum">{i + 1}.</span> {step.title}
            </p>
            {step.body}
            <button type="button" className="dv-check" aria-pressed={done[i]} onClick={() => toggle(i)}>
              <i aria-hidden />
              {done[i] ? 'done' : 'mark as done'}
            </button>
          </li>
        ))}
        <li className="gd-notice-col dv-step dv-step-sum" aria-live="polite">
          <p className="dv-step-t">once.</p>
          <p>
            {SETUP.length} things to set on the field, one time.{' '}
            {count === SETUP.length ? 'all set.' : `${count} of ${SETUP.length} done.`} this browser remembers.
          </p>
        </li>
      </ol>
    </section>
  )
}

// ---------------------------------------------------------------- 4 · monitor

type LogFilter = 'all' | 'notes' | 'cc' | 'transport'
const FILTERS: { value: LogFilter; label: string }[] = [
  { value: 'all', label: 'all' },
  { value: 'notes', label: 'notes' },
  { value: 'cc', label: 'cc' },
  { value: 'transport', label: 'transport' },
]

interface LogRow {
  id: number
  t: number
  dir: 'in' | 'out'
  data: number[]
  text: string
  /** repeated clock / active sensing collapse into one row */
  count: number
  kind: LogFilter | 'other'
}

const LOG_LIMIT = 300
/** ≤ 15 renders per second */
const FLUSH_MS = 1000 / 15
const LED_MS = 140

function kindOf(data: number[]): LogRow['kind'] {
  const s = data[0] ?? 0
  if (s >= 0xf0) return s === 0xf8 || s === 0xfa || s === 0xfb || s === 0xfc || s === 0xf2 ? 'transport' : 'other'
  const hi = s & 0xf0
  if (hi === 0x80 || hi === 0x90 || hi === 0xa0 || hi === 0xd0 || hi === 0xe0) return 'notes'
  if (hi === 0xb0 || hi === 0xc0) return 'cc'
  return 'other'
}

/** realtime bytes that repeat many times a second */
function collapsible(data: number[]): boolean {
  return data.length === 1 && (data[0] === 0xf8 || data[0] === 0xfe)
}

/** how far back a realtime tick may look for its row (in/out clocks interleave when the field echoes) */
const FOLD_LOOKBACK = 4

/**
 * append one midi message to the ring (oldest first, capped at LOG_LIMIT). realtime ticks (clock, active
 * sensing) fold into their previous row as a count, as long as only other realtime rows came since.
 * returns true when a new row was added.
 */
function appendLog(list: LogRow[], e: MidiLogEntry, id: number): boolean {
  const dir: LogRow['dir'] = e.dir === 'in' ? 'in' : 'out'
  const data = Array.from(e.data ?? [], (b) => Number(b) & 0xff)
  const t = Number.isFinite(e.t) ? e.t : performance.now()
  if (collapsible(data)) {
    for (let i = list.length - 1; i >= 0 && i >= list.length - FOLD_LOOKBACK; i--) {
      const row = list[i]
      if (!collapsible(row.data)) break
      if (row.dir === dir && row.data[0] === data[0]) {
        list[i] = { ...row, t, count: row.count + 1 }
        return false
      }
    }
  }
  list.push({ id, t, dir, data, text: e.text || describeSafe(data), count: 1, kind: kindOf(data) })
  if (list.length > LOG_LIMIT) list.splice(0, list.length - LOG_LIMIT)
  return true
}

function buttonLabel(id: string): string {
  if (/^t[1-4]$/.test(id)) return id.toUpperCase()
  if (/^k[1-8]$/.test(id)) return 'sound key ' + id.slice(1)
  return id
}

function describeAction(a: DeviceAction): string {
  switch (a.type) {
    case 'encoder':
      return `${ENCODER_LABEL[a.encoder]} encoder → ${Math.round(Math.min(1, Math.max(0, a.value)) * 127)}`
    case 'button':
      return `${buttonLabel(a.button)} ${a.down ? 'down' : 'up'}`
    case 'noteOn':
      return `key ${noteLabel(a.pitch)} · vel ${a.velocity}`
    case 'noteOff':
      return `key ${noteLabel(a.pitch)} up`
    case 'mode':
      return `${a.mode} mode`
    case 'track':
      return `T${a.track + 1}`
    case 'transport':
      return a.state
    default:
      return a.type
  }
}

const LogLine = memo(function LogLine({ row }: { row: LogRow }): ReactElement {
  return (
    <li className={'dv-log-row dv-log-' + row.dir}>
      <span className="dv-log-dir">
        <i aria-hidden />
        {row.dir}
      </span>
      <span className="dv-log-time tnum">{seconds(row.t)}</span>
      <span className="dv-log-hex">{hex(row.data)}</span>
      <span className="dv-log-text">
        {row.text || '—'}
        {row.count > 1 && <span className="dv-log-count"> ×{row.count}</span>}
      </span>
    </li>
  )
})

function ctrlReference(): { label: string; cc: number }[] {
  const out: { label: string; cc: number }[] = []
  for (const e of ENCODERS) {
    const cc: number | undefined = ENCODER_CC?.[e]
    if (typeof cc === 'number') out.push({ label: `${ENCODER_LABEL[e]} encoder`, cc })
  }
  for (const [id, cc] of Object.entries(BUTTON_CC ?? {})) {
    if (typeof cc === 'number') out.push({ label: buttonLabel(id), cc })
  }
  return out
}

function MonitorSection(): ReactElement {
  const status = useApp((s) => s.midi.status)
  const hasInput = useApp((s) => s.midi.inputs.some((p) => p.id === s.midi.activeInputId && p.state === 'connected'))
  const mode = useDevice((s) => s.mode)
  const track = useDevice((s) => s.track)

  const buf = useRef<LogRow[]>([])
  const seq = useRef(0)
  const dirty = useRef(false)
  const pausedRef = useRef(false)
  const pendingRef = useRef(0)
  /** last pending count handed to react */
  const pendingShown = useRef(0)

  const [rows, setRows] = useState<LogRow[]>([])
  const [paused, setPaused] = useState(false)
  const [pending, setPending] = useState(0)
  const [filter, setFilter] = useState<LogFilter>('all')
  const [leds, setLeds] = useState({ in: false, out: false })
  const [rates, setRates] = useState({ in: 0, out: 0 })
  const [lastInput, setLastInput] = useState('')

  useEffect(() => {
    const lastAt = { in: -Infinity, out: -Infinity }
    const counts = { in: 0, out: 0 }
    let mark = { t: performance.now(), in: 0, out: 0 }
    let inputText: string | null = null
    // last leds handed to react, so an idle ticker never schedules a render
    let ledsShown = { in: false, out: false }

    const push = (e: MidiLogEntry): void => {
      const dir = e.dir === 'in' ? 'in' : 'out'
      lastAt[dir] = performance.now()
      counts[dir]++
      if (appendLog(buf.current, e, seq.current + 1)) {
        seq.current++
        if (pausedRef.current) pendingRef.current++
      }
      dirty.current = true
    }

    const offIn = bus.on('midi:in', push)
    const offOut = bus.on('midi:out', push)
    const offInput = bus.on('device:input', (a) => {
      inputText = describeAction(a)
    })

    // one ticker drives every visible change, so traffic bursts never exceed 15 renders/s
    const tick = window.setInterval(() => {
      const now = performance.now()
      if (dirty.current && !pausedRef.current) {
        dirty.current = false
        setRows(buf.current.slice().reverse())
      }
      if (pausedRef.current && pendingRef.current !== pendingShown.current) {
        pendingShown.current = pendingRef.current
        setPending(pendingRef.current)
      }
      const nextLeds = { in: now - lastAt.in < LED_MS, out: now - lastAt.out < LED_MS }
      if (nextLeds.in !== ledsShown.in || nextLeds.out !== ledsShown.out) {
        ledsShown = nextLeds
        setLeds(nextLeds)
      }
      if (now - mark.t >= 1000) {
        const dt = (now - mark.t) / 1000
        const next = { in: Math.round((counts.in - mark.in) / dt), out: Math.round((counts.out - mark.out) / dt) }
        mark = { t: now, in: counts.in, out: counts.out }
        setRates((r) => (r.in === next.in && r.out === next.out ? r : next))
      }
      if (inputText !== null) {
        const text = inputText
        inputText = null
        setLastInput(text)
      }
    }, FLUSH_MS)

    return () => {
      offIn()
      offOut()
      offInput()
      window.clearInterval(tick)
    }
  }, [])

  const resetPending = (): void => {
    pendingRef.current = 0
    pendingShown.current = 0
    setPending(0)
  }
  const togglePause = (): void => {
    const next = !pausedRef.current
    pausedRef.current = next
    resetPending()
    setPaused(next)
    if (!next) dirty.current = true
  }
  const clear = (): void => {
    buf.current = []
    dirty.current = false
    resetPending()
    setRows([])
  }

  const shown = useMemo(() => (filter === 'all' ? rows : rows.filter((r) => r.kind === filter)), [rows, filter])
  const ctrl = useMemo(ctrlReference, [])

  const emptyText =
    status === 'unsupported'
      ? 'no web midi in this browser.'
      : status !== 'ready'
        ? 'connect to watch midi traffic.'
        : rows.length === 0
          ? paused
            ? 'paused.'
            : 'listening. play something on your OP–1 field.'
          : `nothing in “${filter}” yet.`

  return (
    <section className="dv-section" id="monitor" aria-labelledby="monitor-title">
      <SectionTitle id="monitor" />
      <div className="dv-monitor">
        <div className="dv-mon-log">
          <div className="dv-mon-bar">
            <Segmented<LogFilter> value={filter} options={FILTERS} onChange={setFilter} />
            <div className="dv-mon-buttons">
              <Button
                size="sm"
                tone={paused ? 'blue' : 'outline'}
                block={false}
                onClick={togglePause}
                aria-pressed={paused}
              >
                {paused ? 'resume' : 'pause'}
              </Button>
              <Button
                size="sm"
                tone="outline"
                block={false}
                onClick={clear}
                disabled={rows.length === 0 && pending === 0}
              >
                clear
              </Button>
            </div>
          </div>
          <div className="dv-mon-meta">
            <Status on={leds.in} tone="blue">
              in <span className="tnum">{rates.in}/s</span>
            </Status>
            <Status on={leds.out} tone="orange">
              out <span className="tnum">{rates.out}/s</span>
            </Status>
            <span className="dv-mon-count tnum">
              {paused
                ? `paused · ${pending >= LOG_LIMIT ? LOG_LIMIT + '+' : pending} new`
                : `${shown.length} / ${LOG_LIMIT}`}
            </span>
          </div>

          <div className="dv-log" role="log" aria-live="off" aria-label="midi log">
            <div className="dv-log-head" aria-hidden>
              <span>dir</span>
              <span>time s</span>
              <span>bytes</span>
              <span>message</span>
            </div>
            {shown.length === 0 ? (
              <p className="dv-log-empty">{emptyText}</p>
            ) : (
              <ol className="dv-log-list">
                {shown.map((r) => (
                  <LogLine key={r.id} row={r} />
                ))}
              </ol>
            )}
          </div>
        </div>

        <aside className="dv-mon-device" aria-label="device">
          <p className="dv-hint dv-mon-hint">
            the drawing at the top of the page follows your OP–1 field: turn an encoder or press a key (ctrl mode sends
            encoder cc).
          </p>
          {status === 'ready' && !hasInput && (
            <p className="dv-hint dv-warn">
              no input port:{' '}
              <Anchor to="connect" className="dv-link">
                pick one under connect
              </Anchor>{' '}
              to see the device react.
            </p>
          )}
          <SpecTable
            rows={[
              { label: 'last input', value: lastInput || '—' },
              { label: 'device view', value: `${mode} · T${track + 1}` },
            ]}
          />
          {ctrl.length > 0 && (
            <details className="dv-ctrl">
              <summary>ctrl mode cc the field sends</summary>
              <ul>
                {ctrl.map((c) => (
                  <li key={c.label}>
                    <span>{c.label}</span>
                    <span className="mono">{c.cc}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </aside>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- page

function IndexNav(): ReactElement {
  return (
    <nav className="gd-index-wrap" id="index" tabIndex={-1} aria-labelledby="dv-index-title">
      <div className="gd-sechead">
        <h2 className="gd-sechead-t" id="dv-index-title">
          index
        </h2>
        <p className="gd-hint">click a section to jump to it</p>
      </div>
      <ul className="gd-index">
        {INDEX.map((e) => (
          <li key={e.to}>
            <Anchor to={e.to} className="gd-index-a">
              {e.label}
            </Anchor>
          </li>
        ))}
      </ul>
    </nav>
  )
}

function PanicRow(): ReactElement {
  const live = connectionOf(useApp((s) => s.midi)).live
  const panic = (): void => {
    // stop first: a running song would sound new notes right after the all-off
    attempt('stop', () => stopAll())
    if (!attempt('panic', () => midi.panic())) return
    toast(live ? 'stopped. all notes off.' : 'stopped. nothing was connected.', live ? 'success' : 'info')
  }
  return (
    <section className="dv-section dv-panic" id="panic" aria-labelledby="panic-title">
      <p className="gd-back dv-back">
        <Anchor to="index" className="gd-back-a">
          back to index
        </Anchor>
      </p>
      <div className="gd-sechead">
        <h2 className="gd-sechead-t" id="panic-title">
          panic
        </h2>
        <p className="gd-hint">when a note will not stop</p>
      </div>
      <div className="dv-panic-body">
        <p className="dv-sub">
          stuck note? this stops playback, then sends all notes off and resets controllers on every channel.{' '}
          <Kbd>esc</Kbd> stops playback anywhere.
        </p>
        <Button tone="black" onClick={panic}>
          panic — all notes off
        </Button>
      </div>
    </section>
  )
}

const VERSION = 'v.0.1'

export function Device(): ReactElement {
  usePageTheme(THEME)
  return (
    <div className="page gd dv">
      {/* title row on te's guide grid: name + chip · subtitle · document · 日本語 · version */}
      <header className="gd-head">
        <div className="gd-head-name">
          <h1 className="gd-title">OP–1 field</h1>
          <Chip>midi</Chip>
        </div>
        <p className="gd-head-sub">connection · mapping · monitor</p>
        <p className="gd-head-doc">connection guide</p>
        <p className="gd-head-ja" lang="ja">
          接続ガイド
        </p>
        <p className="gd-head-ver">{VERSION}</p>
      </header>

      {/* the guide's line drawing, live: it follows the field's encoders and keys */}
      <figure className="gd-figure">
        <OP1Field variant="line" interactive={false} className="gd-op1" />
      </figure>
      <p className="gd-pdf dv-figure-cap">turn an encoder or press a key on your OP–1 field. the drawing follows.</p>

      <SetupSection />
      <IndexNav />
      <hr className="gd-rule" />
      <ConnectSection />
      <MappingSection />
      <MonitorSection />
      <PanicRow />
    </div>
  )
}
