# Effect screen animation spec (topic B): cwo, delay, fazer, grid, mother, nitro, phone, punch, spring, terminal

## How I got this

- **Method.** I drove the real YouTube player in headless Chrome and grabbed frames from the `<video>` element with a canvas. These were 1080p (720p for some videos) at the native 30 fps. I took them as scans (a frame pair 33 ms apart, every 2–4 s) and per-frame bursts (1–3 s long).
- **Measurements.** I measured motion with my own pixel tools: frame diff per region, centroid and bbox tracking, hue sampling, horizontal shift and rotation search. I also logged an audio RMS timeline with an analyser (numbers only, no audio saved).
- **Files.** All frames are under (a local scratch folder, not in the repo). They are named `<screen>_yt-<videoId>_<MMmSS.ss>s.png`, about 1.5 GB in total. Montages are `m_*.png` in each screen folder.
- **Tools.** Harness: `…/anim/harness/grab.mjs` (frame grabber), `scan.sh`, `audio.mjs`, `sb.py`. Tools: `…/anim/tools/*.swift`.
- **Firmware caveat.** The footage is from 2022–2025. The delay shows **INPUT** (not LEVEL), and grid shows X/Y glyphs that swap to numbers.
- **Tags.** [inferred] = my reading. Everything else was measured on frames.

**Sources**

- A: Son Wu, "What is the CWO effect?" https://www.youtube.com/watch?v=INzzjy-GiMY (cwo, 0:05–10:40)
- B: Son Wu, "How the DELAY works!" https://www.youtube.com/watch?v=jU0upSQLuuY
- C: Son Wu, "the GRID effect explained" https://www.youtube.com/watch?v=pD4NNvIfLvE
- D: loopop review https://www.youtube.com/watch?v=eR9dbJ5DreM (mother 12:34–12:59)
- E: Son Wu field review https://www.youtube.com/watch?v=lF_oH4fB_3I (mother 11:04–11:30; cwo, delay, grid, nitro 11:30–12:32)
- F: Son Wu NITRO https://www.youtube.com/watch?v=i_31124qheE
- G: Son Wu PUNCH https://www.youtube.com/watch?v=-UKqo4FQCBQ
- H: Son Wu PHONE https://www.youtube.com/watch?v=-zk_C5LRs7k
- I: Son Wu SPRING https://www.youtube.com/watch?v=AuUzrugGXwY
- J: scairmyn "terminal – no talking" https://www.youtube.com/watch?v=275VY7XvCqA
- K: Lazaro Casanova, fazer unlock https://www.youtube.com/watch?v=0v6AypqWOuA (also has a large cwo frame at 2:18)
- TE terminal teaser https://www.youtube.com/watch?v=UbSAUYS8nIY (storyboard only)

---

## 0. Rules shared by all effect screens

- **Encoders drive graphics directly.** Needles, ladders, box sizes and figure scale jump with every encoder detent. There is no easing and at most 1 frame of latency. The cwo FREQ needle went from about 135° to 180° between 2:32.63 and 2:32.70, with one ghost frame in between.
- **Number changes.** The old digits cross-fade into the new ones over about 1 frame (33 ms); the old digits are faintly visible for 1 frame (A 9:10.73, J 0:19.40). There is no slide or roll.
- **Ladders.** Bars fill from the bottom in the effect's red or orange. Unlit bars are white or gray. There is no peak-hold and no smoothing.
- **FX OFF** (T3 pressed), seen in A, D and E:
  - A pill-shaped popup appears **instantly**, in 1 frame (A 1:03.20 → 1:03.24). It has a white 2 px rounded outline, a square icon on the left (lavender fill with a white glyph) and the text "FX OFF". It sits centred, spans about 55% of the screen width, and its vertical centre is at about 45%.
  - The scene behind it dims to roughly 40–50% brightness.
  - **All scene animation freezes**: rumen dashes and rotor change were 0 px over 1:05–1:41.
  - The popup **stays for as long as FX is off**; it is not a toast.
- **FX back ON.** The popup fades over about 2 frames (A 1:43.57–1:43.63; D 12:37.43–12:37.50) and the scene returns to full brightness at once. In D, the first ON frame also flashes the gate box once (§5).
- **Idle.** With no audio and no knob movement, every effect screen is fully static. I found no breathing and no blinking.

