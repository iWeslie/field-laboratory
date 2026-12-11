// home: te's OP–1 field product page (teenage.engineering/products/op-1), re-read as the console's front door.
// same running order and layout grammar, our own content and drawings:
// grey hero band (the photoreal device lying flat, playable) → model line, te-40 headline, hand-broken lede, tall caps list, blue link →
// full-bleed dark close-up with a side caption → styles (guide-index colour rows) → black "certified for space." band →
// label bar + 3-up hairline shop grid (recent songs) → 4-column tech specs.
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactElement, ReactNode, RefObject } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ENCODERS } from '../core/types'
import type { ButtonId, DeviceAction, DeviceMode, EncoderColor, Song, StyleId, StylePreset } from '../core/types'
import { useApp, type MidiConnectionState } from '../state/store'
import { STYLES, generateSong, Rng } from '../music'
import { audio } from '../audio/engine'
import { KEY_BASE_NOTE, MIN_FIRMWARE_SHORT } from '../midi/op1map'
import { OP1Field3DLazy } from '../device3d/lazy'
import { OP1Field } from '../device/OP1Field'
import { defaultButton, defaultEncoder, defaultKey } from '../device3d/controls'
import { applyDeviceAction, resetDevice, useDevice } from '../device/state'
import { Cover } from '../ui/components/Cover'
import { toast } from '../ui/components/Toast'
import { useHotkey, usePageTheme } from '../ui/hooks'
import './home.css'

// te's OP–1 field page: paper #f0f0ef, hero band #d0d1d2, header ink #77777b
const THEME = { bg: '#f0f0ef', ink: '#0f0e12', ink2: '#77777b' }
/** te's shop grid is 3 squares a row: two rows of recent songs */
const RECENT_COUNT = 6
const GRID_COLS = 3
const KEY_COUNT = 24
/** after a hand touches the virtual device, the idle fidgeting waits this long */
const IDLE_RESUME_MS = 6000
/** the first fidget: long enough that the hero is first seen as te's still (the tape mid-song), then it comes alive */
const IDLE_FIRST_MS = 12000
const VERSION = 'v.0.1.0'

// the tall caps list: one true thing per line, like te's "100 new features"
const FEATURES = [
  'TEN GENERATIVE STYLES',
  'FOUR-TRACK ARRANGEMENTS: DRUMS, BASS, CHORDS AND LEAD',
  'TEN SCALES, FROM MAJOR TO BLUES',
  'SWING FROM STRAIGHT TO HEAVY SHUFFLE',
  'SONGS FROM 16 TO 64 BARS',
  'TEMPO FROM 60 TO 180 BPM',
  'SEEDED, REPEATABLE COMPOSITIONS',
  'ONE-CLICK MUTATE',
  'REGENERATE ANY SINGLE TRACK',
  'GENERATIVE COVER ART FOR EVERY SONG',
  'A NAME FOR EVERY SONG',
  'WRITTEN FOR THE OP–1 FIELD SYNTH AND DRUM ENGINES',
  'WEB MIDI OVER USB',
  'MIDI CLOCK OUT AT 24 PPQN',
  'ENCODER CC AUTOMATION',
  'ONE MIDI CHANNEL, YOUR CHOICE OF 1–16',
  'STANDARD MIDI FILE EXPORT',
  'WEB AUDIO PREVIEW, NO DEVICE NEEDED',
  'TEN RECREATED OP–1 FIELD EFFECTS',
  'CWO, DELAY, FAZER, GRID, MOTHER, NITRO, PHONE, PUNCH, SPRING AND TERMINAL',
  'EFFECTS BENCH',
  'LIVE SHOW MODE',
  'TEN PERFORMANCE MACROS',
  'TAPE STOP, REVERSE, LIFT AND DROP',
  'ON-SCREEN NARRATION',
  'A VIRTUAL OP–1 FIELD THAT PLAYS ALONG',
  'ANIMATED TAPE, SYNTH, DRUM, MIXER AND LFO SCREENS',
  'PLAYABLE ON-SCREEN KEYBOARD',
  'MIDI MONITOR',
  'OP–1 FIELD SETUP GUIDE',
  'KEYBOARD SHORTCUTS',
  'LIBRARY WITH FAVORITES',
  'EVERYTHING STAYS IN THIS BROWSER',
  'NOTHING TO INSTALL',
]

