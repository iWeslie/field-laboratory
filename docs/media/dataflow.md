# architecture · data flow

<!-- paths below are relative to the repository root (this block is meant for README.md). -->

![field laboratory data flow](docs/media/dataflow.svg)

<sub>animated svg (css only). static copy: `docs/media/dataflow.png`.</sub>

one rule holds it together: a gesture on the virtual device and a cue in a show are the **same `DeviceAction`**. the
dispatcher shows it on the device (`applyDeviceAction`) and hands it to every transport sink (`transport.cue`): the
preview engine plays it, the midi out sends it to a connected OP–1 field. songs and shows go through the transport's
lookahead scheduler, which also puts notes, steps and cues on the event bus at the moment they are heard, and the
device state follows the bus.

## the whole flow

```mermaid
flowchart LR
  %% playing the virtual device
  subgraph play["play the device"]
    direction LR
    UI["user input<br/>svg device · 3d device<br/>qwerty · pointer · touch"]
    IN["input layer<br/>device/input.ts · controller.ts<br/>press · hold · turn · chords"]
    DSP["dispatcher<br/>device/dispatch.ts<br/>act = screen + sinks"]
    ST["device model · state<br/>device/model.ts · state.ts"]
    VIEW["screens · 3d view<br/>device/screens/ · device3d/"]
    UI --> IN --> DSP --> ST --> VIEW
  end

  %% songs
  subgraph songs["songs"]
    direction LR
    CMP["compose<br/>style → generator → song<br/>pages/Compose.tsx · music/"]
    LIB["library<br/>state/store.ts<br/>persisted in localStorage"]
    PRF["perform · show mode<br/>perform/director.ts → cue script<br/>live.ts · macros · session"]
    CMP -- song --> LIB --> PRF
  end

  TS["tape · sequencers<br/>device/tape/ · device/seq/"]
  TR["transport<br/>audio/transport.ts<br/>lookahead scheduler"]
  BUS(["event bus · core/bus.ts<br/>note · transport:step · device:action<br/>midi:in / out / raw · device:input"])

  DSP -- "transport.cue(action)" --> TR
  DSP -- "tape / seq / mixer gestures" --> TS
  PRF -- "load(song, script) · play" --> TR
  TS -- "derived song · timed cues" --> TR

  %% sound
  subgraph sound["preview engine · audio/engine.ts (audio.sink)"]
    direction LR
    V["voices<br/>synths · drums · sounds"] --> CH["track channel<br/>tone → fx slot"] --> FD["fader · mute · pan"] --> MS["master<br/>eq · master fx · tape · glue"]
  end
  TR -- "notes · cues · automation" --> V
  MS --> SPK["speakers<br/>AudioContext destination"]
  MS -. "same graph on an<br/>OfflineAudioContext" .-> RND["offline render<br/>audio/render.ts · device/io/export.ts<br/>wav · zip"]

  %% midi
  TR -- "midi.sink" --> MO["web midi out<br/>midi/midi.ts · routing.ts · queue.ts<br/>notes · program · cc · clock"]
  MO --> F[["OP–1 field<br/>usb midi · monotimbral"]]
  F -- "notes · clock · start / stop" --> MI["midi in<br/>midi/midi.ts · midi/input.ts"]
  MI -- "midi:raw" --> SY["clock sync · midi in<br/>device/io/sync.ts · midiin.ts"]
  SY -- "play / stop · bpm · phase · seek" --> TR

  %% the bus feeds the device state
  TR -- "note · step · device:action, when heard" --> BUS
  MI -- "device:input" --> BUS
  BUS -- "startDeviceBridge" --> ST
  BUS -- "midi:raw" --> SY

  classDef blue stroke:#4d6d8b,fill:#f8f7f3,color:#1f1f1d
  classDef ochre stroke:#91724d,fill:#f8f7f3,color:#1f1f1d
  classDef orange stroke:#e55337,fill:#f8f7f3,color:#1f1f1d
  classDef gray stroke:#697377,fill:#f8f7f3,color:#1f1f1d
  class UI,IN,DSP,ST,VIEW blue
  class CMP,LIB,PRF,TS ochre
  class V,CH,FD,MS,SPK,RND orange
  class TR,BUS,MO,F,MI,SY gray
```

## one key, end to end

pressing a musical key on the virtual device (svg or 3d) with a field connected in live (`focus`) routing:

