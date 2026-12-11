# OP–1 field screen motion: TE official media and the community Figma files (Topic A)

## Summary

**Sources that actually show motion:**

- **TE's own videos.** All four were captured at 1080p (25 fps for the TE edits; the stream is about 30 fps):
  - "OP–1 field overview" (BgUgYuE1oHY)
  - "OP–1 field introduction" (PcuhSu1dxZE)
  - "midnight operations ep 20 – OP–1 field update 1.6.0" (J01W7r6nbB4), a 66-minute stream with the field on camera
  - the terminal teaser (UbSAUYS8nIY)
- **Son Wu's cwo tutorial** (INzzjy-GiMY). I used it to cross-check the cow.

**Sources with no screen motion:**

- teenage.engineering/products/op-1 and the web guide contain no video or animated media. Their `video-js` player has no sources, and the images are static renders.
- The `/now` pages carry TE's own static vector screens: 440×212 SVGs, listed in section 13.

**Method**

- **Frame capture:** headless Chrome over CDP on the youtube-nocookie embed. Each frame is drawn from the `<video>` element onto a canvas and exported as a PNG. Video files were never downloaded.
- **Measurement tools** are in `…/scratchpad/anim/scripts/`:
  - `lineang` for reel angle
  - `needle` for gauge angle
  - `blobs` and `orient` for particles
  - `brightcol` for colour
  - `centroid`
  - `grab_audio.mjs`, which records per-frame colour and audio RMS/pitch together

**Frame rates and labels:** steps of 0.04 s are 25 fps footage; steps of 0.033 s are 30 fps. Labels marked [measured] come from pixel analysis, and [inferred] marks guesses.

**Screen geometry in the overview crops:** the screen spans x 8–550 and y 8–278 in the 560×284 crop, so 1 screen unit (320×160) ≈ 1.69 crop px. This matches the manual: reel centres measured at (31%, 39%) and (68%, 39%), timecode at y ≈ 13%.

---

## 1. Global rules (all screens)

**Screen switches are hard cuts.**

- Mode key, T1–T4 and effect select all switch within ≤1 frame (<40 ms). [measured]
- tape→dimension at 0:07.28, sampler→tape at 0:09.80 and mixer→dimension at 0:14.16 each show one in-between frame. That frame is the display's scan or a camera artefact, not a designed fade.
- The effect list → cwo switch in the stream (12:06.97–12:07.03) has 1–2 dark frames, then the full scene.
- No slides, zooms or fades, with two exceptions: the tape-style browser (section 9) and the boot logo (section 2).

**Value changes are discrete per encoder detent.**

- Numbers, ladders and figures jump to their new state within one frame. There is no tweening.
- Examples: the mother MIX ladder in the overview at 1:33.7–1:37.1, and FEEDBACK 62→58→46→43 in Son Wu at 5:53.35–5:53.75.

**Help/mode bubble** (intro, 0:35.76–0:36.36 and 0:37.76–0:39.16):

- Pressing a mode key shows a centred outlined speech bubble "⊙⊙ TAPE".
- Four small boxed numerals 1–4 sit along the bottom; the current track is bright, the others dim.
- The screen underneath dims to about 10–15%.
- The overlay appears and disappears in 1 frame and lasts for as long as the key is held (about 0.6–1.4 s in this footage).

**FX OFF overlay** (Son Wu, 3:35–4:29):

- Toggling T3 off draws a white rounded pill reading "FX OFF" in the middle.
- The whole effect scene stays visible but dimmed to roughly 40%.
- It persists while the effect is off.

**Lists** (preset, engine, effect and tape browsers):

- The selected row is drawn at the top in bright white; the rows below it are gray.
- Each encoder step scrolls by exactly one row, with a single blended/ghosted frame (≤40 ms) and no smooth scroll.
- Measured at overview 0:18.84→0:18.88 and 0:19.60→0:19.64; frames in `preset-browser/`.

---

## 2. Boot (two independent sources agree)

**Sources**

- Intro, fw 1.0.12: PcuhSu1dxZE at 0:12–0:17. Frames in `boot/intro/`, every frame.
- Real power-on in the stream: J01W7r6nbB4 at 48:02–48:26. Frames in `boot/mo/`, every frame.

**Sequence** (t=0 is the first logo frame)