const NUMBER_WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
]
const numberWord = (n: number): string => NUMBER_WORDS[n] ?? String(n)

const TRACK_BUTTONS: ButtonId[] = ['t1', 't2', 't3', 't4']
const MODES: DeviceMode[] = ['synth', 'drum', 'tape', 'mixer']

// ---------------------------------------------------------------- helpers

/** reduce one action into the virtual device; false if the device store refused */
function act(a: DeviceAction): boolean {
  try {
    applyDeviceAction(a)
    return true
  } catch {
    return false
  }
}

/** create / resume the audio context inside the current user gesture */
function unlockAudio(): void {
  try {
    void audio.ensure().catch(() => undefined)
  } catch {
    /* audio engine unavailable: the perform page will retry */
  }
}

/** seed from the wall clock, kept in positive int32 range */
function clockSeed(): number {
  return Date.now() % 0x7fffffff || 1
}

function styleName(id: StyleId): string {
  return STYLES.find((s) => s.id === id)?.name ?? id
}

/** "dusty keys, warm tape. テープ" → ["dusty keys, warm tape.", "テープ"] (te's guide rows carry a language column) */
function splitTagline(tagline: string | undefined): [string, string] {
  const t = (tagline ?? '').trim()
  const m = /^(.*?)\s*([　-ヿ㐀-鿿＀-￯][　-ヿ㐀-鿿＀-￯\s]*)$/.exec(t)
  return m ? [m[1], m[2].trim()] : [t, '']
}

/** relative luminance of a #rrggbb colour, 0..1 (null if it can't be read) */
function luminance(hex: string): number | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  const lin = (c: number): number => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
}

/** te's guide index: dark product rows carry light type, light rows carry #4d4d4d */
function rowInk(color: string): string {
  return (luminance(color) ?? 1) > 0.3 ? '#4d4d4d' : '#f0f0ef'
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function pointerIsFine(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches
}

const rand = (min: number, max: number): number => min + Math.random() * (max - min)
const pickOne = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]

interface DeviceLine {
  on: boolean
  text: string
}

/** the tiny status line under the hero device */
function deviceLine(midi: MidiConnectionState): DeviceLine {
  const out = midi.outputs.find((o) => o.id === midi.activeOutputId && o.state === 'connected')
  if (midi.status === 'ready' && out) {
    return {
      on: true,
      text: out.isOp1 ? 'OP–1 field connected' : `${out.name.toLowerCase() || 'midi device'} connected`,
    }
  }
  switch (midi.status) {
    case 'unsupported':
      return { on: false, text: 'no web midi in this browser · preview mode' }
    case 'denied':
      return { on: false, text: 'midi access denied · preview mode' }
    case 'requesting':
      return { on: false, text: 'looking for devices…' }
    default:
      return { on: false, text: 'no device connected · preview mode' }
  }
}

// ---------------------------------------------------------------- hooks

/**
 * te lets the hero band run up behind the header. we measure how far the header sits above
 * the page content and pull the band up by exactly that much (0 if the header is out of flow).
 * `.hm` is a flow-root so the band's negative margin can't collapse into the page and skew the read.
 */
