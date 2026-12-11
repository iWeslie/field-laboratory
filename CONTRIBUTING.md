# Contributing

Thanks for your interest in field laboratory. Issues and pull requests are welcome.

## Setup

```bash
nvm use            # node 22 (see .nvmrc); node 20+ works
npm install
npm run dev        # http://localhost:5178
```

## Before you open a pull request

```bash
npm run check      # typecheck + lint + format check + tests
npm run build
```

- **Formatting** is Prettier (`npm run format`), **linting** is ESLint (`npm run lint`). Lint warnings are allowed;
  errors are not.
- **Tests** live in `tests/*.test.ts`, one plain script per area (no test framework): each imports the module it
  tests, asserts with `node:assert/strict` and prints a line when it passes. `npm test` runs them all,
  `npm test -- tape` only the files whose name contains `tape`. Anything that needs Web Audio, WebGL or Web MIDI
  is checked in the browser instead; say how you checked it in the pull request.
- **Never let automated browsers make sound.** Any headless Chrome you script must run with `--mute-audio`.
- **Commits** follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`,
  `style:`, `chore:` …).

## Conventions

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first. The short version:

- React 19 + TypeScript (strict) + zustand; plain `.css` files owned by one component, every class prefixed with
  that component's short prefix (`cmp-`, `lib-`, `op1-` …). No CSS modules, no Tailwind, no new runtime
  dependencies without a good reason.
- UI copy is lowercase, in the spirit of the OP–1's own manual.
- The virtual device follows the official OP–1 field manual gesture by gesture. A behaviour change on the device
  updates its row in [docs/parity.md](docs/parity.md). Where the manual is silent, implement the most plausible
  reading and mark the row _(inferred)_.
- Screens and drawings are our own vector code. Never embed or trace teenage engineering artwork, firmware assets
  or fonts.

## Project layout

```
src/
  pages/      routes: home, compose, library, song, perform, fx, device, guide
  music/      the song generator: styles, harmony, rhythm, naming
  perform/    show mode: choreography of the virtual device, macros, live session
  device/     the virtual OP–1 field: input layer, dispatcher, model, screens, tape, sequencers, mixer, lfo, io
  device3d/   the three.js device: model, materials, lights, interaction
  audio/      the web-audio preview engine: voices, synths, drums, mixer, master, offline render, wav / zip
  fx/         the ten effects as audio worklets with their animated screens
  midi/       web midi: out to the real device, in, clock, the OP–1 midi map
  state/      app stores (songs, settings)
  ui/         shared components, hooks, design tokens
  core/       shared types and the event bus
tests/        node tests (npm test)
dev/          standalone browser playgrounds used while building (open /dev/<name>.html on the dev server)
scripts/      the test runner and the README media recorder
docs/         architecture, the parity matrix, research notes, README media
```

## Security

Please report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md), not in a public issue.
