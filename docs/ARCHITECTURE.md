# field laboratory — architecture & conventions

an unofficial companion console for the teenage engineering **OP–1 field**. runs locally in chrome/edge
(web midi + web audio). it:

1. **composes** original songs automatically in a chosen style (lo-fi tape, boom bap, synthwave, house,
   techno, ambient drift, city pop, drum & bass, chiptune, glitch) — 4 tracks that mirror the op–1 tape:
   T1 drums · T2 bass · T3 chords/pad · T4 lead/arp.
2. **previews** them in the browser with a web-audio synth loosely modelled on op–1 engines.
3. **drives the real OP–1 field over usb midi**: notes on one device channel (monotimbral), midi clock + start/stop,
   encoder cc automation.
4. **performs**: a "show mode" where a live line-art op–1 field on screen mimics what a human would do
   (mode switches, track selects, encoder twists, key presses, tape tricks) in sync with the music, with a
   narration ticker, while the real device plays. one-click **macros** (tape stop, filter sweep, stutter,
   riser, drop…) do something cool on demand.
5. **manages** a library of songs (store-like grid, detail pages with spec tables, .mid export).

## stack

- vite 8 + react 19 + typescript (strict) + react-router-dom 7 + zustand 5. **no other runtime deps.**
- fonts: `Inter Tight Variable` (stand-in for te's licensed univers cuts) and `JetBrains Mono` (only for
  raw midi/hex readouts).
- plain `.css` files imported by the component that owns them. **no css modules, no tailwind.**
  prefix every class with a short unique component prefix (e.g. `cmp-`, `lib-`, `op1-`) to avoid collisions.
- check your work: `npx tsc -p tsconfig.json --noEmit` from the project root. quick node scripts:
  `npx tsx <file.ts>` (put scratch files in the session scratchpad, not in `src/`).

## shared contracts (read these first, do not change existing signatures)

| file                                        | what                                                                                                                                                                          |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/types.ts`                         | data model: Song, Track, NoteEvent, Section, Chord, AutomationLane, StylePreset, DeviceAction, PerformanceScript, DeviceVisualState, DeviceSettings, MidiPortInfo…            |
| `src/core/sink.ts`                          | `TransportSink` — how the transport feeds the preview synth, midi out and visuals                                                                                             |
| `src/core/bus.ts`                           | typed event bus for high-frequency events (notes, cues, steps, midi traffic)                                                                                                  |
| `src/state/store.ts`                        | `useApp` zustand store: song library (persisted), settings (persisted), midi + transport ui state                                                                             |
| `src/boot.ts`                               | one-time wiring: sinks, device bridge, midi auto-reconnect, global shortcuts                                                                                                  |
| `src/ui/components/kit.tsx`                 | te-style primitives: Button, Statement, TitleRow, SectionHead, Chip, Tile, FilterBar, SpecTable, Field, Select, Slider, Toggle, Segmented, Status, Empty, Numbered, Kbd       |
| `src/ui/tokens.css`                         | design tokens + utilities (`fs-10…fs-60`, `thin/light`, `muted`, `grid-12`, `row`, `stack-*`…)                                                                                |
| `src/fx/types.ts` · `registry.ts` · `ui.ts` | the ten recreated effects: `FxDef` (params, presets, showcase gestures, worklets, `create`, `draw`), `FX_DEFS` / `getFxDef`, and the screen kit (`FX_PAL`, readouts, ladders) |
| `src/audio/fxapi.ts`                        | live effect slots (T1–T4 patch fx + master): `setFx`, `setFxParams`, `getFx`, `fxProbe(target, id)`, `fxInputLevel`, `onFxChange`                                             |

every module has a stub file with the exact public api (`// STUB — to be implemented`). implement the
bodies, keep every exported name + signature. you may **add** exports and private files inside the folder
you own. never edit files you don't own; if you need something that isn't in a contract, implement it
locally in your own folder and mention it in your final report.

## conventions

- **time**: 1 step = one 16th note. `NoteEvent.step/length` are floats in steps from song start.
  swing is applied at playback (odd 16ths delayed by `swing * stepDuration * 0.5`… see transport).
  real time for scheduling = `performance.now()` milliseconds ("perfMs").