| t                                      | Event                                                                                                                             |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| < 0                                    | Black screen (backlight on, nothing drawn)                                                                                        |
| 0                                      | TE logo (tool + hex-nut mark) appears already at about 60% brightness, cream/white, centred (50%, 44%), about 13% of screen width |
| 0 → 0.36 s                             | Logo fades in to 100%, ease-out. Mean brightness 19.8→23→25→27→28→29.6→30.1→30.9→31.5→32.6 per 40 ms frame                        |
| +0.66 s (stream) / +1.72 s (fw 1.0.12) | Firmware version string ("1.0.12" in the intro) appears instantly, small gray text centred at (50%, 74%). No fade                 |
| +3.12 s (intro) / +3.20 s (stream)     | Hard cut to the tape screen. Reels are static, counter 0:00:00 (intro) or 3:42:00 (stream, last position)                         |

- Nothing animates after the cut. The reels stay still until play is pressed.
- The current docs have a guessed "reels spin up after boot". The footage shows they do not.

---

## 3. Tape screen (default screen)

**Sources:** overview BgUgYuE1oHY at 0:06.8–0:11.5, 0:24.3–0:51.2 and 1:42–1:47.5; stream 48:20–52:00. Frames in `tape/` and `tape/rec/`, every 40 ms.

**Reels** [measured with a radial-line angle tracker, using the single cream marker line]

- **Direction:** both reels turn counter-clockwise on screen during forward play, as if the tape runs left→right under the heads.
- **Speed** (forward 100%, counter 0:00–0:01, left pack large):
  - left reel 250 °/s (≈0.69 rev/s, ±10%, flat over 2 s)
  - right reel 626 °/s (≈1.74 rev/s)
  - ratio 2.5, which is constant linear tape speed with ω = v / r_pack, so use real reel physics
- **Start:** full speed within 1–3 frames.
  - Record start at 0:25.60: −125, −150, −235 and then about −250 °/s, i.e. τ ≈ 0.06 s.
  - Play start at 0:36.88: already at full speed in the first frame.
- **Stop (coasting):** exponential decay with τ ≈ 0.16 s; still by about 0.45 s.
  - At 1:45.16 the left reel's per-frame step goes 9.8, 7.2, 5.6, 4.7, 2.8, 2.7, 1.8, 0.9, 0.5, then 0 (degrees per frame).
  - The right reel goes 19.6, 16.6, 12.1, 8.9, 8.6, 5.4, 4.0, 3.7, 2.2, 0.7.
- **Jog/scrub** (1:46.7–1:47.8): per-frame shakes of ±8–48° that alternate sign. Afterwards the other reel settles with a damped oscillation, amplitude about ×0.7 per frame (−10.5, +6.5, −7, +5, −4.4, +3.3, −2, +0.9). [inferred: blue-encoder rocking]

**Timecode**

- The format is M:SS:FF with **24 FF per second** (FF wraps after 23).
- Measured: 0:00:20 → 0:01:00 in 0.16 s, and +1 s every 1.0 s. The stream shows values such as 3:44:23 and 3:49:22.
- Updated every frame.

**Takes and ruler**

- The playhead is fixed at screen centre. The ruler ticks and take bars scroll right→left.
- The blue take's left edge moved 272→213 crop px in 1.44 s, which is **≈24 screen px/s (7.4% of width per second)** at 100% speed. [measured; scale depends on zoom]

**Transport icon** (between the reels)

- ▶ while playing.
- A loop glyph "⊂⊃" when stopped.
- Changes in 1 frame.

**Record arm/record**

- On arm (0:24.40→0:24.48) the whole reel art turns red-orange in 1 frame:
  - reel fill ≈ RGB 228,60,15 and record dot 251,61,24, against cyan hubs 173,212,198 when idle
  - the dark pack becomes 67,29,32
  - the transport icon becomes a filled red ●
  - the tape-head block turns red
- The reels keep turning while red; the right-edge input meter shows a red bar.
- On stop (0:49.40→0:49.56) everything returns to cyan in 1 frame.

**Count-in** (official 1.6 SVG `694034f92c4db228bf83c7bb`)

- Shows red reels plus a red pill holding a white ● and a large "3".
- [inferred] It counts 3→2→1 on each beat at the tempo, then recording starts.

**Undo** (official `/now#op-1-undo` image `69f1099b6bfdd575b748b4ad`)

- A centred pill holds a red tape icon and "UNDO", drawn over the dimmed tape screen.
- [inferred] It behaves like the FX OFF overlay: instant in, instant out.

---

## 4. cwo, the cow (the part the user questioned)

