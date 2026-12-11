# OP–1 field parity matrix: real device vs our virtual device

This document compares, gesture by gesture, what a user can do on a real OP–1 field (firmware 1.7.x) with what
our browser device actually does when the same gesture is made on it.

**Scope.** "Our device" means the interactive virtual device: `src/device/OP1Field.tsx` (svg) and `src/device3d/`
(3d, `controls.ts`), both of which route into `src/device/state.ts` (`applyDeviceAction` / `reduceDevice`).
Screens live in `src/device/screens/`, and preview audio in `src/audio/`. A behaviour counts as **done** only
when making that gesture on our device produces the device's behaviour, both on screen and audibly where the
real device would make a sound. A screen that only shows the result of a show-mode cue counts as **partial**.

**Sources.**
- **[M p.N]**: the official OP–1 field user guide, firmware 1.7.0 rev 10. This is the local `guide.pdf` and is
  byte-identical to the copy at assets.teenage.engineering/_img/69f248938d433104c4dd1846_original.pdf. Every
  page was read; the gestures on pp. 39–41 and 50 were checked against the page renders.
- **[FW x.y]**: TE's OS changelog, https://teenage.engineering/downloads/op-1/field, versions 1.1.2 to 1.7.3.
- **[NOW]**: https://teenage.engineering/now (1.7.0 highlights, e.g. seven undo stages).
- **[OG]**: the original OP–1 guide at https://teenage.engineering/guides/op-1/original/ (shift-key and tape-mode
  pages). It is used only where the field guide is silent and the behaviour carried over. These rows are marked
  *(og, verify)*.
- **[MIDI]**: the midi table on https://teenage.engineering/guides/op-1 and `docs/research/midi.md`.
- Press: synthanatomy.com (1.7), musicradar.com (velocity, vocoder), and the community tips list
  github.com/ratbag98/op1tips (original OP–1).

All behaviour descriptions are written in our own words.

**Status legend.**
- `done`: the gesture works as on the device.
- `partial`: part of it works. Usually the screen or visuals respond but the sound or the state does not, or a
  related variant is implemented.
- `missing`: nothing happens, or something different happens.
- `n/a`: physical or hardware-only and out of scope for a browser. These rows are kept for completeness and are
  not counted.

---

## How our device works today (the root cause of most gaps)

Every finding below comes from tracing the handlers.

1. **Local input is mostly visual.** Pressing a button on our device calls `defaultButton`
   (`src/device3d/controls.ts:67-91`, with a hand-kept copy in `src/device/OP1Field.tsx:135-157`). That turns
   into a `DeviceAction` and is applied with `applyDeviceAction` (`src/device/state.ts:506`), which only updates
   the *visual* stores (`useDevice` and `useDeviceAnim`).
   - The action is never emitted on the bus, so the preview audio engine never hears it. The engine only
     receives cues from the transport, through its sinks (`src/audio/engine.ts:163`).
   - So pressing **play** on our device does not start the transport.
   - Turning an encoder only moves the knob and the screen's page value (`anim.startSweep`).
   - Only the musical keys make sound (`audition()`, `controls.ts:36`).
2. **There is no modifier or chord layer.** `shift` is just another button that sets
   `buttons.shift = true`. No handler reads it, except:
   - the renderer's `shiftGestures` (`src/device/screens/moments.ts:80`): shift+← shows an UNDO pill, and
     shift+● toggles a red "armed" deck;
   - the dsynth/dbox and sampler screens, which draw their shifted layer while shift is held.

   With a mouse you also can't hold shift while clicking another control. The computer's Shift key is used only
   for fine knob drags (`OP1Field.tsx:630`, `interact.ts:279`). It is not mapped to the device's shift.
3. **There is no encoder press (tap).**
   - A double-click resets the knob to 0.5 (`OP1Field.tsx:638`, `interact.ts:300`). That is our own convenience,
     not a device behaviour.
   - A click without dragging does nothing.
4. **There is no real data model behind the screens.** Several things the device stores have no model in our
   code: tapes, takes, presets/snapshots, sequencer patterns, loop points, the lift/drop clipboard, undo stack,
   tape speed and metronome. Screens draw from the generated `Song` (`deviceSong()`), from show cues and from
   per-page knob memory (`src/device/screens/pages.ts`).
5. **Mode keys don't change the instrument.** The keyboard always plays `useDevice.focus` (`controls.ts:57`).
   Pressing **synth** or **drum** only changes `mode` and `view` (`state.ts:231`), so on a fresh device (focus 0,
   drums) pressing synth still plays drums. `focus` changes only through `{type:'focus'}` cues.
6. Sound keys **1–8** only do something in tape mode, and only for 3, 4 and 5 (`TRICK_OF`, `controls.ts:15`).
   Arrows, help, input, output/com and the blank key do nothing except light up (`controls.ts:77-90`).

### Since B1 + B2 (input layer, device model, audio bridge)

Findings 1, 2, 3 and 5 are fixed, and 6 in part:

- **One input layer** (`src/device/input.ts`) for the svg device, the 3d device and the computer keyboard: shift
  held / click-latched / the computer's Shift, a right-click latch for chords, hold (200 ms, 2 s), double tap,
  encoder tap and shift+tap, endless-encoder turn deltas. Both devices use one controller
  (`src/device/controller.ts`); the hand-kept copy of `defaultButton` is gone.
- **One dispatcher** (`src/device/dispatch.ts`): gesture → `DeviceModel` (`src/device/model.ts`) → screen
  (`applyDeviceAction`) → the same `DeviceAction` the show sends, handed to every transport sink with
  `transport.cue(action)`. So the preview engine plays it and the midi out sends it to a connected field
  (program change on focus, cc 46–61 / 7 / 9 / 10 / 70–73 / 84–85 / 90–92, notes in live routing).
- **Mode keys pick the instrument** (synth → the synth slot's track, drum → the drum slot's track, via
  `settings.slots`); ▶ / ■ / ■+← / ■+→ / ← / → drive the transport.
- Mis-mappings fixed: shift+← is a bar jump, tape+← / tape+→ are undo / redo, lift / drop / split act only in tape
  mode, tricks work in mixer mode too.

**API for later batches**
- Gestures: `onGesture(handler)` (`input.ts`) — `press` / `release` (ms, tap) / `hold` (200 ms, 2 s) / `key` /
  `turn` (value, delta, shift) / `encoderTap` (shift), each with `held` (the chord). The device's rules are in
  `dispatch.ts` (`press`, `shifted`, `turn`, `encoderTap`, `handle`); `B<n>` comments mark where each batch hooks in.
- Acting: `act(action)` = screen + sinks; `toSinks(action)` = sinks only (audio context gated, in order);
  `devicePlay(record?)`, `deviceStop()`; `defaultKey` / `defaultButton` / `defaultEncoder` for pages that pass
  their own handlers.
- Model (`model.ts`, zustand `useDeviceModel`): `selectSlot`, `instrumentTrack`, `trackForSlot`, `slotForTrack`,
  `noteFocus`, `setSoundParam`, `currentPreset`, `setPresetEngine`, `shiftOctave`, `setVelocityMode`, `setLevel`,
  `setPan`, `setMuted`, `setTapeTrack`, `setArmed`, `setLoopPoint`, `toggleLoop`, `setTapeSpeed`, `noteTapeUndo`,
  `noteTapeRedo`, `setBpm`, `seedFromSong`.
- Types: `{type:'encoder', track?, shift?}` (a twist may name its preview track), `{type:'encoderPress'}`.
- Tests: `npm run test:device` (`tests/input.test.ts`, `tests/model.test.ts`).

### Since B3 + B4 (the tape)

The tape is a real model now (`src/device/tape/`), and every tape gesture acts on it, on screen and audibly:

- **Takes** (`takes.ts`, pure): four lanes of takes; a take is a span plus layers that read material from an offset —
  *song* layers (a generated song arrives as one take per run of bars with notes) or *audio* layers (a recording,
  `buffers.ts`). Cut, place, split, join, slide and merge are arithmetic on these, tested in node.
- **Store** (`store.ts`, zustand `useTape`): the lanes, clipboard (with the mixer levels at lift), the 7-stage
  undo / redo, record level / pan, count-in, solo, memo slots, the last edit (for the lane flash). The loop points,
  speed, direction, grid and armed flag stay in `model.ts` `tape`.
- **Player** (`player.ts`): an edited tape makes the transport play the song derived from the lanes (same id, hot
  swap; `song.ts` `deriveSong`); a transport sink plays the audio layers with 6 ms fades at every edge and loop
  wrap; the head runs without the transport while ← / → are held (wind) and in reverse play. Speed = tempo ×
  speed + the preview's tape pitch; the loop is step exact (`transport.setLoopSteps`, new).
- **Recording** (`recorder.ts`): an AudioWorklet captures the live sound's preview track after its effect
  (`TrackChannel.post`, new) at the record level / pan; every block is placed where the transport was when it
  sounded (`transport.positionAt`, new), so takes line up exactly. Recorded audio plays back into the track's
  fader (`TrackChannel.tapeIn`, new).
- **Gestures** (`gestures.ts`): called from the `B3/B4` plug-in points in `dispatch.ts` (`press`, `shifted`,
  `turn`, `hold`, `release`, `key`, `undoRedo`, `jumpTarget`).
- **Screen**: `scr/tape-lanes.ts` / `scr/tape.ts` draw the model: takes, loop points, grid markers, the take
  being recorded, edit flashes, solo / mute; the reels and glyph follow wind / reverse / break; the count-in pill
  counts up (`moments.countIn`).
- Song takes are notes, not audio: a lifted song take dropped on another track plays with that track's preview
  sound. Recording overwrites (no layering on loop passes).
- Tests: `tests/tape.test.ts`.

**Gestures with a mouse** (right-click latches a key for chords): ● + ▶ = right-click ●, click ▶; tape + ← =
right-click tape, click ←; hold ← = press and hold; shift = click shift (latches), or the computer's Shift. On the
qwerty map: Enter = ●, space = ▶ / ■, Backspace = ■, c = tape, 1–8 tricks, 9 / 0 / − = lift / drop / split.

### Since B5 + B6 (presets, browsers, engine parameters)

A slot's preset is the device's live sound now, and every knob of it is heard:

- **Preset layer** (`src/device/presets/`): `live.ts` puts the mode's current preset on the track that plays it
  (engine + effect through the show's own `engine` / `fx` cues, bypass from `fxOn`, the engine knobs / envelope /
  play mode as the track's sound, the screen's pages from the preset); `browser.ts` the four browsers; `store.ts`
  snapshots (persisted) + each slot's saved version (revert) + the SAVING / octave / zoom moments; `pure.ts` the
  node-testable parts (factory → preset, randomize, lists, steps); `index.ts` the hooks the dispatcher calls at its
  `B5` / `B6` points (`press`, `shifted`, `turn`, `encoderTap`, `gesture`, `afterSelect`, `beforeKey`, `octave`).
- **Factory presets** (`src/music/presets.ts`): 4–6 per synth engine and a few drum kits, our own names and
  numbers. Unmapped synth slots start with one; slots mapped to the song's tracks are seeded from the song.
- **Engines** (`src/audio/engines.ts`): the 13 synth engines (cluster, digital, dimension, dna, dr wave, dsynth,
  fm, phase, pulse, sampler, string, vocoder, voltage), each with its four named knobs (manual pp.13–20) and live
  hooks so held notes follow a turn; the sampler plays a sample of our own (`samplerBuffer`) with live start /
  loop / end and the shifted direction / fine tune / loop fade / gain; dsynth has its osc 2 + filter layer.
  `audio/sound.ts`: the sound spec, adsr scales, play modes, the per-track bend source; `engine.ts` `setSound` /
  `soundOf` / `bend` and mono / legato / unison key handling; voices gained a pitch offset (portamento, legato)
  and buffer start offsets (`voice.ts`). A track without a device sound plays the song's setup exactly as before
  (the show is unchanged); a song's tracks seed their slots with `legacyParams` (engine knobs that sound like
  the song's voice).
- **Screens**: the browsers (`scr/browser.ts` lists + the LFO icon), the play mode page (`scr/presets.ts`,
  measured off p.22), SAVING (p.10), the octave pill and LFO OFF (our drawings in the pill grammar), the sampler's
  shifted header and zoom (`scr/engines/sampler.ts`). The show's browser *walk* stays for show swaps only.
- Checked offline (each engine, each knob low vs high, spectrum + level, against a same-settings render): every
  knob moves the sound well above the run-to-run control; engine levels trimmed to sit together.
- Tests: `tests/presets.test.ts`.

