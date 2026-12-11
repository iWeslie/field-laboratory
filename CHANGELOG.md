# Changelog

All notable changes to this project. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.1.0] — 2026-12-11

The virtual OP–1 field reaches full parity with the official manual: **329 of 329** gestures done
(see [docs/parity.md](docs/parity.md)).

First public release. Play it at https://iweslie.github.io/field-laboratory/.

### Added

- **B13 — offline render and export:** song takes rendered to audio on an `OfflineAudioContext`; snapshots stored
  as audio; tape tracks, stems and mix exported as wav in a zip from the mtp page.
- **B14 — midi in and sync:** external midi clock tempo followed, notes in played and fed to the sequencers,
  velocity through every sequencer, midi out filters and spp origin, controller (ctrl) mode.
- **B15 — preset browser:** user folders, copy / paste, rename / delete, snapshot delete, user samples in the
  sampler browser, sampler loop on / off and finer tune, value pop-ups on fine turns.
- **B16 — tape and power:** tape head lift (scrub), loop move, M1 / M2 lift / drop, mixer memo, a power switch,
  and everything (tapes, recordings, clipboards, mixer) saved across reloads.
- **B17 — amp and tuner:** the amp engine on the input, its tuner, keyboard detune, battery level on the leds,
  shift fine tuning on the fx pages.
- **B11 / B12:** input bus and fm radio, sampling, mixdown to wav, com / sys / ctrl / help screens, eight tapes
  with styles, velocity modes, midi received.
- **B7–B10:** the seven sequencers on a tape-locked clock, mixer / master / tempo pages, the six lfos, drum mode
  with kits, per-key editing and choke groups.
- **B1–B6:** one input layer for the svg device, the 3d device and the keyboard; a real device model and audio
  bridge; tape recording and editing with seven undo stages; presets, browsers and per-engine parameters.
- The app itself: style-based song generator, library with midi export, show mode performance with macros and
  automation, ten effects with animated screens, web midi connection and monitor, the guide.
- Live demo on GitHub Pages: https://iweslie.github.io/field-laboratory/. `.github/workflows/pages.yml` builds
  the app under `/field-laboratory/` (`BASE_PATH` in `vite.config.ts`, router `basename`).
- Issue templates (bug report, feature request).
- README: a two-line quick start on the first screen, "How it compares" and "Status and limits" sections.
- `launch/`: launch plan, post drafts and the social preview image.
- Project tooling: ESLint (flat config, typescript-eslint, React hooks), Prettier, `npm test` runner, CI workflow,
  MIT license, English and Chinese READMEs with screenshots and an animated data-flow diagram, contributing guide.

### Changed

- Tests moved from `dev/tests/` to `tests/`; research notes moved to `docs/research/`.
- The codebase is formatted with Prettier.

### Security

- react-router-dom 7.18.4 → 7.18.7 (two high-severity advisories). Other runtime and dev dependencies updated within their ranges.