**Sources**

- The TE stream (fw 1.6.0) at 12:05.5–12:29.5: J01W7r6nbB4, all frames, 3× crop. Frames in `cwo/mo/`; per-frame colour plus audio in `cwo/cwo_audio.json`.
- Son Wu (fw 2022) at 2:41–4:38, 5:52–5:56, 8:26–8:31 and 5:40–6:10 with audio. Frames in `cwo/sonwu*`.

**Static drawing reference.** The correct art is the manual p.23 version, which is identical to the Lorenzo de Lijser Figma cover (section 12). The cow is a **single-weight line outline** facing left, with:

- a cream almond eye
- **two parallel blue tubes from the mouth along the throat, with a short blue arrowhead "→"** pointing at the organs
- an **ochre ring** holding a cream horizontal pill
- a short ochre double stem down to the **blue ring**, which holds 4 coloured dots (cream, blue, ochre, red)
- a **large gray-lavender rumen circle** with about 12–14 short rounded dashes (cream, ochre, red, dim maroon or violet)
- a **red square-wave squiggle** (3½–4 humps) leaving the rumen at top right
- a **striped disc**: orange or cream horizontal stripes inside a maroon ring, joined by a short double stem
- a teal ground-tick strip along the bottom
- an udder under the belly

**What moves**

| Element                                             | Behaviour [measured]                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Outline colour**                                  | **Changes with the effect's activity.** **Idle** (or freq/delay/feedback low, e.g. Son Wu 5:52, delay 00): steady pale cyan-white, about RGB 183,202,210 (hue 196±5°, low saturation) for 30 s. **Processing** (stream: DELAY 25, FEEDBACK 50, SIDEBAND full, notes playing): the line **cycles through the whole hue wheel** (cyan, violet, green, magenta, red, yellow, pink, orange), often with **a hue gradient along the body** (e.g. 12:07.33 cyan head and violet back; 12:16.40 yellow front and blue back). **Rate:** median hold 0.067 s (2 frames at 30 fps), mean 0.136 s, about 5 jumps per second of more than 25°. **Brightness:** about 27% of frames show the outline nearly off; it is always dimmer than the numerals (value 0.19–0.25 against 0.37). **Mild case** (Son Wu 8:26–8:31, FREQ needle high, feedback 15): slow tint drift (green, cyan, lilac, pink) over seconds. Numerals, labels, gauge, ladder and organ rings **never** change colour. **Driver:** not proven. Hue jumps sit within 70 ms of audio onsets 66% of the time against a 48% baseline, a weak link; brightness is not correlated with RMS (r = −0.15). [inferred] A "frequency-shift = hue-shift" metaphor: hue offset driven by the shifter's oscillator phase or by the wet delay-line content, scaled by freq and feedback, and sampled at about 30 fps, so high settings look random. Implement as wet-signal-gated hue jumps (hold 1–4 frames, random hue, a per-x gradient of up to about 90°, brightness 20–100%), returning to cyan-white when the wet signal is silent. |
| **Blue rotor** (4 dots in the blue ring)            | The arrangement changes **every frame** (both sources). The tracker shows ≥80–100° per frame, past the wagon-wheel limit, i.e. ≥10 rev/s or re-randomised each frame. Implement as a random rotation each frame.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Rumen dashes**                                    | **Positions stay fixed** (12 blobs within ±1 px for 4 s in Son Wu, and for 15 s in the stream). With delay=0 (Son Wu) the **angles are static** too. When processing (stream), each dash **tumbles in place**: it holds an angle for 0.1–0.6 s, then jumps to a new one (e.g. −12 → −63 → +39 → −74 → +53 …), sometimes with a short smooth spin of about 270–500 °/s over 3–4 frames (12:11.17–12:11.33: −45 → −81).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **Throat arrow** (blue "→" at the end of the tubes) | **Flashes.** It switches **on** in 1 frame, stays on for **0.5–0.9 s**, then fades out over about 0.1 s (83 → 41 → 36 over 3 frames), with gaps of 1–5 s. Son Wu 5:40–6:10 has on-periods at 340.4, 345.9, 351.6, 357.2, 361.6, 363.5 and 365.1 s. There is a slightly brighter "pre-glow" level about 0.5 s before each flash. [inferred] "Food entering": trigger on note-on or input transients. This could not be resolved in the stream crop.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **Red squiggle and striped disc**                   | No shape motion was seen at 30 fps. The red level stays constant (no correlation with RMS). In the stream the striped disc looks like a solid red dot, which is camera blur.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **FREQ gauge**                                      | The needle follows the blue encoder in steps. The 11 ticks stay static.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Ground ticks**                                    | **Static.** The pixel count stayed constant at 61±1 over 4 s. This is not a spectrum.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **SIDEBAND ladder**                                 | Fills red from the bottom in steps; full in the stream.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

