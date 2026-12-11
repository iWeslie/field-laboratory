# Topic C: motion spec for the remaining OP–1 field screens (tape, engines, sequencers, LFOs, mixer, tempo, boot)

I measured the motion below from real footage of the device. One finding changes our design: **the LFO screens do not animate at all.** The moving dots on wires in research/screens.md are our own invention. The same goes for the amp grille (it never pulses with level) and for reels "spinning up" after boot.

Help overlay, envelope (T2), vocoder, phase, dna and element g-force motion were not captured; they are listed in section 7 with what we know.

## 0. Method, sources and files

**How frames were captured**

- Frames come from headless Chrome over the DevTools protocol on youtube-nocookie embeds (a referrer is set to avoid Error 153; ad URLs are blocked and ad frames rejected). Each frame is drawn from the decoded `<video>` at 1920×1080 into a canvas.
- No video files were downloaded.
- Bursts are sampled every 0.04 s (25 Hz). Every saved frame was checked to land within 0.1 s of its requested time.
- Motion was measured with small Swift tools: frame-diff bounding boxes, polar angle profiles for reels, a 6-fold moment for the tombola hexagon, blob tracking for balls, brightness ramps and row scans.

**Accuracy caveats**

- The source videos are 25 or 30 fps, so some samples repeat a frame.
- LCD persistence and camera exposure add one-frame ghosts.
- The camera views the screen at an angle, so measured angles carry about ±10% error.
- Colours sampled from the footage are camera-shifted; the manual palette stays authoritative.

**Tags:** [M] = measured from frames; [O] = observed visually; [I] = inferred.

**Sources** (watch URL is `https://www.youtube.com/watch?v=<id>&t=<s>`)

| id                                                                                              | video                                                                   | used for                                                                                                                                |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| BgUgYuE1oHY                                                                                     | teenage engineering, "OP–1 field overview"                              | studio tape play/record/stop, screen transitions, dimension, mixer, drum sampler, endless, master out, tape browser, porta, com, output |
| PcuhSu1dxZE                                                                                     | teenage engineering, "OP–1 field introduction"                          | boot, 0:13–0:17                                                                                                                         |
| 4AJYRaAMsI0                                                                                     | Sound Technology Ltd (TE), "OP-1F Beat Creation EP1: Recording to Tape" | vintage tape play/record/rewind/edit flash, tempo screen, mixer                                                                         |
| _o80Bh5GBX4                                                                                     | EP2 "Arpeggio"                                                          | arpeggio staff, dbox, disc mini; the nitro FX also appears here                                                                         |
| D_MdH3euiPg                                                                                     | EP3 "Endless"                                                           | endless step counter                                                                                                                    |
| 68eUP6sUxsg                                                                                     | EP4 "Finger"                                                            | finger synth and drum                                                                                                                   |
| gtEoxivYTl4                                                                                     | SON WU "tombola"                                                        | tombola physics and rotation                                                                                                            |
| LeK3fo5WRcw                                                                                     | SON WU "pattern"                                                        | pattern                                                                                                                                 |
| mXulZ-C1XjI / Fi5uupWryOs / iTeRleg7vPc / PJVQMYvl-5U / OISlOhVoSbA / tg4w9AHga3I / RitNgaDlUIU | SON WU engine tutorials                                                 | string, cluster, digital, dimension, dr wave, pulse, voltage                                                                            |
| cuVM8fsqJSg                                                                                     | Ponchy "OP-1 Field Amp Synth (fw 1.6.0)"                                | amp, tuner                                                                                                                              |
| myC27d3JhVE                                                                                     | SON WU "LFO Masterclass"                                                | LFOs                                                                                                                                    |
| tod6GrSDsc8                                                                                     | Digiphex "OP-1 Field Tutorial – Sequencers"                             | sketch, hold                                                                                                                            |

**Files.** All paths are under (a local scratch folder, not in the repo).