function useHeaderOverlap(rootRef: RefObject<HTMLElement | null>): number {
  const [overlap, setOverlap] = useState(0)
  useLayoutEffect(() => {
    const root = rootRef.current
    const header = document.querySelector('header')
    if (!root || !header) return
    const measure = (): void => {
      const d = Math.round(root.getBoundingClientRect().top - header.getBoundingClientRect().top)
      setOverlap(d > 0 && d < 800 ? d : 0)
    }
    measure()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    ro?.observe(header)
    window.addEventListener('resize', measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [rootRef])
  return overlap
}

/**
 * idle "attract mode": while nothing plays, the hero device fidgets like a hand resting on it —
 * an encoder nudge, a little arpeggio, a track hop, now and then a mode switch.
 * purely visual (straight into the device store, never the bus), so nothing reaches the real OP–1.
 */
function useAttractMode(
  hostRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  pausedUntil: RefObject<number>,
): void {
  useEffect(() => {
    if (!enabled || prefersReducedMotion()) return
    const timers = new Set<number>()
    /** release actions for anything currently held, keyed by control */
    const held = new Map<string, DeviceAction>()
    let visible = true
    let touched = false
    let broken = false

    const later = (ms: number, fn: () => void): void => {
      const id = window.setTimeout(() => {
        timers.delete(id)
        fn()
      }, ms)
      timers.add(id)
    }
    const send = (a: DeviceAction): void => {
      if (broken) return
      if (act(a)) touched = true
      else broken = true
    }
    /** press now-ish, release after `holdMs` */
    const tap = (
      key: string,
      down: DeviceAction,
      up: DeviceAction,
      at: number,
      holdMs: number,
      extra?: () => void,
    ): void => {
      later(at, () => {
        send(down)
        extra?.()
        held.set(key, up)
        later(holdMs, () => {
          if (held.get(key) !== up) return
          held.delete(key)
          send(up)
        })
      })
    }

    const twist = (): void => {
      const count = Math.random() < 0.3 ? 2 : 1
      for (let i = 0; i < count; i++) {
        const encoder: EncoderColor = pickOne(ENCODERS)
        const current = useDevice.getState().encoders[encoder]
        const value = Math.min(0.95, Math.max(0.05, current + rand(-0.35, 0.35)))
        later(i * 260, () => send({ type: 'encoder', encoder, value, duration: rand(0.45, 0.9) }))
      }
    }

    const PHRASES = [
      [0, 4, 7, 12],
      [12, 7, 4, 0],
      [5, 9, 12, 16],
      [7, 11, 14, 19],
      [0, 7, 12, 19, 16],
      [9, 12, 16, 21],
    ]
    const phrase = (): void => {
      const shift = pickOne([0, 0, 2, 3])
      const track = useDevice.getState().track
      const gap = rand(140, 200)
      pickOne(PHRASES).forEach((k, i) => {
        const index = Math.min(KEY_COUNT - 1, k + shift)
        const pitch = KEY_BASE_NOTE + index
        tap(
          'k' + index,
          { type: 'noteOn', track, pitch, velocity: Math.round(rand(70, 105)) },
          { type: 'noteOff', track, pitch },
          i * gap,
          gap * 0.75,
        )
      })
    }

    const trackHop = (): void => {
      const current = useDevice.getState().track
      const next = ((current + 1 + Math.floor(Math.random() * 3)) % 4) as 0 | 1 | 2 | 3
      const button = TRACK_BUTTONS[next]
      tap('b' + button, { type: 'button', button, down: true }, { type: 'button', button, down: false }, 0, 140, () =>
        send({ type: 'track', track: next }),
      )
    }

    const modeHop = (): void => {
      const current = useDevice.getState().mode
      const mode = pickOne(MODES.filter((m) => m !== current))
      const button: ButtonId = mode
      tap('b' + button, { type: 'button', button, down: true }, { type: 'button', button, down: false }, 0, 160, () => {
        send({ type: 'mode', mode })
        send({ type: 'screen', view: mode })
      })
    }

    const GESTURES: { weight: number; run: () => void }[] = [
      { weight: 3, run: twist },
      { weight: 3, run: phrase },
      { weight: 1.4, run: trackHop },
      { weight: 0.8, run: modeHop },
    ]
    const total = GESTURES.reduce((sum, g) => sum + g.weight, 0)
    const gesture = (): void => {
      let r = Math.random() * total
      for (const g of GESTURES) {
        r -= g.weight
        if (r <= 0) return g.run()
      }
    }

    const loop = (): void => {
      if (broken) return
      const idle = !document.hidden && visible && performance.now() >= (pausedUntil.current ?? 0)
      if (idle) gesture()
      later(rand(1200, 2500), loop)
    }
    later(IDLE_FIRST_MS, loop)

    // don't fidget offscreen
    const host = hostRef.current
    const io =
      host && typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(
            ([entry]) => {
              visible = entry?.isIntersecting ?? true
            },
            { threshold: 0.15 },
          )
        : null
    if (host) io?.observe(host)

    return () => {
      for (const id of timers) window.clearTimeout(id)
      timers.clear()
      for (const up of held.values()) send(up)
      held.clear()
      io?.disconnect()
      // hand the device back clean, unless a song took it over meanwhile
      if (touched && !useApp.getState().transport.playing) {
        try {
          resetDevice()
        } catch {
          /* device store not ready */
        }
      }
    }
  }, [enabled, hostRef, pausedUntil])
}

// ---------------------------------------------------------------- page

export function Home(): ReactElement {
  usePageTheme(THEME)
  const navigate = useNavigate()
  const songs = useApp((s) => s.songs)
  const midi = useApp((s) => s.midi)
  const playing = useApp((s) => s.transport.playing)
  const addSong = useApp((s) => s.addSong)

  const rootRef = useRef<HTMLDivElement>(null)
  const heroRef = useRef<HTMLElement>(null)
  const pausedUntil = useRef(0)
  const busy = useRef(false)
  const overlap = useHeaderOverlap(rootRef)
  const [interactive] = useState(pointerIsFine)
  useAttractMode(heroRef, !playing, pausedUntil)

  const recent = useMemo(() => [...songs].sort((a, b) => b.createdAt - a.createdAt).slice(0, RECENT_COUNT), [songs])
  const status = deviceLine(midi)

  const perform = useCallback(
    (id: string) => {
      unlockAudio()
      navigate(`/perform/${encodeURIComponent(id)}?autostart=1`)
    },
    [navigate],
  )

  /** the one-click wow: pick a style, compose, save, go on stage */
  const generateAndPerform = useCallback(() => {
    if (busy.current) return
    if (STYLES.length === 0) {
      toast('no styles available yet.', 'error')
      return
    }
    busy.current = true
    try {
      const seed = clockSeed()
      const rng = new Rng(seed)
      // never the same style twice in a row
      const last = useApp.getState().songs[0]?.styleId
      const pool = STYLES.length > 1 && last ? STYLES.filter((s) => s.id !== last) : STYLES
      const style = rng.pick(pool)
      const song = generateSong(
        { styleId: style.id, seed, energy: rng.range(0.6, 0.85) },
        useApp.getState().songs.map((s) => s.title),
      )
      addSong(song)
      perform(song.id)
    } catch (err) {
      busy.current = false
      console.error('[home] generate & perform failed', err)
      toast('could not compose a song. try again.', 'error')
    }
  }, [addSong, perform])

  useHotkey('p', (e) => {
    if (e.altKey || e.repeat) return
    e.preventDefault()
    generateAndPerform()
  })

  // the hero device is playable with a mouse: keys audition the preview synth, controls animate
  const hold = useCallback(() => {
    pausedUntil.current = performance.now() + IDLE_RESUME_MS
  }, [])
  // the same defaults as the svg drawing (device3d/controls.ts): keys play the focused track's sound, mode / T /
  // tape / transport keys go through the device store; a touch only pauses the idle fidgeting
  const onKey = useCallback(
    (index: number, down: boolean) => {
      hold()
      defaultKey(index, down)
    },
    [hold],
  )
  const onButton = useCallback(
    (button: ButtonId, down: boolean) => {
      hold()
      defaultButton(button, down)
    },
    [hold],
  )
  const onEncoder = useCallback(
    (encoder: EncoderColor, value: number) => {
      hold()
      // the device's own behaviour (device/dispatch.ts): the knob, the screen and the sound follow the hand
      defaultEncoder(encoder, value, true)
    },
    [hold],
  )

  return (
    <div className="page hm" ref={rootRef}>
      {/* ------------------------------------------------ hero: grey band behind the header, the photoreal device lying flat
          (te's store top shot on the band, transparent canvas), playable with a mouse */}
      <section
        className="hm-hero"
        ref={heroRef}
        style={{ ['--hm-overlap' as string]: overlap + 'px' } as CSSProperties}
      >
        <div className="hm-band">
          <div className="hm-device">
            <OP1Field3DLazy
              className="hm-op1"
              preset="product"
              background={null}
              showScreen
              interactive={interactive}
              onKey={interactive ? onKey : undefined}
              onButton={interactive ? onButton : undefined}
              onEncoder={interactive ? onEncoder : undefined}
            />
          </div>
          <p className="hm-s hm-hero-cap" aria-live="polite">
            <i className={'hm-led' + (status.on ? ' is-on' : '')} aria-hidden />
            {status.text}.{' '}
            {!status.on && (
              <Link to="/device" className="hm-blue">
                connect device.
              </Link>
            )}
          </p>
          <a className="hm-chev" href="#hm-intro" aria-label="read on">
            <svg viewBox="0 0 24 12" aria-hidden>
              <path d="M1 1 L12 11 L23 1" />
            </svg>
          </a>
        </div>
        <h1 className="hm-title hm-xl">the beauty of automation.</h1>
      </section>

      {/* ------------------------------------------------ model line, headline, lede, caps list, blue link */}
      <section className="hm-intro" id="hm-intro" aria-label="field lab">
        <p className="hm-model hm-xl">
          field lab <Tag>web</Tag>
        </p>
        <h2 className="hm-xl hm-head">
          ten styles, four tracks, <br className="mobile-only" />
          one click.
        </h2>
        <p className="hm-lede">
          <Lines
            lines={[
              'compose original songs in ten styles,',
              'from lo-fi tape to drum & bass. every song is a full',
              'four-track arrangement: drums, bass, chords and lead.',
              'send it to your OP–1 field over usb, or preview it right here',
              'with recreated OP–1 effects. then watch it play itself.',
              "that's just some of what's inside:",
            ]}
          />
        </p>
        <ul className="hm-caps" aria-label="features">
          {FEATURES.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <p className="hm-cta">
          <button type="button" className="hm-blue" onClick={generateAndPerform} aria-keyshortcuts="p">
            generate &amp; perform<span className="hm-stop">.</span>
          </button>
        </p>
        <p className="hm-s hm-hint desktop-only">
          or press <kbd className="hm-kbd">p</kbd> anywhere on this page.
        </p>
      </section>

      {/* ------------------------------------------------ full-bleed close-up with a side caption: te's dark table shot,
          cropped in on the left of the device (the studio camera's detail framing in a squarish host) */}
      <section className="hm-close hm-paper" aria-label="live screen">
        <div className="hm-close-art" aria-hidden>
          <OP1Field className="hm-close-op1 hm-line-op1" variant="line" showScreen />
        </div>
        <p className="hm-s hm-close-cap">
          <Lines
            lines={['live! the virtual OP–1 field', 'draws every note, knob turn and', 'tape trick on its own screen.']}
          />
        </p>
      </section>

      {/* ------------------------------------------------ styles: te guide-index colour rows */}
      {STYLES.length > 0 && (
        <section className="hm-sec" aria-label="styles">
          <h2 className="hm-xl hm-sec-head">{numberWord(STYLES.length)} styles.</h2>
          <p className="hm-lede">
            <Lines
              lines={[
                'from dusty lo-fi tape to drum & bass at full speed.',
                'each style knows its own grooves, chord moves,',
                'OP–1 field engines and effects. pick one,',
                'or press generate and let field lab choose.',
              ]}
            />
          </p>
          <p className="hm-cta hm-cta-near">
            <Link to="/compose" className="hm-blue">
              open compose
            </Link>
          </p>
          <ul className="hm-rows">
            {STYLES.map((s, i) => (
              <StyleRow key={s.id} style={s} index={i} />
            ))}
          </ul>
        </section>
      )}

      {/* ------------------------------------------------ black band: te's "certified for space." */}
      <section className="hm-stage hm-paper" aria-label="show mode">
        <div className="hm-stage-art" aria-hidden>
          <OP1Field className="hm-stage-op1 hm-line-op1" variant="line" showScreen />
        </div>
        <h2 className="hm-xl hm-stage-head">
          OP–1 <Tag>field</Tag> <br className="mobile-only" />
          ready for the stage.
        </h2>
        <p className="hm-lede hm-stage-lede">
          <Lines
            lines={[
              'press perform and the console turns into a stage. your OP–1 field',
              'plays the song by itself while the virtual one mirrors every key,',
              'knob and tape trick. ten macros, live effects and a running',
              'narration keep the show moving.',
            ]}
          />
        </p>
      </section>

      {/* ------------------------------------------------ label bar + shop grid: recent songs */}
      <section className="hm-shop" aria-label="recent songs">
        <div className="hm-bar">
          <span className="hm-s">recent songs:</span>
          {recent.length > 0 && (
            <Link to="/library" className="hm-s hm-blue">
              view library
            </Link>
          )}
        </div>
        <div className="hm-grid">
          {recent.length > 0 ? (
            <>
              {recent.map((song) => (
                <SongCell key={song.id} song={song} onPerform={perform} />
              ))}
              {Array.from({ length: (GRID_COLS - (recent.length % GRID_COLS)) % GRID_COLS }, (_, i) => (
                <div key={'pad' + i} className="hm-cell is-pad" aria-hidden />
              ))}
            </>
          ) : (
            <div className="hm-cell is-wide">
              <p className="hm-empty">
                no songs yet.
                <br />
                <Link to="/compose" className="hm-blue">
                  compose your first song
                </Link>
                <span className="desktop-only">
                  {' '}
                  or press <kbd className="hm-kbd">p</kbd>
                </span>
              </p>
            </div>
          )}
        </div>
      </section>

      {/* ------------------------------------------------ tech specs */}
      <TechSpecs songCount={songs.length} />
    </div>
  )
}

// ---------------------------------------------------------------- pieces

/** te's hand-broken copy: one line per entry, a space before each break so phones can let the breaks go */
function Lines({ lines }: { lines: readonly string[] }): ReactElement {
  return (
    <>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <>
              {' '}
              <br />
            </>
          )}
          {line}
        </Fragment>
      ))}
    </>
  )
}