---

## 5. Amp engine and tuner (1.6)

**Source:** stream 4:28–4:36, 9:33–9:40 and 7:00–7:25 with audio. Frames in `amp/mo/`; `amp/amp_audio.json`.

**Amp**

- The grille (12×9 red squares, "fame"-style cream script), the cable and the knobs are **static**.
- The grille brightness does not follow the audio: r(grille, RMS) = −0.08 over 25 s.
- Grille brightness changes only in steps when an encoder moves (mean 38 → 34 → 38 at 9:36.1 and 9:39.2).
- Do **not** pulse the grille with audio.

**Tuner** (11:12–11:24)

- The note letter is bright on a new note and dims to dark gray **≤0.33 s after the signal decays**.
- The cream ball sits on the red ♭–♯ arc at the cents position:
  - updated every frame, with small drift of a few degrees per 0.3 s
  - hidden when there is no pitch
  - at the arc top when in tune (A at 11:16.7)
- The white "ramp" wedge sits on the flat or sharp side, matching the direction of the error.

---

## 6. Dimension engine

**Sources:** overview 0:07.3–0:08.6, 0:14.2–0:16.3 and 0:21–0:23.8; stream 52:00–54:31.

- The XY trace is redrawn every frame from live audio.
- **While notes sound:** multi-lobe Lissajous figures.
- **At silence:** it collapses to a **thin, slightly bowed horizontal line**, not a dot. Example: stream 52:42–54:31 with FILTER FREQ 240.
- The idle figure-eight "∞" in TE's art appears with sustained tone.
- The RES red peak at right is a static height set by resonance.

---

## 7. Mixer, EQ, master out

**Sources:** overview 0:11.5–0:14.2, 1:26–1:38 and 1:38.2–1:42.4. Frames in `mixer/`, `eq/`, `master-out/`.

**Master out VU (L)** [measured]

- **Attack:** ≤1 frame (+22° in 40 ms, ≥550 °/s).
- **Release:** about 90–110 °/s at first, then easing toward rest; τ ≈ 0.2–0.3 s.
- **Range:** about −27° (rest, near the left stop) to +10° from vertical.
- Example sequence: +10, −1.5, −7.5, −12.5, −17.5, −20.5 over 0.2 s; later −5.5, −8.5, −13, −16, −20, −24, −26.5, −27.
- The mixer's four channel needles behave the same way. [inferred, same widget]

**EQ and the MAX EQ/CLEAN pills:** static except for encoder steps.

---

## 8. Mother reverb

**Source:** overview 1:31.3–1:38.1. Frames in `mother/`.

- The figure, the room grid and the red ear dots are **completely static** at a fixed distance (51).
- **There is no idle animation.**
- The MIX ladder fills or empties in detent steps (1:33.7 → 1:35.8 up to about 10/12, then 1:35.9 → 1:37.1 down).

**Label discrepancy.** TE's 2024 highlights SVG (`660ff8c5…8115`) labels the top-left **LENGTH 48** and the bottom-left **LEVEL 48**. The 1.7 manual and the device in the video both show **DISTANCE**. Treat the SVG as a pre-release label.

---

## 9. Tape browser (shift+tape), tape styles

**Source:** overview 1:47.6–1:53.7. Frames in `tape-browser/`.

**The only animated transition found.** Changing the style:

- **Old illustration slides out vertically and fades:**
  - y-centroid 121 → 86 → 75 crop px in 2 frames (0.08 s)
  - mass drops to about 15%
- **The new illustration slides in from the opposite edge with ease-out and a small overshoot:**
  - y 146 → 152 → 148 → 142 → 131 → 120 → **117** → 122 (final) over about 0.32 s
  - it is drawn line-by-line, partially built, while moving
- **The header pill text crossfades:** STUDIO and VINTAGE overlap for about 0.12 s (0:49.20–0:49.32).
- **Direction follows scroll direction** (the second change at 1:50.88 entered from the top). [inferred]

---

## 10. Porta (cassette) tape style

**Source:** overview 1:53.7–2:02. Frames in `tape-porta/`.