**Gestures** (mouse: click shift to latch it for the next control; the computer's Shift works too): shift + 1–8
preset browser (blue engine, ochre preset, 1–8 / T1 / blue tap closes); shift + T1 / T3 / T4 engine / effect /
lfo browser (T1 / T3 / T4 or a blue tap confirms); hold 1–8 two seconds = snapshot; T3 on the fx page / T4 on
the lfo page = on / off; shift + drop = randomize; shift + synth / drum = revert; shift on the envelope page =
play mode page (turn with shift held); sampler: tap a knob to zoom, shift + turn for the second layer; ← / → =
octave; shift + ← / → held = pitch bend. Qwerty: 1–8 sound keys, 0 = drop, b / m / , = T1 / T3 / T4.

**Not yet (B5/B6 scope):** user folders, preset copy / paste / rename / delete in the browser; drum kits are names
only (B10 brings per-key sounds); the lfo is shown and stored but not audible (B9, since done); the vocoder has no modulator
input (B11); the amp engine is not in the browser list or the preview; cc 62 / 63 are sent, never received.

### Since B8 + B9 (mixer, master and tempo; the lfos)

The mixer's four pages, the sound path and the tempo page act on the model and are heard; every lfo moves the live
sound:

- **Mixer** (`src/device/mixer/`): `index.ts` the hooks the dispatcher calls at its `B8` points (`press`, `release`,
  `hold`, `turn`, `encoderTap`) and the screens' sources; `audio.ts` the master's shape from the model and the
  metronome / po sync sink; `browser.ts` the master effect browser; `pure.ts` the node-testable parts (tap tempo,
  knob scales, click plan, nudge, sound path warnings). The model gained `mixer.eq.bands`, `mixer.out.left / right`
  and the sync mode `'sixteenth'`.
- **Master** (`src/audio/master.ts`): `setEqShape` (eq amount scales the bands around flat, a band or the whole eq
  off = flat), `setOut` (left / right levels after the glue compressor, drive into it with makeup, its release),
  `setPoSync` (left = sync pulses, right = the mix in mono), `click` (metronome input after the analyser: heard, not
  recorded) and `poPulse`. At the model's resting values the master is exactly what it was, so the show is unchanged.
- **Tempo**: the model's bpm is the tape's tempo (`tape/player.ts` `baseBpm` reads it first; each new song seeds it),
  the transport plays bpm × tape speed (also re-applied when the transport starts), nudge leans it while ← / → are
  held. The metronome is a transport sink: a click per beat on the step's own clock time, so it lines up with the
  notes of that step.
- **Lfos** (`src/device/lfo/`): `pure.ts` the six lfos as numbers (shapes, free / tempo-synced speeds, destination ×
  parameter, bipolar amounts, note-synced value, tremolo fade-in, velocity, midi cc, element sources); `runtime.ts` a
  ~60 hz control loop on a worker clock that moves the engine / envelope knobs of the track's sound spec, the
  effect's params, and (new in the preview) the track's lfo gain stage (`TrackChannel.lfo`), an offset into its pan,
  an offset in cents into the bend source the device's voices detune by (`engine.ts` `modPort()`), and its tone;
  `sources.ts` g-force (DeviceOrientation, the mouse's x as the fallback) and the mic level; `index.ts` the `B9`
  hooks (the T4 page's turns, shifted layers, the value lfo's shape tap) and the screens' sources. An lfo runs only
  while the device's own sound plays its track (a key or a sound key put it there), so a show's song is untouched.
- **Screens**: `scr/soundpath.ts` (new, our drawing), `scr/tempo.ts`, `scr/master.ts` (eq toggles), `scr/lfo.ts` /
  `lfo2.ts` (the destination block sways with the output, the g disc tilts, real parameter names, the shape for a
  moment) read the model through sources; `scr/render.ts` has a full-screen overlay hook (`setScreenOverlay`) for
  the sound path and the master browser; `scr/pages.ts` takes knob bases from the model (`setPageBaseSource`).
- Tests: `tests/mixer.test.ts`, `tests/lfo.test.ts`.

**Gestures**: mixer — tap an encoder = mute (shift + tap centres the pan), T2 taps = band / eq on-off, T3 again =
master effect on-off, shift + T3 (on the master fx page) = its browser, T4: B / O left / right (shift: both), G drive,
R release, shift + mixer = sound path. Tempo (metronome key) — B bpm (shift fine, tap = tap tempo), O sync (shift:
1/16 in po), G tape speed, R metronome level (tap on / off, shift + turn the sound), ← / → held = nudge. Lfo (T4) —
turn = the four knobs, shift + B fine speed (tremolo / value), shift + R shape (tremolo), tap B shape (value), midi:
shift + turn = the parameter per cc.

**Not yet (B8/B9 scope):** following an incoming midi clock's tempo (midi sync follows start / stop only), the link
colour from live clock traffic, the master compressor (cc 74–77), memo in the mixer, per-tape mixer settings (B12),
lfo cc 58–61 received, the element lfo's external / radio source (B11), drum kits' engine / envelope knobs as lfo
destinations (B10: fx and main work on drums).

### Since B7 (sequencers)

The seven sequencers are note engines now (`src/device/seq/`), playing the live sound in time:

- **Engines** (pure, node-tested): `pattern.ts`, `endless.ts`, `arpeggio.ts`, `finger.ts`, `hold.ts`, `sketch.ts`,
  `tombola.ts` on `common.ts` (steps = 16ths, notes as key numbers, trigger patterns, swing, knob detents, the hold
  latch). Each takes keys (`keyDown` / `keyUp`), knobs (`turn`, shift = the shifted four), ● (`clear`), shift + ←
  (`back`) and yields the notes of a time window (`collect`).
- **Memory** (`store.ts`): synth and drum mode each have all seven, persisted (`field-lab-seq`); the selected type
  and on / off per mode are `model.ts` `InstrumentModel.sequencer / seqOn` (`setSequencer`, new).
- **Clock** (`runtime.ts`): a 25 ms lookahead ticker; every note goes to every sink at its moment through
  `transport.cue(action, perfMs)` (new optional time), so the preview plays it on the focused track (a tape recording
  of that track captures it), the midi out sends it, and the bus shows it when heard. While the tape plays the clock
  is the tape's (`positionAt`): bar-locked runs, its tempo, loops and jumps; stopped, a free clock at the device
  tempo starts on the first key. Re-strikes replace a sounding key; letting go / switching off silences.
- **Hooks** (`index.ts`), called from `dispatch.ts`'s `B7` points: `press` (sequencer key, shift + sequencer browser,
  ● / shift + ← on the sequencer screen), `turn` / `encoderTap` (browser, the page's knobs), `key` (the live
  sequencer takes the key), `wireSeq`.
- **Screens**: `scr/seq/*` draw the live model through `setSeqScreenSource` once a sequencer has been picked
  (steps, playheads, notes, the HOLD latch, swing, the finger performers on its hits, tombola balls from the
  physics snapshots); a device that never touched its sequencer keeps the show's song-fed drawings. The browser is
  `scr/browser.ts` with the dots icon (`render.ts` draws it like the preset browsers).
- Tests: `tests/seq.test.ts`.

**Gestures** (mouse: click shift to latch it for the next control): sequencer key = on / off; shift + sequencer =
browser (blue turns, blue tap / sequencer confirms); shift + key = write a step (pattern at the cursor, endless at
the end); keys = play / transpose; knobs on the sequencer screen (shift = shifted); ● = clear (hold, endless);
shift + ← = delete the last endless step. Qwerty: `/` = sequencer.

*Our readings* where the manual only names a control: arpeggio trigger mode (when a key restarts the run) and type
(the order), pattern / finger play modes, sketch divider / grid, the hold re-strike period.

### Since B10 (drum mode)

A drum preset is a real kit now: 24 keys, each with its own settings, heard and drawn.

- **Kits** (`src/device/drum/kits.ts`, pure): the drum sampler (per key: tuning + fine, in / out anywhere on the
  recording, play mode →| / gate / loop, direction, pan, fade as attack or release, gain, stereo or stacked A / B,
  choke group) and dbox (per key: osc 1 pitch · waveform · envelope · cross mod mode 0–7, osc 2 pitch ratio ·
  waveform · envelope, filter cutoff). 7 kits per engine, names and sounds ours. A preset carries its kit
  (`SoundPreset.kit`, so snapshots / revert / randomize keep it); a preset without one plays its engine's first kit
  (`drum/audio.ts` `kitOf`); unmapped drum slots start with one. The original's dsynth drum engine plays as dbox.
- **Recordings** (`drum/render.ts`): the drum sampler's 12 s source per kit is synthesized in plain js (24 hits in
  kit order, a B take on the right channel, the kit's drive / crush / tone / room / hiss), cached; never te's.
- **Audio** (`src/audio/drumkit.ts`): `KitPlayer` per track builds sampler voices (buffer offsets, loop points,
  reversed buffer, channel split, pan, fades) and dbox voices (two oscillators / noise, pitch drop, the eight cross
  modulation modes, low-pass), all through the drum envelope's transient processor; choke groups kill with an
  ~8 ms fade; gate / loop voices are held until the key's note off (`isGated`). `engine.ts` gained
  `setDrumKit` / `drumKitOf` (cleared on a song load, like `setSound`), drum notes play the track's kit when it has one.
- **Gestures** (`drum/index.ts`, at the dispatcher's `B10` points in `turn`, `encoderTap`, `playKey`, `wireDevice`):
  a key selects the edit target, the same key again confirms; the T1 knobs edit the selected key (shift = second
  layer); taps: blue fine, ochre / gray zoom; shift taps: ochre channel mode, gray attack / release, orange choke
  group (ours). Runtime view state in `drum/store.ts`.
- **Screens**: `scr/engines/sampler.ts` `drawKitSampler` (the key's part of the real recording, header, overview,
  play mode icon, shifted header, zoom, fade wedge, A / B panels) and `dsynth.ts` (dbox: both layers from the key's
  values, filter pointer), both reading `scr/engines/drumsrc.ts`; the drum envelope page is unchanged.
- The show is unchanged: a song load clears the kits, so a song plays its own drum voices until the device plays a
  key (as with B6 synth sounds). A device drum page turn no longer sends cc 46–49 to a connected field (the preview's
  legacy track knobs would move the kit's tone).
- Tests: `tests/drum.test.ts` (kits, editing, playback maths, the envelope, the recordings).

**Gestures:** drum, then shift + 1–8 = kit browser (blue engine, ochre kit, 1–8 confirms); play a key = select it;
T1 knobs edit it (click shift to latch it for the second layer); tap a knob = fine / zoom; shift + tap = channel /
fade type / choke group.

**Not yet:** sampling into the drum sampler and dropping a lifted clip on a key (B11), the lfo on drum presets (B9:
fx / main destinations work, kit knobs not yet), velocity modes (B12), receiving cc 46–49 / program change 8–15.

Rows after B10 (drum mode 14/1/5, envelope 9/1/0; with B7's drum sequencer memory drum mode is 15/1/4): included in the counts below.

### Since B11 + B12 (input, sampling, output, com, help; polish)

The device's i/o keys, their screens and the remaining small rows (`src/device/io/`, hooked in at the dispatcher's
`B11` / `B12` points: `press`, `turn`, `encoderTap`, `key`, `hold`, `release`, the key velocity and the sustain hold in
`playKey`, `wireIo`):

- **Input** (`audio/inputbus.ts`, `io/source.ts`): one bus per context — line (the mic through getUserMedia, asked for
  only inside a gesture that needs it: tap input with the line source, picking it on the input screen, sampling; never
  on load), the fm radio (ours: six stations synthesized in plain js, static between them, auto scan), usb (silent in a
  browser), out-to-in (the master). Gain, stereo / mono, an input safety limiter. Tap input = the input through the live
  sound's track (its effect and fader, so ● records it to tape); out-to-in is never monitored. The vocoder's bands follow
  the engaged input (envelope followers), the element lfo's MIC / SUM read it (`lfo/sources.ts` `setExternalLevel`).
- **Sampling** (`io/sampling.ts`, `audio/samples.ts`, `audio/capture.ts`): the input key with the sampler / a drum
  sampler kit as the sound → STANDBY; hold a key → RECORDING! (threshold, up to 20 s); let go → the preset's user
  sample (`SoundPreset.sample`, the sampler engine plays it from the key it was sampled on) or the kit's recording
  (`source: 'user:<id>'`, spread over the 24 keys). Also a dropped audio file and the lifted tape clip (drop on the
  sampler page). Samples are kept in IndexedDB.
- **Output** (`io/mixdown.ts`, `audio/wav.ts`): mixdown of the master to side A / B (6 min each): T4 record, T2 stop,
  T3 side, T1 play, shift + T1 saves a 16-bit wav. The fm transmit page is drawn (blue picks it), not transmitted.
- **Com** (`scr/io.ts`): com (advertise / charging drawn), sys (keyboard · system · midi lists, clock, battery, a midi
  monitor; values write through to the device model, the tape's count-in and the app's device channel), ctrl, list
  (web midi ports), mtp. Settings persist (`field-lab-io`).
- **Help** (`io/help.ts`): tap = quick help over the page (the four encoders' jobs, one line); hold = battery;
  shift + help = our guide (T1–T4 sections, blue pages).
- **Tapes** (`io/tapes.ts`, `scr/tapes.ts`): 8 tapes with their own takes, undo, loop, speed, mixer and style; the
  browser renames / loads / makes new / clones / erases. Tape styles colour the master (`Master.setTapeStyle`; studio =
  the master as before). The tape is 6 minutes at its tempo (`tape/store.ts` `setTapeLimit`, `trimLanes`).
- **Velocity** (`io/velocity.ts`): off / soft / hard from the strike (pressure, the spot on the key, the pointer speed).
- **Midi in** (`io/midiin.ts`): the field's cc table, program change, pitch bend and armed start, applied to the
  virtual device (preview only, never echoed out); the master compressor on cc 74–77 (`Master.setCompressor`).
- **Screens**: `scr/io.ts` (input, sampling, output, com, sys, ctrl, list, mtp, help, guide, battery, loop bpm,
  brightness) and `scr/tapes.ts`, drawn over the view through `render.ts` `addScreenOverlay` (new). Measured off the
  guide's prints (pp.21, 42, 54–61); the field / laptop / machine drawings are ours.
- Tests: `tests/io.test.ts` (velocity, settings, loop bpm, the 6-minute tape, styles, compressor scales, wav,
  the radio, user samples + sampled kits, threshold, help, midi received). Browser-checked with chrome's fake audio
  device (`--use-fake-device-for-media-stream`), muted.

**Gestures:** input key = input on / off (sampler: sample) · shift + input = input screen (blue source, ochre stereo /
fm, tap ochre scan, gray threshold, orange gain) · output key = mixdown (T1–T4 or taps; shift + T1 save) · shift +
output = com (T1 sys: blue setting, ochre parameter, orange value; the same T again goes back) · help tap / hold /
shift · shift + tape = tapes · hold shift on the tape page (free mode, loop on) = loop bpm.

**Not done (with reasons):** song takes stay notes — the preview engine runs on the live context and has no offline
render, so a song take can't be bounced to audio, and tape tracks / stems can't be exported as wavs (recorded takes
could; not wired); keyboard detune (the manual doesn't say how it detunes; stored only); the midi OUT filters, SPP
origin, ble clock (stored only); ctrl mode changes nothing (the virtual device already sends its keys and knobs); the
amp engine and its tuner; incoming midi notes are drawn, not played; tapes and mixdowns are kept for the session only
(recorded audio is in memory; user samples are persisted).

Rows after B11 + B12: done +68, partial −8, missing −61, one row to n/a (usb audio channels).

### Since B13 (offline render, export)

Song takes (tape takes that are notes) can now be rendered to audio, so anything that needs audio from the tape gets it.

- **Offline render** (`src/audio/render.ts`): the preview's own classes rebuilt on an `OfflineAudioContext`: `Kit`, `TrackChannel` ×4 (tone → effect slot → fader → mute → lfo → pan), `Master` (eq, master fx, tape style, out stage, glue), `TapeTricks`, the voices (`playSynth`, `DrumKit`, `KitPlayer` kits, `SoundBank` sounds with portamento) and the effect worklets (loaded on the offline context first). Song automation goes through `applyAutomation`. Recorded audio plays into `tapeIn` with 6 ms edge fades.
  - Taps: `tape` (one track before its fader), `channel` (a stem) and `master` (the mix).
  - Offline, voice stealing follows the live pool's rules but cleans nothing up early (`OfflinePool`). The live pool would have disconnected earlier voices before the render ran.
  - `dsp.ts`, `voice.ts`, `track.ts`, `fxslot.ts`, `master.ts`, `sound.ts`, `fx/runtime.ts` and `fx/types.ts` take a `BaseAudioContext` (type-only change; live behaviour is the same).
- **Plan** (`src/device/tape/bounce.ts`, pure): a tape span as timed notes, built the way the transport builds them: `laneNotes` (moved / clipped / merge-scaled takes), swing, velocity scale, the tape's tempo at 100 %. Automation is sampled every half step and emitted only when it moves. Recorded takes become buffer stretches (offset, rate, level).
- **Export** (`src/device/io/export.ts`): `tapeMaterial` (the loaded tape or one in the tape browser), `songSetup` (configureFromSong's setup, plus the device mixer for stems and the mix), `renderTrack`, `renderMix`, `tapeFiles`, `bounceClip`, `snapshotSample` / `storeSnapshotAudio`, and the mtp page state. `src/audio/zip.ts` is a store-only zip writer (crc-32, no dependency).
- **Screens**: `scr/mtp.ts` (ours) draws over the guide's mtp scene: the file in blue, what it holds in ochre, the copy in gray with a bar, a folder on the laptop that fills, and a dot running down the cable.
- **Hooks** (all marked `// B13`):
  - `io/index.ts`: the mtp turn / tap, the screen, `wireExport`, and the drop of a song-take clip.
  - `io/help.ts`: mtp quick help.
  - `io/mixdown.ts`: `sideSeconds`.
  - `presets/store.ts`: `Snapshot.audio`.
- **Tests**: `tests/render.test.ts` (node) covers the plan (times, swing, velocity, moved / merged / cross-track takes, recorded stretches, automation) and the zip (crc, headers, round trip). Node has no `OfflineAudioContext`, so the audio is checked in headless chrome (muted) with `dev/render-check.ts`. All of these passed:
  - T1 is as long as the tape (6.000 s), and the kicks are > 10× the gap between them (gap rms 0).
  - T2 is silent before its note at 4 s and sounds on it.
  - The mix has both tracks.
  - A recorded 0.5 sine comes out at rms 0.3536 only inside its take.
  - The zip holds 4 stereo 16-bit wavs; stems give 4 + mix.
  - The clip bounce gives 1 bar of audio.
  - Snapshot audio: synth 2.6 s, sampler = its sample, dbox 12 s.
  - Through the device gestures: tap blue on mtp downloads the zip (python `zipfile` test ok, tracks peak −4.8 / −3.6 dBFS); drop on the sampler with a song-take clip gives a "TAPE CLIP" sample; new snapshots get audio and the sampler snapshot points at it.

**Gestures:** shift + output → T4 (mtp).
- blue: the file (tape 1–8, mixdown a / b, snapshots)
- ochre: tracks / stems
- tap blue or ochre: copy (download)
- tap orange: eject (back to com)
- T4 again: com

Drop on the sampler page: the lifted clip, song takes included, becomes the sample. Hold 1–8 for 2 s: the snapshot, now with audio.

**Not done (with reasons):**
- A song take lifted and dropped on another track still plays with that track's sound. Turning clipboard notes into audio at lift time would take those notes off the midi stream a connected field plays in a tape session, so they stay notes on the tape and become audio only when they leave it.
- Live-only state is not in the render: the sequencers and lfo movement, the input, and the device keys played over the tape. A tape track is rendered as the tape holds it, not as a live performance; mixdown still captures that live.
- Files are 16-bit stereo wav, not the field's aif with metadata.
- Disk mode (patch-data-only access) has no browser meaning.

### Since B14 (midi in, clock sync, velocity, midi out options)

The virtual device takes midi like the field does, follows an external clock, and its midi out obeys the sys page:

- **Midi in** (`io/midiin.ts`, now on the new unthrottled `midi:raw` bus event that `midi.ts` emits for every
  incoming message, clock ticks included, echoes left out, with the arrival time): notes on the device channel
  play the live sound (preview only — the device has no midi thru) at their pitch over the whole midi range and
  their velocity; drum notes wrap onto the kit's 24 keys; sustain holds them; all notes off ends them. While a
  sequencer is on, a note goes into it as a key (`seq/runtime.ts` `seqKey`), so its notes reach the midi out.
- **Clock** (`io/clock.ts`, pure): `ClockFollower` — 24 ppqn tempo by a least-squares fit over two beats of pulse
  times (usb jitter), a tempo change detected from the newest pulses, a lost clock after 400 ms; start / continue /
  stop / song position → the clock's step. `followBpm` (tenths, hysteresis), `phaseTrim`, `sppToTape`,
  `filterOut` (OUT filters + spp origin on raw bytes), ctrl mode's bytes.
- **Sync** (`io/sync.ts`): in midi sync the song bpm follows the clock (`mixer.setSongBpm`, not echoed), the tape's
  phase is trimmed each beat (`transport.setBpm`, a jump when 1.5 steps out); start (from the spp origin) /
  continue / stop / song position drive the tape; an armed tape records on start in any mode; the sequencers get
  the clock as their grid while the tape is stopped (`seq/runtime.ts` `setExternalClock`); the tempo page's link
  colour from live traffic (`screens/tempo.ts` `setTempoLinkSource`); the OUT filters as `midi.ts`'s out gate
  (`setOutGate`, applied in `transmit`, which also notes clock going out for the link). The mixer no longer
  handles start / stop itself.
- **Velocity into the sequencers**: `seq/index.ts` passes the key's velocity (`io/velocity.ts`); the arpeggio
  and hold keep a velocity per key, finger stores one per written note (`FingerPattern.vel`, optional, older
  patterns play at the pattern key's velocity).
- **Ctrl mode** (`io/ctrlmode.ts`, hooked into `io/index.ts`'s press / release / hold / key / turn / tap): the
  device as a midi controller keyboard; leaving the page lets go of held notes / keys. `screens/io.ts` `drawCtrl`
  draws channel / mode / octave only while shift is held (the manual's shifted layer).
- Shared-file hooks (`// B14`): `core/bus.ts` (`midi:raw`), `midi/midi.ts` (emit `midi:raw`, the out gate).
  Batch-touched: `seq/runtime.ts`, `seq/index.ts`, `seq/arpeggio.ts`, `seq/finger.ts`, `seq/hold.ts`,
  `mixer/index.ts` (start / stop moved out), `screens/tempo.ts`, `screens/io.ts`, `io/index.ts`, `io/midiin.ts`.
- Tests: `tests/midisync.test.ts` — the follower through ±2 ms jitter, a tempo change, a dropped pulse, start /
  stop / spp / continue positions; filters and spp origin on bytes; the engines' velocities; then through a fake
  web midi port: notes in (range, velocity, channel, NOTES filter, sustain, drums, all notes off), notes into the
  arpeggio with their velocities on to the midi out, key velocity into hold, the clock's tempo followed only in
  midi sync, the link, CLOCK filter, start / stop / spp (tape + loop origin) / continue, the tape phase-locked to
  a real-time clock, the arpeggio on the clock's 8ths with the tape stopped, OUT filters and spp origin on sent
  bytes, ctrl mode (silent, notes, buttons, relative / absolute encoders, shift settings, T2 back, a held note
  ended), and hold ● + a key's start / clock order.
- Browser-checked (headless chrome, `--mute-audio`): a 132 bpm clock on `midi:raw` → SONG BPM 132, link orange,
  dim again when it stops; midi sync with no clock → dim link; the ctrl page bare / with shift; a midi note and a
  midi-fed arpeggio raise the preview's level.

**Gestures:** com → T1 sys → midi (out channel, clock / notes / other filters, spp origin) · tempo page ochre →
midi sync, then any midi clock / transport · com → T2 = ctrl mode (shift + blue / ochre / gray: channel /
relative-absolute / octave; T2 again = com) · velocity: com → T1 sys → keyboard → velocity.

**Not done (with reasons):** BLE clock out — a browser can't advertise itself as a ble midi device (Web Bluetooth
is central-only), so n/a. The ctrl mode's exact cc table on the field is not in the manual; ours is the original
OP–1's (encoder pushes 64–67; the 2025 field script suggests 66–69), and shift sends nothing (it is the shifted
layer's key). Pattern / endless / sketch store notes without velocity (they play at the key that runs them);
storing it would need every step edit (offset, rotate, erase) to carry it. An incoming stop / start within 250 ms of
one we sent is taken for an echo by the existing echo guard (a midi loop protection).

### Since B15 (preset browser, user folders, sampler details, value pop-ups)

- **User folders and presets** (`src/device/presets/folders.ts`, new): the USER folder per mode and the custom folders,
  their presets, names (`cleanName`, `uniqueName`, the letter wheel `stepChar`, 16 characters), paste / rename / delete
  (folders only when empty), the browser's own clipboard (lift). Persisted with zustand `persist` in localStorage
  (`field-lab-user-presets`), like the snapshots. Snapshots gained `renameSnapshot` / `deleteSnapshot` (`store.ts`).
- **Preset browser** (`presets/browser.ts`): the left list comes from `presetLefts(mode, folders)` (`pure.ts`), sorted by
  label as p.10 shows (SNAPSHOT and USER among the engines; drum mode lists USER too); the right list of a user
  folder is its presets. Managing gestures (`managePress`): shift + T1 new folder, lift / drop, T2 / T3 naming, T4
  delete with a confirm press; a gutter word (NEW, COPY, PASTE, DELETE?, NOT EMPTY …) under the slot digit. The
  engine browser shows the sampler's sample list (`listSamples`, `audio/samples.ts`).
- **Drawing** (`screens/browser.ts`): `RowMark` (the naming cursor block, the armed red bar), labels that shrink to
  fit, the gutter note.
- **Sampler** (`audio/engines.ts`): `samplerDirection` (four detents carry the loop), `samplerCents`, the end gate for
  one-shot playback, live loop toggling on held notes. `presets/index.ts`: direction steps through the detents,
  finer tune (`store.ts` `finer`, shift + tap ochre). `screens/engines/sampler.ts`: ▶| for loop off, no loop wedge,
  dimmed loop markers, TUNE +n (hh).
- **Value pop-ups**: a shift (fine) turn on an engine page now moves the page memory too (`movePage`), so the
  pop-up and the drawing follow it.
- **Shared files**: `src/device/io/index.ts` one guard (`// B15`): drop on the sampler page does not take the tape
  clip while the preset browser is up (drop pastes there). `tests/presets.test.ts`: one assertion follows the
  new alphabetical order. No edits to dispatch / state / model / OP1Field.
- **Tests**: `tests/browser.test.ts` (list order, names, new folder, copy / paste incl. refusal, rename preset /
  folder / snapshot, delete rules incl. "not empty" and the confirm press, user samples listed + picked into the
  spec, direction detents + loop flag, finer tune steps, the sampler voice built against a mock: loop flag, end gate
  time at two pitches, detune). Browser-checked on vite 5183 in headless Chrome (`--mute-audio`): screens of the
  browser, naming, armed delete, engine browser with samples, the sampler header; offline renders of loop on / off,
  fine / finer; the pop-up on every knob of digital / dr wave / fm, plain and shift.

**Gestures** (preset browser open, shift + 1–8): shift + T1 new folder · lift copy · drop paste · T2 name preset ·
T3 name folder · T4 T4 delete · naming: blue cursor, ochre letter, T / tap done. Engine browser (shift + T1) on
SAMPLER: ochre picks the sample. Sampler page: shift + blue direction / loop, shift + tap ochre finer tune.

**Not done (with reasons):** user presets are not moved (lift copies; the manual says "copy and paste"); the
browser's preset clipboard is per session; finer tune is a mode of the same parameter rather than a second stored
value; amp's "show value" belongs with the amp engine, which still has no voice.

### Since B16 (tape and mixer extras, persistence, the power switch)

- **Saving** (`src/device/tape/persist.ts`, pure; `save.ts`, the browser part): one IndexedDB store (`field-lab-tape`)
  holds the state record (the loaded tape: song, lanes, dirty, clipboard, M1 / M2 clipboards, undo / redo, record level /
  pan, memos; the head; the model's mixer and the tape's track / loop / speed / grid / tape index; the 8 tape slots) and
  each recording once (`buf:<id>`, written when first referenced, dropped when nothing refers to it). Saves 700 ms after
  a change (tape rev, clipboards, memos, mixer, loop, tape browser actions, the tape stopping), at once on power off,
  `pagehide` and a hidden tab; nothing is written before the save on disk was read back. Restored on page load and
  power on (`applySaved`): the tape store first, then the model, the tape's song onto the transport, loop / speed /
  head, the style; the mixer is heard at once if the sound is up, else on ▶ (the tape player now puts the model's
  mixer over the song's levels at every start, `player.ts` `applyMixer`). Restored recordings keep their ids
  (`buffers.ts` `restoreBuffer`), new takes start past restored ones (`takes.ts` `bumpIds`). The audio context is
  never created at boot.
- **Power** (`src/device/power.ts`): `usePower` (on, bootAt), `powerOff` / `powerOn` / `togglePower`, `powerReady`
  (on and booted). The dispatcher ignores every gesture but releases while it is false. The svg nub (`OP1Field.tsx`
  `PowerNub` / `PowerHit`, interactive devices only) and the 3d switch (its own mesh `power-switch`, a `power`
  control, `view.ts` slides it 1.4 mm) flip it.
- **Lifted head** (`tape/scrub.ts`, maths in `tape/extras.ts`): a `scrub` run in `tape/runtime.ts`, so the screen's
  head, reels and timecode follow the hand; `scr/tape.ts` draws the head 6 px up with the tape straight under it.
- **Live vs tape pitch** (`audio/dsp.ts` `Kit.untaped`, `audio/engine.ts` `play(…, live)`): key / sequencer /
  audition voices don't connect to the tape detune; scheduled tape notes do.
- **Clipboard mix / memos / loop move**: `tape/store.ts` (`LiftMix`, `Clipboard.pans / muted`, `memoClip`, `Memo.mixer`,
  `lift / liftAll / drop / mergeDrop` with a memo slot), `tape/extras.ts` (`clipMix`, `movedLoop`, `blendMemo`),
  `tape/gestures.ts` (`memoClipSlot`, `moveLoop`, `noteTurn`, `encoderTap`, `applyMixer`).
- **Hooks in shared files**: `dispatch.ts` (power gate in `handle`, `Tape.noteTurn` at the top of `turn`,
  `Tape.encoderTap` on the tape page, all `// B16`); `OP1Field.tsx` (the nub); `scr/render.ts` (`setPowerSource`).
  Also touched: `io/tapes.ts` (`exportSlots` / `importSlots` / `onSlotsChange`), `io/sampling.ts` (`clipSample`),
  `device3d/*` (the switch).
- Tests: `tests/tape2.test.ts` (hand moves, scrub notes / velocity / grains, lifts keeping mute / pan and the clip's
  mix, merge drop without muted tracks, loop moves, M1 / M2 lift / drop, memo blends with the mixer, the save's round
  trip incl. recordings, garbage collection, id bumps, version mismatch). Browser-checked (muted headless Chrome):
  reload restores tape / clipboard / mixer / loop / recordings; the 3d switch powers off (context suspended, dark
  screen, switch down) and on (boot, tape screen, restore); the lifted head scrubs (silent when still, heard while
  turned); live notes don't connect to the tape detune, tape notes do; M1 lift / drop and the mixer memo store / recall.

**Gestures:** tap blue on the tape screen = lift / lower the head, then turn blue = move the tape by hand · shift + ← / →
with the loop on = move the loop · hold 7 / 8 + lift / drop (shift: all / merge) = the memo's clipboard · mixer mode:
hold 7 / 8 + turn = memorize the mixer, hold 7 / 8 = recall · the power switch on the right side: click to flip.

**Not done (with reasons):** a pan can't travel with a merge drop onto one track (takes carry a gain, not a pan; the
sampler drop does use it); break (trick 4) still gates the preview master, so live keys are quiet while it is held
(B3's master-gate design); keys played on the device before the first ▶ after a reload hear the song's track levels
until ▶ (the preview's audition path configures from the song, pre-existing); the home page's idle fidget animates the
3d keys while switched off (screen and sound are off); the power-off delay setting stays n/a.

### Since B17 (amp, tuner, detune, help leds, fx shift)

- **Amp** (`audio/amp.ts`, `device/amp/index.ts`): `AmpChain` = dynamics compressor (ochre: off at 0 → −40 dB 12:1, with
  make-up) → tilt eq (gray: ±12 dB shelves at 350 Hz / 1.8 kHz) → overdrive (orange: −14..+34 dB into a smooth
  asymmetric tanh, 4× oversampled, level given back / held back after it) → 70 Hz–6.5 kHz cabinet band → volume (blue:
  0 silent, noon unity, full +6 dB). `syncAmp` plugs the input bus into it and its output into the live track's voice
  input (`tracks[i].input`, read like `tapePort` does) whenever the focused synth preset's engine is `amp`; it follows
  focus, preset and knob changes and a rebuilt context. The key voice for `amp` is silent (`engines.ts`, `synths.ts`).
  `amp` added to `SynthEngineId`, `SYNTH_ENGINES` (browser list now 14 + 2 folders), `SYNTH_PRESETS`, `ENGINE_PARAMS`
  (VOLUME · COMPRESSOR · TONE · OVERDRIVE), quick help (T2 = TUNER).
- **Tuner** (`audio/pitch.ts`, `screens/engines/amp.ts` `setTunerSource`): yin over a 2048-sample analyser on the raw
  input (before the amp), clarity-gated; the screen jumps to a new note, glides the ball on the same one, dims the
  letter 0.33 s after the pitch goes.
- **Keyboard detune** (`audio/keytune.ts`, `device/keytune.ts`): the sys settings feed a hook the preview engine reads
  for every device note.
- **Help leds** (`device/leds.ts`): `ledOverride(segments)` replaces the audio level on both meters while help is held.
- **Fx pages** (`device/fxpages.ts`): shift + turn = fine on fx / master fx pages, through the same preset + cue path as
  a plain turn.
- **Shared-file hooks (`// B17`)**: `dispatch.ts` (Amp.press before Io.press, FxPages.turn after Drum.turn, wireAmp +
  wireKeyDetune in wireDevice), `OP1Field.tsx` (meter override), `core/types.ts` (`'amp'`), `audio/engine.ts` (detune in
  cueNoteOn / monoOn), `io/help.ts` (tuner help), `lfo/pure.ts`, `presets/pure.ts`, `music/presets.ts`.
- **Tests**: `tests/amp.test.ts` (chain settings, clipper bounds, distortion rising with drive and clean at 0,
  pitch on sines 82.41 / 110 / 196 / 329.63 / 440 / 880 Hz at 44.1 and 48 kHz within 3 cents, a harmonic-rich e2 with
  noise reads E2, a4 + 12 cents, silence / noise = none, detune counts / spread / sign / mean / clamp / hook, battery
  led counts and the override, fine fx steps, amp in the browser / presets / help); `presets.test.ts` list length 16.
- **Browser check** (headless chrome, muted, fake mic fed a 82.41 Hz wav): amp preset loaded → track 2 level ≈ 0.85,
  blue to 0 → silent, back up → ≈ 0.97; tuner reads 82.41 Hz and draws E in tune; input key → input screen, again →
  closed; detune −40 cents / 12 notes shifts played notes flat (0..+6 → −7..−17 cents measured on the master), 1 note
  leaves d in tune; shift + orange on spring's page moved 0.02 for a 0.2 turn (plain: 0.2); hold help lit 17/17 svg
  leds and 14/14 3d leds (battery 1.0), 6/14 with a 40 % battery.

**Gestures:** shift + T1 (engine browser) → amp, or shift + 1–8 → amp presets · on the amp: blue volume, ochre
compressor, gray tone, orange overdrive · input key = input screen (blue source), input again = confirm · T2 = tuner ·
com → sys → keyboard → DETUNE CENTS / NOTES (orange) · hold help = battery on the leds · shift + turn on T3 / master fx
= fine.

**Not done (with reasons):** none of the rows. Inferred, not verified on a device: the amp being silent on the keys and
always on while it is the live sound, the detune reading, full leds when the browser has no battery api.

### Merging B13–B17

The five batches were built in parallel off 09c7f5b and merged in the order B17, B16, B13, B15, B14. Conflicts were only hook lines: `audio/engine.ts` (B16's untaped live flag and B17's key detune on the same `play` calls, both kept), `dispatch.ts` / `io/index.ts` imports and cases side by side, the preset list now 16 entries (amp + B15's alphabetical order), the test list. `state.ts` `flash` uses the global timers so the midi-in tests run under node. B15's note that the amp has no sound predates B17: it does now. Row 958 (mtp / disk) is split: mtp + eject done, disk mode n/a.

Rows after B13–B17: done +41, partial −19, missing −21; mtp split into a done row and an n/a row. **No partial or missing rows remain.**

---

## Summary

### Counts (rows below, excluding `n/a`)

| status | rows |
|---|---|
| done | 329 |
| partial | 0 |
| missing | 0 |
| **total** | **329** |
| n/a (hardware only, not counted) | 23 |

By area (d/p/m), after B1–B17: input layer 11/0/0 · global keys 41/0/0 · presets 12/0/0 · synth engines 19/0/0 · sampler/sampling 16/0/0 · envelope 10/0/0 · fx 20/0/0 · lfo 22/0/0 · drum mode 20/0/0 · keyboard 10/0/0 · tape 55/0/0 · mixer 21/0/0 · sequencers 33/0/0 · tempo 14/0/0 · input/output/fm 12/0/0 · com/settings/midi 12/0/0 · system 1/0/0. (after B1–B12: done 288 · partial 19 · missing 21; after B1–B10: done 220 · partial 27 · missing 82; after B1–B6 + B8/B9 + B10: done 189 · partial 35 · missing 105; after B1–B7 + B10: done 180 · partial 42 · missing 107; after B1–B6: done 136 · partial 54 · missing 139; after B1–B4: done 96 · partial 68 · missing 165; after B1/B2: done 50 · partial 89 · missing 190; before B1/B2: done 14 · partial 102 · missing 213.)

Reading the numbers: since B13–B17 every counted row is done. Rows marked *(inferred)* follow the most plausible reading where the manual and changelog are silent; they have not been checked against a real field. Before B1 almost every row was "partial": the screen drew but the gesture changed neither sound nor state.

The counts are tallied from the matrix below. Re-count with
`grep -c '| done |' docs/parity.md` and so on after editing.

### Prioritised implementation batches

Each batch is sized for one engineer and builds on the ones before it.

**B1: device input layer and modifier chords (prerequisite for almost everything).** *Done — see "Since B1 + B2" above.*
- **Files:** new `src/device/input.ts` (owns the gesture state machine), plus `src/device3d/controls.ts`,
  `src/device3d/interact.ts`, `src/device/OP1Field.tsx` (switch to calling the shared module),
  `src/device/state.ts` and `src/core/types.ts` (add `encoderPress` and `encoderTurn` with a `shift` flag).
- **Shift: hold, sticky and latched.**
  - Map the computer's Shift key to the device's shift button.
  - Make a click on shift latch it for the next press, like the sticky modifiers of a touch UI.
  - Keep the fine-drag-with-Shift behaviour behind a different modifier (Alt).
- **Hold vs tap.** Detect press-and-hold durations (≥ 2 s for preset save, ≥ 200 ms for help/solo) and
  double taps.
- **Encoder tap.** A click on a knob with no drag is a tap; shift+tap is also a gesture. Remove the 0.5 reset on
  double-click.
- **Chords.** Track the set of held buttons, so key+key combos (tape+←, stop+←, rec+play, M1+M2, hold rec + note
  key) reach one dispatcher. Release on window blur.
- **Computer-keyboard map** (optional; the device is played with a mouse):
  - qwerty → the 24 musical keys;
  - arrows → the device's ← →;
  - space → play.
- Move `defaultButton` into one shared module so the svg and 3d devices can't drift apart. Today they are
  copied by hand.

**B2: a real device model and the audio bridge.** *Done — see "Since B1 + B2" above. Not yet: per-tape mixer, velocity
modes (B12), persisting the tape / mixer.*
- **Files:** new `src/device/model.ts`, plus `src/device/state.ts`, `src/audio/engine.ts`, `src/audio/transport.ts`
  and `src/boot.ts`.
- **One `DeviceModel` store** separate from the visual store. It holds:
  - the current sound per mode (synth and drum slots 1–8, plus a preset per slot: engine, 4 params, envelope,
    fx and params, lfo and params, play mode);
  - the current sequencer per mode;
  - tempo and sync, octave, and velocity mode;
  - mixer (levels, pan, mute, eq, master fx, out);
  - tape state (current tape, track, position, loop in/out/on, speed, armed).
- **Mode keys** select the mode's instrument: synth → the current synth slot, drum → the drum slot. This fixes
  finding 5 above.
- **Encoder turns** write to the model and then to the preview engine (`audio.applyEncoderCue` already exists
  in the engine for cues; expose it to local input).
- **play / stop / ● / arrows / stop+arrows** drive `transport` and the tape position, not just the visual flags.
- Emit local actions to the midi sink, so that the virtual device can also remote-control a connected field
  in the same way the show does.

**B3: tape mode core.** *Done — see "Since B3 + B4" above. Not yet: the 6-minute tape length, the loop bpm on shift
(B12), lifting the tape head (blue, [FW 1.2.5]), the metronome (B8).*
- **Files:** `src/device/model.ts`, `src/audio/tape.ts`, new `src/audio/taperec.ts`,
  `src/device/screens/tape.ts`, `src/device/screens/tape-lanes.ts` and `src/device/screens/moments.ts`.
- 4 lanes of takes as audio buffers per tape. A take = region + buffer, seeded from the generated song by
  bouncing each track.
- Recording:
  - hold ● and play keys;
  - ● + ▶;
  - shift+● to arm, then ▶ for a count-in (with the count-in setting).
- **Encoders:**
  - blue scrubs, shift+blue slides a take;
  - ochre sets loop out, shift+ochre loop in;
  - gray sets tape speed, shift+gray in steps;
  - orange sets rec level, shift+orange rec pan.
- **Arrows:**
  - ← / → rewind and fast-forward;
  - stop+← / stop+→ jump to start / end;
  - shift+← / shift+→ jump between beat markers and send SPP.
- **Tricks:** loop in/out/toggle (1–3), break (4), reverse (5), chop (6), plus shift+play for reverse play and
  shift+stop for grid resolution.
- **Track keys:** tap T1–T4 to select; hold to solo/monitor.

**B4: tape editing, clipboard and undo.** *Done — see "Since B3 + B4" above. Not yet: lift / drop on M1 / M2
[FW 1.2.5], a persisted clipboard, centring a take on ■ (og).*
- **Files:** `src/device/model.ts`, `src/audio/taperec.ts`, `src/device/screens/tape-lanes.ts` and
  `src/device/screens/overlays.ts`.
- Edits:
  - lift (the take under the head, or the loop region);
  - drop at the head;
  - split;
  - shift+lift (lift all);
  - shift+drop (merge drop with the clipboard levels);
  - shift+split (join);
  - crossfades.
- A 7-stage tape undo / redo on **tape + ←** and **tape + →**. Today the UNDO pill sits on shift+←, which is
  wrong: shift+← is jump.
- Memo M1/M2 (7/8): hold to recall, record while turning, and M1+M2 to blend.

**B5: presets, browsers and module toggles.** *Done — see "Since B5 + B6" above (not yet: user folders and browser copy / paste / rename).*
- **Files:** `src/device/model.ts`, `src/device/screens/browser.ts` and `src/device/screens/moments.ts` (make the
  browser a real view rather than a "walk"), `src/core/types.ts` (a `browser` ScreenView), and a new
  `src/music/presets.ts` (factory presets in our own words and numbers).
- **Sound keys 1–8** load slots in synth/drum mode.
- **shift + 1–8** opens the preset browser (blue = engine, ochre = preset, 1–8 or a tap to confirm).
- **Hold 1–8 for 2 s** saves a snapshot.
- shift+T1 opens the engine browser, shift+T3 the fx browser, and shift+T4 the lfo browser.
- T3 and T4 toggle fx and lfo on/off (the FX OFF pill already exists in `screens/overlays.ts:177`).
- shift+drop randomizes; shift+synth / shift+drum reverts the preset.
- Folders in the browser: user folder via shift+T1, copy/paste with lift/drop, rename/delete via T1–T4.
  This is low priority.

**B6: per-engine parameters and shifted pages.** *Done for the synth engines, the play mode page, sampler zoom, octave and bend — see "Since B5 + B6". Drum envelope / dbox layer stay with B10, amp is not in the preview.*
- **Files:** `src/audio/synths.ts`, `src/audio/drums.ts`, `src/audio/voice.ts`, `src/device/screens/engines/*`,
  `src/device/screens/env.ts` and `src/device/screens/popup.ts`.
- Map the 4 encoders of each engine to the named manual parameters, both audibly and on screen with the cream
  pop-up while turning. 13 engines are involved: cluster, digital, dimension, dna, dr wave, dsynth, fm, phase,
  pulse, sampler, string, voltage, vocoder. amp is not in `SynthEngineId` yet.
- Implement shifted layers for every engine that has one:
  - dr wave, dsynth, sampler zoom;
  - envelope shifted (play mode poly/mono/legato/unison, portamento, bend range, volume);
  - drum envelope.
- Pitch bend and octave on the arrows.

**B7: sequencers.** *Done — see "Since B7" above (not yet: midi clock / midi notes into the sequencers, velocity).*
- **Files:** new `src/music/sequencers/*.ts` (arp, endless, finger, hold, pattern, sketch, tombola) and
  `src/device/screens/seq/*`, plus the transport clock hookup.
- The sequencer key toggles on/off; shift+sequencer opens the browser.
- Separate synth and drum sequencer memory.
- Each type's 4 + 4 shifted encoders and its key-input semantics (steps, hold, record clears, cursor). Today
  `seq/index.ts:36` picks a sequencer screen from a hash of the song and track kind, and none of them plays
  notes.

**B8: mixer, master and tempo pages.** *Done — see "Since B8 + B9" above (not yet: following an incoming clock's tempo, live link colour, the master compressor, memo / per-tape mixer).*
- **Files:** `src/device/model.ts`, `src/audio/master.ts`, `src/audio/routing.ts`, `src/audio/clock.ts`,
  `src/device/screens/mixer.ts`, `src/device/screens/master.ts` and `src/device/screens/tempo.ts`.
- **Mixer T1:** encoders set levels, shift+encoders set pan, shift+T1–T4 mutes, shift+tap centres pan.
- **T2 eq:** low/mid/high/amount; shifted taps toggle each band.
- **T3:** master fx browser and toggle.
- **T4 out:** volume, L/R balance, stereo link, drive and release.
- **shift+mixer:** the sound-path screen.
- **Tempo:**
  - blue sets bpm; tap tempo on a blue tap;
  - ochre sets the sync mode, shift+ochre 1/16 sync;
  - gray sets tape speed;
  - orange sets metronome level, an orange tap turns it on/off, shift+orange picks the metronome sound;
  - ← / → nudge.
- The metronome is audible and aligned to tape.

**B9: lfo engines.** *Done — see "Since B8 + B9" above (not yet: cc 58–61 received, the element lfo's external / radio source).*
- **Files:** new `src/audio/lfo.ts`, plus `src/device/screens/lfo.ts`, `src/device/screens/lfo2.ts` and
  `src/audio/engine.ts`.
- Real modulation for random, element (sources: input/mic, envelope, sum, g-force via DeviceOrientation),
  midi (cc 1–4), tremolo (shapes on shift+orange), value (shape on a blue tap) and velocity.
- Destination and parameter pickers.

**B10: drum mode.**
- **Files:** `src/audio/drums.ts`, `src/device/screens/engines/sampler.ts` (drum sampler) and
  `src/device/screens/engines/dsynth.ts`, plus `src/music/drumkits.ts`.
- **shift+1–8** opens the kit browser.
- **Drum sampler:** select a key, then in/out points, tuning, play mode, direction, pan, fade and gain; shifted
  fine tune; tapping ochre or gray zooms; mirrored stereo/stacked; per-key settings.
- **dbox:** 24 keys, each with its own sound, and a shift layer for oscillator 2 and the filter.
- **Drum envelope:** attack, gain, release, timing.
- Choke groups with a micro fade-out.

**B11: input, sampling, output, com and settings screens** (mostly new screens; lowest audio priority). *Done — see "Since B11 + B12" above (not yet: fm transmit, ctrl mode, stems).*
- **Files:** new `src/device/screens/input.ts`, `output.ts`, `com.ts` and `settings.ts`, plus `src/audio/engine.ts`
  (getUserMedia mic as the input source; resample from the master).
- The input key and shift+input screen; sampling into the synth sampler and drum sampler; out-to-in.
- The output key and mixdown side a/b (offline record of the master to a downloadable wav). This is the
  browser equivalent of album/export.
- shift+output opens com:
  - T1 sys settings: keyboard velocity off/soft/hard, count-in on/off, midi channel and filters, monitor;
  - T2 ctrl, T3 list, T4 mtp/disk shown as stubs.
- shift+help opens a user-guide overlay. Holding help shows the battery leds.

**B12: polish and fidelity.** *Done — see "Since B11 + B12" above (not yet: song takes as audio, keyboard detune).*
- Velocity from click position or pressure. The field has three velocity modes since [FW 1.3.2].
- Hold shift on the tape screen to show the loop bpm (free mode).
- Shift on the sound path screen; per-tape mixer settings; the help overlay text per screen.
- Tape styles (studio / vintage / porta / disc mini) as audio colouring.
- 8 tapes with rename/clone/erase in the tape browser.


**B13–B17: the last gaps.** *Done — see "Since B13" … "Since B17" above.* B13 offline render and export (song takes as audio, snapshot audio, tape tracks / stems via mtp); B14 midi in, clock sync, velocity through the sequencers, midi out filters, ctrl mode; B15 preset folders, copy / paste / rename / delete, user samples in the browser, sampler loop and finer tune, value pop-ups; B16 tape head lift, loop move, M1 / M2 lift / drop, mixer memo, the power switch and full persistence; B17 the amp engine and tuner, keyboard detune, help leds, fx shift fine tune.
---
## Matrix

Abbreviations:
- **Files:** `ctl` = `src/device3d/controls.ts`; `svg` = `src/device/OP1Field.tsx`; `st` = `src/device/state.ts`;
  `mo` = `src/device/screens/moments.ts`; `scr/x` = `src/device/screens/x`.
- **Encoders:** B = blue, O = ochre, G = gray, R = orange (the red/orange encoder).
- **Gestures:** "tap X" = press and release; "hold X" = keep it down; `+` = combined.

### A. input layer (how a gesture can be made at all)

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| input | click/tap a button | press and release a key [M p.8] | done | `ctl.createController.button`; svg buttons; 3d `interact.ts` pick |
| input | hold a button | a key stays down until released; many functions are "hold" [M p.8] | done | `input.ts` emits `hold` at 200 ms and 2 s while a button stays down; `release` carries the held ms and `tap` (< 300 ms, nothing else used). `mo.heldMode` still draws the mode bubble |
| input | two keys at once (key+key chord) | many functions are combos (shift+X, tape+←, stop+←, rec+play) [M pp.8,40,41] | done | `input.ts` tracks every held button; each gesture lists the others (`held`). chords come from multi-touch, the qwerty map (hold c + ←), or a **right-click latch** (right-click tape, click ← = tape+←). handled in `src/device/dispatch.ts` `press()` |
| input | turn an encoder | relative detented turn; each detent is a step [M p.8] | done | rotary drag / wheel / arrow keys on both devices → `input.encoderTurn`; turns carry a `delta` (endless-encoder semantics), the dispatcher adds it to what the page shows (`dispatch.ts` `pageBase`) |
| input | shift + turn (fine / secondary) | shift usually gives fine tuning or a second parameter [M p.8] | done | device shift (held, clicked-latched, or the computer's Shift) reaches every turn (`turn.shift`); fine drag moved to **alt**. per-page shifted meanings: mixer pan (L), the play mode page (F), sampler / dsynth second layers, fine on the other engines (D/E); lfo layers are B9 |
| input | tap (press) an encoder | usually confirm / return to default / extra features [M p.8] | done | a click without a turn (3 px slop, < 300 ms) is an `encoderTap` gesture (`input.ts`), on the svg and the 3d knobs; the double-click reset to 0.5 is gone. also a `{type:'encoderPress'}` DeviceAction. per-page tap meanings: mixer shift+tap, browser confirm (blue), sampler zoom done; tap tempo / metronome (B8), lfo shape (B9) |
| input | shift + tap encoder | e.g. centre pan in the mixer [FW 1.5.6] | done | `encoderTap.shift`; mixer: centre pan (`dispatch.ts` `encoderTap`) |
| input | play the musical keys | 24 keys, polyphonic, glide across keys | done | per-pointer key tracking with glide (`src/device/controller.ts`, shared by svg + 3d) → `input.key` → `dispatch.ts` `playKey`: noteOn/noteOff through the transport sinks (sustains while held) |
| input | key velocity | velocity off/soft/hard setting [FW 1.3.2] | done | com → sys → keyboard → velocity: off (one velocity, 96 as before) / soft / hard curves (`io/pure.ts` `velocityOf`); the strike comes from the pointer — pen / touch pressure, else where the key was hit (front edge = harder), else how fast the pointer came in (3d keys); qwerty keys play at the curve's ¾ point (`io/velocity.ts`) |
| input | computer-keyboard play | (n/a on device) | done | optional qwerty map (`input.ts` `QWERTY_KEYS` / `QWERTY_BUTTONS`), active after a click on the device, esc / a click elsewhere gives it back; Shift = device shift whenever a playable device is on the page. documented in the guide (9.2) |
| input | volume knob | main output volume [M p.4] | done | `ctl:93-135` rides the preview master gain; unity at the drawn rest angle |

### B. global keys

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| power | power switch up / down | boot: logo + firmware version, then the tape screen; state is restored [M p.5] | done | a switch on both devices (svg nub, 3d slab, click to flip; it slides up / down). down: held keys let go, the tape stops (a take in progress lands), everything is saved, the preview's context is suspended (silent), the screen goes dark, no input. up: the boot (logo + version) from the switch's moment, then the tape screen with the save read back (tape, mixer, 8 tapes); input waits for the boot (`device/power.ts`, `scr/render.ts` `setPowerSource`) |
| power | power-off delayed setting | delayed switch to avoid accidental power-off [M p.59, FW 1.1.2] | n/a | |
| hardware | charging led / level meter leds | charge state; level meter [M pp.4–5] | n/a | 3d `meter.ts` shows output level leds (fine) |
| help | tap help | quick help overlay explaining the current screen [M p.7] | done | a quick help over the page (`scr/io.ts` `drawHelp`, our layout and wording): the four encoders' jobs on this page in their colours (engine knob names, the effect's params, …) and one line; any key closes it (`io/help.ts`) |
| help | hold help | the leds show the battery level [M p.5] | done | held ≥ 200 ms: the battery (navigator.getBattery; full where the browser has none, *(inferred)*) on the level meter's leds of both devices (`device/leds.ts` → svg `Meters`, 3d `device3d/meter.ts`; whole leds, no peak hold, at least one while charged) and as the 10-led strip on the screen |
| help | shift + help | built-in user guide: quick start tutorial, sections navigated with T1–T4 + encoders [M p.7] | done | our own guide (`io/help.ts` `GUIDE`): T1 start · T2 sound · T3 tape · T4 mix, blue turns the pages, help / shift + help leaves |
| help | hold a mode key | help/mode bubble (mode icon, name, the four track boxes) over a dimmed screen | done | `mo.heldMode` + `overlays.drawModeBubble` (`render.ts:283`) |
| modes | tap synth | synth mode: T1 = engine page of the current synth sound; keys play the synth [M pp.6,11] | done | mode key → the synth slot's track becomes the live sound (`dispatch.ts` `selectMode` → `focus` + `mode` to the sinks: preview track, program change on a connected field); keys play the synth. slot ↔ track via `settings.slots` (`model.ts` `instrumentTrack`) |
| modes | tap drum | drum mode: T1 = drum engine page; keys play the kit [M p.35] | done | as synth: drum slot → T1 (default slots); keys play the kit with drum voices |
| modes | tap tape | tape mode: T1–T4 = tracks, 1–8 = tricks, edit keys active [M p.39] | done | tape mode: T1–T4 pick the tape track, 1–8 are the tricks, lift / drop / split edit the tape model (`src/device/tape/`, B3/B4); see K |
| modes | tap mixer | mixer mode: T1 mixer, T2 eq, T3 master fx, T4 master out [M p.43] | done | the view switches; every page acts and is heard (see L, B8) |
| modes | shift + synth / shift + drum | revert preset: discard edits and go back to the saved preset [M p.41] | done | `presets/live.ts` `revert`: the slot's saved version (the last load / save / its state before the first edit) comes back, heard at once; cc 63 to a connected field |
| modes | shift + tape | tape browser (tape style, rename, load, new, erase) [M p.42] | done | the tape browser (`io/tapes.ts`, `scr/tapes.ts`): 8 tapes, blue style, ochre tape; taps rename / load / new / erase (see K) |
| modes | shift + mixer | sound path screen (synth/drum → fx → tapes → mixer → eq-bus → fx-bus → master → amp/headphones; a warning when a level is 0) [M p.46] | done | the sound path (B8, see L) |
| tracks | tap T1–T4 (synth/drum) | T1 engine, T2 envelope, T3 fx, T4 lfo [M p.7] | done | `st:238` + `SOUND_PAGES` |
| tracks | tap T1–T4 (tape) | select tape track 1–4 [M p.39]; a tap switches without soloing [FW 1.2.5] | done | `model.tape.track` + the big numeral; a tap never solos (holding does, see K); recordings land on it (B3) |
| tracks | tap T1–T4 (mixer) | mixer / eq / master fx / master out [M p.43] | done | `st:237` + `MASTER_PAGES` (`st:589`) |
| tracks | tap T3 again (synth/drum) | toggle the patch effect on/off [M p.23] | done | on the fx page T3 toggles the slot bypass (`presets/live.ts` `toggleFx` → `setFxBypass`); the FX OFF pill shows; stored as `preset.fxOn` |
| tracks | tap T4 again | toggle the lfo on/off [M p.29] | done | lfo on / off, heard (B9, see H) |
| metronome | tap metronome | tempo screen [M p.52] | done | the tempo page; the metronome is heard (B8, see N) |
| sequencer | tap sequencer | toggle the selected sequencer on/off [M p.47] | done | the live mode's selected sequencer on / off (`seq/index.ts` `press`); on shows its screen, off goes back to the mode's page. a first press picks pattern (synth) / finger (drum) |
| sequencer | shift + sequencer | sequencer browser; blue scrolls, a tap or a sequencer press enables [M p.47] | done | the p.47 list (`ARPEGGIO … TOMBOLA`, the dots icon) in the browser grammar; blue scrolls, a blue tap or the sequencer key selects + enables, any other key leaves it |
| input key | tap input (mic) | toggle the input source on/off; in the sampler, prepare to sample [M p.54] | done | the selected input on / off, heard through the live sound's track (its effect, fader; recordable to tape); out-to-in is never monitored (feedback). in the sampler: the recording screen (`io/source.ts`, `io/sampling.ts`). the microphone is asked for only here / when the mic source is picked |
| input key | shift + input | input screen [M p.54] | done | `scr/io.ts` `drawInput` (p.54): the four sources, gain, threshold slider, level, TRIG |
| output key | tap output | output screen (mixdown / fm transmit) [M p.55] | done | the mixdown page (`scr/io.ts` `drawOutput`, p.55), see O |
| output key | shift + output (com) | com screen; shift+com again returns [M p.57] | done | the com page (p.57); shift + output again (or a mode key) returns, see P |
| blank key | tap the blank key (left of help, top row) | no documented function | n/a | `shot` in `layout.ts:112` |
| arrows | tap ← / → (synth/drum) | octave down / up [M p.40] | done | synth: `model.octave.synth` ±1 (−4..4), the keys play that octave, an octave pill shows the new value for 0.9 s (our drawing: the manual draws none). drum mode: the kit keeps its keys |
| arrows | tap ← / → (tape) | rewind / fast-forward [M p.40] | done | a tap moves one bar; held, the head winds on / back continuously, speeding up, reels spinning with the ▶▶ glyph (`tape/player.ts` `startRun('wind')`); let go: playback resumes there if it was playing |
| arrows | shift + ← / → (tape) | jump between beat markers; sends SPP when jumping [M p.41, FW 1.7.0] | done | the previous / next marker at the tape grid resolution (shift + ■), `transport.seek` re-sends song position to a connected field (`tape/gestures.ts` `seekGrid`) |
| arrows | shift + ← / → (synth) | pitch bend down / up *(og, verify)* [OG shift-key] | done | pitch bend while held, springs back on release (`audio/sound.ts` per-track bend source on every oscillator), scaled by the preset's bend range (play mode page). *(og, verify)* |
| transport | tap ▶ | play the tape [M p.40] | done | `dispatch.ts` `devicePlay`: starts the transport (the loaded song, else the library's current one); a running tape session is never restarted (boot.ts guard). no song at all: the deck still answers visually |
| transport | tap ■ | stop [M p.40]; while editing, centre the take under the head *(og)* | done | `deviceStop`: stops the transport, disarms, ends a recording / count-in / reverse run; centring a take while editing *(og)* is not implemented |
| transport | ●, record / play / stop "always active" in all modes [M p.39] | record from any mode | done | ● works in every mode (`tape/gestures.ts` `press`): it records the live sound (the current synth / drum sound) into the selected tape track |
| transport | hold ● + play keys | records the played notes to the selected track at the head [M p.39] | done | stopped: the tape starts with the first key while ● is held, the key sounds again once it rolls so the take has it; letting go of ● ends the take and stops the tape. the take is real audio (an AudioWorklet captures the sound after its effect, `tape/recorder.ts`), placed exactly where the transport was |
| transport | ● + ▶ | start recording *(og)* [OG tape-mode] | done | records until ■ (or ● again); playing: a tap on ● punches in (latched), a held ● punches out on release |
| transport | shift + ● | arm recording: the deck turns red and waits [M p.41] | done | arms `model.tape.armed`; the deck turns red (`mo.shiftGestures`); ■ disarms |
| transport | ▶ while armed | count-in at the current tempo, then record [M p.41, FW 1.6.0]; counts *up* since [FW 1.6.9] | done | one bar of count-in at the tape tempo, counting up 1…4 in the count-in pill, a rim click per beat, then the recording starts (`tape/gestures.ts` `countIn`); the count-in can be turned off (`tape/store.ts` `setCountInOn`, no settings screen yet: B11) |
| transport | armed + external midi start | recording starts on midi start [FW 1.4.2] | done | midi start while armed presses ▶ (count-in, then the recording), gated by com → sys → midi → CLOCK in (`io/midiin.ts`) |
| transport | hold ● + press a note key | sends midi start when playback starts [FW 1.6.9] | done | hold ● + a key starts the tape; the midi out sends tempo (cc 80), then start (0xfa) 1 ms before the downbeat, then the 24 ppqn clock, never continue from the top (`tests/midisync.test.ts` checks the order and timestamps through a fake web midi port) |
| transport | shift + ▶ | play in reverse [M p.41] | done | reverse play from the head (`startRun('reverse')`): notes back to front, recorded takes reversed, ◀ glyph; this play only (trick 5 latches the direction) |
| transport | shift + ■ | tape grid resolution (1 bar … 1/8 note) [M p.41] | done | steps 1 bar → 1/2 → 1/4 → 1/8 (`model.tape.grid`); the ruler draws the markers, shift + ← / → jump between them |
| transport | ■ + ← / ■ + → | jump to tape start / end of the last take *(og)* | done | chord → `jump` action (screen + cc 84/85 to a connected field, like the show) + `transport.seek` to start / end |
| edit keys | tape + ← / tape + → | tape undo / redo, 7 stages [M p.40, FW 1.7.0, NOW] | done | 7-stage undo / redo of every tape edit and recording (`tape/store.ts` `undo` / `redo`); the UNDO pill shows on undo |

### C. presets (synth and drum)

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| presets | tap 1–8 (synth/drum) | load the sound in preset slot n (engine + envelope + fx + lfo) [M p.9] | done | `dispatch.selectSlot` → `presets.afterSelect`: the slot's preset (engine, envelope, effect + on/off, lfo, play mode) becomes the live sound on its track — a mapped slot's track, else the mode's last track; program change for mapped slots. unmapped slots start with a factory preset (`music/presets.ts`, our names) |
| presets | shift + 1–8 | preset browser: blue = engine type, ochre = preset; confirm [M p.9] | done | `presets/browser.ts`: the manual's list (13 engines + SNAPSHOT + USER, presets in ochre); blue = engine, ochre = preset, one row per detent with the lcd's ghost frame; loads as it moves so the keys play what is under the cursor. drum mode lists DBOX / DRUM + kits, and a kit loads its 24 keys (B10, `drum/kits.ts`) |
| presets | confirm in the browser | 1–8 again / T1 / a blue tap [M pp.11,35] | done | 1–8 again (the browser's slot), T1, or a blue tap close it; any other key closes it and acts |
| presets | hold 1–8 for 2 s | save a snapshot to the 'snapshot' folder, named by date [M p.10] | done | `hold` at 2 s → `presets/store.ts` `addSnapshot`: named by date ("MMDD HHMM"), listed in the SNAPSHOT folder, persisted; the SAVING overlay (p.10) shows over the screen |
| presets | shift + drop (synth/drum) | randomize the loaded preset [M p.9]; random preset generator [FW 1.6.0] | done | `presets/pure.ts` `randomized`: new engine knobs, a playable envelope, new effect params (engine / fx / lfo choice kept); heard at once; cc 62 to a connected field. shift + synth / drum undoes it |
| presets | shift + T1 in the preset browser | create a user folder [M p.10] | done | `presets/folders.ts` `createFolder`: a new user folder ("USER 2", "USER 3" …), listed in the blue list in the alphabetical order of p.10 (… SAMPLER, SNAPSHOT, STRING, USER, USER 2, VOCODER); the cursor lands on it, NEW in the gutter; per mode; persisted (localStorage `field-lab-user-presets`) |
| presets | lift / drop in the browser | copy / paste presets between folders [M p.10] | done | lift = copy the preset under the cursor (any folder, factory ones too; COPY); drop = paste it into the user folder under the cursor (USER or a custom folder; a taken name gets " 2"; PASTE), refused elsewhere (USER ONLY). browsing a user folder loads its preset, so the keys play it |
| presets | T1–T4 + encoders in the browser | rename / delete user presets and folders (delete only empty folders) [M p.10]; longer names [FW 1.6.7] | done | T2 = name the preset (user folders and snapshots), T3 = name the custom folder, T4 twice = delete the preset / an empty custom folder (NOT EMPTY otherwise; the row turns red between the presses, a turn disarms), T1 confirm, shift + T1 new folder. naming: blue moves the letter cursor, ochre turns the letter wheel (space, A–Z, 0–9, -), the same T / T1 / any tap finishes; names up to 16 [FW 1.6.7], long ones shrink to fit the bar. the naming row is drawn in the p.10 list grammar (the letter under the cursor inverted, blinking; NAME in the gutter) *(inferred: the manual names T1–T4 + encoders but not which does what, and draws no naming screen)* |
| presets | delete snapshot patches | [FW 1.2.5] | done | T4 twice on a snapshot in the SNAPSHOT folder deletes it (`store.ts` `deleteSnapshot`, persisted); T2 renames one |
| presets | shift + T1 shows user samples | user sample list in the synth browser [FW 1.1.2] | done | the engine browser (shift + T1) shows, under SAMPLER, an ochre list: BUILT-IN + every user sample (sampled, dropped, tape clips; IndexedDB). ochre picks one and it is the sampler's sample at once (heard: the track's sound spec carries it) *(inferred placement)* |
| presets | per-slot state survives power cycles | everything is saved automatically [M p.5] | done | presets, slots, octave, velocity, tempo (localStorage, as before) + the tape, its recordings, clipboards, mixer, loop / speed / head and the 8 tapes (IndexedDB, `tape/save.ts`) come back after a reload or a power cycle |
| presets | midi cc 62 / 63 | randomize / reset patch [MIDI] | done | sent as before; received: randomize / revert the live sound (`io/midiin.ts`) |

### D. synth mode: engines

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| synth | shift + T1 | engine browser; blue scrolls; T1 or a blue tap confirms; only the engine changes (not envelope/fx/lfo) [M p.11] | done | the engine browser (`presets/browser.ts`): blue scrolls the 13 engines, T1 or a blue tap confirms, only the engine changes (`setEngine`); the show's walk animation is kept for show swaps only |
| synth | turn B/O/G/R on the engine page | the engine's 4 parameters (see rows below) | done | local twists move the preset's engine knob and the sound follows live, held notes too (`presets.pageTurn` → `audio.setSound`; voices' live hooks, `audio/engines.ts`); cc 46–49 to a connected field. the show's own cues keep the track semantics (blue tone · ochre character · gray fx amount · orange envelope) |
| synth | turning shows the value pop-up | cream pop-up with the parameter name and value for cluster, digital, dr wave, fm, … [M pp.13–16] | done | audit: the manual marks "show pop-up" on digital (p.13), dr wave (p.15) and fm (p.16), all four knobs; amp's "show value" (p.12) is the amp screen's own big numeral (amp has no voice, see the amp row). plain turns raised it already; shift (fine) turns didn't (the page memory never moved), fixed in `presets/index.ts`; checked in the browser for 3 engines × 4 knobs × plain / shift |
| synth/amp | B volume · O compressor · G tone · R overdrive [M p.12] | external input through the synth path [FW 1.6.0] | done | `amp` is a `SynthEngineId`, first in the engine browser, 5 factory presets (clean, crunch, fuzz, bass amp, spring room). while it is the live synth sound the input bus runs through `audio/amp.ts` (compressor + make-up → tilt eq → asymmetric soft clipper + cabinet band → volume) into the track's voice input: its effect, fader, the master, ● records it (`device/amp`). keys play nothing on the amp *(inferred)*; the knobs are live |
| synth/amp | input key + blue | pick the amp's input source; input again confirms [M p.12] | done | on the amp (synth mode) the input key opens the input screen (STEREO · 96,25 · USB · OUT–IN, gain, trig as drawn on p.12), blue picks the source, input again confirms; the mic is asked for inside that gesture (or the first gesture made with the amp live), never on load |
| synth/amp | T2 on the amp screen | tuner [M p.12] | done | the tuner pedal as drawn: note letter (♯ mark), cream ball on the ♭–♯ arc at ±50 cents (ring when within 3), the ramp to tune toward lit; pitch detected on the raw input (yin, `audio/pitch.ts`, 40–1500 Hz, every 40 ms) |
| synth/cluster | wave number · wave envelope · spread · unitor [M p.13] |  | done | `audio/engines.ts` cluster: 1–6 stacked waves · the upper waves swell in one after another · detune spread · interval stacking (unison → octaves / fifths); live |
| synth/digital | wave shaper · octave · detune & ring · digitalness/modulation [M p.13] |  | done | saturating shaper drive · osc 2 −2..+2 octaves · detune then ring mod · crushed copy crossfade |
| synth/dimension | waveform · modulation · filter cutoff · resonance [M p.14] |  | done | saw → square table · three-voice spread + drift · lowpass cutoff · resonance; live |
| synth/dna | filter · wave number · wave modifier · noise [M p.14] |  | done | lowpass · one of 16 seeded 'cpu' tables · crossfade to a second table · band noise |
| synth/dr wave | wave type & length · filter · phase · chorus (pop-ups) [M p.15] |  | done | 8 tables · lowpass · phase-shifted copy subtracted (a moving comb) · detuned chorus copy; live |
| synth/dsynth | B waveform · O envelope · G cross mod · R frequency; shifted: osc 2 waveform/envelope + filter cutoff [M p.15] |  | done | a synth-mode voice now (`ENGINES.dsynth`): osc 1 wave · pitch envelope · osc 2 → osc 1 fm · osc 2 ratio; shift + turn: osc 2 wave · osc 2 decay · osc 2 level · filter cutoff (`preset.alt.engine`) |
| synth/fm | fm amount · frequency · topology · detune [M p.16] |  | done | index (decaying) · modulator ratio 0.5–7 · four topologies (single, parallel, chain, additive) · detuned second carrier |
| synth/phase | phase shift · distortion · phase filter · phase tilt [M p.16] |  | done | saw minus its phase-shifted copy (pulse width) · drive · resonant lowpass · filter zap depth |
| synth/pulse | filter · amplitude · second pulse · modulation [M p.17] |  | done | lowpass · pulse width · second pulse level + interval · vibrato / am depth |
| synth/string | tension · decay · detune · impulse [M p.18] |  | done | brightness + attack sharpness · string decay · second string detune · pick strength / brightness |
| synth/voltage | modulation · ground noise · phase filter · detune [M p.18] |  | done | vibrato depth · mains hum + hiss · resonant lowpass · second saw detune |
| synth/vocoder | waveform · formant · bands · mix; the carrier is a poly synth modulated by the selected input (not in-out); the input is shown top right [M p.19, FW 1.4.2] |  | done | waveform · formant · bands · mix; once the input is engaged (tap input / the input screen) each band's level follows the input through an envelope follower — the carrier speaks with the mic / radio / out-to-in (`audio/engines.ts` vocoder, `audio/inputbus.ts`); the input icon top right is not drawn |
| synth | per-engine audio parameter mapping | each knob changes the sound as named | done | `audio/engines.ts` (13 engines) + `audio/sound.ts`: every knob changes the sound, checked offline (each knob low vs high against a same-settings control, `dev` audit in the B5/B6 notes); seeded song sounds map the song's encoders onto the engine's knobs (`legacyParams`) |

### E. synth sampler and sampling

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| sampler | turn B/O/G/R | start · loop in · loop out · end [M pp.17,20] | done | start · loop in · loop out · end play a built-in sample of our own (`audio/engines.ts` sampler, AudioBufferSource with live loop points); the screen draws the same points |
| sampler | shift + turn B/O/G/R | direction · fine tune (finer) · loop fade · gain [M p.20] | done | direction (snaps forward / reverse) · fine tune ±1 semitone · loop fade (softens the loop) · gain ±12 dB; the header shows them (lit while shift is held) |
| sampler | tap any encoder | zoom in around that point (start / loop in / loop out / end); tap again to exit [M p.20] | done | zooms the panels to a fifth of the sample around that marker with an overview strip on top; the same tap goes back (`presets.encoderTap`, `scr/engines/sampler.ts`) |
| sampler | play keys | chromatic: plays from start, loops the region if enabled, plays to end on release [M p.20] | done | plays from start, loops the loop region while held, plays on past it after release |
| sampling | input key in the sampler | prepare to sample; choose microphone [M p.21] | done | with the sampler (or a drum sampler kit) as the sound, the input key opens the recording screen and readies the selected input (the mic is asked for here) |
| sampling | G / R on the record screen | threshold / gain [M p.21] | done | gray threshold, orange input gain (shared with the input screen) |
| sampling | hold any key while sound comes in | records into the sampler; release, then play [M p.21] | done | hold a key: records (up to 20 s, from where the input passes the threshold); let go: the preset's sample, played from that key (`audio/samples.ts`, kept in IndexedDB). tested with chrome's fake device, never a real mic |
| sampling | out-to-in (resample) source | sample the device's own output [M p.54] | done | OUT–IN = the master output (after everything) as the input |
| sampling | import samples via mtp/disk | aif/wav into synth/drum presets [M p.62, FW 1.3.2, 1.4.2] | done | browser equivalent: drop an audio file (wav / mp3 / flac / ogg, as the browser decodes it) anywhere on the page while the sampler / a drum sampler kit is the sound |
| sampling | recording screen | live waveform, threshold line, gain [M p.21] | done | STANDBY (keyboard capsule, mic tile) and RECORDING! over the seconds ruler (p.21); our threshold meter under STANDBY |
| sampler | hold a key then drop | place the lifted tape clip on the sampler *(og, verify)* | done | our gesture: drop on the sampler page puts the lifted tape clip in the sampler as audio. Recorded takes are copied as they are. A clip with song takes is first rendered offline with the sound it plays with (`io/export.ts` `bounceClip`) |
| sampler | snapshot stored as audio | snapshot presets are audio files [M p.62] | done | hold 1–8 for 2 s: the snapshot also gets its sound as audio, kept in IndexedDB like user samples (`Snapshot.audio`). For a synth engine that is one held c4 rendered offline with the preset's effect. For dbox it is the 24 keys in turn (12 s). A sampler snapshot keeps its sample and a drum sampler snapshot keeps its recording, and loading either plays that stored audio back (`preset.sample` / `kit.source = user:<id>`). The files leave through mtp (`snapshot/synth | drum/<name>.wav`). *(inferred: on the field, loading a synth snapshot loads its patch, so the same is done here)* |
| sampler | loop on/off in the sampler | (part of the direction/loop settings) | done | the direction knob (shift + blue) has four detents: ▶ loop · ▶ once · ◀ once · ◀ loop. loop off plays start → end once (a gate closes at the end marker at the note's rate) and drops the loop wedge + dims the loop markers; ▶\| / \|◀ in the header. B6 presets (forward / reverse) keep looping. rendered offline: loop on sustains (rms 0.10 at 1.7–2.3 s), once is silent after the end marker *(inferred: the manual only says "loop a section if enabled")* |
| sampling | mic level meter top-right leds | [M p.4] | n/a | |
| sampling | input safety system setting | [FW 1.6.0] | done | com → sys → system → INPUT: a limiter on the input (`InputBus` safety) |
| sampling | sample into the drum sampler | the same flow in drum mode | done | the same flow in drum mode: the recording becomes the kit's, spread over the 24 keys (`io/sampling.ts` `userKit`), every key editable as before |
| sampler | fine tune shifted further | "finer tune" [M p.20] | done | shift + tap ochre = finer tune on / off: the shifted ochre then moves a twentieth as far (1 cent per 0.1 of travel instead of 20); the header reads TUNE +34 (56) like p.20 (cents, then hundredths, the brackets lit while finer is on). heard: the source's detune (rendered: +50 cents → 262 → 272 Hz) *(inferred: p.20 lists "finer tune" as the shifted ochre tap)* |

### F. envelope (T2)

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| envelope | turn B/O/G/R (synth) | attack · decay · sustain · release [M p.22] | done | attack · decay · sustain · release of the preset drive the preview adsr (`audio/sound.ts` `adsrOf`), held notes keep theirs; cc 50–53 to a connected field |
| envelope | hold shift on the envelope page | play mode page [M p.22] | done | `scr/presets.ts` `drawPlayMode`: PLAY MODE / PORTAMENTO / BEND RANGE / VOLUME rows in the encoder colours, positions measured off p.22 |
| envelope | shift + B | play mode: poly / mono / legato / unison | done | poly / mono (retrigger, last-note priority) / legato (one voice glides) / unison (three detuned stacks, mono) in the preview (`engine.ts` `monoOn`) |
| envelope | shift + O | portamento | done | portamento 0–99: glide time between notes (all modes) |
| envelope | shift + G | bend range | done | bend range 1–12 notes for the arrow pitch bend |
| envelope | shift + R | patch volume | done | patch volume (10 = unity) |
| envelope | rider dot per note | (screen detail) a dot travels the curve for each note | done | `env.ts` |
| drum env | turn B/O/G/R (drum) | transient processor: attack · gain · release · timing [M p.38] | done | `env.ts` draws it; every hit of a loaded kit runs through it (`audio/drumkit.ts` `transient`, scales in `drum/kits.ts` `drumEnvelope`): attack = a sharp boosted transient → a soft swell, gain ±12 dB, release = the tail, timing = how long the body holds before the release |
| envelope | midi cc 50–53 | env a/d/s/r [MIDI] | done | sent as before; received onto the live sound's envelope (`io/midiin.ts`) |
| envelope | per-preset storage | the envelope belongs to the preset [M p.9] | done | `preset.params.envelope` + the play mode fields, per slot |

### G. effects (T3, synth/drum; also the master fx)

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| fx | tap T3 | fx page of the current sound [M p.23] | done | `st:238` + `scr/fx.ts` hosts the 10 effect screens |
| fx | tap T3 again | toggle the effect on/off (one effect at a time) [M p.23] | done | toggles the slot bypass; FX OFF pill; stored per preset (`fxOn`) |
| fx | shift + T3 | effect browser; blue scrolls; T3 confirms [M p.23] | done | the effect browser (FX icon + the ten effects), blue scrolls, T3 or a blue tap confirms; the effect starts at its defaults |
| fx | turn B/O/G/R | the effect's 4 params | done | local twists move the focused track's effect params (`encoder` cue, page fx → `audio/mapping.ts` `setFxParam`), cc 54–57 to a connected field; the screen follows the slot |
| fx/cwo | frequency · delay · feedback · sideband [M p.23] | | done | worklet + screen; local twists reach the slot (B2) |
| fx/delay | range · speed · feedback · level [M p.24] | | done | worklet + screen; local twists reach the slot (B2) |
| fx/fazer | frequency · feedback · speed · depth [M p.24] | | done | worklet + screen; local twists reach the slot (B2) |
| fx/grid | x size · y size · z feedback · mix [M p.25] | | done | worklet + screen; local twists reach the slot (B2) |
| fx/mother | distance · gate · color · mix [M p.25] | | done | worklet + screen; local twists reach the slot (B2) |
| fx/nitro | frequency · filter follow · feedback · frequency [M p.26] | | done | worklet + screen; local twists reach the slot (B2) |
| fx/phone | tone · gsm · baud · telemetry [M p.26] | | done | worklet + screen; local twists reach the slot (B2) |
| fx/punch | frequency · punch · rounds · power [M p.27] | | done | worklet + screen; local twists reach the slot (B2) |
| fx/spring | tone · turns · damping · mix [M p.27] | | done | worklet + screen; local twists reach the slot (B2) |
| fx/terminal | rate · bits · model · mix [M p.28, FW 1.5.0] | | done | worklet + screen; local twists reach the slot (B2) |
| fx | shift + turn / tap on fx pages | (effect-specific secondary functions, if any) | done | shift + turn = fine (a tenth of the travel, heard, stored in the preset) on the sound's fx page (T3) and the master fx page [M p.8 "shift … fine tuning", OG §18.2]; neither guide gives any of the ten effects a shifted layer or a tap function, and none exists on the device, so taps do nothing (as before) |
| fx | mixer → T3 master fx | the same effects on the main mix; not recorded to tape, only in mixdown [M pp.23,44] | done | mixer T3: local twists move the master effect (or the built-in master fx) through the `masterFx` page cue; cc 70–73 to a connected field |
| fx | shift + T3 in mixer | master fx browser | done | the master effect browser (B8, see L) |
| fx | T3 again in mixer | master fx on/off | done | master effect on / off (B8, see L) |
| fx | midi cc 54–57 / 70–73 | patch fx / master fx params [MIDI] | done | sent as before; received: the live sound's effect params / the master effect (preview only, not echoed out) |
| fx | per-preset fx storage |  | done | `preset.fx`, `fxOn`, `params.fx`; a loaded preset sets the slot |

### H. lfo (T4)

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| lfo | tap T4 | lfo page [M p.29] | done | the preset's lfo (`scr/lfo.ts`), its knobs from the preset (B9 `device/lfo`), heard on the live sound |
| lfo | tap T4 again | lfo on/off [M p.29] | done | `preset.lfoOn` toggles, LFO OFF pill; off = the modulation stops and everything returns to the preset |
| lfo | shift + T4 | lfo browser [M p.29] | done | the lfo browser (ELEMENT … VELOCITY), T4 or a blue tap confirms; the page draws the chosen lfo |
| lfo/random | B speed · O amount · G destination (engine/envelope/fx/main) · R parameter [M p.29] | | done | sample and hold per tempo-synced period (`lfo/pure.ts`); the destination block sways, the PARAM tag names the parameter |
| lfo/element | B source (g-force, mic/line/radio/usb, envelope, sum) · O amount · G destination · R parameter [M p.30] | | done | g-force (tilt), mic (getUserMedia, asked for when picked), envelope (the track's own level), sum |
| lfo/element | g-force: tilt the unit to modulate [M p.30] | | done | DeviceOrientation where there is a sensor (iOS asks inside the knob gesture); otherwise the mouse's x across the window stands in; the G disc tilts |
| lfo/element | external source configured on shift+input; radio tunable [M p.30] |  | done | once the input is engaged, MIC / SUM read the selected input (mic / line, the radio, out-to-in) instead of asking for the mic (`lfo/sources.ts` `setExternalLevel`) |
| lfo/midi | cc 1–4 from external gear → 4 destinations; encoders assign the destinations; shifted = the 4 parameters [M p.31] | | done | cc 1–4 on any channel from the midi input set the parameter outright (main: centred); the blocks show each destination, labels the parameters |
| lfo/tremolo | B speed · O pitch amount (±) · G volume amount (±) · R envelope [M p.32] | | done | free speed 0.1–25 hz; ±1 semitone vibrato into the voices' bend source, volume through the track's lfo gain; R = fade-in after the note |
| lfo/tremolo | shift + B | fine speed [M p.32] | done | ± half an octave |
| lfo/tremolo | shift + R | shape: sine / saw / exp / square / blip [M p.32] | done | the SHAPE tag names it for a moment |
| lfo/value | B speed · O amount · G destination · R parameter; synced to note trigger or free in tempo [M p.33] | | done | tempo-synced, restarts on each note (free before the first) |
| lfo/value | tap B | lfo shape: square / ramp / saw / sine [M p.33] | done | |
| lfo/value | shift + B | fine speed [M p.33] | done | |
| lfo/velocity | B destination amount · O volume amount · G destination · R parameter [M p.34] | | done | the last note's velocity (constant until the velocity modes, B12) |
| lfo | negative amounts invert the shape [M p.32] | | done | tremolo's bipolar amounts |
| lfo | destinations list by module (engine/env/fx/main) | | done | engine (the engine's four knobs, named), envelope (adsr), fx (the effect's params), main (volume, pitch, pan, tone) |
| lfo | midi cc 58–61 | lfo params [MIDI] | done | received onto the live preset's lfo knobs |
| lfo | per-preset lfo storage |  | done | `preset.lfo` / `lfoOn` / `params.lfo` / `alt.lfo` (shape, fine, midi parameters) |
| lfo | modulation visible on the target page | (target knob wobbles on other pages) | done | the engine / envelope page knobs follow the modulated values; the fx page reads the slot's live params |
| lfo | the lfo affects audio | | done | a ~60 hz control loop (worker clock) with ramps (`lfo/runtime.ts`), only while the device's own sound plays the track |
| lfo | tempo-synced lfo rates follow bpm [M p.52] | | done | random / value follow the transport's tempo |
| lfo | bend / crank lfos (original OP–1 only) | not on the field | n/a | `LfoId` keeps them (`types.ts:63`); don't expose them |

### I. drum mode

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| drum | tap drum | drum mode; T1–T4 = drum engine / drum envelope / fx / lfo; 1–8 = kit slots [M p.35] | done | drum mode, the drum slot's track is the live sound; T1–T4 pages as in synth mode |
| drum | shift + 1–8 | kit browser (drum engines + kits per engine); 1–8 again confirms [M p.35] | done | the B5 browser in drum mode (DBOX / DRUM / SNAPSHOT, kits in ochre); a kit loads its 24 keys as the cursor moves (`presets/pure.ts` `fromKit` → `drum/kits.ts`), heard at once; 7 dbox + 7 drum sampler kits, all ours (names, knob settings, synthesized recordings) |
| drum | play keys | 24 keys = 24 kit sounds (notes 53–76) | done | keys play the kit (`dispatch.ts` `playKey`: the key's drum voice, notes 53–76) whenever drum mode has the sound |
| drum sampler | tap a key, then turn | the key becomes the edit target; set its in point, then out point; tap the same key again to confirm [M p.36] | done | a key in drum mode selects it (`drum/index.ts` `keyDown`; keys played by the show / a song select too, like the original's view); the same key again confirms (the key name and markers flash cream — our drawing) |
| drum sampler | turn B/O/G/R | tuning · in point · out point · play mode [M p.36] | done | per key (`drum/kits.ts` `editSamplerKey`): tuning ±24 semitones (one per detent), in / out anywhere on the recording (in < out), play mode →\| to the end · gate · loop (gate / loop released by the key: `isGated`); `scr/engines/sampler.ts` `drawKitSampler` draws the key's part, header and markers from the data |
| drum sampler | shift + turn | direction · panning · fade amount · gain (play mode ↔ sound level, *og*) [M p.36] | done | direction (snaps ▶ / ◀, plays the reversed recording), pan ±1, fade 0–9 (as an attack fade-in or a release fade-out, the wedge drawn on the panels), gain −18..+12 dB; the shifted header (p.36) shows them |
| drum sampler | tap O or G | zoom on the in or out point; tap again exits [M p.36] | done | ochre / gray tap zooms the panels onto that point (eased), tap again (or another key) goes back |
| drum sampler | shifted zoom | fine tuning · in zoom · out zoom [M p.36] | done | blue tap = fine tuning (cents, ±50, the tuning's cents underlined); in the zoomed view the in / out points move 20× finer |
| drum sampler | channel mode | stereo L+R or stacked A+B [M p.36] | done | shift + tap ochre: stereo → stacked A → stacked B per key; our recordings carry two takes (L = A, R = B, a variation), so stacked gives two sounds per key; the panels read A / B, the unused one dims |
| drum sampler | attack / release per key | [M p.36] | done | shift + tap gray: the key's fade is an attack (fade-in) or a release (fade-out at its end; also the release time of gate / loop keys) |
| drum sampler | choke groups | micro fade-out when choking in the same group [FW 1.6.2] | done | per key, groups 1–4 (dbox too); a hit kills the other keys of its group with an ~8 ms fade (`KitPlayer.play`). the hats start in group 1. **our gesture:** shift + tap orange cycles the selected key's group (the manual names no control); a small G1–G4 under the key name |
| dbox | turn B/O/G/R | osc 1 pitch · waveform · envelope · cross mod [M p.37] | done | per key (`audio/drumkit.ts` `dbox`): pitch 30 Hz–7.7 kHz, waveform sine / square / saw (+ noise at the top, ours), envelope SHORT (with a pitch drop) → LONG DECAY → ATTACK, mode 0–7 (mix, ring, fm, deep fm, am, noise, ring + fm, metal — our meanings for the manual's numbers); `dsynth.ts` draws the key's values |
| dbox | hold shift + turn | osc 2 pitch · waveform · envelope · filter cutoff [M p.37] | done | osc 2 pitch as a ratio of osc 1 (1/8 · 1/2 · 1/1 as the FREQ marks), its waveform and envelope, the low-pass cutoff (the filter disc's pointer follows it) |
| dbox | each key a unique sound | every key has its own settings [M p.37] | done | 24 keys per kit, each its own eight values (kicks, snares, hats, toms, cymbals, perc, fx…); the selected / hit key lights blue on the mini keyboard |
| drum | per-kit fx / lfo | same as synth [M p.35] | done | effect and lfo are the drum preset's, both heard (B9 merge: the lfo runs while the kit is on the track) |
| drum | drum sequencer memory | separate from synth [M p.47] | done | drum mode has its own seven sequencers and selection (`seq/store.ts`); finger (drum) starts with three beats |
| drum | midi cc 46–49 | drum key settings [MIDI] | done | received: the selected key's knobs (a turn by the difference through the B10 editor) |
| drum | program change 8–15 | drum slots 1–8 [MIDI] | done | received: drum mode + that slot (`io/midiin.ts` `onProgram`; 0–7 the synth slots) |
| drum | drum sampler from tape lift | drop a lifted clip onto a key *(og, verify)* | done | drop on the drum sampler page: the lifted clip becomes the kit's recording over the 24 keys (our gesture) |
| drum | velocity to drums | velocity modes apply [FW 1.3.2] | done | keys play drums at the strike's velocity too |

### J. keyboard (musical keys)

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| keys | press a key | plays the current sound (synth or drum) in synth, drum, tape and mixer modes | done | plays the live sound of the current mode (synth or drum, set by the mode keys) in every mode, through the sinks; light-up done |
| keys | octave ← / → | shift the octave by ±1 (on-screen indicator) [M p.40] | done | synth mode: ±1 octave, heard on the keys, the octave pill shows it |
| keys | velocity | off / soft / hard [FW 1.3.2] | done | see A (key velocity) |
| keys | sustain (midi cc 64) | [MIDI] | done | held: note offs of the device's keys wait until it lifts (`io/midiin.ts` `deferOff`) |
| keys | pitch bend (midi) | [MIDI] | done | the arrows bend (shift + ← / →); midi pitch bend on the device channel bends the synth too |
| keys | key detune setting | com → T1 keyboard: velocity and detuning [M p.58] | done | DETUNE NOTES = how many of the octave's 12 notes are out of tune (same notes in every octave, a fixed scattered order), DETUNE CENTS = how far (−50..+50, sign = flat / sharp); every strike of a detuned note lands at a random point between in tune and the full amount *(inferred: the manual names the settings only)*; heard on the notes the device plays (keys, midi in, sequencers, mono / legato too), not on a song's own tape notes (`audio/keytune.ts`, `engine.ts` cueNoteOn / monoOn) |
| keys | play mode (poly/mono/legato/unison) | see the envelope section | done | see the envelope section (shift + B on the envelope page) |
| keys | keys in sequencer context | input into the active sequencer (see M) | done | while the live mode's sequencer is on the keys go to it (`seq/runtime.ts` `seqKey`), in every mode; keys it does not take (an empty pattern, finger's lower keys with no pattern running) play as usual |
| keys | keys light on the screen | screens react to notes (engine pages, rider dots) | done | `render.ts` `readHits` |
| keys | hold ● + key | record to tape (see K) / midi start [FW 1.6.9] | done | records to tape (see B. transport) |

### K. tape mode

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| tape | the tape screen | timecode, reels, head, transport glyph, input meter, bar ruler with the loop, 4 lanes of takes [M p.39] | done | `scr/tape.ts`, `scr/tape-lanes.ts` draw the device's tape model: the takes per lane, the loop points (line while the loop is on), grid markers, the take being recorded, edit flashes, solo / mute dimming, speed and record level |
| tape | turn B | scrub the tape; with a take centred, move it [M p.39, OG] | done | scrubs the head (one knob turn = 4 bars; while playing, jumps are batched every 70 ms) |
| tape | shift + turn B | slide a take until it meets another [M p.39] | done | slides the take under the head on the selected track until it meets a neighbour (one undo stage per gesture) |
| tape | turn B ("lift tape head") | lift the head for manual scrub-style movement [FW 1.2.5] | done | tap blue on the tape screen = the head lifts (drawn clear of the tape); blue then moves the tape by hand, heard as a scrub: recorded takes as overlapping grains at the hand's speed (reversed going back), the tape's notes as the head crosses them, pitched by the hand's speed; tap again / ▶ / ■ / ● / leaving the tape screen = down, a tape that was playing plays on (`tape/scrub.ts`). (inferred: the changelog only says "lift tape head with blue encoder") |
| tape | turn O | loop out point [M p.39] | done | moves the loop out point (`model.tape.loop.out`); with the loop on the transport loops there, step exact (`transport.setLoopSteps`) |
| tape | shift + turn O | loop in point [M p.39] | done | moves the loop in point |
| tape | turn G | tape speed (also while recording) [M p.39] | done | tape speed 25–200 %: the tape's tempo and pitch follow (`transport.setBpm`, the preview's tape detune), recorded takes play at the matching rate, the "NN%" readout. the detune bends the tape's own notes only: keys, the sequencer and auditions are built without it (`Kit.untaped`), so the live sound stays in tune, as on the device |
| tape | shift + turn G | tape speed % in fixed steps [M p.39] | done | speed in semitone steps (our step size; verify against the device) |
| tape | turn R | recording level [M p.39] | done | record level (`tape/store.ts` `recLevel`, the input meter mark), applied to the capture live |
| tape | shift + turn R | recording pan (pre-tape pan) [M p.39, FW 1.3.2] | done | record pan (a panner before the capture) |
| tape | hold shift on the tape screen | show the loop bpm (free mode) [FW 1.7.0] | done | free mode, loop on: a LOOP nnn.n BPM pill while shift is held (`io/pure.ts` `loopBpm`: the loop as whole bars nearest 120, our reading) |
| tape | tap T1–T4 | select track [M p.39] | done | selects the track (`model.tape.track`) |
| tape | hold T1–T4 | solo / monitor that track *(implied by [FW 1.2.5] "quick switch without soloing"; verify)* | done | solo while held: the other tracks are muted on the preview / a connected field, their lanes dim; let go: the mixer mutes come back |
| tape | shift + T1–T4 | mute track *(og/verify; in the mixer it is documented [M p.43])* | done | mute toggle, as in the mixer |
| tape | play keys with a track selected | the sound passes to the track meter, ready to record | done | the input meter shows the live sound at the record level; ● records it |
| tape | ● hold + play | record a take (red block grows at the head) | done | a red block grows on the selected lane from where the take began; on release the take is real audio on the tape |
| tape | overdub / punch-in over existing takes | records over the take under the head | done | a recording replaces what was under it on that track (one undo stage); while recording, the tape's own notes on the live sound's preview track stay quiet. with the loop on, each pass is its own take (the last pass stays; no layering) |
| tape | 6 min per track at 100 % | tape length [M p.39] | done | the tape ends at 6 minutes at the tempo (`tape/store.ts` `setTapeLimit` / `trimLanes`): recordings, drops and the head stop there |
| tape | lift (tap) | lift/erase the take under the head (or the loop region) to the clipboard [M p.40, OG] | done | the take under the head (or the loop region while the loop is on) goes to the clipboard and off the tape (`tape/store.ts` `lift`); flash over the lifted span |
| tape | drop (tap) | paste the clipboard at the head; repeatable; the head advances [M p.40] | done | the clipboard at the head, over what is there; repeatable, the head moves on past it when stopped |
| tape | split (tap) | split the take at the head [M p.40] | done | the take under the head becomes two (a splice on the lane) |
| tape | shift + lift | lift all 4 tracks (within the loop) [M p.41] | done | all four tracks within the loop (or the span of the take under the head) |
| tape | shift + drop | merge drop: drop all lifted tracks merged onto the current track using the clipboard mixer levels [M p.41, FW 1.5.0, FW 1.5.6] | done | every lifted track merged onto the selected one, each at its lifted mixer level (layers per take, `takes.ts` `merge`) |
| tape | shift + split | join two nearby takes on the same track [M p.41] | done | joins the take at the head with the next one when they are pieces of the same material (a gap between them fills back in) |
| tape | crossfades after lift/drop | short crossfades to avoid clicks [FW 1.6.0] | done | recorded takes fade in / out over 6 ms at every take edge, loop wrap and jump (`tape/player.ts`); note takes cannot click |
| tape | unlimited lift/drop length; clipboard survives power-off [FW 1.2.5] |  | done | any length; the clipboard (and the M1 / M2 clipboards) is saved with its recordings and comes back after a reload / power cycle |
| tape | lifting multiple tracks keeps mute/pan [FW 1.2.5] | | done | a lift keeps each track's level, pan and mute (`Clipboard.pans / muted`); a lifted clip dropped into the sampler mixes every lifted track at its level and pan, muted ones left out (`io/sampling.ts` `clipSample`); merge drop leaves muted tracks out too (inferred) |
| tape | tape + ← | undo (7 stages) [M p.40, NOW] | done | 7 stages (`tape/store.ts` `UNDO_STAGES`) |
| tape | tape + → | redo [M p.40] | done | redo until a new edit |
| tape | ← / → | rewind / fast-forward (reels spin) [M p.40] | done | see B. arrows: held = continuous wind with spinning reels |
| tape | shift + ← / → | jump between beat markers; while looping, move the loop *(og)*; sends SPP [M p.41, FW 1.7.0] | done | grid markers + song position (see B. arrows); with the loop on, the loop moves one loop length that way (never before the start, stops at the tape's end) and the head moves with it *(og)* |
| tape | ■ + ← / ■ + → | to start / end | done | chord (see B. transport) |
| tape | shift + ▶ | play reverse [M p.41] | done | see B. transport |
| tape | shift + ■ | tape grid resolution 1 bar … 1/8 [M p.41] | done | see B. transport |
| tricks | tap 1 (IN) | loop in point at the head [M p.40] | done | loop in at the head, drawn on the ruler (ring) |
| tricks | tap 2 (OUT) | loop out point [M p.40] | done | loop out at the head (dot) |
| tricks | tap 3 (loop) | loop on/off [M p.40] | done | the transport loops between the points, step exact (`transport.setLoopSteps`); without points, the bar under the head |
| tricks | shift + 3 | loop the current take *(og)* | done | loops the take under the head on the selected track |
| tricks | tap/hold 4 (break) | stop the tape; a loop keeps running in the background to stay in time [M p.40, OG] | done | while held the tape winds down and stays silent (preview tape stop, recorded takes slow down too); the transport runs on underneath, so letting go comes back in time |
| tricks | tap 5 (reverse) | change tape direction [M p.40] | done | latches the direction: playing forward → reverse play from the head; again → forward; stopped: the next ▶ plays that way |
| tricks | hold 6 (chop) | tempo-locked repeat [M p.40] | done | while held the beat under the head repeats, tempo locked (the preview's beat looper + the midi loop cue in tape routing) |
| tricks | 7 / 8 (memo 1 / 2) | memorize parameters: hold M while turning encoders, then hold M to recall; M1+M2 blends the two *(og detail)* [M p.40] | done | hold M and turn the tape encoders: stored (speed, record level, pan); hold M alone: recalled while held; both held: the blend (`tape/gestures.ts` memo). og detail, verify |
| tricks | lift/drop assignable to M1/M2 [FW 1.2.5] | | done | hold 7 (M1) / 8 (M2) + lift = that memo's own clipboard (shift + lift: all tracks); + drop / shift + drop = drop / merge drop it, repeatable; the main clipboard is untouched; saved like it. (inferred) |
| tricks | tricks in mixer mode | 1–8 are tape tricks in mixer mode too [M p.40] | done | 1–8 act as tape tricks in mixer mode too (`dispatch.ts` `press`) |
| tricks | lift/drop/split in synth/drum mode | (they don't act on the tape outside tape mode; in browsers they copy/paste) | done | fixed: lift / drop / split act on the tape only in tape mode; elsewhere they do nothing until B5 brings browser copy/paste |
| tape | count-in setting | system setting to disable the count-in [FW 1.6.9] | done | com → sys → system → COUNT IN |
| tape | metronome aligned to tape | [FW 1.7.0] | done | the metronome is a transport sink on the tape's step clock (B8) |
| tape | 8 tapes, switch instantly | [M p.39] | done | 8 tapes (`io/tapes.ts`): load keeps the other tape's takes, undo, loop, speed, mixer and style; new tapes are blank. session only (audio stays in memory) |
| tape browser | shift + tape | the list of tapes [M p.42] | done | `scr/tapes.ts`: the list, the style drawing (ours), the tape's lanes, RENAME / LOAD / NEW / ERASE |
| tape browser | T1 tape style · T2 rename · T3 load/new · T4 erase/delete [M p.42] |  | done | blue style, ochre tape; taps blue rename (blue cursor, ochre letter), ochre load, gray new, orange erase; T1–T4 do the same four |
| tape browser | shift + T3 | clone a tape [FW 1.5.6] | done | shift + T3 / shift + tap gray: the loaded tape cloned into the next empty slot |
| tape styles | studio / vintage / porta / disc mini | each colours the recording (speed / compression) [M p.42] | done | each style colours the tape's sound on the master (`Master.setTapeStyle`: wow / flutter, saturation, top end; studio = as before). our reading; the screen art doesn't change |
| tape | per-tape mixer settings | [FW 1.2.5] | done | levels, pans, mutes and the eq travel with each tape |
| tape | tape speed follows external clock (link orange) | [M p.52, FW 1.3.2] | done | midi sync + clock in: the song bpm follows the clock (smoothed 24 ppqn), so the tape (bpm × speed) and its recorded audio run at the clock's rate; a beat-by-beat phase trim (±4 %, a jump past 1.5 steps) keeps the tape on the clock's beats (tape speed 1:1; another speed on purpose is left alone) (`io/sync.ts`) |
| tape | midi cc 78, 82–88, 104/105 | rec level, prev/next bar, jump start/end, loop in/out/toggle, tape stop/play [MIDI] | done | received: record level, prev / next bar, jump start / end, loop in / out / toggle, stop / play (`io/midiin.ts`) |
| tape | (ours) tape trick peeks the tape screen from another mode | not a device behaviour | n/a | `st:580` `peekView`, show-mode only |

### L. mixer

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| mixer T1 | the mixer screen | 4 vu meters, pans, levels per tape track [M p.43] | done | `scr/mixer.ts` (vu ballistics, MUTE pill) |
| mixer T1 | turn B/O/G/R | track 1–4 level [M p.43] | done | level of tape track 1–4: `volume` action → preview fader, cc 7 to a connected field, the digits stay (`model.mixer.level`) |
| mixer T1 | shift + turn B/O/G/R | track 1–4 pan [M p.43] | done | pan (`pan` action → preview, cc 10; `model.mixer.pan`) |
| mixer T1 | shift + T1–T4 | mute track 1–4 [M p.43] | done | mute toggle (`mute` action → preview + note gate, cc 9; `model.mixer.muted`); MUTE pill and T key glow follow |
| mixer T1 | shift + tap an encoder | centre pan [FW 1.5.6] | done | centre pan |
| mixer T1 | shifted page | mute toggles per track (manual shifted labels) [M p.43] | done | a tap on B/O/G/R mutes / unmutes that track (B8 `device/mixer`) |
| mixer T2 | turn B/O/G | eq low / mid / high [M p.44] | done | eq low / mid / high on the preview master (`eq` page cue), cc 90–92; `model.mixer.eq` |
| mixer T2 | turn R | eq amount [M p.44] | done | scales every band around flat (`Master.setEqShape`; 0.82 = the song's eq as is, CLEAN = flat) |
| mixer T2 | shift + taps / shifted | toggle low / mid / high / eq on/off [M p.44] | done | tap B/O/G a band off (heard flat, OFF on the page, cc at the middle), tap R the whole eq (CLEAN lights) |
| mixer T3 | master effect page | the patch effects, on the main mix [M p.44] | done | shift + T3 the master effect browser (T3 / blue tap confirms), T3 again = master effect on/off (FX OFF); the page's knobs move its params (section G) |
| mixer T4 | turn B | master volume [M p.45] | done | B / O = master left / right as the page draws them (`Master.setOut`, out stage after the glue compressor) |
| mixer T4 | turn O / G | master left / right (balance) with stereo link [M p.45] | done | O = right; G = drive (the page's layout) |
| mixer T4 | turn R / shift + R | drive · release [M p.45] | done | G drive into the glue compressor (with makeup), R its release; the drive meters follow |
| mixer T4 | stereo link (shifted) | link or unlink L/R [M p.45] | done | shift + B/O moves both sides together (the SHIFT LOCK bracket) |
| mixer | shift + mixer | sound path screen [M p.46] | done | `scr/soundpath.ts`, our drawing: keys → seq/key → sound → fx (+mod) → track → eq (4 meters) → master fx → master out → speaker; dots run with the signal; any key closes it |
| mixer | sound path warning | a warning symbol when a critical level is 0 [M p.46] | done | flashing red triangles by the patch volume, track level / mute, an all-killed eq, master out at 0 |
| mixer | tape tricks in mixer mode | 1–8 [M p.40] | done | see K |
| mixer | memo in mixer | press mixer, T1–T4, hold M1, turn encoders *(og)* | done | in mixer mode hold 7 / 8 and turn any page's encoders: on release the memo keeps the mixer (levels / pans, eq bands + amount, master fx params, master out); hold 7 / 8 alone recalls it while held (heard: the tracks, the eq, the master effect, the out stage), both held = the blend *(og)* |
| mixer | per-tape mixer settings | [FW 1.2.5] | done | see K |
| mixer | midi cc 7/9/10 ch 1–4, 74–77, 90–92 | volume/mute/pan, compressor, eq [MIDI] | done | sent as before; received: track level / mute / pan on channels 1–4, the master compressor, the eq (preview only) |
| mixer | master compressor (cc 74–77) | interpolated master compressor settings [FW 1.1.2] | done | cc only (no page, as on the device): threshold · ratio · attack · release of the glue compressor (`Master.setCompressor`, `io/pure.ts` `compressorFromCc`; our scales, 64 ≈ rest) |

### M. sequencers

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| seq | tap sequencer | toggle the selected sequencer on/off; synth and drum have separate types and memory [M p.47] | done | `seq/index.ts` `press`; the type + on flag per mode in `model.ts` (`setSequencer`) |
| seq | shift + sequencer | sequencer browser; B scrolls; a B tap or the sequencer key enables [M p.47] | done | `seq/index.ts` (browser), drawn by `scr/browser.ts` with the dots icon |
| seq | sequencer runs with the tape / tempo | note data played from the sequencer at the tempo | done | `seq/runtime.ts`: a lookahead clock sends each note to every sink at its time (`transport.cue(action, perfMs)`, new); while the tape plays the clock is the tape (bars, tempo, loops, jumps), stopped a free clock at the device tempo starts on the first key |
| arpeggio | B note value · O trigger mode · G trigger pattern · R hold [M p.48] | | done | `seq/arpeggio.ts`: 1/4–1/32; trigger mode = when a new key restarts (ALL / FIRST / LAST jumps to the newest / RAND stays on the grid, *our reading*); four-slot trigger patterns (● hit, – pause); hold latches the chord |
| arpeggio | shifted: note length · type · pause/skip · swing [M p.48] | | done | gate n/16 of the note value; type up / down / up-down / down-up / random / as played (*our reading*); pause (left) / skip (right) chance; swing. the bottom row lights while shift is held |
| arpeggio | hold keys → arpeggiated; full external midi range [FW 1.2.7]; velocity [FW 1.2.5] | | done | held keys arpeggiate, in order, on the staff as heard; midi notes feed it over the whole midi range (a key far off the keyboard), every note at its own key's / note's velocity |
| endless | B note value · O swing · G trigger pattern · R hold [M p.48] | | done | `seq/endless.ts`; the screen counts the playing step, lights it in the dot matrix |
| endless | shifted: manual mode · rotate pattern · direction [M p.48] | | done | manual: each key press plays the next step (crank + hand light); rotate = start step; forward / backward / ping-pong / random |
| endless | play keys to enter steps (up to 999) [FW 1.2.5] | | done | shift + keys add steps (keys together = a chord step), 999 max; a key plays it transposed from its first note |
| endless | ● clears; shift + ← deletes steps while playing *(og)* | | done | on the sequencer screen |
| finger | B move cursor · O swing · G pattern length · R hold [M p.49] | | done | `seq/finger.ts`: seven patterns of up to 32 steps; the dots show pattern A, the dashes its length + the cursor |
| finger | shifted: erase notes · play mode [M p.49] | | done | erase clears what the cursor passes; play mode JOIN / SWAP / FILL in the cross (*our reading*) |
| finger | keys: upper keys trigger patterns, lower keys assign (synth and drum variants) [M p.49] | | done | the upper octave's seven white keys hold the patterns (the lit mini key); lower keys played while one runs are written on the nearest step; A / B pills show what plays; the performers / gorillas move on its hits |
| finger | velocity support [FW 1.3.2] | | done | notes written into a finger pattern keep their velocity (`FingerPattern.vel`); unwritten defaults play at the pattern key's velocity |
| hold | B break point · O mono/poly · G transpose · R hold; ● clear [M p.50] | | done | `seq/hold.ts`; upper keyboard = what sounds, lower = the input zone with the chord in blue, the arrow = the transposition |
| hold | play a chord, the notes keep playing until cleared | | done | keys below the break point latch the chord, keys above transpose it; re-struck each bar or two so the preview never cuts it |
| hold | velocity [FW 1.2.5] | | done | each chord key sounds at its own velocity, kept on the two-bar re-strikes |
| pattern | B move cursor · O swing · G pattern length · R hold [M p.50] | | done | `seq/pattern.ts`: 16 steps × up to 4 notes, transposed from c; the screen shows the notes, the cursor, the playhead ▲ and the transposing row |
| pattern | shifted: erase notes · offset notes · move section · play mode [M p.50] | | done | erase under the cursor; offset ±1 semitone; move section rotates the steps; play mode SYNC / RETRIG / ONCE (*our reading*) |
| pattern | key entry at the cursor; hold a key and switch screens to play live *(og)* | | done | shift + key writes at the cursor (again = takes it out) and steps on; a run keeps playing on every screen |
| pattern | ERASE / HOLD tags on screen | | done | HOLD lit by the latch, ERASE brightens with shift |
| sketch | B draw x · O draw y · G move x · R move y [M p.51] | | done | `seq/sketch.ts`: the pen draws as it moves; a playhead sweeps the canvas and the line's height is the pitch (up to three crossings, a level line holds) |
| sketch | shifted: erase · use divider · use grid · hold [M p.51] | | done | erase rubs out under the pen; divider /4 … ×16 sweeps per bar; grid = major-scale pitches (off = every semitone); hold |
| tombola | B rotation speed · O heaviness/manual · G shape · R bounciness [M p.51] | | done | `seq/tombola.ts`: the physics runs on the sequencer clock; the screen draws its snapshots at the heard moment |
| tombola | shifted: manual mode [M p.51] | | done | shift + blue cranks the drum by hand (crank + hand light) |
| tombola | keys drop balls into the drum; collisions trigger notes | | done | wall hits play the ball's note, harder = louder; shape fully open lets them fall out |
| seq | swing, hold, length per sequencer | | done | stored per sequencer and per mode, persisted (`seq/store.ts`) |
| seq | sequencer + tape recording | sequenced notes recorded to tape | done | the notes play the live sound's preview track, which the recorder captures (checked: an armed take with a pattern running holds its audio) |
| seq | sequencer follows midi sync | | done | midi sync: with the tape playing the sequencers follow the tape (on the clock); with it stopped they run on the clock's own grid (start / spp / pulses, `seq/runtime.ts` base `ext`); midi notes trigger them like keys |
| seq | sequencer transpose via keys | (hold / finger semantics) | done | pattern / endless / sketch transpose by the key, hold by the keys above the break point |
| seq | turn the field's sequencer off for incoming notes | (midi workflow, docs/research/midi.md) | n/a | |
| seq | separate synth / drum sequencer memory | [M p.47] | done | |
| seq | sequencer screen per type is drawn | 7 screens | done | `scr/seq/index.ts`: the live model once a sequencer is picked (`setSeqScreenSource`), the show's song-fed drawing before |
| seq | sequencer velocity to midi out | [FW 1.3.2] | done | the key's velocity (velocity modes) goes into every sequencer; arpeggio / finger / hold per note, pattern / endless / sketch at the playing key's velocity *(inferred)*, tombola by impact; all reach the midi out with it |

### N. tempo (metronome key)

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| tempo | the tempo screen | bpm ●—link—● tape speed, sync mode illustration, metronome [M pp.52–53] | done | `scr/tempo.ts` (4 sync illustrations), drawn from the model (bpm, speed, sync, metronome) |
| tempo | turn B | bpm [M p.52] | done | the song bpm (`model.tempo.bpm`): the transport plays bpm × tape speed (`tape/player.applySpeed`), cc 80 to a connected field |
| tempo | shift + turn B | bpm fine [M p.52] | done | tenths ("127.3") |
| tempo | tap B (tap tempo) | tap tempo [M p.52] | done | mean of the last 5 taps, a 2 s gap starts over; the numerals light |
| tempo | turn O | sync mode: free / beat match / midi sync / PO sync [M p.52] | done | free / beat match / midi sync / po sync (1/16): midi sync follows the incoming clock's tempo (jitter-smoothed) and start / continue / stop / song position (from the spp origin); an armed tape records on start in any mode [FW 1.4.2]; po sync splits the output |
| tempo | shift + turn O (in PO sync) | 1/16 sync pulse [M pp.52–53] | done | po ↔ 1/16: a pulse every 8th / every 16th |
| tempo | turn G | tape speed (link) [M p.52] | done | the tape page's speed (`Tape.setSpeed`): ratio, cms / ips and play bpm follow |
| tempo | turn R | metronome level [M p.52] | done | click gain; cc 81 to a connected field |
| tempo | tap R | metronome on/off [M p.52] | done | clicks on every beat while the tape plays (accent on the bar), placed on the transport's step clock (`mixer/audio.ts`), after the master's analyser (not recorded); the pendulums swing only while it is on |
| tempo | shift + R | metronome sound [M p.52] | done | four sounds of our own (click · wood · beep · cow), auditioned, named by the level bar |
| tempo | ← / → on the tempo screen | nudge the tempo [M p.52] | done | held: ±4 % (play bpm shows it), let go: back |
| tempo | link colour: ochre = clock sent, orange = midi received; tape speed follows the clock [M p.52] | | done | from live traffic: orange while midi sync receives a clock, ochre while a clock goes out (beat match, po sync keep their own), dim otherwise (midi sync with no clock detected) *(inferred)* |
| tempo | PO sync splits the output: L = sync, R = audio [M p.53] | | done | `Master.setPoSync`: left = pulses, right = the mix in mono |
| tempo | midi cc 80 / 81 | tempo / metronome level [MIDI] | done | received from the midi input (cc 80 by the field's table) and sent on a change |

### O. input, output, mixdown, fm

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| input | shift + input → B | source: mic/line in · fm radio · usb audio · out-to-in (resample) [M p.54] | done | line (the mic via getUserMedia, asked for only in a gesture) · fm radio (ours: six procedural stations + static) · usb (silent in a browser) · out-to-in (`audio/inputbus.ts`) |
| input | O | stereo/mono for line in [FW 1.3.2]; fm frequency for radio [M p.54] | done | stereo / mono for line in; fm frequency 0.05 steps in the country's band |
| input | tap O | fm auto scan [M p.54] | done | the next station (the frequency glows ochre) |
| input | G / R | threshold / input gain [M p.54] | done | threshold (sampling starts there) / gain ±24 dB |
| input | tap input | toggle the input on/off (monitor through the current track) [M p.54] | done | see B (input key) |
| input | usb audio channel selection | [FW 1.5.6] | n/a | no usb audio input in a browser |
| input | fm radio receive; station name; clock from radio [FW 1.1.2] | | n/a | hardware |
| output | tap output | output screen [M p.55] | done | the mixdown page (p.55) |
| mixdown | T4 record · T2 stop · T1 play · T3 new recording (side a / b) [M p.55] | capture a live performance to a 6-minute stereo file | done | T4 / tap orange records the master onto side A / B (6 min), T2 stops, T3 turns the record, T1 plays it back; shift + T1 saves the side as a 16-bit wav (`io/mixdown.ts`, `audio/wav.ts`) |
| mixdown | navigate anywhere while it records | [M p.55] | done | the capture runs whatever the screen shows |
| fm transmit | T1 / tap B: go live; T2 frequency; O fine tune [M p.56] | | n/a | hardware; a screen could still be drawn |
| fm transmit | T3 / tap G: link to an OB–4's frequency [M p.56, FW 1.3.2] | | n/a | |
| fm transmit | pre-scan best frequencies at start [M p.56] | | n/a | |
| usb audio | 2 / 8 / 10 channel modes [M p.59, FW 1.6.0] | | n/a | |
| output | bounce: the master fx is printed only in mixdown [M p.23] |  | done | tape recordings take the track before the master; mixdown takes the master after its effect |
| output | export tape tracks (4 files per tape) via mtp [M p.55] |  | done | com → T4 mtp: blue picks the tape (1–8, the loaded tape or one kept in the tape browser), tap blue copies it. The download is one zip holding 4 stereo 16-bit wavs (`track_1..4.wav`), each as long as the tape. Song takes are rendered offline (`audio/render.ts`) with the song's own setup, which is what ▶ plays them with. Recorded takes go in as they are. Each track is taken before its fader, as the field stores tape tracks. *(our gesture: the browser's download folder stands in for the computer)* |
| output | stems export (per-track wav) | browser equivalent of mtp tape access | done | mtp page, ochre → STEMS, then tap blue. The zip holds `stem_1..4.wav`, each track through its mixer channel (level, mute, pan from the device mixer, before the master), plus `mix.wav`, all four tracks through the master (eq, master fx, tape style, out stage) |

### P. com, settings, midi

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| com | shift + output | com screen (T1 sys · T2 ctrl · T3 list · T4 mtp/disk) [M p.57] | done | `scr/io.ts` `drawCom` (p.57); blue tap ADVERTISE, orange tap charging are drawn only |
| com | tap B | advertise as a BLE midi device [M p.57] | n/a | |
| com | tap R | toggle usb charging [M p.57] | n/a | |
| sys | T1 → B selects a setting; other encoders change parameter/value; T1 returns [M p.58] |  | done | T1 opens sys: blue setting, ochre parameter, orange value; T1 again returns (`scr/io.ts` `drawSys`) |
| sys/keyboard | velocity (off/soft/hard), detune [M p.58, FW 1.3.2] |  | done | velocity heard (see A); detune heard as in row 769 *(inferred)* |
| sys/system | power off delayed, usb audio mode, count-in on/off, input safety, brightness (up to 125 %) [M p.59, FW 1.1.4, 1.6.0, 1.6.9] |  | done | brightness dims the screen (above 100 = as 100), country sets the fm band, input = input safety, count in; power off / usb mode stored (hardware) |
| sys/midi | out channel, filters for clock/notes/other, SPP origin, BLE clock out [M p.60, FW 1.6.7, 1.7.0] |  | done | out channel = the device channel; CLOCK / NOTES / OTHER gate what comes in (IN / BOTH) and what goes out (OUT / BOTH, every message the app sends: clock + transport, note ons, cc / pc / bend; note offs and all-notes-off always go); SPP origin TAPE / LOOP shifts sent and received song positions by the loop in. BLE clock out: n/a (a browser can't be a ble midi peripheral: Web Bluetooth is central-only, no gatt server to advertise) |
| sys/clock | set date/time for snapshots [M p.60] | | n/a | |
| sys/battery | percent + charge current [M p.60] | | n/a | |
| sys/monitor | midi monitor of incoming midi and sync [M p.60, FW 1.7.0] |  | done | incoming midi on the device screen (type, channel, values; CLOCK / SENSE / SYSEX lamps) |
| ctrl | T2: midi controller mode; channel 1–16, encoders relative/absolute, octave [M pp.57,61] |  | done | the ctrl page is the mode: the device makes no sound, keys send notes (key velocity, page octave) on the page channel, encoders cc 1–4 relative (1..7 / 127..121) or absolute, encoder push cc 64–67 *(og)*, other keys their cc 127 / 0 (og table) *(inferred where the manual is silent)*; shift + blue / ochre / gray set channel / relative-absolute / octave (drawn on the shifted layer only, as [M p.61]); T2 again = com, shift + com leaves |
| list | T3: list/control usb/ble midi devices [M pp.57,61] |  | done | the web midi ports (connected / offline), CLOCK / NOTES / OTHER / TIMESTAMP per device |
| mtp/disk | T4 mtp; eject [M p.62] | | done | the mtp page as drawn (p.62); in a browser it copies files to the computer: a tape (4 track wavs or stems + mix, one zip), mixdown a / b, snapshots (B13, `io/export.ts`). tap orange = EJECT (back to com) |
| mtp/disk | shift + T4 disk mode [M p.62] | | n/a | usb mass storage: a web page can't mount itself as a disk on the computer |
| midi in | notes / program change 0–15 / cc 46–93 / 102 / 104–105 / 123 / clock / start / stop / spp [MIDI] | drive the device from external gear | done | notes on the device channel play the live sound (full midi range, their velocity, sustain cc 64 holds them, drums wrap onto the kit) or feed the live sequencer; program change 0–15, the cc table, pitch bend; clock tempo followed, start / stop / continue / spp in midi sync; NOTES / OTHER / CLOCK filter them |
| midi out | play keys → notes on the midi channel | the field sends notes, cc in ctrl mode | done | local key presses go through the sinks: notes on the device channel to a connected field (live routing), the preview plays them where the field does not |
| midi | start armed recording on external midi start | [FW 1.4.2] | done | see B (armed + external midi start) |
| midi | send SPP when jumping (shift + arrows) | [FW 1.7.0] | done | `transport.seek` re-sends song position (B3, see B arrows) |
| midi | connection popup for TE devices / custom icons | [FW 1.7.0] | n/a | |
| mirror | (ours) the virtual device mirrors a connected real field | not a device feature | n/a | `device:input` → `applyDeviceAction` (`st:705`): notes, transport, ctrl-mode encoders |

### Q. system

| area | action | real behaviour | status | notes |
|---|---|---|---|---|
| system | low battery popup | [FW 1.1.2] | n/a | |
| system | te boot (hold com at power-on), firmware update, factory reset (7, then press orange) [M p.70] | | n/a | |
| system | accidental encoder click filtering [FW 1.1.4] | | n/a | relevant only once encoder taps exist |
| system | state saved automatically across power cycles [M p.5] | | done | sounds (slots, presets), octave, velocity, tempo, sequencers, settings (localStorage) and the tape / mixer / 8 tapes with recorded audio (IndexedDB) persist; written a moment after every change and at once on power off / page hide |