/** te's outlined model tag, the little boxed "field" after OP–1 */
function Tag({ children }: { children: ReactNode }): ReactElement {
  return <span className="hm-tag">{children}</span>
}

/** one style as a te guide-index row: full-bleed, filled with the style's own colour */
function StyleRow({ style, index }: { style: StylePreset; index: number }): ReactElement {
  const [lo, hi] = style.bpmRange
  const [tagline, ja] = splitTagline(style.tagline)
  const bpm = lo === hi ? `${lo} bpm` : `${lo}–${hi} bpm`
  return (
    <li>
      <Link
        to={`/compose?style=${encodeURIComponent(style.id)}`}
        className="hm-row"
        style={{ ['--hm-c' as string]: style.color, ['--hm-t' as string]: rowInk(style.color) } as CSSProperties}
        aria-label={`compose ${style.name}, ${lo} to ${hi} bpm`}
      >
        <span className="hm-row-name">{style.name}</span>
        <span className="hm-row-tag">{tagline}</span>
        <span className="hm-row-ja" lang="ja">
          {ja}
        </span>
        <span className="hm-row-ver tnum">
          {String(index + 1).padStart(2, '0')} · {bpm}
        </span>
      </Link>
    </li>
  )
}

/** one recent song as a te shop square: object centred on #e5e5e5, name · price · pill on hover */
function SongCell({ song, onPerform }: { song: Song; onPerform: (id: string) => void }): ReactElement {
  const title = song.title || 'untitled'
  return (
    <div className="hm-cell">
      <Link to={`/library/${encodeURIComponent(song.id)}`} className="hm-cell-hit" aria-label={`${title}, open song`}>
        <span className="hm-cell-obj">
          <Cover spec={song.cover} title={title} className="hm-cover" />
        </span>
      </Link>
      <div className="hm-cell-row">
        <span className="hm-s hm-cell-name" title={`${title} · ${styleName(song.styleId)}`}>
          {title}
        </span>
        <span className="hm-s hm-cell-price tnum">{Math.round(song.bpm)} bpm</span>
        <button type="button" className="hm-pill" onClick={() => onPerform(song.id)} aria-label={`perform ${title}`}>
          perform
        </button>
      </div>
    </div>
  )
}