- **Cassette hubs:** both counter-clockwise while playing:
  - left 298 °/s
  - right 470 °/s
  - ratio 1.58 at counter 0:01–0:05
- **Ruler and blue take** scroll left under a fixed playhead.
- **Counter:** same M:SS:FF (24/s) format as the reel style.

---

## 11. COM / output screens

**Sources:** overview 2:02–2:07 (COM BLE) and 2:07–2:18 (OUTPUT). Frames in `com/`, `output/`.

**BLE pairing arcs** (stepped, no fades)

- One cycle is **1.28 s**:
  - blank 1 frame
  - small arc, 0.24 s
  - +middle, 0.24 s
  - +large, 0.24–0.28 s
  - all 3 bright, 0.24 s
  - dim remnant, 0.24 s
  - repeat
- Arc pixel counts per state: 0 / 55 / 72 / 100 / 245 / 25.

**FM transmit (OUTPUT → LIVE → "STOP")**

- Red bracket arcs around the tower, in a **4-state cycle of 0.52 s per state (period ≈2.08 s)**:
  1. all 3 arcs bright
  2. inner arc only
  3. middle arc only
  4. outer arc only
  - then repeat: a ripple moving outward
- Selecting mixdown or FM swaps which icon is bright and which is dim, and swaps the bottom pill row (▶ ■ A ● ↔ LIVE!), all in 1 frame.

---

## 12. Figma community files (fan recreations; covers only)

**Access.** Only cover images are public:

- The pages return 403 to headless Chrome.
- The `hub_files` API returns 404.
- The file canvases need a login, so the internal frames could not be rendered.

**Lorenzo de Lijser, "teenage engineering OP-1 field"** (1129880749733211997)

