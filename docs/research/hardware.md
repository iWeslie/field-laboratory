# OP-1 field: hardware layout, UI, sound engines and workflows (firmware 1.7.x)

## 0. Sources and confidence

**Primary sources**

- **Manual:** the official guide PDF, "OP-1 field user guide firmware 1.7.0 (REV 10)", 78 pages: https://assets.teenage.engineering/_img/69f248938d433104c4dd1846_original.pdf
  - I pulled its text page by page and rendered the hardware, shift-function and tape pages as images to read the key icons.
  - The web version is https://teenage.engineering/guides/op-1. Its section bodies load with JavaScript and could not be fetched, but its index matches the PDF.
- **Product page:** https://teenage.engineering/products/op-1
- **Release notes, 1.1.2 to 1.7.3:** https://teenage.engineering/downloads/op-1/field
- **Official top-view render**, which I measured in pixels for the layout geometry: https://assets.teenage.engineering/_img/6509496bb045b1bd68c0375b_2048.webp
- **Other official renders:**
  - Close-up: `.../627ca7d20e44b900044f3c04_2048.png`
  - Bottom: `.../627ca7bc0e44b900044f3c00_2048.png`
  - Side: `.../627ca75d0e44b900044f3bf8_2048.png`
- **Original OP-1 layout vector drawing**, same grid as the field: https://assets.teenage.engineering/_img/54b4e0387158950200923d70_original.svg
  - Its numbered legend is at https://teenage.engineering/guides/op-1/original/layout

**How the layout numbers were made.** The colour hex values and millimetre positions below come from my own pixel sampling of the official render, scaled to 288 mm wide. They are about ±0.5 mm, and the colours are about what a render shows. Teenage engineering (TE) does not publish them.

---

## 1. Physical body

### Dimensions and weight (sources conflict)