- Per-screen frame folders, named `<screen>_yt-<id>_<MMmSS.ss>s.png`: `tape/ tape2/ tapeV/ taperec/ tapebrowser/ porta/ discmini/ boot/ bootfine/ transition/ string/ cluster/ digital/ dimension/ drwave/ pulse/ voltage/ amp/ tuner/ dbox/ drumsampler/ lfo/ tombola/ finger/ fingerdrum/ fingersynth/ pattern/ endless/ endlessST/ arpeggio/ arpstaff/ sketch/ hold/ mixer/ mixerV/ master/ tempo/ com/ output/ nitro-fx/ vocoder/`
- Other folders:
  - `montages/`: contact sheets
  - `scan/`: one frame every 2–2.5 s through whole videos
  - `sb/`: YouTube storyboards
  - `scripts/`: `ytgrab.mjs`, `burst.sh`, `sb.py`, plus the Swift tools `fdiff`, `ang`, `hexang`, `blobs`, `meanb`, `rowscan`, `px`
- Some folders also hold frames of a different screen (the video cut away mid-burst):
  - `amp/` 01m15–01m16s are the preset list.
  - `lfo/` 03m40.96s onward is the dimension screen.
  - `vocoder/` has no usable vocoder frames.
- These are TE frames: reference only, never ship them.

## 1. Global motion grammar

**Screen switches** (mode key, T1–T4) [M]

- Switches are a **hard cut**.
- At most one frame shows a faint ghost of the old screen; this is LCD persistence, not a designed crossfade. Examples: BgUgYuE1oHY 0:07.24→0:07.28 (tape→dimension) and 0:08.62→0:08.66 (dimension→drum sampler).
- There is no slide or fade. Implement as an instant swap; an optional 1-frame (≤40 ms) 50% ghost is acceptable.

**Big thin numerals** (mixer levels, endless step count, LFO amount) [M]

- They change **instantly** on each value step, sometimes with one frame where old and new overlap ("9D" at 4AJYRaAMsI0 1:02.30; "12/8" at BgUgYuE1oHY 1:05.60).
- Implement as an instant swap.
- There is no counting tween: the numeral simply follows each encoder detent.

**Parameter pop-up** (the cream panel) [M]

- It **fades in over about 2 frames** (60–80 ms): absent at iTeRleg7vPc 6:41.32, half-bright at 6:41.36, full at 6:41.40.
- Its exit was not captured.

**Encoder-driven graphics** (sampler markers, tuner ball, sliders) [M]

- They follow the value every display frame. No smoothing was visible beyond one frame.

**Live audio graphics** (VU needles, cluster/pulse/voltage curves, dimension Lissajous) [M]

- They update every video frame (≥25 Hz).

**"FX OFF" toast** [O]

- A white rounded rectangle containing the FX icon and the text "FX OFF", centred over the FX screen (4AJYRaAMsI0 3:26).

## 2. Boot (PcuhSu1dxZE 0:13–0:17) [M]

| t (s)         | event                                                                                                                                                                                                                                                                 |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 (13.32)     | Black screen, then the TE logo (stick figure plus hexagon) appears centred at about 35% height. It **fades in**: brightness 55% → 64% → 72% → 78% → 83% (+0.16 s) → 94% (+0.28 s) → 100% (+0.38 s). This is an ease-out; part of the ramp may be camera exposure [I]. |
| +1.72 (15.04) | The version string (e.g. "1.0.12", tiny, cream) appears **instantly** centred below the logo.                                                                                                                                                                         |
| +3.12 (16.44) | **Hard cut** to the tape screen at 0:00:00. Reels are static: no spin-up. Only a one-frame settle of the right reel's radial line (16.48–16.60).                                                                                                                      |

There is nothing before the logo: the screen is plain black for about 0.3 s after power on [I].

## 3. Tape

### 3.1 Common elements

- **Playhead:** fixed vertical cream line at about **51% of screen width** [M]. The tape (ruler ticks, loop line, takes) **scrolls left** past it during play.
- **Scroll speed** [M] (4AJYRaAMsI0 0:59.0–1:00.0):
  - The ruler and loop line move 54 px in 0.96 s, on a 730-px-wide screen crop: **about 7.7% of screen width per second at 137 BPM**.
  - Bar ticks are about 14.4% of screen width apart, and one bar at 137 BPM lasts 1.75 s.
  - So the scroll speed is one bar spacing per bar duration, i.e. tempo-locked when beat match is on.
  - New ticks pop in at the right edge with no fade.
