<div align="center">

# field laboratory

**A playable OP–1 field in your browser — plus an auto-composer, a live show mode and a Web MIDI bridge to the real thing.**

[English](README.md) · [简体中文](README.zh-CN.md)

[![license: MIT](https://img.shields.io/badge/license-MIT-1f1f1d.svg)](LICENSE)
[![ci](https://github.com/iWeslie/field-laboratory/actions/workflows/ci.yml/badge.svg)](https://github.com/iWeslie/field-laboratory/actions/workflows/ci.yml)
[![manual parity: 329 done, 0 missing](https://img.shields.io/badge/manual%20parity-329%20done%20%C2%B7%200%20missing-e55337.svg)](docs/parity.md)
![no backend](https://img.shields.io/badge/backend-none-4d6d8b.svg)

<img src="docs/media/screens/01-home-3d-device.png" alt="field laboratory: the 3D OP–1 field on the home page" width="100%">

<sub>An independent fan project — not affiliated with teenage engineering. React 19 · three.js · Web Audio · Web MIDI.</sub>

</div>

<sub>Status: early (v0.1), MIT. Any modern desktop browser plays it; connecting a real OP–1 field over Web MIDI needs Chrome or Edge on a computer. Local dev needs Node 22.</sub>

**[▶ Play it in your browser](https://iweslie.github.io/field-laboratory/)** — no install, no OP–1 needed. Or run it locally:

```bash
git clone https://github.com/iWeslie/field-laboratory.git && cd field-laboratory
npm install && npm run dev        # → http://localhost:5178 · no OP–1 needed
```

---

## Why it's interesting

- **A whole instrument, rebuilt from the manual.** Every gesture in the official OP–1 field guide (fw 1.7.0) was
  tracked row by row: **all 329** that a browser can do work (23 hardware-only rows are marked n/a) — synth engines, 7 sequencers, 6 LFOs, 14 drum kits, a 4-track
  tape with lift / drop / split and undo, mixer, master, sampling, FM radio, vocoder, amp, tuner, MIDI ctrl mode.
- **Two devices, one brain.** A pixel-crisp SVG device and a real-time three.js 3D device share one input layer and
  one dispatcher. Zoom, orbit, press keys, turn encoders — the screen is a live texture on the 3D body.
- **It composes.** Pick a style (lo-fi tape, boom bap, synthwave, deep house, techno, ambient drift, city pop,
  drum & bass, chiptune, glitch) and a seeded, deterministic generator writes a 4-track song that maps onto the
  OP–1 tape: T1 drums · T2 bass · T3 chords · T4 lead.
- **It performs.** Show mode turns a song into a choreographed cue script: the on-screen device switches modes,
  twists encoders and does tape tricks in sync with the music, with a narration ticker and ten one-key macros
  (tape stop, filter sweep, stutter, riser, drop…).
- **It drives the real one.** Plug an OP–1 field in over USB and the same actions go out as MIDI notes, CC, program
  changes and clock. It also follows external clock and plays incoming notes.
- **It renders.** Tape takes render offline on an `OfflineAudioContext` and export as per-track WAV stems plus a mix,
  zipped.
- **Small and honest.** 7 runtime dependencies, no backend, no tracking; everything stays in your browser.

## How it compares

Other people love this instrument too, and there are good projects to know about:

- **[op1emu](https://github.com/op1emu/op1emu)** runs the original OP–1's real firmware (native, or WebAssembly in
  the browser). It is the most faithful option, but you bring a NAND image dumped from your own OP–1, and it is the
  original OP–1, not the field.
- **Browser recreations** such as [te-op1-field](https://github.com/mitchivin/te-op1-field) are lovely playable
  studies of the field: keys, engines, tape.

field laboratory sits next to them with a different aim: a **tested, documented re-implementation** of the field's
behaviour (every row of the manual in [`docs/parity.md`](docs/parity.md), 14 test suites) that also **drives a
real OP–1 field over Web MIDI**, and **writes and performs songs for it**. No firmware, samples or artwork from
teenage engineering are used or needed.

## Screenshots

<table>
<tr><td width="50%"><img src="docs/media/screens/02-home-3d-zoom.png" alt="the 3D device, zoomed in — orbit, zoom and play it"><br><sub>the 3D device, zoomed in — orbit, zoom and play it</sub></td><td width="50%"><img src="docs/media/screens/03-home-3d-screen-closeup.png" alt="the synth engine page, live on the 3D screen"><br><sub>the synth engine page, live on the 3D screen</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/07-screen-tape.png" alt="tape mode playing: reels, timecode, four tracks"><br><sub>tape mode playing: reels, timecode, four tracks</sub></td><td width="50%"><img src="docs/media/screens/08-screen-mixer.png" alt="mixer: four live level meters"><br><sub>mixer: four live level meters</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/11-compose-generator.png" alt="compose: style, tempo, energy, complexity, swing, key, seed"><br><sub>compose: style, tempo, energy, complexity, swing, key, seed</sub></td><td width="50%"><img src="docs/media/screens/14-song-detail.png" alt="a song page: generated cover, spec, preview, .mid export"><br><sub>a song page: generated cover, spec, preview, .mid export</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/16-perform-show-running.png" alt="show mode running: the device performs, narration ticker"><br><sub>show mode running: the device performs, narration ticker</sub></td><td width="50%"><img src="docs/media/screens/18-perform-macros-automation.png" alt="ten macros (keys 1–0) and the automation lanes"><br><sub>ten macros (keys 1–0) and the automation lanes</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/20-fx-cwo.png" alt="effect bench: cwo, four encoders, a / b compare"><br><sub>effect bench: cwo, four encoders, a / b compare</sub></td><td width="50%"><img src="docs/media/screens/23-device-midi-monitor.png" alt="device page: the MIDI monitor, every message out and in"><br><sub>device page: the MIDI monitor, every message out and in</sub></td></tr>
</table>

<details>
<summary>14 more screenshots — every page</summary>

<table>
<tr><td width="50%"><img src="docs/media/screens/04-home-intro.png" alt="home: ten styles, four tracks, one click"><br><sub>home: ten styles, four tracks, one click</sub></td><td width="50%"><img src="docs/media/screens/05-screen-synth.png" alt="synth mode"><br><sub>synth mode</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/06-screen-drum.png" alt="drum mode"><br><sub>drum mode</sub></td><td width="50%"><img src="docs/media/screens/09-screen-tempo.png" alt="tempo page: bpm, sync, tape speed"><br><sub>tempo page: bpm, sync, tape speed</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/10-compose-styles.png" alt="compose: the ten styles"><br><sub>compose: the ten styles</sub></td><td width="50%"><img src="docs/media/screens/12-compose-your-song.png" alt="a freshly generated song"><br><sub>a freshly generated song</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/13-library-grid.png" alt="library: the song grid"><br><sub>library: the song grid</sub></td><td width="50%"><img src="docs/media/screens/15-perform-stage.png" alt="perform: the stage, standing by"><br><sub>perform: the stage, standing by</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/17-perform-show-mode.png" alt="fullscreen show mode (f)"><br><sub>fullscreen show mode (f)</sub></td><td width="50%"><img src="docs/media/screens/19-fx-index.png" alt="effects: all ten"><br><sub>effects: all ten</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/21-fx-terminal.png" alt="effect bench: terminal"><br><sub>effect bench: terminal</sub></td><td width="50%"><img src="docs/media/screens/22-device.png" alt="device page: the line-drawing device"><br><sub>device page: the line-drawing device</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/24-guide.png" alt="the in-app guide"><br><sub>the in-app guide</sub></td><td width="50%"><img src="docs/media/screens/25-not-found.png" alt="404"><br><sub>404</sub></td></tr>
</table>

</details>

<sub>All shots: [`docs/media/MANIFEST.md`](docs/media/MANIFEST.md). Re-take them with `npm run media`. The MIDI port in the shots is a stand-in, not real hardware.</sub>

## How it works

![field laboratory data flow](docs/media/dataflow.svg)

<sub>Animated SVG (CSS only, 14 s loop). Static copy: [`docs/media/dataflow.png`](docs/media/dataflow.png).
Mermaid versions and a key-press sequence diagram: [`docs/media/dataflow.md`](docs/media/dataflow.md).</sub>

One rule holds it together: **a gesture on the virtual device and a cue in a show are the same `DeviceAction`.**
The dispatcher draws it on the device (`applyDeviceAction`) and hands it to every transport sink
(`transport.cue`): the preview engine plays it, MIDI out sends it to a connected OP–1 field. Songs and shows go
through the transport's lookahead scheduler, which also puts notes, steps and cues on the event bus at the moment
they are heard; the device state follows the bus.

```
input (svg · 3d · qwerty · touch)
  → device/input.ts      gestures: press · hold · turn · chords
  → device/dispatch.ts   one DeviceAction
      ├→ device/state.ts         screens + 3d texture redraw
      └→ audio/transport.ts      lookahead scheduler
            ├→ audio/engine.ts   voices → track fx → mixer → master → speakers
            ├→ midi/midi.ts      USB MIDI → OP–1 field
            └→ core/bus.ts       note · step · cue events → device state
```

## Getting started

Requirements: **Node 22** (see [`.nvmrc`](.nvmrc); ≥ 20 works) and Chrome or Edge on a computer for
Web MIDI.

```bash
git clone https://github.com/iWeslie/field-laboratory.git
cd field-laboratory
npm install
npm run dev
```

Open **http://localhost:5178**. No OP–1 needed: without one the app runs in **preview mode** and plays through
its built-in Web Audio engine.

### Connect an OP–1 field

1. Connect the field with a USB-C **data** cable and switch it on. It is class compliant and shows up as “OP-1”.
2. On the field: `shift + com` → T1 **sys** → **midi**: clock **in**, notes **in**, other **in**, channel matching
   the console's (device page). For tempo sync, press **tempo** and turn ochre to **midi sync**.
3. In the app, click **connect device** and allow MIDI access. Songs, the virtual device and show mode now play the
   real instrument too. The in-app **guide** (chapter 7) walks through every setting.

The OP–1 field is monotimbral over MIDI: notes go out on one device channel, and the routing
setting on the device page picks which track reaches it. Details: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

### Browser support

| browser                 | works        | notes                                       |
| ----------------------- | ------------ | ------------------------------------------- |
| Chrome / Edge (desktop) | everything   | Web MIDI + AudioWorklet                     |
| Firefox                 | preview mode | Web MIDI only via a site-permission add-on  |
| Safari                  | preview mode | no Web MIDI: compose and preview still work |

## Using it

| page        | what you do there                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------ |
| **home**    | the instrument itself, one click to generate & perform                                           |
| **compose** | pick a style, tempo, key, length, seed → generate → preview → save to the library                |
| **library** | your songs as a grid; favourites; song pages with spec tables and `.mid` export                  |
| **perform** | show mode: the virtual device plays the song live, narration, macros `1`–`0`, `f` for fullscreen |
| **fx**      | ten recreated effects (cwo, delay, fazer, grid, mother, nitro, phone, punch, spring, terminal)   |
| **device**  | the full virtual OP–1 field (svg / 3d), MIDI monitor, routing, connection                        |
| **guide**   | setup, every mode explained, MIDI tables, all shortcuts                                          |

### Keyboard shortcuts

| key                   | does                                          | where                 |
| --------------------- | --------------------------------------------- | --------------------- |
| `space`               | play / stop                                   | anywhere a song loads |
| `esc`                 | stop everything / release the keyboard        | anywhere              |
| `g`                   | generate                                      | compose               |
| `p`                   | generate & perform · preview / stop           | home · song page      |
| `←` `→`               | previous / next song or effect                | song page · fx        |
| `1` … `0`             | macros                                        | while a song plays    |
| `f`                   | fullscreen show mode                          | perform               |
| `q w e r` / `a s d f` | turn the four encoders up / down (shift fine) | fx                    |
| `b`                   | bypass the effect                             | fx                    |

Click the device once and the computer keyboard plays it:

| key                        | on the device               |
| -------------------------- | --------------------------- |
| `a s d f g h j k l ; '`    | white keys                  |
| `w e r y u o p [`          | black keys                  |
| `z x c v`                  | synth · drum · tape · mixer |
| `b n m ,`                  | T1 – T4                     |
| `1` … `8`                  | sound keys                  |
| `9` `0` `-`                | lift · drop · split         |
| `.` `/`                    | metronome · sequencer       |
| `shift`                    | shift (click it to latch)   |
| right-click a key          | hold it, for two-key moves  |
| `alt` + drag on an encoder | fine turn                   |

## Project structure

```
src/
  pages/      routes: home, compose, library, song, perform, fx, device, guide
  music/      the composer: style + options + seed → 4-track song (pure, deterministic)
  perform/    show mode: song → cue script, macros, guided tape session
  device/     the virtual OP–1 field: input, dispatcher, model, state, screens
    tape/ seq/ mixer/ presets/ lfo/ drum/ amp/ io/
  device3d/   the three.js device: model, look, interaction, live screen texture
  audio/      transport, scheduler, preview engine, master, offline render
  fx/         the ten effects: AudioWorklets, params, screens
  midi/       Web MIDI: ports, timed queue, OP–1 routing + CC map, input, .mid export
  core/       shared contracts: data model, transport sink, typed event bus
  state/      app store (zustand, persisted to localStorage)
  ui/         te-style kit and design tokens
tests/        node tests (tsx + node:assert), one process per file
scripts/      test runner, media capture
docs/         architecture, parity matrix, research, media
```

## Scripts

| command           | does                                                    |
| ----------------- | ------------------------------------------------------- |
| `npm run dev`     | dev server on http://localhost:5178                     |
| `npm run build`   | typecheck + production build to `dist/`                 |
| `npm run preview` | serve the production build                              |
| `npm test`        | all tests (`npm test -- tape` runs only matching files) |
| `npm run lint`    | ESLint (`lint:fix` to fix)                              |
| `npm run format`  | Prettier (`format:check` in CI)                         |
| `npm run check`   | typecheck + lint + format check + tests                 |

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs `check` and `build` on every push.

## Parity with the real device

[`docs/parity.md`](docs/parity.md) lists every gesture from the official manual next to what the virtual device
does: **329 done · 0 partial · 0 missing**, plus 23 rows that a browser cannot do (Bluetooth clock, USB disk mode…)
marked n/a with the reason. A few behaviours the manual leaves open are implemented from the best available
evidence and tagged _(inferred)_ — they are the first thing to check against a real unit.

## Status and limits

- **Early (v0.1).** Everything in the parity matrix works in the virtual device, but it has had few users so far.
- **Checked against the fw 1.7.0 manual.** Rows tagged _(inferred)_ are educated guesses that still need a real
  unit; newer firmware behaviour is not tracked yet.
- **It is a re-implementation, not an emulator.** The engines are written from the manual and by ear; they will not
  sound identical to the hardware.
- **Web MIDI needs Chrome or Edge on a computer.** Other browsers and phones get preview mode; the app is built and
  tested mainly on desktop Chrome.

## Roadmap

- Verify the _(inferred)_ rows on hardware.
- Persist tapes beyond the browser (file import / export of a whole session).
- Upgrade to TypeScript 7 and the next three.js once the 3D view is re-checked.

## Contributing

Issues and pull requests are welcome — read [`CONTRIBUTING.md`](CONTRIBUTING.md) first. In short: `npm run check`
must pass, tests live in `tests/`, commits follow Conventional Commits, and screens are drawn from our own vectors
against the manual, never traced from TE artwork. See [`CHANGELOG.md`](CHANGELOG.md) for history.

## License

[MIT](LICENSE) © 2026 Weslie Chen

**Not affiliated with teenage engineering.** OP–1 and OP–1 field are trademarks of teenage engineering AB. This is an
independent fan project; it contains no teenage engineering firmware, samples or artwork.
