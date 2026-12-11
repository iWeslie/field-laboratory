# docs/media — README screenshots

25 stills of the running app, 1440×900, palette-optimised PNG (256 colours), 3.9 MB in all. Taken from the page
only (a fresh muted headless Chrome over the devtools protocol, no desktop, no browser chrome) by
`npm run media` (`scripts/media/record.mjs`, with a dev server on http://localhost:5190).

Song titles are random output of the generator. There is no hardware in the shots: the "OP-1 Field" midi port is a
web midi stand-in (`scripts/media/lib.mjs`), so the connect status and the midi monitor show what the app sends.

| file | size | what it shows |
|---|---|---|
| `screens/01-home-3d-device.png` | 279 KB | home hero: the photoreal 3d OP–1 field on the grey band, "the beauty of automation." |
| `screens/02-home-3d-zoom.png` | 391 KB | the 3d device at 1.6×: screen, the four encoders, sound keys and the keyboard |
| `screens/03-home-3d-screen-closeup.png` | 323 KB | the 3d device at 2.6×: the synth engine page on its screen, the blue and ochre encoders |
| `screens/04-home-intro.png` | 67 KB | home intro: "ten styles, four tracks, one click." and the feature list |
| `screens/05-screen-synth.png` | 308 KB | device screen, synth mode after playing keys (engine page) |
| `screens/06-screen-drum.png` | 342 KB | device screen, drum mode after playing drum keys |
| `screens/07-screen-tape.png` | 328 KB | device screen, tape mode playing: reels, timecode, the tracks |
| `screens/08-screen-mixer.png` | 330 KB | device screen, mixer: four level meters and their values |
| `screens/09-screen-tempo.png` | 318 KB | device screen, tempo page (metronome key): song bpm, sync, tape speed |
| `screens/10-compose-styles.png` | 40 KB | compose: the ten style tiles with their encoder art and tempo filters |
| `screens/11-compose-generator.png` | 45 KB | compose: the generator (style screen, tempo / energy / complexity / swing, key, scale, length, seed, generate) |
| `screens/12-compose-your-song.png` | 37 KB | compose: a freshly generated song (cover, play / perform / export .mid, spec) and the "added to library" toast |
| `screens/13-library-grid.png` | 45 KB | library: the song grid with style filters and generated covers |
| `screens/14-song-detail.png` | 54 KB | a song's page: cover gallery, preview, spec list, perform / compose / export links |
| `screens/15-perform-stage.png` | 199 KB | perform: the dark stage with the 3d device, standby, connected to the (simulated) OP–1 field |
| `screens/16-perform-show-running.png` | 242 KB | perform: the show running — device screen live, narration ticker ("phone. gsm down to the buzz."), bar / beat, progress |
| `screens/17-perform-show-mode.png` | 216 KB | show mode (fullscreen stage, `f`): only the performing device and the ticker |
| `screens/18-perform-macros-automation.png` | 51 KB | perform: the ten macro pads (keys 1–0) and the automation lanes with the encoders |
| `screens/19-fx-index.png` | 72 KB | effects: the index of the ten recreated effects with their screens |
| `screens/20-fx-cwo.png` | 58 KB | effect bench: cwo (the cow) playing a demo loop on the master, its four encoders and a / b compare |
| `screens/21-fx-terminal.png` | 51 KB | effect bench: terminal (lo-fi computer) playing |
| `screens/22-device.png` | 74 KB | device page: the line-drawing svg OP–1 field, "connection · mapping · monitor" |
| `screens/23-device-midi-monitor.png` | 44 KB | device page: the midi monitor with outgoing notes and cc from the drum-map test keys |
| `screens/24-guide.png` | 73 KB | the user guide's cover: "field lab guide", the device drawing |
| `screens/25-not-found.png` | 32 KB | the 404 page: "404. nothing here." and the way back |