| Source                                                                                      | Size                  | Weight              |
| ------------------------------------------------------------------------------------------- | --------------------- | ------------------- |
| TE product page ([link](https://teenage.engineering/products/op-1))                         | **300 × 120 × 20 mm** | **590 g / 20.8 oz** |
| iFixit ([link](https://www.ifixit.com/Device/Teenage_Engineering_OP-1_field)) and retailers | **288 × 102 × 29 mm** | **589 g**           |

- My measurements on the official top render give a body ratio of 2.80:1, which matches 288 × 102. The 29 mm figure fits the side render: the aluminium is about 13 mm thick, about 17 mm at the key tops, and about 29 mm including the encoder knobs.
- TE's 300 × 120 × 20 is probably rounded or packaging-related. **Use 288 × 102 mm for the SVG.**

### Materials and colour

- **Body:** "natural anodized aluminum" ([manual p.3](https://assets.teenage.engineering/_img/69f248938d433104c4dd1846_original.pdf)), silver. The render samples about #949494 in shade; about #C0C0C0 to #D0D0D0 is a reasonable flat fill.
- **Back:** a warm, soft-touch cream panel set into the aluminium, with "two soft velcro rings" for accessories ([product page](https://teenage.engineering/products/op-1)).
- **Bottom render shows:**
  - two black velcro rings
  - four round cream feet
  - a dot-grid grille for the passive radiator
  - an embossed TE logo
- **Key caps:** off-white, about #E5E1DE.
- **Gaps between key cells:** near-black lines about 0.7 mm wide.
- **Black keys:** flat black discs, about #1B1918, sitting on off-white round buttons.

### Grid geometry

The whole top face is a grid of **17 columns × 6 rows of square cells**, with a cell pitch of about **15.67 mm**.

- The key area starts about 4.1 mm in from the left and top edges and measures about 266.5 × 94 mm.
- On the right is an aluminium strip about 17.5 mm wide. It holds:
  - the mic pinhole at the top
  - the LED level meter, drawn as a vertical line with a "+" crosshair, at about y = 35–50 mm
  - the vertical "OP–1" logotype
  - a small boxed "field" badge near the bottom
- The original OP-1 drawing uses the same 17 × 6 grid.

### Display

- **Size and position:** about 62.7 × 31.3 mm. It covers 4 columns × 2 rows (C5–C8, R1–R2), with a black flush glass top.
- **Type (sources conflict):** the manual says "custom made color lcd, mounted directly onto the keyboard" (p.3). TE marketing says "high resolution flush display… hardened glass… adjustable brightness".
- **Resolution:** TE never states one. Press and retailers repeat "320 × 160 AMOLED" ([MusicRadar](https://www.musicradar.com/news/op-1-vs-op-1-field-synth-best-buy), [Scan](https://www.scan.co.uk/products/teenage-engineering-op-1-field-portable-synthesizer-sampler-sequencer-and-controller)). That conflicts with the manual's "lcd" and may be copied from the original OP-1. **Treat as unverified.** The 2:1 aspect ratio does match 320 × 160.

### Speaker

- **Top grille:** occupies a 2 × 2 cell block (C1–C2, R1–R2). It is a rounded-square grid of about 13 × 13 round holes, with a hole pitch of about 2.0 mm, in an area about 25 mm square.
- **Passive radiator:** TE describes a "new speaker with passive radiator" and an "additional passive loudspeaker". In the bottom render its dot grille sits under the speaker end. TE's wording says "on the right", so the exact position is ambiguous.

### Encoders

- There are 4, coloured **blue, ochre, gray and orange**. The manual names them exactly that way ("rotate blue / ochre / gray / orange", p.3 and p.8).
  - The original OP-1 used blue, green, white and orange ([original sequencer guide](https://teenage.engineering/guides/op-1/original/sequencers)). The field's naming differs, so do not use green or white.
- **Appearance:** a tall off-white knurled cylindrical shaft with a flat coloured cap. They are not rubbery. Each sits in a circular recessed ring in a 2 × 2 cell block.
- **Approximate sizes from the render:** cap diameter about 8 mm, ring diameter about 20 mm, knob height about 11 mm above the key tops.
- **Cap colours sampled from the render:**

  | Encoder     | Hex                                 |
  | ----------- | ----------------------------------- |
  | Blue (navy) | #1A1F35                             |
  | Ochre (tan) | #9A714B, about #B08868 in highlight |
  | Gray        | #7A7778                             |
  | Orange      | #D4481F                             |

- The encoders are clickable ("tap"); TE added "encoder click functionality".

### Volume knob

- A small off-white knurled knob with a dot indicator, in cell C3 R1. TE calls it a "custom volume encoder with higher resolution".
- In C4 R1, next to it, is a **plain raised square cap with no label**. The guide does not document any function for it.

### Keyboard

- **24 keys, F to E across two octaves:** 14 white keys and 10 black keys. This comes from the grid analysis and black-key positions; retailers list "24 keys".
- **White keys:** each is 1 column × 2 rows (R5–R6, C4–C17), with a raised stadium/pill-shaped top.
- **Black keys:** round buttons with black discs in R4. They are centred on the white-key boundaries in groups of 3, 2, 3, 2 (F♯ G♯ A♯ | C♯ D♯ | F♯ G♯ A♯ | C♯ D♯).
- The manual calls it a "low profile keyboard".
- **Velocity:** keyboard velocity sensitivity was added in firmware 1.3.2 (2022-11-17), per the [release notes](https://teenage.engineering/downloads/op-1/field) and [MusicRadar](https://musicradar.com/news/teenage-engineering-op-1-field-velocity-sensitive).
- TE says "one of the 2.4 GHz antennas is the tiny white line between the D and the E key". It is visible on the bottom aluminium edge at the C9/C10 boundary.

### LEDs and ports

- **Level meter / charging indicator:** the vertical LED line on the top-right strip. Hold **help** to show battery level on these LEDs (manual p.5). TE calls it a "new high resolution VU LED meter" plus "charge power status LEDs".
- **Right side, from back (encoder edge) to front** (manual p.4): 3.5 mm audio out (4-pole, supports headset mic), 3.5 mm audio in, USB-C, charging LED, power switch.
  - The power switch is flipped **up for on and down for off** and sticks out near the front-right corner.
- **Internal microphone:** a pinhole at the top of the right strip.

---

## 2. Top-face layout (grid C1–C17 × R1–R6)

Columns run C1 to C17 from left to right; rows run R1 to R6 from top to bottom.

**Cell origins in mm (top-left of the body = 0,0):**

- x = 4.1 + (c−1)·15.67
- y = 4.1 + (r−1)·15.67

| Column | x (mm) | Column | x (mm) | Column             | x (mm) |
| ------ | ------ | ------ | ------ | ------------------ | ------ |
| C1     | 4.1    | C7     | 98.1   | C13                | 192.1  |
| C2     | 19.8   | C8     | 113.8  | C14                | 207.8  |
| C3     | 35.4   | C9     | 129.5  | C15                | 223.5  |
| C4     | 51.1   | C10    | 145.1  | C16                | 239.2  |
| C5     | 66.8   | C11    | 160.8  | C17                | 254.8  |
| C6     | 82.5   | C12    | 176.5  | right edge of grid | 270.5  |

| Row                 | y (mm) |
| ------------------- | ------ |
| R1                  | 4.1    |
| R2                  | 19.8   |
| R3                  | 35.4   |
| R4                  | 51.1   |
| R5                  | 66.8   |
| R6                  | 82.5   |
| bottom edge of grid | 98.1   |

**Function keys** are off-white square cells with a raised round button that carries the icon or label.

| Row                  | Contents from left to right                                                                                                                                                                                                                                                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1–R2 (top band)** | C1–C2 speaker grille (2×2) · C3 R1 volume knob · C4 R1 blank square cap · **C3 R2 help** (speech-bubble icon) · **C4 R2 tempo/metronome** (metronome icon) · C5–C8 display · C9–C10 **blue** encoder · C11–C12 **ochre** · C13–C14 **gray** · C15–C16 **orange** · **C17 R1 input** (mic icon, drawn in orange-red) · **C17 R2 output** (⊙ icon, small "COM" label below) |
| **R3**               | **synth** (square-wave icon) · **drum** (circle with a stick/beater icon) · **tape** (cassette "oo" icon) · **mixer** (vertical bars icon) · **T1 T2 T3 T4** (large outlined numerals 1–4) · **1/IN · 2/OUT · 3/loop arrow · 4/tape-with-arrow · 5/Я · 6/"····" · 7/M1 · 8/M2** · C17 **sequencer** (triangle of dots icon)                                               |
| **R4**               | **lift** (↑) · **drop** (↓) · **split** (✂) · C4–C17: 10 black keys (centres below)                                                                                                                                                                                                                                                                                       |
| **R5**               | **record** (orange-red dot, about #F04E0A) · **play** ▶ · **stop** ■ · white keys begin (they span R5–R6)                                                                                                                                                                                                                                                                 |
| **R6**               | **←** (rewind / octave down) · **→** (fast-forward / octave up) · **shift** (text label "shift")                                                                                                                                                                                                                                                                          |

- **Black-key centres:** x ≈ 66.8, 82.5, 98.1, 129.5, 145.1, 176.5, 192.1, 207.8, 239.2, 254.8 mm; y ≈ 58.9 mm.
- **White keys C4 to C17:** F G A B C D E F G A B C D E. The first C is at C8, and the original guide notes that playing C gives a sequence's original pitch.
- **Encoder centres:** x ≈ 145.1 (blue), 176.5 (ochre), 207.8 (gray), 239.2 (orange); y ≈ 19.8 mm, the R1/R2 boundary.

**Differences from the original OP-1 drawing:**

- On the original, the lift, drop and split keys had secondary labels "1–4", "·" and "JOIN". The field shows only the ↑, ↓ and ✂ icons.
- On the original, the C17 R2 key read "COM" on an album key. The field's key shows the ⊙ icon with a small "COM" label.
- The original's legend numbering (1 to 19) is: speaker, volume, help, tempo, main modes, tape edits, tape transport, rewind/forward and octave, shift, display, T1–T4, encoders, mic/input, album/com, sound 1–8, sequencer, keyboard, built-in microphone, VU/battery LEDs ([original layout guide](https://teenage.engineering/guides/op-1/original/layout)).

### What the keys do (field manual)

- **T1–T4:**
  - In synth and drum mode: T1 engine, T2 envelope, T3 FX, T4 LFO.
  - In tape mode: tracks 1–4.
  - In mixer mode: T1 mixer, T2 EQ, T3 master FX, T4 master out.
- **help:** shows an overlay. **shift + help** opens the built-in user guide.
- **input (mic key):** toggles the input or arms sampling. **shift + input** opens the input screen. Sources are mic/line, FM radio, USB, and output-to-input ("ear").
- **output (⊙):** output/mixdown screen. **shift + output** opens the **com** screen, which has:
  - T1 sys
  - T2 ctrl (makes the field a MIDI controller)
  - T3 list (MIDI devices)
  - T4 mtp/disk. Hold **shift + T4** for disk mode.
- **te boot:** hold com while switching the power on.
- **Undo / redo (1.7.0):** **tape + ←** undoes and **tape + →** redoes (manual p.40).
  - "Up to seven undo levels" is reported in one search summary that I could not confirm against a fetched source.
- **Tape-mode shift functions** (manual p.41):

  | Combination                   | Action                                              |
  | ----------------------------- | --------------------------------------------------- |
  | shift + record                | arm recording (pressing play then gives a count-in) |
  | shift + play                  | play in reverse                                     |
  | shift + stop                  | tape grid resolution (1 bar down to 8th notes)      |
  | shift + lift                  | lift all (all 4 tracks within the active loop)      |
  | shift + drop                  | merge drop                                          |
  | shift + split                 | join                                                |
  | shift + ← / →                 | jump between beat markers                           |
  | shift + synth or shift + drum | revert preset                                       |

- **Presets:**
  - **shift + 1–8** opens the preset browser: blue picks the engine, ochre the preset.
  - **Hold 1–8 for 2 seconds** to save a snapshot.
  - **shift + drop** gives a random preset.
  - **shift + T1 / T3 / T4** opens the engine / effect / LFO browser.
- **Sequencer:** **shift + sequencer** opens the sequencer browser. Pressing sequencer toggles it on and off.

---

## 3. Sound engines and modules (exact names in the 1.7 manual)

### Synth engines (14)

The four parameters are listed in encoder order: blue, ochre, gray, orange.

| Engine                      | Parameters                                                                                                         | Notes                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| **amp**                     | volume, compressor, tone, overdrive                                                                                | T2 opens a tuner; processes the live input. Added in 1.6.0.                                   |
| **cluster**                 | wave number, wave envelope, spread, unitor                                                                         |                                                                                               |
| **digital**                 | wave shaper, octave, detune & ring modulation, digitalness                                                         |                                                                                               |
| **dimension**               | waveform, modulation, filter cutoff, filter resonance                                                              | New on the field                                                                              |
| **dna**                     | filter, wave number, wave modifier, noise                                                                          |                                                                                               |
| **dr wave**                 | wave type & length, filter, phase, chorus                                                                          |                                                                                               |
| **dsynth**                  | waveform, envelope, cross modulation, frequency, plus a second shifted layer with filter cutoff and env crossfader | Exact encoder mapping is unclear from the extracted text                                      |
| **fm**                      | fm amount, frequency, topology, detune                                                                             |                                                                                               |
| **phase**                   | phase shift, distortion amount, phase filter, phase tilt                                                           |                                                                                               |
| **pulse**                   | filter, amplitude, second pulse, modulation                                                                        |                                                                                               |
| **sampler** (synth sampler) | start, loop in, loop out, end                                                                                      | Shifted: direction, fine tune, loop fade, gain                                                |
| **string**                  | tension, decay, detune, impulse                                                                                    |                                                                                               |
| **voltage**                 | modulation, ground noise, phase filter, detune                                                                     |                                                                                               |
| **vocoder**                 | waveform, formant, bands, mix                                                                                      | Added in 1.4.2; 20-band ([MusicRadar](https://musicradar.com/news/op-1-field-vocoder-update)) |

- **Synth envelope:** ADSR (attack, decay, sustain, release). Shifted: portamento, bend range, volume.
- **Sampling time:** up to 20 seconds, with a "dual layer mode" for mixing A and B (product page).

### Drum engines

- **drum** (stereo drum sampler): per-key in and out points, tuning, play mode, direction, panning, fade, gain, and stereo L+R or stacking A+B.
- **dbox:** a two-oscillator drum synth; every key is a different sound.
- **Drum envelope:** attack (blue), gain (ochre), release (gray), timing (orange).

### Effects (T3), 10 in total

The manual's highlights list says "10 stereo effects".

| Effect       | Parameters                                                 |
| ------------ | ---------------------------------------------------------- |
| **cwo**      | frequency, delay, feedback, sideband                       |
| **delay**    | range, speed, feedback, level                              |
| **fazer**    | frequency, feedback, speed, depth                          |
| **grid**     | x size, y size, z feedback, mix                            |
| **mother**   | reverb: distance, gate, color, mix                         |
| **nitro**    | frequency, filter follow, feedback, frequency (as printed) |
| **phone**    | tone, gsm, baud, telemetry                                 |
| **punch**    | frequency, punch, rounds, power                            |
| **spring**   | tone, turns, damping, mix                                  |
| **terminal** | rate, bits, model, mix (added in 1.5.0)                    |

- **About "fazer":** it is on manual p.24 and in the 1.7.3 changelog ("fix fazer graphics…"). It is not in the web guide's index, and one source calls it a hidden easter egg from 1.6 ([wrdtunes](https://wrdtunes.com/blogs/news/teenage-engineering-drops-massive-free-update-for-op-1-field)). It does exist.

### LFOs (T4), 6 in the field guide

| LFO          | Details                                                                           |
| ------------ | --------------------------------------------------------------------------------- |
| **element**  | Sources: g-force (tilt), external input (mic/line/radio/usb), envelope, sum       |
| **midi**     | MIDI CC 1–4 mapped to destinations                                                |
| **random**   | speed, amount, destination, parameter                                             |
| **tremolo**  | speed, pitch amount, volume level, envelope. Shapes: sine, saw, exp, square, blip |
| **value**    | speed, amount, destination, parameter. Shapes: square, ramp, saw, sine            |
| **velocity** | Turns velocity into modulation                                                    |

- The original OP-1's bend and crank LFOs are not listed in the field guide.

### Sequencers, 7

| Sequencer                            | Encoder parameters (blue, ochre, gray, orange)  | Shifted                                                             |
| ------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------- |
| **arpeggio**                         | note value, trigger mode, trigger pattern, hold | note length, type, pause/skip, swing                                |
| **endless**                          | note value, swing, trigger pattern, hold        | manual mode, rotate pattern, direction. Up to 999 steps since 1.2.5 |
| **finger** (synth and drum versions) | move cursor, swing, pattern length, hold        | erase notes, play mode                                              |
| **hold**                             | clear, break point, mono/poly, transpose        |                                                                     |
| **pattern**                          | move cursor, swing, pattern length, hold        | erase notes, offset notes, move section, play mode                  |
| **sketch**                           | draw x, draw y, move x, move y                  | erase, use divider, use grid, hold                                  |
| **tombola**                          | rotation speed, heaviness, shape, bounciness    | manual mode                                                         |

How each one plays, from the [original guide](https://teenage.engineering/guides/op-1/original/sequencers):

- **pattern:** a 16-step grid. Insert a note with shift + key.
- **endless:** hold shift and press keys to step in notes.
- **tombola:** notes bounce around a spinning drum.
- **sketch:** draw shapes with the encoders. Shaking the unit erases the sketch.
- **finger:** each white key triggers a pattern.

### Tempo screen

- **blue:** BPM, or tap tempo.
- **ochre:** sync mode: **free / beat match / midi sync / PO sync**. Shift + ochre gives **1/16 sync**.
- **gray:** tape speed.
- **orange:** metronome level; tap to toggle.
- **← / →** nudge the tempo.

---

## 4. Tape and mixer

### Tape

- **4 stereo tracks**, **6 minutes per track at normal speed**, **32-bit**. Up to **8 tapes** in memory.
- **4 tape styles:** studio 4-track (15 ips), vintage 4-track (7½ ips), porta 4-track (3¾ ips, cassette), disc mini (MiniDisc-style compression). Rename, load, new and erase/delete are done from the tape browser, opened with shift + tape.
- **Tape encoders:**
  - blue: scrub (shifted: slide a take)
  - ochre: loop out point (shifted: loop in point)
  - gray: tape speed (shifted: tape speed %)
  - orange: recording level (shifted: recording pan)
- **Tape tricks on keys 1–8:**
  1. loop in
  2. loop out
  3. loop on/off
  4. break (stops the tape)
  5. reverse
  6. chop (a tempo-locked repeat)
  7. memo 1 (M1)
  8. memo 2 (M2)
- **Edit keys:** lift (also erases), drop (pastes the last take in memory), split. Shift versions are in §2.
- **Behaviour** (from the [original tape guide](https://teenage.engineering/guides/op-1/original/tape-mode)):
  - The tape always overdubs.
  - 1 bar = 4 beats = 16 steps.
  - stop + ← jumps to the tape start; stop + → jumps to the end of the last take.
- **Newer features:** count-in recording and tape crossfades after lift/drop (1.6.0); undo/redo (1.7.0).

### Mixer

- **T1 mixer:** levels and pan for tracks 1–4. **shift + T1–T4** mutes a track.
- **T2 EQ:** 3 bands (low, mid, high) plus an eq amount.
- **T3 master FX:** not recorded to tape, but included in the output mixdown.
- **T4 master out:** master L and R, stereo link, drive, release.
- **Sound path screen (shift + mixer):** synth/drum → FX → tape 1–4 → mixer → sum Σ → eq-bus → fx-bus → master → amp/headphones.

### Output mixdown

- Press output, then **T4** to start recording, **T2** to stop and **T3** to prepare the next recording.
- Two recordings (side A and side B) are stored as 6-minute audio files.

---

## 5. Realistic step-by-step workflows for narration

All key combinations below come from the field manual unless noted.

1. **Set the tempo.** Press the metronome key. Turn blue to the BPM, set ochre to beat match, and tap orange to turn on the metronome.
2. **Build drums.**
   - Press drum, then shift + 1 to load a kit: blue picks the engine (drum or dbox), ochre picks the kit, and press 1 again to confirm.
   - T2 shapes the drum envelope's attack and release.
   - shift + T3 picks an effect, for example punch or spring.
3. **Sequence the drums.**
   - shift + sequencer → pick **pattern** → enable it.
   - Blue moves the cursor, shift + a key inserts a note, gray sets the pattern length to 16, ochre adds swing (50% means no swing), and orange turns on hold to run it.
4. **Record a loop to tape.**
   - Press tape, then T1, and find an empty spot.
   - Press 1/IN and 2/OUT around 2 bars, then 3 to turn the loop on.
   - shift + record arms the recording; play gives a count-in. The alternative is to hold record and play.
   - Orange sets the recording level. Press stop when done.
5. **Overdub.**
   - Press synth, then shift + 1–8 for a preset (for example dimension pads, a digital or fm bass).
   - Optionally use the **arpeggio** or **endless** sequencer.
   - Record onto T2 and T3 while the loop keeps cycling.
6. **Sample.**
   - In the synth or drum sampler, press **input** and pick a source: mic, FM radio, USB, or output-to-input for resampling.
   - Set threshold and gain with gray and orange.
   - Hold a key while recording, then trim the start and end.
   - Community workflow: record to tape, then **lift → drop into the drum sampler** to chop a loop ([Elektronauts](https://www.elektronauts.com/t/op-1-field/172653?page=255)).
7. **Edit takes.**
   - lift (↑) a take, scrub with blue, drop (↓) to duplicate, split (✂) to cut.
   - shift + lift lifts all; shift + drop merges the drop; shift + split joins.
   - tape + ← undoes.
8. **Tape tricks.**
   - Turn gray to change tape speed: slow it down for lo-fi pitch drops, or record slow and play back at normal speed.
   - Use 5/Я to reverse, 6 to chop, 4 to break.
   - Use M1 and M2 to snapshot mixer or effect states. Pressing both blends them (original guide).
9. **Mix.**
   - Press mixer, then T1 for levels and pan, T2 for EQ, T3 for master FX (for example **mother** reverb), and T4 for drive.
10. **Print.** Press output, then T4 to record a live performance with tape tricks, then T2 to stop.

---

## 6. Typical styles and tempos

TE's "made on OP-1" showcase ([link](https://teenage.engineering/products/op-1/original/anniversary/made-on-op-1)) includes:

- beat sketches (Kenny Beats, Childish Gambino's live beat, "OP-1 trappin'")
- ambient (emymelis, Hainbach)
- live looping
- indie and pop sessions (Bon Iver, CHVRCHES, Depeche Mode)
- the main lead on Usher's "Scream"
- covers

Community output leans heavily toward **lo-fi and ambient** ([Matrixsynth](https://www.matrixsynth.com/2025/06/lofi-ambient-beats-w-op-1-field-lyra-8.html)). I found no specific OP-1 source for synthwave.

The tempo ranges and drum patterns below are general genre conventions, not OP-1 data ([Orphiq](https://orphiq.com/resources/bpm-tempo-guide), [SampleFocus](https://blog.samplefocus.com/blog/ultimate-guide-to-tempo-and-bpm-the-best-bpms-for-hip-hop-trap-dnb-and-more), [Mixgraph](https://www.mixgraph.io/tools/edm-genre-chart)). Step numbers refer to a 16-step pattern.

| Style            | BPM               | Pattern idea                                                       | Engines and effects that fit                                                               |
| ---------------- | ----------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Lo-fi / chillhop | 70–90 (about 80)  | kick 1, 9, 11; snare 5, 13; hats every 2 steps; swing about 55–60% | tape speed down, porta/cassette tape, spring or mother, sampled FM radio                   |
| Boom bap         | 85–95             | kick 1, 8, 11; snare 5, 13                                         | chopped drum-sampler loops                                                                 |
| Synthwave        | 80–110            | kick 1, 5, 9, 13; big snare 5, 13; 1/16 arpeggio bass              | digital, pulse, dimension; delay or cwo                                                    |
| House            | 118–130           | four-on-the-floor; clap 5, 13; off-beat hats 3, 7, 11, 15          | fm and dbox; grid                                                                          |
| Ambient          | 40–90 or no tempo | no drums                                                           | tombola or sketch sequencer, mother, tape reverse and slow speed, element LFO with g-force |

**Unresolved:**

- The dsynth encoder mapping and the exact screen resolution are still uncertain.
- The "seven undo levels" figure is unverified.
- The SVG millimetre coordinates come from my render measurements, not a TE drawing.