- **Timecode** (top centre):
  - Format looks like M:SS:FF.
  - The last field advances about **25 per second** at 1× [M] (1:24.00 "0:00:05" → 1:24.20 "0:00:10" → 1:24.40 "0:00:15").
  - Digits swap instantly. The sub-second field's exact base is [I].
- **Selected-track numeral** (big thin digit, top-left, 1–4): swaps instantly [O].
- **Centre transport glyph** [O]: ▶ play, ⟲ loop-play, ◀◀ rewind, ● orange record.
  - "100%" (slate) appears under it while tape speed is touched (BgUgYuE1oHY 1:47).
  - A small blue signed number such as −3 or −4 appears under ▶ during varispeed [I] (4AJYRaAMsI0 3:52).
- **Right-edge input meter:**
  - An orange dot handle on a thin vertical line sets the record level.
  - A red bar grows live from below with input level [O].
- **Lanes** (4 rows under the ruler) [O]:
  - Non-selected tracks' material is dark gray.
  - The selected track's material is **blue outside the loop span and orange inside it**. The loop span is the ochre line from a hollow ring (loop in) to a filled dot (loop out).
  - While recording, a new orange/red block grows from the playhead and scrolls left with the tape [M] (4AJYRaAMsI0 0:48.12 → 0:54.00).
- **Edit flash** (lift/drop/erase region [I]) [M] (4AJYRaAMsI0 1:52.50, 1:53.70):
  - A bright cream striped block covering the affected span on all lanes appears **instantly** at 240/255 brightness.
  - It holds about 0.1 s, then decays: 235 (+0.2 s) → 195 (+0.48 s) → 150 (+0.6 s) → 106 (+0.72 s).
  - It then **snaps off** at about +0.8–1.1 s. The ease is slow-then-fast.

### 3.2 Reels

- **Both reels rotate counter-clockwise during forward play and record** [M]. Tape runs left→right along the bottom.
- **Speeds at 1×** (the right reel is always faster):

| style   | moment                | left reel                | right reel                  | ratio | source                      |
| ------- | --------------------- | ------------------------ | --------------------------- | ----- | --------------------------- |
| studio  | play                  | +10°/frame = **≈250°/s** | +21–22°/frame = **≈540°/s** | ≈2.2  | BgUgYuE1oHY 0:38.00–0:38.92 |
| studio  | record                | ≈250°/s                  | —                           | —     | BgUgYuE1oHY 0:26            |
| vintage | record, at tape start | **≈100°/s**              | **≈275°/s**                 | ≈2.75 | 4AJYRaAMsI0 0:48.0–0:48.36  |

- Model: ω = k · v_tape / r_pack, so the fuller reel turns slower. In the vintage style the dark pack disc radius visibly encodes the tape amount (left full at start, right small) [I].
- **Stop** [M] (BgUgYuE1oHY 1:45.16→1:45.70):
  - The reels **coast to rest with exponential decay, τ ≈ 0.1 s**. Left reel per-frame steps: 10, 7, 5, 5, 2, 3, 2, 1, 1, 1, 0 (total coast ≈ 30°).
  - The right reel decays from 21°/frame through 11, 11, 7, 5, 4, 3, 2, 2, 1… (coast ≈ 50°).
  - Both are at rest within about 0.45–0.55 s.
- **Position jump** (loop wrap or jump to start): reels snap to new angles in one frame, with no tween [M] (1:46.28).
- **Rewind** [M] (4AJYRaAMsI0 1:24.80–1:25.9):
  - The glyph is ◀◀. Reels turn backward fast; the spoke windows smear or alias, which implies more than about 3 rev/s [I].
  - The timecode decrements with acceleration: about −25, −45, −70, −60, −120 FF per second, measured in 0.2 s windows.
  - On release it stops and snaps.