```mermaid
sequenceDiagram
  autonumber
  actor U as user
  participant C as OP1Field.tsx / device3d<br/>(controller.ts)
  participant I as device/input.ts
  participant D as device/dispatch.ts
  participant S as device/state.ts<br/>(useDevice)
  participant T as audio/transport.ts
  participant A as audio/engine.ts<br/>(audio.sink)
  participant M as midi/midi.ts<br/>(midi.sink)
  participant F as OP–1 field
  participant R as screens/render.ts

  U->>C: pointer down on key k
  C->>I: defaultKey(k, true) → input.key
  I->>D: gesture { kind: 'key', index, down, held, shift }
  Note over D: sampling, ● + key recording and a running<br/>sequencer may take the key first (io / tape / seq)
  D->>D: playKey: focus track, pitch = KEY_BASE_NOTE + k (+ octave), drum voice, velocity
  D->>A: prepareKey: prepareAudition(song) while stopped · the slot's preset on the track
  D->>S: act → applyDeviceAction({ type: 'noteOn' }) (key lit, level)
  D->>T: toSinks → audio.ensure() on the first gesture → transport.cue(action)
  par every sink, same action
    T->>A: audio.sink.cue(noteOn)
    Note over A: voice → track channel (tone, fx slot) → fader · pan → master → speakers<br/>(skipped when the connected field owns that track: no double)
  and
    T->>M: midi.sink.cue(noteOn)
    M->>M: routing: noteReachesDevice(focus, track) · device channel · queued note off
    M->>F: note on (MIDIOutput.send)
    M-->>M: bus 'midi:out' → device page monitor
  end
  R->>S: rAF: reads useDevice / useDeviceAnim + audio analysers
  R-->>U: key and screen drawn (svg canvas or 3d texture)
  U->>C: pointer up
  C->>I: defaultKey(k, false)
  I->>D: gesture { kind: 'key', down: false }
  D->>S: act({ type: 'noteOff' }) (unless midi sustain holds it)
  D->>T: transport.cue(noteOff) → engine releases, midi out sends note off
```

## modules

| folder | responsibility | key files |
|---|---|---|
| `src/pages/` | routes: home, compose, library, song detail, perform, device, fx, guide | `Compose.tsx`, `Library.tsx`, `SongDetail.tsx`, `Perform.tsx`, `Device.tsx`, `Fx.tsx` |
| `src/music/` | the composer: style + options + seed → a 4-track song (pure, deterministic) | `generator.ts`, `styles.ts`, `harmony.ts`, `arrange.ts`, `automation.ts` |
| `src/state/` | app store: song library + settings (persisted to localStorage), midi / transport / routing ui state | `store.ts` |
| `src/perform/` | show mode: song → choreographed cue script, macros, guided tape session | `director.ts`, `choreo-live.ts`, `choreo-tape.ts`, `live.ts`, `macros.ts`, `session.ts` |
| `src/core/` | shared contracts: data model, transport sink, typed event bus | `types.ts`, `sink.ts`, `bus.ts` |
| `src/device/` | the playable virtual OP–1 field: input layer, dispatcher, device model, visual state, screens | `input.ts`, `controller.ts`, `dispatch.ts`, `model.ts`, `state.ts`, `OP1Field.tsx`, `screens/render.ts` |
| `src/device/tape/` | the 4-track tape: takes, edits, undo, player, recorder, bounce plan | `takes.ts`, `store.ts`, `player.ts`, `recorder.ts`, `song.ts`, `bounce.ts` |
| `src/device/seq/` | the sequencers, run on the tape or a free / external clock | `runtime.ts`, `pattern.ts`, `arpeggio.ts`, `endless.ts`, `finger.ts`, `tombola.ts` |
| `src/device/mixer/` · `presets/` · `lfo/` · `drum/` · `amp/` | page gestures the dispatcher hands over (mixer, master, tempo; presets + browsers; lfo; drum kits; amp) | `index.ts` in each |
| `src/device/io/` | input / sampling, com, midi in, clock sync, ctrl mode, export (mtp) | `midiin.ts`, `sync.ts`, `clock.ts`, `ctrlmode.ts`, `export.ts` |
| `src/device3d/` | the three.js device: model, look, pointer interaction, live screen texture | `OP1Field3D.tsx`, `view.ts`, `controls.ts`, `interact.ts`, `screenTexture.ts` |
| `src/audio/` | transport + preview engine: scheduler, voices, track channels, fx slots, master, offline render | `transport.ts`, `scheduler.ts`, `engine.ts`, `track.ts`, `master.ts`, `fxslot.ts`, `render.ts` |
| `src/fx/` | the ten recreated effects: worklets, params, screens | `registry.ts`, `runtime.ts`, `effects/<id>/` |
| `src/midi/` | web midi: ports, timed out queue, op–1 routing + cc map, input parsing, .mid export | `midi.ts`, `routing.ts`, `queue.ts`, `op1map.ts`, `input.ts`, `smf.ts` |
| `src/ui/` | te-style kit, tokens, shared components | `components/kit.tsx`, `tokens.css` |
| `src/boot.ts` | one-time wiring: transport sinks (audio, midi), device bridge, dispatcher, keyboard, midi reconnect | `boot.ts` |