/** te's spec-column guide cover: a hairline book, square spine side, round fore-edge (our own drawing) */
function GuideCover(): ReactElement {
  return (
    <svg className="hm-cover-svg" viewBox="0 0 215 149" aria-hidden>
      <path className="hm-gc-line" d="M0.5 0.5 H209 A5.5 5.5 0 0 1 214.5 6 V143 A5.5 5.5 0 0 1 209 148.5 H0.5 Z" />
      <path className="hm-gc-line" d="M12.5 0.5 V148.5 M15.5 0.5 V148.5" />
      {/* textLength pins the wordmark's width so the tag never collides with it, whatever the font */}
      <text className="hm-gc-model" x="24" y="81" textLength="60" lengthAdjust="spacingAndGlyphs">
        field lab
      </text>
      <rect className="hm-gc-line" x="88.5" y="62.5" width="13" height="6" rx="1.2" />
      <text className="hm-gc-tag" x="95" y="67">
        web
      </text>
      <text className="hm-gc-small" x="118" y="68">
        web console for OP–1 field
      </text>
      <text className="hm-gc-small" x="118" y="74">
        user guide · {VERSION}
      </text>
    </svg>
  )
}

interface SpecBlock {
  title: string
  lines: string[]
  bullets?: boolean
}

function SpecColumn({ blocks }: { blocks: SpecBlock[] }): ReactElement {
  return (
    <div className="hm-spec">
      {blocks.map((b) => (
        <div className="hm-spec-block" key={b.title}>
          <h3 className="hm-spec-title">{b.title}</h3>
          <ul className={'hm-spec-lines' + (b.bullets ? ' is-bullets' : '')}>
            {b.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

function TechSpecs({ songCount }: { songCount: number }): ReactElement {
  const styleCount = STYLES.length || 10
  const highlights: SpecBlock[] = [
    {
      title: 'field lab highlights',
      bullets: true,
      lines: [
        `${styleCount} generative styles`,
        '4-track arrangements',
        'web midi over usb',
        'midi clock out, 24 ppqn',
        'encoder cc automation',
        'live show mode, 10 macros',
        '10 recreated effects',
        'web audio preview',
        'standard midi file export',
      ],
    },
    {
      title: 'requirements:',
      bullets: true,
      lines: ['chrome / edge 2024+', `OP–1 field fw ${MIN_FIRMWARE_SHORT}+`, 'usb-c cable'],
    },
  ]
  const numbers: SpecBlock[] = [
    {
      title: 'composition:',
      lines: [
        `styles: ${styleCount}`,
        'tracks: 4 (drums, bass, chords, lead)',
        'length: 16–64 bars',
        'tempo: 60–180 bpm',
        'scales: 10',
      ],
    },
    {
      title: 'midi:',
      lines: [
        'transport: usb midi',
        'clock: 24 ppqn out',
        'notes: one channel (1–16)',
        'cc: encoders 1–4',
        'export: smf type 1',
      ],
    },
    { title: 'library:', lines: [`songs: ${songCount}`, 'storage: this browser, local only'] },
  ]
  return (
    <section className="hm-specs" aria-label="specifications">
      <div className="hm-specs-row">
        <h2 className="hm-specs-title">
          field lab <Tag>web</Tag>
          <br />
          specifications
        </h2>
        <SpecColumn blocks={highlights} />
        <SpecColumn blocks={numbers} />
        <div className="hm-spec hm-spec-guide">
          <p className="hm-spec-p">
            for the whole story{' '}
            <Link to="/guide" className="hm-blue">
              read the guide
            </Link>
          </p>
          <Link to="/guide" className="hm-cover-link" aria-label="field lab user guide">
            <GuideCover />
          </Link>
          <p className="hm-spec-p hm-spec-notice">
            unofficial. not affiliated with or endorsed by teenage engineering. OP–1 is a trademark of teenage
            engineering.
          </p>
        </div>
      </div>
    </section>
  )
}