- **Record arm/start** [M] (4AJYRaAMsI0 0:47.72 → 0:47.76 → 0:47.92):
  - Hard cut into the tape screen. The **entire deck art recolours to orange in one frame**: reel rings, rollers, head block and centre ● (camera reads about #F78B07). Reel packs turn dark purple-brown (about #47292C / #473243) with orange spoke windows.
  - The timecode stays cream.
  - The reels begin turning when recording starts, one frame later (0:47.92); the timecode starts counting at the same moment.
  - The deck returns to cream/ochre when recording stops [O].

### 3.3 Tape styles [O]

- **Studio:** cream ring, cream hub disc and one radial line (2-fold symmetric).
- **Vintage:** thin ochre ring, dark gray pack disc with 3 lighter trapezoid windows, cream hub with 3 notches.
- **Porta:** blue cassette with two 2-spoke hubs. Static while stopped [M] (BgUgYuE1oHY 1:54.36–1:54.80); playback not captured.
- **Disc mini:** a square holding a "C"-shaped disc glyph; orange while recording. No rotation was obvious during record in 1.6 s (_o80Bh5GBX4 0:56–0:57.5) [unverified].

### 3.4 Tape browser (shift + tape) [M] (BgUgYuE1oHY 1:49.04–1:49.56)

On changing style:

- The slot text ("TAPE 01"→"TAPE 02") and the pills (LOAD lights ochre, ERASE→DELETE) swap **instantly** at 1:49.16.
- The old drawing is erased at 1:49.20.
- The new drawing **wipes in top→bottom over about 0.3 s**: reels first (1:49.28), then the deck body (1:49.36–1:49.52).
- The header title (e.g. "VINTAGE 4-TRACK") blanks for about 0.1 s, then shows dim and reaches full brightness within about 0.08 s.

## 4. Synth engines (T1)

**string** (mXulZ-C1XjI 2:30)

- The waterfall is about 20 smooth curved lines in a blue→gray→white→red gradient.
- Line **positions stay fixed** (drift ≤1–2 px over 1.3 s) [M]. Individual lines shimmer in brightness, crossing the detection threshold one line at a time, roughly every 0.1–0.3 s [M].
- How a note-on changes the stack is [unverified].

**cluster** (Fi5uupWryOs 3:20) [M]

- The four horizontal lines are **live waveforms redrawn every frame**. The orange UNITOR line moves most; motion is continuous and grows with level.
- The bubbles and labels are static.

**digital** (iTeRleg7vPc 6:40) [M]

- The constellation is static between encoder moves; vertices move only with their encoder.
- The DIGITALNESS pop-up fades in over 2 frames (see section 1).

**dimension** [M]

- The XY Lissajous changes **every frame while audio plays** and **freezes in its last shape when silent** (BgUgYuE1oHY 0:14.80–0:15.20 moving, 0:15.24–0:15.96 frozen).
- The selected waveform box and the RES peak change only with encoders.

**dr wave** (OISlOhVoSbA 12:00) [O]

- The large wave is static except when encoders change it. The pop-up ("PHASE 53") is as in section 1.

**pulse** (tg4w9AHga3I 6:40) [M]

- The bars, the AMPL/TIME handles and the MOD squiggle update every frame by small amounts (live).

**voltage** (RitNgaDlUIU 2:00) [M]

- The central ECG-like squiggle is **redrawn every frame** (noise jitter). The V-meter needle moves live.
- Knobs are static unless their encoder moves.

**amp** (cuVM8fsqJSg 1:40) [M]

- **The grille does not animate with level.**
- The coiled cable **re-shapes or wiggles on input transients**: single-frame redraws about 0.1–0.25 s apart while the guitar plays.
- The touched control label and the big value respond to encoders.

**tuner** (cuVM8fsqJSg 6:20) [M]

- The cream ball needle **slides continuously** along the red arc with pitch, every frame.
- A gray or cream wedge ramp appears at the flat or sharp end of the arc on the side of deviation, and switches sides as pitch crosses the centre.
- The ball appears slightly larger when centred [I].
- The cable wiggles as in amp; the note letter swaps instantly.

**fm** (4AJYRaAMsI0 scan 3:22–3:32) [O]

- The cube cluster is static. Pop-ups show "FM AMT 74", "TOPOLOGY 6" and so on. No envelope pulsing was seen.

**dbox** (_o80Bh5GBX4 1:44–1:46) [M]

- On each drum hit, the **red ENV LED ladder jumps to full and decays step-wise over about 0.2–0.25 s** (diff areas per frame: 929, 159, 318, 235, 138, 102, then 0).
- The hit key on the mini keyboard lights blue (instant).
- The big MODE knob is static unless encoded.

**drum sampler** (BgUgYuE1oHY 0:54.8–0:59.5) [M]

- **Zoom on tap:** the waveform stretches horizontally around the marker over about 5 frames (0.16–0.2 s), with ghosting, then settles (0:56.92→0:57.12).
- **Marker drag:** the ochre in-marker and its gray outside-shading follow the encoder every frame (x 40→72 px over 0.9 s).
- The waveform itself is static otherwise. No playhead sweep was seen [unverified].

## 5. LFOs (T4) [M] (myC27d3JhVE 3:40, 10:10, 15:02)

- **Diagrams are fully static.** The tremolo wave icon and envelope tiles held constant brightness for 2 s (variation ≤0.5/255).
- Only numerals change, stepping instantly with the encoder (AMOUNT 07→10→12…34 over 1.8 s).
- There are no dots along wires and no pulsing. **Remove our wire-dot animation.**
- Element g-force motion was not captured.

## 6. Sequencers

### tombola (gtEoxivYTl4)

- **Spawn:** each played note spawns a ball at the **exact drum centre, released from rest** [M] (1:02.00 first ball at (229,174) with drum centre (229,171); second ball at 1:02.16).
  - It falls 48 px (≈0.93 R, where R is the hexagon circumradius) in about 0.45 s, so g ≈ 9 R/s².
  - It hits the lowest wall or vertex, bounces slightly and rolls along it.
  - Ball radius ≈ 0.065 R. Balls are blue and flat.
- **Rotation is clockwise for positive speed and counter-clockwise for negative** [M] (hexagon 6-fold angle):
  - setting 3: **113–150°/s** (2:38: −132.7° in 1.16 s; 3:24: −60° per 0.40 s)
  - setting 10: about **450°/s**, with a visible double-image ghost from LCD smear
  - setting ≈1 with an empty drum: ≤1°/s (1:00–1:02)
  - Treat speed as roughly 40–50°/s per unit [I].
- **Ball behaviour by speed** [O]:
  - Low speed: balls pile in the lowest corner and are dragged up the rising wall, then tumble back.
  - High speed: balls spread around the whole drum.
  - With **G-FORCE at 0** (the dot turns dark gray, 2:26–2:54), balls float and ricochet randomly.
- **Controls:**
  - The BOUNCE wedge meter fills red with value [O].
  - The rotation value numeral at top-left swaps instantly.

### finger, drum version (68eUP6sUxsg 2:08–2:10) [M]

- **Step cursor:** a hollow cream square around the current dot of the 8×4 matrix. It advances one column per 1/16, every ≈0.12 s at ≈125 BPM, and jumps with no tween.
- **On each kick:** a cream starburst appears in the bass-drum face, grows over 2 frames and is gone after about 0.1 s (2:08.00, 2:08.04–2:08.12, 2:08.44, 2:09.04, about 0.5 s apart).
- **Active gorilla** (the one whose A/B side is playing): it bobs its head and swaps arm and stick poses on hits, with 2–3 frame moves. Its mouth toggles between an open red "o" and closed.
- The other gorilla stays still. The ERASE/JOIN/keyboard area is static.

### finger, synth version (68eUP6sUxsg 0:44, 1:28) [M]

- Only the matrix cursor moved in 1 s bursts.
- The characters raise their index fingers; per-hit character animation is [unverified].

### pattern (LeK3fo5WRcw 2:00) [O]

- A blue vertical cursor line plus a cream ▲ under the grid jumps one column at a time, with no tween.

### endless (BgUgYuE1oHY 1:05; D_MdH3euiPg 1:00) [M]

- The giant thin numeral shows the current step: 5, 7, 8, 1, 2, 3, 4, …, about 0.18 s per step in D_MdH3euiPg.
- It swaps instantly with ≤1 frame of overlap and wraps to 1 after the pattern length.
- The orange → (direction) is static; it becomes an orange tilde for random direction.

### arpeggio (_o80Bh5GBX4 0:30, 2:56) [M]

- Note heads are written at the **right edge** at their pitch height and the whole note row **scrolls left smoothly, about 4 px per 0.04 s on a 600-px crop (≈0.2 screen widths per second)**.
- Notes vanish at the left edge about 4.5 s later.
- Note spacing is about 0.33 s at 1/8 (≈90 BPM), so the scroll is likely tempo-locked [I].
- The staff lines are static.

### sketch (tod6GrSDsc8 14:22) [M]

- A vertical cream playhead line sweeps **left→right at constant speed across the canvas in about 3.0 s**, then hard-wraps to the left.
- That is probably one bar at the divider setting [I].

### hold (tod6GrSDsc8 12:05) [M]

- On each sequenced note (every 0.32 s here), the sounding key in the lower keyboard flashes or highlights blue, instantly. Everything else is static.

## 7. Mixer, master, tempo, I/O, and screens not captured

**mixer** (BgUgYuE1oHY 0:11; 4AJYRaAMsI0 1:01–1:03) [M]

- The four VU needles move every frame with level.
- The level numerals step instantly as the encoder turns (99→91→90→80→75→65→62 over about 1.6 s).
- The pan knob is static unless shifted.

**master out** (BgUgYuE1oHY 1:38–1:40) [M]

- Needles in the cream meters jitter every frame (a few px at moderate level, no visible overshoot). Numerals are static.

**tempo** (4AJYRaAMsI0 0:29.5–0:31.9) [M]

- The only moving element is the **red metronome icon at the right end of the header**. It flips between two lean poses (/ and \) about every **0.22 s at 137 BPM** (≈ every 1/8). It is a 2-pose flip, not a smooth swing.
- The LINK dots and the big numerals are static.
- The free-mode pyramid metronome swing was not captured.

**com** (BgUgYuE1oHY 2:02–2:06) [M]

- ADVERTISE: concentric arcs above the OP–1 drawing step outward every 0.1–0.2 s in a repeating cycle of about 3 arcs.

**output** (BgUgYuE1oHY 2:10–2:15) [O]

- Static apart from small blinks near the title and pills [unverified].

**Not captured (keep static or our own design, marked as such):**

- help overlay (no footage found)
- envelope (T2) rider
- vocoder (both videos' frames unusable)
- phase, dna
- element g-force tilt
- free-mode metronome pendulum
- EQ (the "LOWS/HIGHS dashboard" in _o80Bh5GBX4 3:59 is the **nitro** FX, which belongs to topics A/B; saved in `nitro-fx/`)

## 8. Constants for implementation

| item                                      | value                                                                                                 |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| reel ω at 1× play (studio)                | L ≈250°/s, R ≈540°/s, both CCW (CW when rewinding)                                                    |
| reel ω at 1× record (vintage, tape start) | L ≈100°/s, R ≈275°/s, both CCW                                                                        |
| reel stop                                 | exponential decay, τ ≈0.1 s; at rest within ≈0.5 s                                                    |
| tape scroll                               | 1 bar spacing (≈14.4% width at 137 BPM) per bar; playhead fixed at 51% width                          |
| timecode                                  | ≈25 sub-units per second at 1×; instant digit swaps                                                   |
| record arm                                | whole-deck orange recolour in 1 frame                                                                 |
| edit flash                                | instant 100%, 0.1 s hold, decay to ≈45% by 0.75 s, then off                                           |
| boot                                      | logo fade-in ≈0.38 s ease-out; version at +1.72 s; hard cut to tape at +3.12 s                        |
| screen switch                             | hard cut (≤1-frame ghost)                                                                             |
| pop-up                                    | 2-frame fade-in (≈70 ms)                                                                              |
| tombola                                   | spawn at centre from rest; g ≈9 R/s²; ball radius ≈0.065 R; ≈40–50°/s per speed unit, CW for positive |
| finger cursor                             | 1 step per 1/16; kick starburst ≈0.1 s; only the active character moves                               |
| dbox ENV ladder                           | full on hit, decays over ≈0.2–0.25 s                                                                  |
| sampler zoom                              | ≈0.16–0.2 s stretch with ghost                                                                        |
| arpeggio scroll                           | ≈0.2 screen widths per second (tempo-locked [I])                                                      |
| sketch playhead                           | linear, ≈3.0 s per sweep, hard wrap                                                                   |
| tempo header icon                         | 2-pose flip every 1/8 note                                                                            |
| LFO diagrams                              | no animation                                                                                          |