---

## 1. cwo, the cow (source A; also E 11:32–11:42 and K 2:18)

### 1.1 Exact drawing and the "scary cow" fix

The outline is a single 1.5 px stroke. On the device it is near-white with a cyan glow; camera mean of the bright pixels is #B8CED8. The pose is a standing cow **facing left with the head turned toward the viewer (3/4 front view), not a profile**. The coordinates below are 320×160 units taken from the manual (`fxresearch-partA/png/cwo_screen.png`, gridded copies in `anim/fx/cwo/manual_*_grid.png`). The device frames (A 6:20, K 2:18) show the same drawing.

**Head**, bbox x68–109, y25–61:

- **Poll.** A rounded dome from (87,30) up to its top at (91–96, 25.5), then down to (103,31).
- **Left (far) ear.** A horizontal leaf pointing **left** at forehead height. The tip is at (69,33). The upper edge runs (70,31.5)→(82,29)→(87,30) and the lower edge (72,36.5)→(81,36.5). An inner fold stroke runs from (75,33.5) to (83,31).
- **Right (near) ear.** A cupped "C" at the back of the head. The outer edge runs (101,34)→(108,32.5)→(109.5,36)→(106,44)→(100,43). An inner curl stroke runs (102,35.5)→(104,38)→(103,40.5).
- **Face front.** A long diagonal from under the left ear, (81,37)→(76,45)→(69,51).
- **Muzzle.** Small and rounded: (68,52)→(69,57)→(73,60)→(77,61).
- **Jaw.** Nearly horizontal at y≈59–60 from x77 to x99, rising to (103,56).
- **Mouth corner.** A short curve (71,50.5)→(76.5,52.5).
- **Nostril.** A "ɔ" at (77–79, 53–57.5).
- **Nose ridge.** A stroke (78.5,52)→(84,44.5).
- **Eye.** A **solid cream (#D3D4C6) teardrop with no pupil and no outline**, spanning x88–95, y37–40.5. The point is at the lower left (88.5,40.5) and the rounded end at the upper right.
- **Brow strokes.** A thin arc (88,40)→(91,35.5)→(95,36) above and to the left of the eye, plus a short tick (84,38.5)→(86,33.5).

**Neck and back:**

- The top line runs from the near ear (108,38)→(118,42.5)→(131,45).
- The back is almost flat at y 43.5–44 from x131 to x205, rises to the hip at (212–220, 41–42.5), then the rump curves down (227,42)→(233,47)→(235.5,55)→(236,95).

**Tail.** A thin line starting at (226,46) just in front of the pin bone. It hangs down at x≈229–231 to y≈100, slants to (236,113) and ends in a small tuft at (234–239, 112–116), at hock height. It runs about 5 units inside the rear contour and **does not swing out or curl**.

**Chest and legs:**

- **Chest/dewlap.** (95,58)→(104,75)→(107,92)→(117,104).
- **Belly.** (117,104)→(142,103)→(175,108)→(192,114).
- **Udder.** Small: x192–205, y114–121, with **2 teats pointing down** at x≈195 and x≈200.
- **Thigh.** A line (227,62)→(216,88)→(213,106).
- **Hooves.** All have a flat base at **y=149** and are drawn as small trapezoid "boots" 3–4 units tall.
- **Front legs.** Hooves at x114–128 and x127–137.
- **Hind legs.** Hooves at x201–214 and x218–233. A third contour runs at x235–238.
- **Proportions.** Back to belly is about 65 units. Belly to hoof is about 41 units (legs ≈ 33% of the figure height).

**Where our render (`scratchpad/cow-now.png`) differs and reads as "scary":**

1. **Horns.** We draw two upward hook horns on the head; the original has **no horns**. Replace them with the poll dome, the left-pointing leaf ear and the cupped right ear.
2. **Eye.** Ours is an outlined almond with a dark pupil, which reads as a stare. The original is a filled cream teardrop with no pupil, plus a soft brow arc.
3. **Head shape.** Ours is a long horse-like profile with a mouth slit. The original is a compact 3/4 head (41×36 units) with a small rounded muzzle and a "ɔ" nostril.
4. **Throat tubes.** Ours start at the mouth and look like a tongue. In the original the tubes start **inside the neck**, just under the jaw, at x 97–98, y 50–53. They curve down and right to the ochre ring at (130,64) and the top of the blue ring at about (133,78). The blue dashed arrow runs between them and ends with its head at (130,69.5).
5. **Tail.** Ours curls outside the legs. The original hangs straight inside the rump line with a small tuft.
6. **Ground ticks.** Ours are too tall and too regular (see §1.2).

**Device colours** (camera estimates, ±10%):

| Element          | Colour                                            |
| ---------------- | ------------------------------------------------- |
| FREQ label       | cyan-blue #3FA0F0                                 |
| Gauge ticks      | 11 white rounded dashes                           |
| Needle and pivot | cyan #4FD0E8                                      |
| DELAY label      | yellow #F0C850                                    |
| Numerals         | white                                             |
| FEEDBACK label   | white                                             |
| SIDEBAND label   | orange-red #FF5A30                                |
| Ladder bars      | white unlit, orange lit                           |
| Ochre ring       | yellow #F2C552, with a white pill inside          |
| Blue ring        | #3EA8F0, with 4 dots (cyan, white, white, orange) |
| Rumen ring       | white                                             |
| Rumen dashes     | white, yellow, orange-red, dim violet             |
| Striped disc     | orange stripes #FF6A30 on a dark-red disc         |
| Square-wave gut  | orange-red #FF4A20                                |
| Ground ticks     | teal #35C8D8                                      |

### 1.2 Motion (measured)

**Static, never moves.** Measured with per-frame diffs over 2.5 s at 30 fps (`cwo/fr30b`, 4:44.0–4:46.5) and over 9.5 minutes of 3 s scans (`cwo/scan`), all with audio playing:

- head, eye (luminance 131–137 with no dips, so **no blink**);
- ears, legs, udder, tail (0 changed px);
- the red square-wave gut, the striped disc, and the ochre ring with its pill.

**Blue rotor** (4 dots in the blue ring):

- It **spins only when FREQ > 0**. At FREQ minimum it was 0 px change in 20 frame pairs (0:05–1:00) and in a 0.8 s burst at 0:36.
- Just above minimum (2:19–2:21) the dots advance about 45–90° per 0.1 s, roughly 1.2–2.5 rev/s.
- At mid and high FREQ the dot positions look random from frame to frame, and in some frames they smear into a full ring (6:20.20, motion blur). That is aliasing of a fast spin.
- [inferred] Rotor angle = the frequency shifter's oscillator phase, φ += 2π·f_shift·dt, sampled once per frame. Do **not** slow it down for display; the aliasing is what the device does. Sideband may flip the direction [inferred].

**Rumen dashes** (about 20 short rounded dashes):

- **Static most of the time**, even with audio playing and the rotor spinning: 3:11–3:29 and 4:35–5:17 showed 0 change.
- In **bursts of 0.3–1 s** they re-randomise every frame at 30 fps: each dash gets a new position and angle, with no tween (`cwo/fr30`, 2:48.5–2:49.5).
- Bursts happen exactly when an FX parameter is being changed:
  - FREQ sweeps at 2:05–3:02;
  - feedback raised to 49 at 5:20–5:32;
  - delay edits at 6:05, 6:35 and 7:20–7:50;
  - knob play at 8:02–8:11;
  - LFO-modulated parameter at 9:05–9:47.
- Burst length matches the time the knob is moving.
- [inferred] Re-scatter the dashes each frame while any FX parameter is changing (including LFO modulation), then freeze. The FX on/off toggle also triggers one re-scatter (1:11).

**Blue dashed throat arrow:** the dash pattern shifts along the tube from frame to frame, flowing toward the stomach, **only during the same bursts** (2:47, 2:53, 5:32, 8:44). It is static otherwise.

**Ground ticks** (about 70 tiny teal dashes, 1 unit wide and 1–4 units tall, at y≈144–148, irregular with clusters):

- **Not a scrolling level meter.** The horizontal shift search found 0 px between frames.
- They hold still for seconds. The pattern **re-generates in a single frame** when a parameter changes, for example DELAY 28→31 at 9:10.73 (286 changed px). There is no tween.
- They are static while idle and while only audio plays.
- [inferred] The pattern encodes the delay or echo structure; reseed it whenever DELAY or FEEDBACK changes.

**FREQ gauge.** Eleven ticks on an arc from about 190° to about −10°. At minimum the needle lies **horizontal, pointing left along the base** (180°). It turns clockwise to about 45° (2 o'clock) at maximum. It moves directly with the encoder.

**SIDEBAND ladder.** 10 bars; all white at A (sideband 0), lit orange from the bottom as the value rises (5 lit at 9:02).

**Outline tint flicker.** Measured on the cow only: the background (#354250) and the ladder colour stayed constant.

- From 7:53 to 9:56, the outline hue jumps every 0.1–0.3 s between near-white cyan #B8CED8 (hue 190°), deeper cyan #80BFCF and lavender #C4B8D7 (hue 256–264°).
- Head and rear move together, within ±15°.
- This only happens in passages with **SIDEBAND > 0 and FEEDBACK ≥ 15**. The outline is a constant #B8CED8 at every other time.
- [inferred] Tint = f(wet output level), most visible with ring-mod or self-oscillation.

---

## 2. delay (source B; also E 11:46–11:56)

**Readouts.**

- **RANGE** label plus a small cyan value. Values seen: **31.25 MS, 125 MS, 250 MS, 1000 MS**; 62.5 and 500 are [inferred].
- **SPEED** (yellow) and **FEEDBACK** (white) as big numerals.
- **INPUT** (orange) as a 10-bar ladder (the manual's LEVEL).

**Panel.** A dark-blue rounded square with a fixed **orange dot** near its centre.

**Cyan highlight ring = RANGE.** Radius steps, as a fraction of the panel width:

| Range    | Radius                                 |
| -------- | -------------------------------------- |
| 31.25 ms | none visible                           |
| 125 ms   | ≈0.15                                  |
| 250 ms   | ≈0.29                                  |
| 1000 ms  | ≈0.47, nearly touching the panel edges |

The ring changes in **1 frame** with no tween (single-frame diff spikes at 2:16.10, 3:19.90 and 3:32.70).

**Black rings** (1.5 px). A family of circles nested around the dot.

- **Count follows FEEDBACK**: FB 00 → 4–5 large rings; 27 → about 5; 68 → about 8; 99 → about 12, packed densely around the dot.
- **Spacing and size follow SPEED.** At speed 00 the rings are large and fill the panel; they are eccentric, sharing a tangent point toward the lower right. At speed 80–99 the rings are small, tight and concentric around the dot.
- Both update immediately with the encoder.

**Motion:**

- Settings static with audio playing (0:20, 1.5 s per-frame burst): **rings static**, 0 px.
- At 1000 ms with feedback 99 and slow speed, and the tape-loop running (6:44.5–6:45.1):
  - The ring family sits **off-centre**, shifted horizontally from the dot. It **pulses**: dark rings alternate with faint light-blue ghost rings.
  - A luminance probe oscillated 50↔73 with peaks at 6:44.13, 6:44.43 and about 6:44.9, a **period of about 0.3–0.45 s**.
  - [inferred] Rings are born at the dot on each repeat and expand outward. The period is the current delay time and the brightness decays with feedback. The eccentric offset follows the speed (pitch) change: "Doppler" while SPEED is being turned (6:36 offset right, 7:13 back to concentric).

---

## 3. grid (source C; also E 12:00–12:22)

**Static layout.**

- A violet back-wall grid, about 14×14.
- A **cyan wireframe slab** for X along the floor, a **yellow wireframe box** for Y at the back-left, and a cyan "I" **Z bar** with round caps to the right.
- FEEDBACK as a white numeral; **MIX** as a 12-bar orange ladder.

**Glyph and number swap** (measured 2:22.0–2:24.9):

- At rest the corners show a "Y" glyph (ochre) and an "X" glyph (cyan).
- **The first detent replaces the glyph with a white two-digit number in 1 frame**, and the number tracks the value.
- About 0.6 s after the last change (2:23.6 → 2:24.2), the number cross-fades into the glyph over about 0.3 s. The glyph first appears gray and turns ochre over about 0.2 s (done by 2:24.7).
- The same timing recurred at 4:14.3–4:15.3.

**Boxes.** The slab length and box size change **immediately** with X and Y.

**Audio-driven read-head:**

- A bright cyan dot appears **on the slab's front edge**. On onset there is a brief bright streak along that edge (0.1–0.2 s, 8:00.0–8:00.1).
- The dot then holds still for about 1.2–1.4 s, fades over about 0.2 s and is gone by 8:01.6.
- The next event appears at a different x (7:55.0 vs 8:00.2).
- [inferred] Spawn it on each echo or note onset at x = playhead position within the X loop length; hold for the repeat time and fade with feedback.
- Wall, Z bar and labels stay static.

---

## 4. mother (sources D and E)

**DISTANCE** (blue numeral). The figure scale tracks the value every frame with no easing. In E 11:08.0–11:09.9 the value went 09→64 in 1.9 s:

- 09: small, full body, mid-room;
- 43: mid-size;
- 64: cropped at the waist;
- 92–99: head and shoulders filling the height.

The child stays fixed.

**COLOR** (gray encoder, E 11:15–11:22.75). The right-wall element **morphs continuously** with the knob:

- small, partial mesh (11:15–11:16.5)
- → full perspective mesh, about 6×5 cells (11:17.5)
- → it breaks into scattered small tilted tiles that drift outward (11:18–11:20)
- → the tiles fly back and reassemble into the mesh (11:20.5–11:21).

Intermediate frames show partial meshes. [inferred] There is one morph parameter: mesh ↔ scattered.

**Red reflection ray** (audio):

- A red line runs from the mother's ear dot toward the wall: a **long ray** (about 45 px in a 442 px crop) while sound is present, which **retracts to a short stub** of about 6 px next to the ear dot in quiet moments.
- It switches in **1 frame** with no tween (D 12:44.13→.17 short, .70→.73 long). At 1 s sampling over 12:50–12:59 it alternated long and short.
- [inferred] Drive it from the wet level above a threshold.

**Ear dots.** Static; size constant (27–36 px).

**FX ON.** The first frame (D 12:37.50) shows the gate box around the child highlighted in cyan, gone the next frame. I saw this once.

**Gate and MIX.** The gate is an ochre door frame with an ochre GATE label. MIX is a 12-bar ladder that tracks the value.

---

## 5. nitro (source F; also E 12:26–12:32)

**Road (fan of radial lanes made of horizontal dash rows).** The lanes are lit **white inside the passband** and blue outside, set by LOWS (blue) and HIGHS (orange):

- 0:27: all blue;
- 0:39: a narrow white centre wedge;
- 1:45 and 2:09: almost all white;
- 2:15: white with a blue centre.

**With audio the road animates every frame:** it changed in 20–27 of 29 frames at 1:45, 3:27 and 4:27.

- With FOLLOW (4:27), white dashes scatter and travel across the rows like a moving spectrum.
- In the Q section (3:27), only the rows nearest the Q knob, at bottom centre, flash white.

**Needles.**

- The **LOWS** (blue) and **HIGHS** (red) needles move directly with their encoders.
- With follow active, the LOWS needle **jitters with the envelope**, about ±6 px per frame at 3:27 and 4:27.

**Other elements.**

- The 2×4 indicator squares change colour with state; red squares were lit at 4:27.
- The mirror, Q knob and dashboard stay static.

---

## 6. punch (source G)

**Boxer: no punch animation.** The glove and body centroid stayed stable to ±0.1 px across 105 per-frame captures, including self-oscillation.

**Level ladder** (10 bars beside the head). Unlit (0 red) in normal use. In the self-oscillation section it lights from the bottom and **flickers per frame**:

- 2 bars from 3:56.9;
- red pixel counts varying 4–12 frame to frame at 4:12–4:13, with PUNCH 99, ROUNDS 23, POWER 99.

There is no peak-hold.

**Impact "stars"** (4 short gray strokes above the head):

- They appear when the filter is in the hot or self-oscillating state: visible from 3:37.5, when PUNCH 99 and ROUNDS 23.
- They vanish at about 4:34.5, when ROUNDS was lowered 23→12.
- On and off is instant, with no fade or blink.
- [inferred] Show them while resonance is at or above the self-oscillation threshold.

**Gauge and numbers.** They move directly with their encoders.

---

## 7. phone (source H)

**Keypad.** While audio plays, individual keys toggle between filled white and a hollow ochre outline, **1–2 keys per frame**: 24 of 29 frames changed at 7:00, 3–5 of 29 at 1:40 and 2:45. It looks like dialling, and it is static at idle (0:20).

**GSM badge.** It lights filled ochre **while the GSM encoder is being turned** (2:44) and is otherwise a dim brown outline.

**Other elements.**

- The TONE needle moves directly.
- The whole drawing dims for 1 frame at 2:46.10 and 2:46.30 (glitch flicker, [inferred] BAUD).
- The red LCD "031", the tags, the cord and the probes stay static.

---

## 8. spring (source I)

**Coil height ∝ MIX.** At MIX 0 both springs are **straight wires**. As MIX rises, the coil amplitude grows continuously: small ripples at 1:36.5, full loops by 1:39.5.

**TURNS = loop count**, about 5 at minimum and about 17 at maximum. The coils are redrawn instantly, with ghosting during fast turns (2:04).

**DAMPING.** Loop height **decays along the coil from the left anchor to the right**. At high damping the right half is nearly flat (3:00, 3:16, 3:32).

**Audio.** Loops jitter a few pixels in height frame to frame while playing (3:40; frame diff 1–3) and are static at idle.

**TONE.** I found no visible change [unverified].

---

## 9. terminal (sources J and the TE teaser)

**CRT.** About 8–10 horizontal bars, **redrawn every frame (30 fps)** while audio plays. Their lengths follow the audio and form ramp or triangle shapes, like a sideways waveform (0:12.0–0:12.5).

**CRT text colour = MODEL:**

- 4.4: blue #3AA0F0;
- about 3.0: teal;
- 2.0 and below: green #40E0A0.

The colour changes stepwise with the value (0:17–0:20.8).

**KHZ rotates the whole computer** about its vertical axis. At 7.3 kHz it is turned about 30° with its left side visible; at 1.5–2.2 kHz it is nearly frontal. This was a continuous sweep at 0:24–0:28.75; the exact mapping is [inferred].

**Readouts.**

- KHZ, BITS and MODEL are decimals.
- MIX is an 11-bar red ladder.
- Number changes cross-fade.

---

## 10. fazer (source K)

### Unlock animation (K 2:09.0–2:12.9)

| Time             | What happens                                                                                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2:10.40          | Glitch text "C?M?? ?N / ?P?E?CE?" (salmon) cross-fades over the tape screen in 1 frame.                                                                         |
| 2:10.47          | The tape screen is gone.                                                                                                                                        |
| 2:10.53          | A small cyan UFO enters from the left edge at y≈60%.                                                                                                            |
| ~2:10.53–2:10.75 | It flies to centre in about 0.2 s with a doubled ghost trail.                                                                                                   |
| from 2:10.73     | The UFO hovers under the text.                                                                                                                                  |
| ~2:10.73–2:11.53 | The letters **decode** over about 0.8 s, changing every ~2 frames (CAM → CAZ → FAZE? ?N → FAZE? FX / UNLOCKED), finishing as "FAZER FX / UNLOCKED!" at 2:11.53. |
| ~2:11.5–2:12.2   | Hold.                                                                                                                                                           |
| 2:12.20–2:12.40  | The UFO exits to the right with a ghost trail.                                                                                                                  |
| 2:12.80–2:12.87  | The tape screen wipes in from the left over 2 frames.                                                                                                           |

### Live screen

**Squiggle** after the ray gun's magenta beam:

- At low setting it is 1.5 periods and nearly static (shift 0–1 px per frame, 2:24).
- At 2:40.4 it starts **travelling right at about 11 px per frame** in a 595 px crop, which is about 190 screen units per second.
- It gets denser (about 5 periods at 2:50) and becomes a **solid pink bar** at 2:58–3:24.

**UFO tractor beam.** A vertical pink line under the saucer appears at 2:58–3:00, together with the solid bar.

**Top-left readout.** "38 ⟨glyph⟩" changed to 22 and then 3.

**Other elements.** The figures, chair, box and glyph panel stayed static at 2 s sampling.

[inferred] The gray encoder (speed) sets the squiggle density and travel speed, and the beam appears at high speed or depth.
