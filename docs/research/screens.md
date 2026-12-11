# OP–1 field: screen UIs for show mode (synth engines, envelopes, drums, LFOs, sequencers, tape, mixer, tempo, I/O, system)

## 0. Sources, method and legal fences

**Primary source.** The OP–1 field user guide, firmware 1.7.0 REV 10, 78 pages: https://assets.teenage.engineering/_img/69f248938d433104c4dd1846_original.pdf

- I downloaded it to (a local scratch folder, not in the repo).
- I rendered all 78 pages at 1x with my own Swift/PDFKit renderer, then cropped every screen illustration automatically at 5x.
- Each PDF page is a two-page spread of 255 × 177 pt.

**Where the files are:**

- Screen crops: (a local scratch folder, not in the repo) (pNN_L/R_screen.png)
- Full spreads at 4x: (a local scratch folder, not in the repo)
- Page text: (a local scratch folder, not in the repo)
- These are TE artwork. Use them for reference only and never ship them.

**How each spread is laid out.** The spread's left page gives each encoder's job using small icons in its colour:

- a knob icon means **rotate**
- a filled dot means **tap**
- a "shifted" box means **hold shift**

**Secondary sources:**

- Original OP–1 guide: [sequencers](https://teenage.engineering/guides/op-1/original/sequencers), [lfo](https://teenage.engineering/guides/op-1/original/lfo), [tape](https://teenage.engineering/guides/op-1/original/tape-mode), [drum](https://teenage.engineering/guides/op-1/original/drum-mode), [help](https://teenage.engineering/guides/op-1/original/help), [reference](https://teenage.engineering/guides/op-1/original/reference)
- Reviews: [SOS OP–1 field](https://www.soundonsound.com/reviews/teenage-engineering-op-1-field), [SOS original](https://www.soundonsound.com/reviews/teenage-engineering-op1), [Attack Magazine FM](https://www.attackmagazine.com/technique/hardware-focus/unwrapping-an-unsung-hero-of-fm-synthesis-perhaps-exploring-the-op-1-field-op-1-og/), [CDM 2010](https://cdm.link/teenage-engineerings-op-1-instrument-hands-on-videos-why-its-different/)
- TE: [product page](https://teenage.engineering/products/op-1), [release notes](https://teenage.engineering/downloads/op-1/field)
- Forums: [op-forums tape styles](https://op-forums.com/t/whats-the-difference-between-the-fields-tape-styles/23421), [op-forums observations](https://op-forums.com/t/op-1f-observations-likes-and-dislikes/22576)

**Confidence tags used below:**

- **[M]**: seen in the manual illustration or legend
- **[D]**: documented in text
- **[I]**: my reading of a still image; motion is inferred
- **[our]**: our own design proposal
- **[unverified]**: not confirmed anywhere

**Legal fences:**

- The firmware is closed. The op-forums "custom graphics" thread and op1repacker work from SVGs extracted from the firmware. **Do not use them.**
- Everything below is our own description. Redraw from shapes, never trace.
- Specific artwork to reinterpret rather than copy:
  - the cursive brand script on the amp cabinet, a parody amp logo
  - the two cartoon musicians and the two gorillas in finger
  - the boxer on the punch screen
  - the drawings of TE products in com/list (TX‑6, PO, OB‑4)

**Not illustrated in the manual:** boot screen, help overlay, tape browser screen, FX/LFO browser lists, te boot. These are covered from text only in §9.

---

## 1. Global screen grammar (applies to every screen)

**Canvas**

- Black screen with rounded corners, aspect about **2.03:1** (crops are 1117 × 550 px). That is consistent with 320 × 160, but the resolution itself is [unverified].
- Everything is flat vector: thin strokes of about 1–1.5 px at 320 wide, no gradients, no shadows. The exception is the small isometric "encoder" drawings, which have flat shading.

**Palette** (exact fills sampled from the manual vectors; the real LCD will differ a little) [M]

| Role                                | Hex                                |
| ----------------------------------- | ---------------------------------- |
| bg                                  | #0A0B09                            |
| cream text/lines                    | #C9CBBA                            |
| blue bright                         | #4C7497                            |
| blue mid                            | #3D5978                            |
| blue dark/navy fill                 | #283B51                            |
| ochre                               | #7E5F3C                            |
| gray                                | #999C9A                            |
| dark slate                          | #566064                            |
| orange-red                          | #DC3C2A                            |
| deep red                            | #B9282B / #AC252A                  |
| maroon frames, inactive grid, wires | #482B3B (darker #271B1F / #36212C) |
| dim fills                           | #343839, #2E2E2C                   |
| tape-pack brown-gray                | #37342E                            |
| tape lanes                          | #201D19                            |
| dim warm gray                       | #554E43                            |

**Encoder colour equals element colour.** Whatever an encoder changes is drawn in that encoder's colour: label, number, dot, handle or curve. The original guide states this rule (green element → green encoder). On the field, original green becomes **ochre** and white becomes **gray**.

- Shifted (secondary) parameters are drawn **dimmed or in maroon** until shift is held. Examples: arpeggio's bottom row, dbox's second oscillator row.

**Typography.** All caps in a thin geometric mono-line face. Large values use very thin, tall numerals with rounded corners (mixer "02 34 45 23", tempo "125"). Small labels use the same face at about 8–10 px.

**Reusable UI atoms (draw once, reuse everywhere)** [M]

1. **Tag pills.** Small rounded rectangles with dark text:
   - `HOLD`: orange fill, black text, top-right of every sequencer
   - `ERASE`: navy fill, cream text, top-left
   - `SHIFT`: maroon tag under knob icons
   - bottom "soft-key" pills mirroring T1–T4, coloured blue / ochre / cream-gray / red (output, com)
2. **Parameter pop-up.** A tall cream panel (#C9CBBA) at the right edge, about 14% of the screen width and 85% of its height. It contains:
   - a coloured title block (e.g. "FM AMT.", "WAVE SHAPER", "CHORUS") filled in the encoder's colour
   - a black value box with thin numerals
   - an isometric knob drawing whose cap is the encoder's colour
   - It appears on **tap** for cluster, digital, dr wave and fm. The legend calls it "show pop-up", and the product page calls the feature pop-up info graphics.
3. **Value bubbles** (cluster, and the save overlay). A filled circle in the encoder's colour with a number and a small triangular tail. **The tail's angle is a knob pointer**: 3 → about 7–8 o'clock, 18 → 9 o'clock, 40 → 11 o'clock, 89 → about 4 o'clock. That is 0–99 mapped over roughly 300° [I].
4. **Lists and browsers.** A left column with the mode icon and a big slot digit (e.g. "7"). The middle list is blue text; the selected row gets a gray bar and cream text, with a thin blue scroll line. The right list is ochre text with an ochre scroll bar.
5. **Flow diagram blocks** (all LFOs). Rounded squares (#343839 or slate), "tag" boxes with a clipped corner holding big numerals, arrows, maroon wires, and a small isometric knob in a maroon-outlined square marked `SHIFT`.
6. **Text settings pages** (sys/list). Left list in blue; middle parameter names in ochre (selected row cream); right values in red or orange; `BACK` navy pill at bottom-left.

---

## 2. Priority for a live "show mode" (visual impact, most to least)

1. **Tape (T1–T4 in tape mode)**: reels, tape path, scrolling takes and loop. It is the default screen after boot.
2. **Tombola**: balls bouncing in a rotating polygon.
3. **Finger and finger (drum)**: two animated characters play along [D, SOS].
4. **String**: a 3D waterfall of string lines.
5. **FM**: four isometric cubes.
6. **Dimension**: a live Lissajous curve [D, SOS].
7. **dsynth / dbox**: a synth faceplate with knobs and sliders.
8. **Amp + tuner.**
9. **Mixer**: four VU needles.
10. **Master out**: two cream VU meters.
11. **Voltage**: a needle meter.
12. **Vocoder**: two heads.
13. **Pattern**: a step grid with a moving playhead.
14. **Sketch**: a drawing.
15. **Envelope.**
16. **Tempo**: a swinging metronome in free mode.
17. **Cluster.**
18. **Phase.**
19. **Pulse.**
20. **Sampler / drum sampler**: waveform and markers.
21. **Sound path**: animated signal flow.
22. **Output** (turntable), **input**, **com**, **lists**.

---

## 3. Synth engines (T1) — 14

The encoder order is always blue / ochre / gray / orange.

### string (manual p.18) — high impact

- **Layout:** an isometric "waterfall" of about 20 jagged polylines. Each is a snapshot of a vibrating string, stacked back-to-front from upper-left to lower-right, so the stack slants down and to the right.
  - Line colours run as a gradient across the stack: dark navy → blue → ochre/brown → cream → orange-red → deep red at the back right.
  - The lines sit on a faint perspective floor grid (#11181B).
- **Left side:** a vertical ladder of short ochre ticks between `+` (top) and `−` (bottom). One longer tick has the label `IMP` (ochre). The tick lengths taper, like a vertical bar meter.
- **Bottom-left:** `TENSION` (navy), with an elbow wire to a navy dot sitting on the floor grid.
- **Floor:** two cream dots on the floor near the front right, probably detune [I].
- **Top-right:** `IMP TYPE` in orange-red, with a thin vertical red bar to its right whose lower half is filled. That bar is the level indicator.
- **Encoders [M]:** tension, decay, detune, impulse. The original guide calls them tension, impulse decay, detune, impulse type.
- **Animation [our]:**
  - On each note-on, push a new line onto the front of the stack, shaped by the decaying audio buffer. Scroll the others back and let them fade.
  - Tension changes the jaggedness frequency, IMP sets the ladder height, and detune spreads the two floor dots.

### fm (p.16) — high impact

- **Layout:** four isometric **wireframe cubes**, each drawn as a hexagon outline with internal edges. Outer edges are blue; inner edges are dark gray. A label floats inside each cube:
  - `B` (blue): the base operator
  - `2` (red)
  - `34` or similar (cream)
  - `4` (ochre)
- The cubes overlap in a diagonal or cluster arrangement in the centre-left. The right edge carries the cream pop-up ("FM AMT. 48", blue knob).
- **Encoders [M]:** fm amount, frequency, topology, detune. Tapping any encoder shows the pop-up.
- **Behaviour [D, Attack Magazine]:**
  - **FM amount:** the operator cubes' outlines get brighter blue as FM amount rises.
  - **Frequency:** steps through sets of operator ratios, so the cube labels change.
  - **Topology:** nine algorithms. The cubes rearrange, from a serial diagonal chain at minimum to a parallel diagonal at maximum. A cube with nothing below or beside it is a carrier.
  - **Detune:** slides the cubes sideways. B and the gray-labelled cube move right; the ochre-labelled and orange-labelled cubes move left, and the outer ones move more.
- **Animation [our]:** tween cube positions between topologies, and pulse the outline brightness with the envelope.

### dimension (p.14, new on the field) — high impact

- **Left column:** a stack of six waveform icons in blue: NOISE box, narrow pulse, square, saw, saw+`SUB` tag, NOISE box. The selected one sits in a highlighted rectangle with a blue outline and dark fill.
- **Top bar:**
  - `WAVEFORM` (navy)
  - `STEREO` (ochre) with a tiny horizontal slider and tick: the modulation/stereo control
  - `FILTER FREQ 440 — 1440` (gray label, cream numbers)
  - `RES` (red)
- **Centre:** an XY oscilloscope with a dark grid. Dashed vertical lines sit at −1 and 1, with axis labels `-1 0 1`. Two or three overlapping blue **Lissajous figure‑eight loops** are drawn, one bright and one dim.
- **Right edge:** a red filled "peak" shaped like a trapezoid or bell (the resonance, or filter response) standing on the floor beyond a dashed line.
- **Encoders [M]:** waveform, modulation, filter cutoff, filter resonance.
- **Animation:** SOS confirms the curve is the live output plotted as X/Y [D]. Drive it with the L/R audio buffers; the RES peak height follows resonance.

### dsynth (p.15) — a full synth faceplate

- **Left block, top row:**
  - navy tag `1 XFADE`, with a navy knob marked `50` and two end dots, one of them red
  - `1 ENVELOPE 2` text with small navy number badges
- **Left block, bottom row:** `2 FREQ` tag with a slate knob and a tick ring labelled `1/8 … 1/2 … 1/1`.
- **Middle:**
  - `OSC 1` tag (ochre fill) with a vertical slider. Its icons are saw at top, square in the middle, sine at the bottom; the handle is ochre and cream.
  - Below it, `OSC 2` with the same slider, dimmed.
- **Envelope columns:** `ENV` tags (a cream pill for active, slate when dimmed). Each has a knob with labels `LONG DECAY` / `SHORT` / `ATTACK`, plus a vertical red LED ladder of about 7 segments.
- **Right:**
  - a small scope window with a teal sine, a crosshair, and two status dots (red ring and cream ring)
  - a `FILTER` box with a vertical cream line
  - `MODE` label
  - a **big orange-red knob** with a black centre and cream pointer, surrounded by ticks and square-boxed numbers `0, 1–7` (cross-modulation mode)
- **Encoders [M, resolves the open question in research/hardware.md]:**
  - blue: env crossfader
  - ochre: osc 1 waveform
  - gray: osc 1 envelope
  - orange: cross modulation
  - shifted blue: osc 2 frequency ratio
  - shifted ochre: osc 2 waveform
  - shifted gray: osc 2 envelope
  - shifted orange: filter cutoff
- **Shift behaviour:** holding shift swaps which row is lit (see dbox).

### amp (p.12, added in fw 1.6.0) — high impact

- **Centre:** a guitar combo amp cabinet with a maroon outline, a handle on top, and two feet.
  - The control strip reads `VOL COMP TONE DRIVE`. The most recently touched label turns cream; the others stay gray.
  - Four ring knobs in blue / ochre / gray / red, plus an input jack and three status dots (red, gray, gray).
  - The grille is a **12 × 9 grid of red rounded squares**, with a cream cursive brand script across it. **Use our own word or mark.**
- **Left:** a coiled red guitar cable runs in from the left edge and plugs into the jack.
- **Right:** a big thin numeral (e.g. "23") shows the value of the touched parameter.
- **Top-right:** a tiny jack icon with a red level tick (the input source).
- **Encoders:** volume, compressor, tone, overdrive. Tapping any one shows its value [M].
- **Input-source pop-up (input key):** the same layout as the input screen in §9. Blue picks the source and input confirms.
- **Tuner (T2 on amp) [M]:**
  - a "pedal" box with a dark top window reading `TUNER` in red, and a huge thin note glyph (e.g. "3")
  - a red arc across the top from `♭` to `♯`, with a cream ball needle on the arc
  - cream and dark wedge "ramps" at the left and right ends
  - a cable plugged in from the left, and the jack icon at top-left
- **Animation [our]:**
  - Pulse the grille squares with the output RMS: rows light from the bottom up, or the whole grid brightens.
  - Wobble the cable.
  - Move the tuner ball along the arc by cents.

### voltage (p.18)

- **Top:** a red `+` terminal disc on the left and a slate `−` terminal disc on the right. A cream horizontal wire joins them, with a **noisy squiggle** in the middle third and a faint maroon shadow squiggle.
- **From the − terminal:** an elbow line runs to `GROUND NOISE ⊢`, in a very dim label.
- **Bottom row:**
  - `AMPERE` label above a navy keyhole-shaped knob with a cream triangle pointer
  - in the centre, a square analogue **V meter** with a dial scale `12 48 115 230 380` and two needles (navy and red) pivoting from bottom-right
  - `VOLT` label above a red keyhole knob
- **Encoders:** modulation, ground noise, phase filter, detune.
  - blue → AMPERE
  - ochre → the squiggle amplitude [I]
  - gray → [unverified], perhaps a meter needle
  - orange → VOLT
- **Animation [our]:** squiggle amplitude follows audio and ground noise; the needles ballistically follow the RMS of two oscillators.

### vocoder (p.19, added in fw 1.4.2)

- **Left:** a side-profile head outline in ochre, with a vertical "spine" line and an ochre dot at the neck.
  - Two red dots: one at the ear, one at the mouth.
  - Behind the head, a red arc partly encloses it.
  - On the head, a navy box with blue numeral `5` (waveform) under the label `WAVEFORM` (blue).
  - In front of the mouth, a dark box with ochre `0` (formant).
  - `FORMANT` label in ochre below.
- **Right:** a top-down head outline in ochre (with a nose bump) holding a dark box with gray `7` (bands) and a red dot.
  - Red arc brackets sit at four positions around it.
  - `MIX` (red) above, `BANDS` (gray) below.
  - To its right, a fan of **about 20 radiating maroon lines** like a speaker cone or sound waves, longer at the top and bottom.
- **Top-right:** the active input source icon (here a small FM radio) with a red level bar. The manual says the active input shows there [D].
- **Animation [our]:** the radiating lines light per vocoder band (band energies); open the mouth dot or redden it with input level.

### cluster (p.13)

- **Top:** four value bubbles (see §1) with labels underneath: `WAVES` (navy), `WAVE ENV` (ochre), `SPREAD` (gray), `UNITOR` (red). The tail angle on each shows the knob position.
- **Body:** four horizontal full-width lines (navy, ochre, gray, red) at increasing vertical spacing. Each is flat at both ends with a **bumpy wavy section in the middle**:
  - the navy line's bump is small and to the right
  - the red line's bump is the biggest and widest
- **Encoders:** wave number, wave envelope, spread, unitor. Tapping any encoder shows its pop-up.
- **Animation [our]:** the bumps follow each layer's waveform or amplitude; spread widens the bumps horizontally.

### digital (p.13)

- **Layout:** a "constellation":
  - a cream dot at the top
  - three navy-blue dots
  - one red dot near the centre
  - one ochre dot far to the right
  - all joined by thin maroon lines into a polygon, with two long lines out to the ochre dot
- **Right:** the cream pop-up ("WAVE SHAPER 55", blue knob). It is shown as the default illustration.
- **Encoders:** wave shaper, octave, detune & ring modulation, digitalness. Tapping any encoder shows its pop-up.
- **Animation [our]:** each encoder moves its own coloured vertex, and the polygon edges reconnect.

### dna (p.14)

- **Layout:**
  - a dim title `CPU ID` at the top
  - `FILTER` (blue) on the left
  - a row of about 14 small square tiles carrying hex digits (`4 D 5 E 3`), filled in navy, gray, ochre or red with cream digits
  - an upper row of tiles joined by thin gray vertical stems to lower tiles at different depths, like a gel or barcode
  - one tile raised above the row with a stem down to a dark dot
- **Right:**
  - an ochre dot (upper) and a gray dot (lower), parameter positions [I]
  - a thin vertical red bar, partly filled (the noise level)
- **Encoders:** filter, wave number, wave modifier, noise.
- **Animation [our]:** the hex digits scramble on note-on, and the stem lengths follow the generated wave bytes.

### dr wave (p.15)

- **Layout:** one large orange-red periodic wave (rounded triangle or sine) across the full width at mid height, with the cream pop-up ("CHORUS 56", red knob) on the right.
- **Encoders:** wave type & length, filter, phase, chorus. Tapping any encoder shows its pop-up.
- **Animation [our]:** draw the live single-cycle wave; the shape morphs with wave type, and the chorus adds a ghost copy.

### phase (p.16)

- **Two side-by-side plots,** each with gray arrow axes.
- **Left plot (`PHASE`, navy):**
  - a blue sine and an ochre distorted sine sharing the origin (ochre dots at the origin and at the cycle end)
  - a gray dashed horizontal line with a dot at the top, under the dim label `DIST` at the bottom
  - a navy dashed line with a navy dot at negative y
- **Right plot (`FILTER`, cream):**
  - a cream dashed ceiling line with a cream dot
  - a red **chirp** (frequency rising to the right), with a maroon phase-shifted ghost copy
  - `TILT` (red) at the bottom
- **Encoders:** phase shift, distortion amount, phase filter, phase tilt.

### pulse (p.17)

- **Top row:**
  - `FILTER` (blue) with three overlapping ring icons, the middle one bright
  - a dark navy square-pulse waveform icon
  - `MOD` (red) with a short stepped red/maroon line
- **Main area:**
  - two pairs of **tall pulse bars** (cream outlines, dark fills) on a cream baseline
  - `AMPL` (ochre): a vertical ochre line with dot handles at the bottom and at a dashed top level
  - `TIME`: a gray horizontal dumbbell between the first and second pulse, the spacing to the second pulse
- **Encoders:** filter, amplitude, second pulse, modulation.
- **Animation [our]:** the bars scroll left at the note frequency; the dumbbell length follows second pulse.

### sampler (synth sampler, p.17 and p.20)

- **Top bar:**
  - a blue ▶ play-direction triangle
  - `TUNE 34 (56)` (ochre)
  - `FADE 3` (gray)
  - `+5` (red, gain)
- **Body:** two stacked rounded waveform panels labelled `L` and `R`, each a **cream fill (#C9CBBA) with a black waveform**.
  - The waveform is drawn as a mirrored absolute-value envelope. A forum user confirms the folded, mirrored drawing ([op-forums](https://op-forums.com/t/op-1f-observations-likes-and-dislikes/22576)).
  - The area outside start/end is shaded gray.
  - A gray diagonal wedge at the loop-out side shows the loop fade.
- **Four vertical markers**, each with a small coloured cap above and below the panels:
  - blue: start
  - ochre: loop in
  - gray: loop out
  - red: end
- **Zoom view (tap an encoder):** a thin mini-overview waveform strip along the top, with the selected region highlighted cream. The panels zoom around the tapped marker.
- **Encoders:** start, loop in, loop out, end. Tap = zoom around that marker. Shifted: direction, fine tune, loop fade, gain. Shift-tap ochre = finer tune.
- **Animation [our]:** a cream playhead sweeps from start, cycles through the loop and runs on to end on release.

---

## 4. Envelopes (T2)

### Synth envelope (p.22)

- **Layout:** an ADSR curve on a faint navy baseline with thin dark vertical guide lines at each breakpoint.
  - attack: a **navy-blue convex curve** rising from a bottom-left blue dot to the peak
  - decay: an **ochre concave curve** from an ochre dot at the peak down to an ochre dot at the sustain level
  - sustain: a blue horizontal line to a blue dot
  - release: a blue concave fall to a blue dot at the bottom right
- **Positions** (as % of the screen): start (12%, 85%); peak (25%, 18%); sustain start (41%, 52%); release start (72%, 52%); end (87%, 85%).
- **Encoders:** attack, decay, sustain, release.
- **Play mode (shift):** a text page with large left-aligned rows in encoder colours:
  - `PLAY MODE POLY` (blue)
  - `PORTAMENTO 20` (ochre)
  - `BEND RANGE 3 NOTE` (cream)
  - `VOLUME 10` (red)
  - Shifted encoders: play mode, portamento, bend range, volume [M].
- **Animation [our]:** a moving dot rides the curve per voice (gate-driven).

### Drum envelope (p.38)

- **Layout:** a dashed navy baseline at mid height.
  - a blue convex attack curve rising from a blue dot to a blue peak dot, with a stem down to an ochre dot
  - an ochre flat line along the baseline to another ochre dot
  - a stem up to an ochre dot, then an ochre decaying release curve to an ochre end dot
- **Encoders:** attack, gain, release, timing.

---

## 5. Drum engines, kit view and browsers

### Drum sampler (p.36)

There is **no** separate 24-key grid on the field drum sampler. The view is per key, chosen by pressing that key [M]. The original guide says the same: select the key first [D].

- **Main view:**
  - top bar: `D3` (the currently selected key, cream thin numerals); a blue note glyph with `+20.00` (tuning); a tiny cream overview waveform of the whole file; a red `→|` play-mode icon (play to end) at the right
  - body: the same L/R cream panels as the sampler, with an ochre in-marker and a gray out-marker; the outside regions shaded gray
- **Zoom/shift view:** `D3`; blue ▶ (direction); an ochre `L ⏀ R` pan knob glyph; `ATTACK 3` (gray, fade); `+5` (red, gain). A diagonal gray fade wedge appears.
  - Firmware 1.7.0 added fade-in/out visualisation ([notes](https://teenage.engineering/downloads/op-1/field)).
- **Encoders:**
  - rotate: tuning / in point / out point / play mode
  - shifted rotate: direction / panning / fade amount / gain
  - tap: blue fine tuning, ochre in-point zoom, gray out-point zoom
  - shift-tap: ochre stereo L+R or stack A+B, gray attack/release
- **Animation [our] for a kit view:**
  - Flash a key label (e.g. `D3`) per drum hit, and redraw the slice region.
  - A 24-cell slice strip above the waveform would be **our** addition [our].

### dbox (p.37)

- **Layout:** the dsynth faceplate (§3), **plus a 2-octave mini keyboard** at the bottom right under the big MODE knob.
  - gray keys with black sharps
  - **the selected or playing key is filled blue**
  - Firmware 1.4.7 fixed the dbox black keys ([notes](https://teenage.engineering/downloads/op-1/field)). Every key is a different sound [D].
- **Shift:** dims the osc 1 row and the MODE label, lights the `OSC 2` tag in ochre and its `ENV` tag in cream, and lights `FILTER`. The big knob turns into a black disc with a small red centre (filter).
- **Encoders:** pitch, waveform, envelope, cross modulation. Shifted: pitch, waveform, envelope, filter cutoff.
  - The legend says blue = pitch, yet the drawing labels the blue knob XFADE: an inconsistency in the manual.
- **Animation [our]:** light the hit key blue on each drum note; this is the best "kit view" for a show.

### Preset, kit and engine browsers (pp.9–11, 35)

- **Layout:** the list atom from §1.
  - Left: the synth wave icon or drum icon, plus the big slot digit `7`.
  - Middle: engine names in blue, with the selected one in cream on a gray bar.
  - Right: presets in ochre.
- **Drum example:** `DBOX` / `DRUM` in the middle, kit names in ochre on the right.
- **Encoders:** blue = engine, ochre = preset; press 1–8 to confirm.
- **Folders:** the engine list also holds `SNAPSHOT` and `USER` folders.
- **Save overlay (p.10):** drawn over the current engine screen. A cream-bordered capsule holds a blue circular slot badge (`2` plus the wave icon) and a black box with a **red starburst spinner** and `SAVING`.
- **Sequencer browser (p.47):** the sequencer dots icon at top-left; `ARPEGGIO … TOMBOLA` in blue, with the selected row highlighted.

---

## 6. LFOs (T4) — 6

All six are **flow diagrams**, not animated graphics in the manual. The field's element LFO shows **no g-force graphic**: just a `G` in a circle [M]. Any tilt animation is **[our]** design.

| LFO                 | Diagram                                                                                                                                                                                                                                                                                                                                                                          | Encoders [M]                                                                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **element** (p.30)  | `SOURCE` block (dark square, black circle with blue `G`) → blue arrow → `AMOUNT` tag box (ochre `100`) → `DEST` slate block (cream wave icon). A gray wire loops over the top into DEST. A maroon arrow comes from a `PARAMETER` box (isometric knob with red cap, `SHIFT` tag), with the red label `GAIN` above. Source icons: G (g-force), mic (external), envelope shape, SUM | source, amount, destination, parameter; tap orange = parameter                                                                                         |
| **random** (p.29)   | A stepped random-wave icon above the row. `SPEED` (navy circle, blue `4`) → `AMOUNT` (ochre `34`) → a junction → knob box. `DEST` slate block with maroon `DEST` tag above. `ENVELOPE` box (red diagonal ramp) below the junction. A red ▼ and `PARAM` red tag under the knob                                                                                                    | speed, amount, destination, envelope; tap orange = parameter                                                                                           |
| **tremolo** (p.32)  | `SPEED` = a small **clock face** with a blue hand (the original guide says a numbered clock means tempo-locked, a hand means free-running), with ▼ `SHAPE` navy tag below. It splits into two rows: `AMOUNT` (ochre 100) → `ENVELOPE` (red diagonal) → `DEST` (♩ note, i.e. pitch), and (cream 100) → envelope (rising curve) → speaker icon (volume)                            | speed, pitch amount, volume level, pitch envelope; shifted: blue speed fine, orange lfo shape (sine/saw/exp/square/blip)                               |
| **value** (p.33)    | A square-wave icon. `SPEED` (navy filled square, blue `4`) → `AMOUNT` (ochre `34`) → `DEST` → knob box `PARAMETER` with `GAIN` above. ▼ `SHAPE` under SPEED                                                                                                                                                                                                                      | speed, amount, destination, parameter; tap blue = shape (square/ramp/saw/sine); shift blue = speed fine; tap orange = parameter                        |
| **velocity** (p.34) | A mini piano icon `VELOCITY` splitting into `AMOUNT` (ochre `30`) → `DEST` ← `PARAMETER` (gray-cap knob, red `TOPOLOGY` label) and (blue `100`) → speaker icon                                                                                                                                                                                                                   | Legend: destination amount, volume amount, destination, parameter. The colours in the drawing do not match the legend: amount is ochre, volume is blue |
| **midi** (p.31)     | A `MIDI` piano icon → `CONTINUOUS CONTROLLER` with big numerals `1 2 3 4` (blue / ochre / gray / red) → four slate blocks (wave, wave, envelope, `FX`) → four knob boxes below (caps red / brown / gray / blue, `SHIFT` tags on the outer two). A maroon `DEST` bracket on the right                                                                                             | rotate = parameter 1–4; shifted = destination 1–4                                                                                                      |

**Animation [our]:**

- Run an animated dot along the wires at the LFO rate.
- Make the AMOUNT numerals pulse.
- For element g-force, tilt the `G` disc with device-motion or a fake sway in show mode.

---

## 7. Sequencers — 7 (shift + sequencer opens the browser)

### tombola (p.51) — high impact

- **Centre:** a **hexagon outline** in gray (#999C9A), about 30% of the screen width, centred slightly right of middle. About 7 **navy-blue balls** pile at the bottom in the illustration.
- **Top-left:** a blue rotation-arrow icon with a cream numeral `2` (rotation speed), and under it a small knob plus a blue hand icon (manual/crank mode).
- **Top-right:**
  - `G-FORCE` (ochre) with a small dark circle and cream dot (heaviness/gravity)
  - `BOUNCE` (red) with a **wedge meter** (a red-filled right triangle inside a maroon triangle)
- **Behaviour [D, original guide]:**
  - Each played key drops a ball (a note) into the drum.
  - Blue sets spin speed and direction.
  - Ochre sets gravity.
  - Gray (white on the original) "shape": the original says it opens the drum to let notes escape.
  - Orange sets bounciness (mass).
  - A harder wall hit plays louder.
  - Shift + blue gives manual crank.
  - SOS mentions notes spinning off through openings in the wall [D].
- **Field encoders [M]:** rotation speed, heaviness, shape, bounciness; shift blue = manual mode.
- **Animation [our]:** a 2D physics simulation.
  - Rotate the polygon at the blue rate.
  - Change the polygon side count or open a wall gap with the shape control.
  - Apply gravity and restitution.
  - On each collision, play the ball's note with velocity from the impact speed and flash the ball cream.

### finger (synth, p.49) and finger (drum)

- **Layout:**
  - Top-left: navy `ERASE` tag. Top-right: red `HOLD` tag.
  - Top centre: a thin slider with an **ochre dot** (swing).
  - Below it: an **8 × 4 dot matrix**, dim gray with lit cream dots: the current pattern.
  - Centre: a red-outlined **plus/cross shape with `JOIN`** (the play mode: join, replace or fill).
  - Below that: `−|` (red) and `+|` (ochre) labels over a **mini keyboard of 7 white keys** (the selected white key filled cream) with black keys above.
  - Gray dots flank the keyboard.
- **Left and right:** two cartoon characters with glasses, shown from the chest up. The left one wears a navy jacket, the right one ochre. Each raises both index fingers.
  - Under each, a dashed step line (the pattern length; a cursor underscore marks the edit position).
  - Under that, a wide pill: `A` (navy, active) and `B` (dark).
- **Drum version:** two gorillas behind drum kits (bass drum with a starburst, toms, hi-hat, cymbals), sticks raised in fists. Cowbells hang above. The same centre UI.
- **Behaviour [D]:**
  - Each white key holds one pattern.
  - A second held key layers, replaces or fills, per play mode.
  - The characters animate with the sequence.
  - Since fw 1.3.2 the finger sequencer supports velocity.
- **Encoders [M]:** move cursor, swing, pattern length, hold; shifted blue = erase notes, shifted orange = play mode.
- **Animation [our]:** use our own characters. Alternate finger taps or drum hits on each step; highlight the A or B side for the key whose pattern is playing.

### pattern (p.50)

- **Layout:** `ERASE` (navy), `48%` (ochre, swing), `HOLD` (red).
  - A grid of **16 step columns × 13 pitch rows**, about 70% of the width. Notes are ochre dots placed **on line intersections**.
  - Cream vertical bar lines every 4 steps.
  - A **blue vertical line = cursor**.
  - Columns past the pattern length use a **maroon grid** with cream dots (inactive steps; the illustration shows length 12).
  - A cream ▶ at the left edge marks a row (root, or the row being played) [I].
- **Encoders [M]:** move cursor, swing, pattern length, hold; shifted: erase notes, offset notes, move section, play mode.
- **Behaviour [D, original guide]:** live mode shows a moving cream playhead line.
- **Animation:** a playhead column sweeps across; flash the dots as they trigger.

### arpeggio (p.48)

- **Top row:** `1/8` (blue, note value); `ALL` (ochre, trigger mode); a gray dot-dash pattern `●–●●` (trigger pattern); `HOLD` (red).
- **Middle:** a 5-line **music staff** (dark gray) with cream quarter notes (one with a ♯) showing the notes being arpeggiated, stepping up and down.
- **Bottom row** (shifted parameters, dim):
  - `12 NOTE LENGTH` (blue)
  - `TYPE ②` (dark)
  - a navy ramp/wedge icon (pause/skip)
  - `SWING 56%` (maroon)
- **Encoders [M]:** note value, trigger mode, trigger pattern, hold; shifted: note length, type, pause/skip, swing.
- **Animation [our]:** new notes appear on the staff as they play, scrolling left.

### endless (p.48)

- **Top-left:** `1/4` (blue) plus the small knob and hand icon (manual mode).
- **Below it:** a **4-column dot matrix** (about 9 rows; cream lit or dark) — the trigger pattern or steps [I].
- **Centre:** a giant thin-outline numeral `128` (step count; up to 999 since fw 1.2.5).
- **Top-right:** `OFF` (ochre, swing [unverified]) and `HOLD`.
- **Encoders [M]:** note value, swing, trigger pattern, hold; shifted blue manual mode, gray rotate pattern, orange direction.
- **Animation [our]:** count the current step in the big numeral; light the dots.

### hold (p.50)

- **Layout:** `D3` (blue, break point), `POLY` (ochre), `HOLD`.
  - An upper **3-octave keyboard**, all slate gray.
  - A lower 3-octave keyboard: the left two octaves are cream (the held/drone zone), with one key filled blue (the break-point key).
  - The right octave is slate.
  - A blue vertical marker with a → arrow at the boundary (the transpose offset) [I].
- **Encoders [M]:** break point, mono/poly, transpose, hold; **tap orange = clear**. This corrects research/hardware.md.
- **Animation:** light keys as notes are held or played.

### sketch (p.51)

- **Layout:** a 10 × 7 dot grid of dim gray dots.
  - Top-left: `ⓧⓨ DRAW` (X in a blue disc, Y in an ochre disc) and `ⓧⓨ MOVE` (X in a gray disc, Y in a red disc).
  - A **thin cream line drawing**. The example is a symbol; draw anything.
- **Encoders [M]:** draw x, draw y, move x, move y; shifted: erase, use divider, use grid, hold.
- **Behaviour [D]:**
  - The shape controls pitch.
  - Shaking the unit erases.
  - Shift + blue counter-clockwise traces backwards while erasing.
  - The speed divider runs from /4 to ×16.
  - The product page lists a new sketch image.
- **Animation [our]:** a cream cursor dot travels along the path at the tempo; its y position sets pitch.

---

## 8. Tape, mixer, tempo

### Tape screen (p.39) — the default screen after boot

**Elements and positions** (as % of the screen width and height) [M]:

- **Timecode** `04:20:00` in cream thin numerals: top centre (50%, 11%).
  - Below it, five short tick marks with the centre one brighter (a scrub or speed indicator [I]).
- **Two reels** at (30%, 37%) and (70%, 37%). Each has:
  - a thin cream outer ring, radius about 11% of the width
  - a cream hub disc, radius about 6%
  - a black centre with three small notches and a cream centre dot
  - a cream radial line through the reel (rotates with it)
- **Tape pack.** The left reel has a darker brown-gray **tape-pack disc** (#37342E) between hub and ring; the right reel has none. This reads as tape amount and position [I].
- **Between the reels:** a cream `◀◀` transport icon (it changes with state: play, rewind, etc. [I]) and `100%` in slate (tape speed).
- **Tape path:** gray lines from each reel down to small filled gray rollers, then hollow cream ring rollers, then to a **cream tape-head block** at (50%, 66%).
- **Playhead:** a cream vertical line drops from the head through the track lanes to the bottom.
- **Left edge:**
  - the current-mode icon (synth wave, dark gray) at (9%, 62%)
  - a cream vertical bar at the top-left (4%, 7–19%), purpose [unverified], possibly the selected-track indicator
- **Right edge:** a vertical meter line at x = 95% with a **red dot handle** (recording level) and a red filled bar below (input level).
- **Ruler** at y = 77%:
  - gray bar ticks every about 15% of the width
  - an **ochre loop line** from a hollow ochre ring (loop in) to a filled ochre dot (loop out)
- **Four track lanes** at y = 82 / 85 / 88 / 92%: dark strips (#201D19).
  - **Take blocks** are coloured bars. The illustration shows a blue take on track 1 and a red take on track 2.
  - The original guide's colour logic: takes are gray; a track that has material shows orange; the take under the head turns blue (ready to edit).
- **Encoders [M]:**
  - blue: scrub (shift: slide a take). Fw 1.2.5: lift the tape head with blue.
  - ochre: loop out (shift: loop in)
  - gray: tape speed (shift: tape speed %)
  - orange: recording level (shift: recording pan)
- **Shift in free mode:** shows the loop BPM (fw 1.7.0).
- **Behaviour [D]:**
  - Reels use a light physics model, coasting like tape when stopped (CDM, original OP‑1).
  - Bar lines scroll with the tape when beat match is on (SOS).
  - Each tape style changes the tape graphics (SOS, product page). The exact per-style art is [unverified].
  - Forum reports on disc mini: break (trick 4) stops almost instantly while position keeps tracking, where tape slows to a stop; rewind moves in small jumps instead of accelerating ([op-forums](https://op-forums.com/t/whats-the-difference-between-the-fields-tape-styles/23421)).
- **Animation [our]:**
  - Reel angular speed = tape speed × direction, with inertia.
  - The left pack shrinks and the right pack grows with position.
  - Takes scroll left past the fixed playhead.
  - Loop markers blink when the loop is active (fw 1.6.7 mentions blinking loop markers).
  - The red meter follows input.
  - Reverse (trick 5) flips the reel direction; break (trick 4) decelerates the reels.

### Tape browser (shift + tape)

- Not illustrated as a screen.
- The manual shows **line drawings of the four tape styles**:
  - a studio reel-to-reel with solid reels and 4 VU meters
  - a vintage reel-to-reel with three-hole reels
  - a porta cassette multitracker with knobs, 4 faders and a cassette window
  - a MiniDisc deck reading "MD"
- **Encoders [M]:** blue tape style, ochre tape; taps: blue rename, ochre load, gray new, orange erase/delete.
- Proposal [our]: show each style as a small line icon in a list.

### Mixer T1 (p.43)

- **Layout:** four equal columns separated by thin dark dividers. Each column has:
  - a **VU arc** (`20 −10 −5 0 +3`, red segment from 0 to +3) with a red needle
  - a large faint track number behind the arc
  - a navy arc below the meter (pan range)
  - a **pan knob**: a filled circle in the encoder colour with a cream pointer, `L`/`R` letters and two dots
  - a **huge two-digit level number** in the encoder colour
- **Encoders [M]:** rotate = track level; shifted rotate = pan; tap = mute (shift + T1–T4 also mutes).
- **Animation:** the needles follow per-track RMS with VU ballistics.

### EQ (T2, p.44)

- **Layout:**
  - three fader columns: `100 HZ` / `LOW`, `1 KHZ` / `MID`, `10 KHZ` / `HIGH`, with tick ladders and handles in blue / ochre / gray
  - a **maroon response curve** threaded through the three handles
  - a fourth column: a red handle between a red `MAX EQ` pill (top) and a cream `CLEAN` pill (bottom)
- **Encoders:** low, mid, high, eq amount; taps toggle each band and the whole EQ.

### Master FX (T3)

- The same screens as the effects. The boxer on the punch screen is in the manual; out of scope here.

### Master out (T4, p.45)

- **Layout:**
  - `MASTER` with two faders (blue L, ochre R handles) and `L` `R` boxes below
  - a `SHIFT LOCK` maroon bracket over **two cream analogue VU meters** (L, R), each with a black level needle and a red peak needle, and a red +3 zone
  - `PEAK ●` lamps (red when lit)
  - `LEFT 45` / `RIGHT 45` in big thin numerals
  - right column: `DRIVE 23` (gray) and `RELEASE 23` (red)
- **Encoders [M]:** master left, master right, drive, release; shifted blue/ochre = stereo link.

### Sound path (shift + mixer, p.46)

- **Layout:** an icon flow diagram.
  - Keyboard → sequencer dots box (`SEQ`/`KEY` tags) → synth wave / drum icons → `FX` (maroon pill, with a `MOD` gray pill feeding both).
  - → a `TRACK 2` box holding a reel-to-reel icon, a level bar and a `TAPE` pill.
  - → `EQ` (ochre pill), fed from four mini VU arcs above, then `FX` → `MASTER` (cream pill) + `DRIVE`, sitting in a box with two faders (`45` blue / `45` ochre).
  - → a speaker icon, and a dot-matrix LED column at the right.
- **Red ⚠ triangles** appear next to any stage whose level is at zero [D].
- **Animation [our]:** run dots along the arrows with the signal level; flash the warnings.

### Tempo (metronome key, pp.52–53)

- **Header:** `SONG BPM` (blue) ●—`LINK`—● `TAPE SPEED`, with a red metronome icon at far right above a thin red vertical level bar.
  - LINK colour: **ochre** = master clock sent; **red/orange** = MIDI sync received; dim = free.
- **Left panel** (maroon frame): `125` (huge, blue); lower half `PLAY BPM 176.8` (gray).
- **Right panel:** `1.4:1` (huge, gray) with a 2 × 2 grid: `19 | CMS`, `7.5 | IPS`. These are the physical tape speed values.
- **Centre:** depends on the sync mode, with a mode pill in an ochre outline at the bottom:
  - **free:** a **pyramid metronome** with a red pendulum rod and a cream weight. It swings when the metronome is on.
  - **beat match:** a stack of three icons (tape oo, MIDI DIN, sequencer dots), showing what receives the clock.
  - **midi sync:** `EXT CLOCK` and a DIN icon.
  - **PO sync:** a drawing of a pocket-operator device.
  - **1/16 sync:** `EXT CLOCK` and a DIN icon.
- **Encoders [M]:**
  - blue: song bpm (shift: bpm fine)
  - ochre: sync mode (shift: PO / 1/16)
  - gray: tape speed
  - orange: metronome level (tap: metronome sound)
  - ←/→ nudge the tempo
- **Animation:** swing the pendulum on each beat; blink the link dots on each clock pulse [our].

---

## 9. I/O, system, overlays

### Input (shift + input, p.54)

- **Layout:** four line-art source icons in a row, with labels below. The selected one is cream; the others are slate.
  - a 3.5 mm jack, `STEREO`
  - an FM pocket radio with antenna, `96,25`
  - a mixer-like USB device, `USB`
  - an ear with a red arrow going in, `OUT-IN`
- **Right edge:** a red `+0.0` readout (gain); a vertical slider with a gray knob dot (threshold); a red level bar; `TRIG`.
- Fw 1.7.0 shows custom icons when TE devices are connected.
- **Encoders [M]:** input source, input options (stereo/mono or FM frequency), threshold, input gain; tap ochre = FM scan.

### Sampling (p.21)

- **Standby:** a black capsule holding a 2-octave keyboard (gray keys, the target key cream), plus a mic tile and a navy `STANDBY` pill.
- **Recording:** a large red rounded rectangle `RECORDING!` (cream text) over a seconds ruler `0 … 6 SEC` with a red progress line.

### Output / mixdown (p.55) and FM transmit (p.56)

- **Mixdown:**
  - `OUTPUT` cream pill title
  - a line-art **turntable** with a record labelled `B` (side) and a `3:45` time box
  - `⊚ MIXDOWN`
  - a radio-mast icon with `96,25`
  - bottom pills: ▶ (navy), ■ (ochre), `A` (cream, side), ● (red)
  - Blue selects the output; T1–T4 or taps act as play / stop / side / record.
- **FM transmit:**
  - the mast emits red radio arcs and its frequency turns ochre
  - pills read `LIVE` (navy) and `TUNE` (ochre)
  - when an OB‑4 is detected, its small icon replaces the mast and an `OB-4` pill appears

### Com (shift + output, p.57)

- **Layout:**
  - a small flat **drawing of the OP–1 field itself** (cream body, dark display, four coloured knob dots, black keys) under a navy `ADVERTISE` tag with ▼
  - a USB cable from its right side forking to a keyboard+O device icon and a red lightning (charging) tile
  - bottom pills: `SYS` (navy), `CTRL` (ochre), `LIST` (cream), `MTP` (red)
- **Taps:** blue = advertise BLE MIDI; orange = toggle USB charging.
- **Sub-screens:**
  - **sys:** the text-settings atom. Settings: KEYBOARD (velocity, detune cents, detune notes), SYSTEM (brightness, country, input, power off, count in, USB mode 2/8/10 ch), MIDI, CLOCK, BATTERY (% and input-limit mA), MONITOR (a scrolling MIDI event log with CH/VAL columns and CLOCK / SENSE / SYSEX lamps).
  - **ctrl:** the OP–1 drawing plus a cream keyboard below and a laptop drawing connected by a cable. Encoders: MIDI channel, encoders relative/absolute, octave.
  - **list:** `DEVICES` navy header with a device list on the left; device name, `STATUS CONNECTED` navy pill and a device line icon on a grid on the right; rows CLOCK / NOTES / OTHER / TIMESTAMP with values. Encoders: device, parameter, value. Fw 1.7.0 redesigned this view.
  - **mtp/disk:** the ctrl drawing plus a red `EJECT` pill.

### Popups

- **Power off:** a cream card with a red title bar `POWER OFF?`, the line `FLIP POWER SWITCH TO ABORT`, and a countdown of seven dots `0–6` (red dots filling left to right, a lightning icon at 6). Below the card: `COM FOR INSTANT OFF`.
- **Low battery popup:** exists (fw 1.1.2), appearance [unverified].

### Help overlay

- **Not illustrated.**
- The field manual: pressing help shows a quick overlay with the basic information for the current screen; shift + help opens the built-in guide (tutorial plus sections, navigated with T1–T4 and the encoders).
- The original guide: help shows a speech bubble with the mode and sound; hold help plus a key to see that key's name and function; hold help while playing to see note information.
- Holding help also shows the battery level on the LED strip.
- Style [our]: a translucent black layer with four colour-coded callouts aligned to the encoder positions, plus one line of text in a speech-bubble shape.

### Boot

- **Not illustrated.**
- The manual: the display shows the logo and the installed firmware version, then goes to the tape screen.
- On the original OP–1, SOS described boot as reels with scrolling tape.
- [our]: an "OP–1" wordmark plus a version line such as `1.7.3` with a short fade, then reels spin up into the tape screen.

### te boot

- A bootloader entered by holding com while switching power on. Key 1 = update disk mode; key 7 = factory reset; press orange to confirm.
- Appearance [unverified]. Don't simulate a factory reset in show mode.

---

## 10. Corrections and additions for research/hardware.md (from the legends)

- **dsynth:** blue env crossfader, ochre osc 1 waveform, gray osc 1 envelope, orange cross modulation. Shifted: osc 2 frequency, osc 2 waveform, osc 2 envelope, filter cutoff.
- **hold:** blue break point, ochre mono/poly, gray transpose, orange hold; **tap orange = clear**.
- **LFOs:**
  - random: speed, amount, destination, envelope (tap orange = parameter)
  - element: source, amount, destination, parameter
  - value: tap blue = shape
  - tremolo: shift orange = shape
- **Mixer:** rotate = level, shifted = pan, tap = mute.
- **Inconsistencies inside the manual:**
  - the velocity LFO's colours do not match its legend
  - the dbox legend says blue = pitch, but the drawing labels the blue knob XFADE
  - keys 4/5 show different icons on p.9/35 and p.40; p.40, the tape-tricks page, is authoritative: 4 = break, 5 = reverse

---

## 11. What drives each screen's motion in show mode

| Driver                    | Screens and elements                                                                                                                                                                               |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Encoder values (instant)  | every coloured element; bubble tail angles; slider handles; knob pointers                                                                                                                          |
| Note on/off and velocity  | string (new line), dbox (key lights blue), finger characters, tombola (ball drop), arpeggio (staff), hold/pattern (dots), envelope (rider dot), sampler/drum (playhead, D3 label)                  |
| Audio buffer / RMS / FFT  | dimension (Lissajous from L/R), dr wave/cluster/pulse (waveforms), amp grille, voltage squiggle and needles, vocoder rays (bands), mixer/master VU needles, input/tape red meters, sound-path dots |
| Transport / tape position | reels (spin with inertia, pack sizes), take scroll, timecode, loop blink                                                                                                                           |
| Tempo clock               | metronome pendulum, pattern/endless playheads, LINK dot blink, LFO wire dots                                                                                                                       |
| Physics                   | tombola balls; tape reel coasting                                                                                                                                                                  |