- **tracks**: always 4, `tracks[i].index === i`. T1 (index 0) is always drums (`kind: 'drums'`, notes carry
  `drum` voice + `pitch` = that voice's op–1 drum note from `midi/op1map.ts DRUM_NOTES`).
- **midi channels**: notes/program/cc on `settings.deviceChannel` (1); mixer cc 7/9/10 on `settings.trackChannels` (1..4).
  routing `'all'` (multitimbral gear, not the field) sends each track's notes on its `trackChannels` channel.
- **encoders**: ids `blue | green | white | orange` = the field's **blue · ochre · gray · orange**. always display
  them with `ENCODER_LABEL` from types.ts. css tokens `--op-blue --op-green(ochre) --op-white(gray) --op-orange`;
  physical knob caps `--cap-blue --cap-ochre --cap-gray --cap-orange`; key caps `--key-cap`; live dot `--signal`.
- **audio**: the AudioContext is only created/resumed inside a user gesture via `audio.ensure()`.
- **bus**: the transport emits time-aligned `note`, `transport:step`, `transport:state`, `device:action`
  events; the device store and visual components listen to these. midi emits `midi:in`/`midi:out` and
  `device:input` for physical interaction on the real device.
- **performance**: `PerformanceScript.cues` are `DeviceAction`s at steps. the transport fires them through
  sinks (`cue`) and the bus. the midi sink turns relevant actions into midi (encoder → cc, transport →
  start/stop); the visual bridge turns everything into device animation.

## the OP–1 field is monotimbral over midi (critical — see docs/research/midi.md)

- it plays **one instrument at a time**: notes always play the currently active synth or drum sound; the four
  tape tracks are audio. there are **no per-track note channels**. the device listens on ONE channel
  (`settings.deviceChannel`, default 1) for notes, program change and cc.
- program change 0–7 = synth slots 1–8, 8–15 = drum slots 1–8 (fw 1.7+). `settings.slots[track]` holds the
  program for each of our tracks (default T1 drum slot 1 = 8, T2 = 0, T3 = 1, T4 = 2).
- cc (fw 1.7+, on deviceChannel unless noted): 46–49 engine params 1–4 (blue/ochre/gray/orange),
  50–53 envelope a/d/s/r, 54–57 patch fx 1–4, 58–61 lfo 1–4, 62/63 randomize/reset patch, 64 sustain,
  70–73 master fx 1–4, 74–77 master compressor, 78 tape rec level, 79 octave, 80 tempo, 81 metronome level,
  82/83 prev/next bar, 84/85 jump start/end, 86/87/88 loop in/out/toggle, 90/91/92 master eq low/mid/high,
  93 mode (<64 synth, ≥64 drum), 102 sound slot select (ch 1–8 = slot), 104/105 tape stop/play, 123 all notes off.
  **mixer: cc 7 volume / 9 mute (≥64) / 10 pan on channels 1–4 = tape tracks 1–4** (`settings.trackChannels`).
- clock/start/stop/continue/spp are followed when the field's tempo sync is **midi sync**. an **armed** tape
  recording starts on midi start. there is NO cc for record-arm or track select — the user does that by hand.
- drum notes: 24 slots on notes **53–76** (F3–E5). keyboard F–E, octave 0 = 53–76.
- throttle cc streams (~≤100 msg/s per param). turn the field's sequencer off when sending notes.

so the app has two ways to reach the device (`useApp().routing`, see `MidiRouting` in types.ts):

1. **live** (`routing.mode = 'focus'`): the device plays the focused track with its own sound; the browser
   preview plays everything else. the performance director moves focus between tracks at section changes
   (`{type:'focus'}` cue → program change), twists that instrument's encoders (cc 46–49 / 54–57…), rides the
   mixer and master fx.
2. **tape session** (`perform/session.ts`): a guided, very op–1 workflow — for T1..T4: user arms the track on
   the device → app selects the sound (program change), jumps tape to start, sends midi start + only that
   track's notes (`routing.mode='record'`) → stop. after four passes the song lives on the field's tape. then
   **playback** (`routing.mode='tape'`): app starts the tape and performs a live mix on the real device —
   volume rides (cc 7), mutes/drops (cc 9), pans, master fx/eq sweeps, loops, tape stop — while the screen
   shows the choreography.

## design rules (te.com homage — see docs/research/design.md for the source values)

- **lowercase copy everywhere**, terse and dry ("generate.", "send to device", "12 songs"). model codes keep
  uppercase + en dash: "OP–1 field", "T1". small bilingual accents are welcome (te uses en/jp:
  e.g. "ガイド"; we can use short 中文/日本語 labels as secondary text).
- type: weights **200 (thin) and 300 (light) only** — never bold. no letter-spacing. sizes from the fluid
  scale (`fs-10` 9px, `fs-15` 13px, `fs-20` 18px, `fs-25`, `fs-30` 27px, `fs-40` 36px @980). use
  `tnum` for numbers. `mono` only for raw midi/hex.
- **square corners, 1px hairlines, no shadows, no gradients** on chrome. product-on-grey image wells
  (`--tile` #f5f5f5). generous whitespace. 12-col grid with `--gutter` side padding.
- color is sparing: ink + greys; `--te-blue` for links / active toggles; `--te-green` success;
  `--te-orange` hover-fills on index rows / "live" accents; the four op–1 encoder colors
  (`--op-blue --op-green --op-white --op-orange`) for anything tied to encoders/tracks.
- hover = `opacity: .7`, or underline for discreet links, or orange row fill for index lists. motion short
  (.15–.25s) except deliberate show-mode animation.
- each route sets its own page theme via `usePageTheme` (te does this per page):
  - home `/` → bg `#f0f0ef`, hero band `#d0d1d2`
  - compose → bg `#f5f5f5`
  - library + song detail → bg `#ffffff`
  - perform → bg `#000000`, ink `#f1f2f2` (stage)
  - device, guide → bg `#f0efea` (guide paper)
- device art is **line drawing** (1px strokes on paper) like te's user guide, or solid/dark variants.
- never use te's logo, wordmark or product photos. our wordmark is "field / laboratory" and our mark is
  `Mark` in `src/ui/icons/NavIcons.tsx`.

## routes

| path                       | page                         | owner file                             |
| -------------------------- | ---------------------------- | -------------------------------------- |
| `/`                        | home / overview              | `src/pages/Home.tsx`                   |
| `/compose`                 | generator                    | `src/pages/Compose.tsx`                |
| `/library`                 | song grid                    | `src/pages/Library.tsx`                |
| `/library/:id`             | song detail                  | `src/pages/SongDetail.tsx`             |
| `/perform`, `/perform/:id` | show mode                    | `src/pages/Perform.tsx`                |
| `/device`                  | connection, mapping, monitor | `src/pages/Device.tsx`                 |
| `/fx`, `/fx/:id`           | effects index + live bench   | `src/pages/Fx.tsx` (+ `src/pages/fx/`) |
| `/guide`                   | user guide                   | `src/pages/Guide.tsx`                  |

## research

- `docs/research/design.md` — te.com design language, exact tokens
- `docs/research/midi.md` — OP–1 field midi implementation
- `docs/research/hardware.md` — OP–1 field physical layout, engines, workflows
- `docs/device-geometry.md` — control grid measured from te's own guide drawing
- `docs/research/fx-a.md` · `research/fx-b.md` — the ten effects (dsp + screens), master section
- `docs/research/screens.md` — every other OP–1 screen

## effects (src/fx)

- one folder per effect in `src/fx/effects/<id>/`: `index.ts` (the `FxDef`), `<id>.worklet.js` (plain-js
  AudioWorklet, self-contained, dsp core exported as a class for node tests, processor `fl-<id>-<name>`),
  `screen.ts` (+ art files) drawing the 320×160 screen as our own vector drawing of the guide's scene.
- `src/fx/runtime.ts` loads every worklet once per AudioContext (one cache-busted retry), builds instances
  behind the safety stage (`src/audio/safety*`), and falls back to a dry passthrough when anything is missing.
- the preview engine keeps one slot per track + one on the master bus (`src/audio/fxslot.ts`, `fxbank.ts`);
  songs carry `track.fx` / `track.fxParams` and `song.masterFx`; the show twists them (cc 54–57 / 70–73).
- screens get `probe` only from an instance of the same effect: pass the drawn id to `fxProbe(target, id)`.