- "Fully recreated in Figma."
- The cover is a 1920×960 graphite-coloured device showing **the cwo screen**, an exact trace of manual p.23:
  - FREQ gauge with white ticks and a blue needle
  - DELAY 12, FEEDBACK 48
  - SIDEBAND ladder (white bars, 2 red)
  - **pale blue-gray outline** (lighter than the manual's #697377)
  - blue throat tubes plus arrow; ochre ring with pill; blue 4-dot rotor; lavender rumen with coloured dashes
  - red square wave (4 humps)
  - striped cream-on-maroon disc
  - teal ground ticks
- **This is the correct static cow.** Crops: `figma/cwo_figma-delijser_cover_x3.png` and `figma/cwo_figma-delijser_cover_x4.png`.

**Ivan Stebeltsov (zabredun), "OP-1 field"** (1156664390467929953)

- "Full vector (except noise texture)… components for buttons, knobs & icons."
- The cover is a white device showing the **tape screen**: "3", 2:29:15, white hubs, ▶, takes in red and blue.
- It matches TE's product render. Crop: `figma/tape_figma-stebeltsov_cover_x2.png`.

**Neither file contains motion.** Use them for static art only.

---

## 13. Official TE vector screens

Better than the Figma files: TE's own art, 440×212 SVGs from `https://assets.teenage.engineering/_img/<id>_opt.svg`, copied to `topicA/te_svg/`.

| ID              | Screen                              |
| --------------- | ----------------------------------- |
| `660ff834…80f9` | dimension                           |
| `660ff8c5…8115` | mother (LENGTH/LEVEL labels)        |
| `660ff93a…812d` | sampler L/R                         |
| `660ffa42…8153` | system/keyboard                     |
| `660ffb54…817b` | vocoder                             |
| `660ffb55…8182` | tape browser, VINTAGE 4-TRACK/REELS |
| `660ffb55…8184` | output (mixdown 3:45, FM 96.25)     |
| `694034f9…854e` | BLE pairing                         |
| `694034f9…60bd` | TX-6 USB                            |
| `694034f9…c7bb` | count-in                            |
| `694034f9…0d49` | PHASE/FILTER/DIST/TILT "2 RANDOM"   |
| `694034f9…cdcf` | amp                                 |
| `694034f9…5a4a` | tape ◀◀ 100%                        |
| `694034f9…18bb` | drum sample fade, TUNE/RELEASE      |
| `69413a59…2654` | engine/preset browser               |

Raster images: undo (`69f1099b6bfdd575b748b4ad`) and the MIDI monitor (`69f1099b5f1f2d6f718ebda7`).

---

## 14. Terminal (TE launch teaser, UbSAUYS8nIY, 0:12.3–0:14.7 and 0:20–0:26)

These are TE overlays that mimic the screen.

- **The PET-style computer is a 3D wireframe that yaws with the KHZ (rate) value:**
  - 4.0 → 12.0 kHz turns it from frontal to about 35° left (3/4 view)
  - 14.3 → 10.9 → 5.1 → 3.0 → 2.6 swings it back past frontal to the right
- The CRT text lines re-flow when MODEL changes (MODEL 4→6→3→5 at constant KHZ, 0:20–0:23).
- The numbers update per detent.
- [inferred] The device screen behaves the same way; verify against device footage (Topic B).

## 15. Tempo screen (overview 1:01–1:06)

- The large "128", the small dot at top-left and the red "→" were **static**.
- The dot showed no beat blink: brightness constant within ±1%.
- The red arrow region dropped once, at 1:01.28, when the screen state changed.

---

## Captured frames

All under (a local scratch folder, not in the repo). Names follow `<screen>_yt-<id>_<MM>m<SS.ss>s.png`.

| Folder                        | Frames     | Source and range                                                        |
| ----------------------------- | ---------- | ----------------------------------------------------------------------- |
| `boot/intro`                  | 150        | PcuhSu1dxZE 0:12–0:18, every frame                                      |
| `boot/mo`                     | 719        | J01W7r6nbB4 48:02–48:26                                                 |
| `cwo/mo`                      | 715        | J01W7r6nbB4 12:05.5–12:29.5                                             |
| `cwo/sonwu`                   | 271        | INzzjy-GiMY 5:52–5:56 and 8:26–8:31                                     |
| `cwo/sonwu_sweep`             | 80         | INzzjy-GiMY 2:41–4:40, 1.5 s step                                       |
| `cwo/*.json`                  | —          | per-frame colour plus audio: `cwo_audio.json`, `sonwu_audio.json`       |
| `amp/mo`                      | 837        | amp and tuner; `amp/amp_audio.json`                                     |
| `tape`, `tape/rec`            | 222 + 196  | overview                                                                |
| `dimension`                   | 158        | overview                                                                |
| `drum-sampler`                | 50         | overview                                                                |
| `mixer`                       | 128        | overview                                                                |
| `eq`                          | 64         | overview                                                                |
| `master-out`                  | 107        | overview                                                                |
| `mother`                      | 171        | overview                                                                |
| `preset-browser`              | 117        | overview                                                                |
| `tempo`                       | 191        | overview                                                                |
| `tape-browser`                | 153        | overview                                                                |
| `tape-porta`                  | 210        | overview                                                                |
| `com`                         | 111        | overview                                                                |
| `output`                      | 297        | overview                                                                |
| `ovfull`                      | 1983       | all overview frames (the screen folders above are hard links into this) |
| `terminal/teaser`             | 98         | UbSAUYS8nIY overlays                                                    |
| `raw/moscr`, `raw/moscr2`     | 4009 + 565 | whole stream at 1 s steps                                               |
| `raw/introscr`                | 351        | intro                                                                   |
| `raw/terminal`, `raw/vocoder` | —          | teasers                                                                 |
| `figma/`                      | —          | Figma covers                                                            |
| `te_svg/`                     | —          | official SVGs and `/now` images                                         |
| `mont/`                       | —          | contact sheets                                                          |

Key sheets in `mont/`:

- `cwo_mo_a.png` shows the rainbow outline.
- `sonwu_burst.png` and `sonwu_burst2.png` show the idle versus tinted cow.
- Also: `boot_real.png`, `boot_intro2.png`, `recstart.png`, `tbslide.png`, `comarc2.png`, `fmtower.png`, `amp_tuner.png`, `term_c.png`, `figma_covers.png`, `te_svg_all.png`.

**Tools** (reusable, in `…/scratchpad/anim/scripts/`):

- `grab.mjs`: YouTube embed → canvas → PNG; modes t, seek, play, frames.
- `grab_audio.mjs`: per-frame colour and audio features.
- Analysers: `lineang`, `needle`, `blobs`, `orient`, `brightcol`, `centroid`, `regmean`, `blueedge`, `imcrop`, `montage`, `mrange.py`, `spin.py`, `segavg.py`.

**Open points (unresolved):**

- the exact driver of the cwo outline hue (FREQ or delay-line content)
- the rotor's true speed
- the throat-arrow trigger
- whether terminal's PET yaw happens on the device

These should be checked against hands-on device footage in Topic B.
