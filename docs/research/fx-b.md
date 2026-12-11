# OP–1 field effects, part B: nitro, phone, punch, spring and terminal, plus the T2/T3/T4 master screens

**Firmware 1.7.0 research for the "field laboratory" project**

**Scope.** This covers the five effects named above, plus mixer T2 (EQ), T3 (master FX) and T4 (master out).

**Sources used:**

- The field manual PDF (fw 1.7.0 REV 10), pages 23–28 and 43–46, rendered and inspected.
- The original OP–1 manual PDF (TE, 54b7f9bf…_original.pdf), pages 26, 39–40 and 44–45.
- The original OP–1 module SVGs from the product page.
- TE release notes and the field product page.
- Storyboard frames from TE's terminal launch video.
- op-forums and Elektronauts threads, reviews, and tutorial chapter lists.

**What I did not use.** No firmware, binaries or extracted assets. Every visual below is described in my own words.

**Tags.** **[unverified]** means inferred or community-sourced. **[ours]** means a design proposal for our build, not a recreation of TE's.

---

## 0. Cross-cutting facts and screen conventions

**Encoders**

- There are 4 per screen, in the order blue, ochre, gray, orange. Values are normally 0–99 and shown as zero-padded two-digit readouts ("05", "48").
- Shift + turn gives fine tuning. The original reference says so for effects, and field manual p.8 says shift usually means fine tuning.
- Tapping an encoder usually means confirm, return to default, or a toggle (field p.8). Whether a tap resets effect parameters is **[unverified]**. On the EQ page the taps are documented toggles.

**Effect slots**

- One effect per sound. T3 toggles it on and off. Shift + T3 opens the browser: blue scrolls, T3 selects (field p.23).
- The 1.7.0 highlights list says "10 stereo effects".
- On the original OP–1, the track/synth reverb was mono and the master version was stereo ([op1tips](https://github.com/ratbag98/op1tips)). On the field, the spring screen draws separate L and R springs.

**Parameter smoothing**

- Release note 1.1.2 says "interpolate master compressor settings". The product page mentions an EQ with "higher resolution and smoother interpolation" ([TE downloads](https://teenage.engineering/downloads/op-1/field), [product page](https://teenage.engineering/products/op-1)).
- **[ours]** Smooth all parameters per sample, with a time constant of about 10–20 ms.

**Screen layout grammar.** The four-corner layout is a strong pattern across effect screens. It also settles the terminal bottom-left label (see §5).

| Corner       | Encoder | What it usually shows                                                                                      |
| ------------ | ------- | ---------------------------------------------------------------------------------------------------------- |
| Top-left     | blue    | Usually a semicircular needle gauge (phone TONE, punch/cwo FREQ); otherwise a large readout (terminal KHZ) |
| Bottom-left  | ochre   | Label plus large thin numerals                                                                             |
| Top-right    | gray    | Label plus numerals                                                                                        |
| Bottom-right | orange  | Label plus numerals, or a vertical ladder of 10–11 bars lit from the bottom in red                         |

- Spring uses a cross layout instead: TONE left, TURNS top, DAMPING bottom, MIX right. Nitro and the master pages are custom.

**Typography**

- Labels are uppercase, light-weight, slightly condensed geometric sans, in the parameter's colour.
- Values are very thin monoline rounded numerals in light gray, roughly 20–25% of screen height.

**Palette**, sampled from the manual renders (quantised, ±8):

| Use                                                   | Hex                                                  |
| ----------------------------------------------------- | ---------------------------------------------------- |
| Background                                            | #0B0B0A                                              |
| Blue                                                  | #486888 (dim variant #304860, light variant #5880A0) |
| Ochre                                                 | #907048                                              |
| Gray labels                                           | #687070                                              |
| Light strokes and numerals                            | #A8A8A8                                              |
| Pale cream (VU faces, CLEAN pill, handle centre line) | #D0D0C0                                              |
| Red/orange                                            | #E05030                                              |
| "MAX EQ" badge red                                    | #B83830                                              |
| Dim plum (EQ curve, SHIFT LOCK bracket, dash lines)   | #583848                                              |
| Dark maroon glow                                      | #281008                                              |
| Dark navy (dividers, dim labels)                      | #101820                                              |
| Faint tick gray                                       | #404848                                              |

**Display.** Aspect ratio is 2:1. The pixel resolution is still **[unverified]** (see research/hardware.md).

**Rendered reference images.** These are TE artwork, for reference only and not to ship. They are in (a local scratch folder, not in the repo):

- Effects: `hi/L26.png` (nitro), `hi/R26.png` (phone), `hi/L27.png` (punch), `hi/R27.png` (spring), `hi/L28.png` (terminal)
- Master: `hi/L44.png` (EQ), `hi/R44.png` (master effect page), `hi/R45.png` (master out), `hi/vu.png`
- Nitro close-ups: `hi/nitro_cluster.png`, `hi/nitro_lows.png`
- Original OP–1 SVG renders: `svgpng/*.png`
- Terminal launch-video frames: `yt/term_M1.jpg`, `yt/term_M2.jpg`, `yt/tz2.jpg`
- Third-party spectrum screenshots: `forumimg/img1–6.png`

---

## 1. NITRO: a dual resonant filter with an envelope follower

### 1.1 Identity and the four parameters

**The 4th parameter is solved.** The original OP–1 reference names nitro a "dual resonant turbo filter", with parameters Frequency, Filter Frequency Follow, Resonance and Frequency ([original reference](https://teenage.engineering/guides/op-1/original/reference); original manual p.44 render). TE's 2012 launch called it a new filter, and the product page lists "improved envelope follow in nitro effect" for the field ([matrixsynth 2012](https://www.matrixsynth.com/2012/08/op-1-accessory-demo-other-updates.html), [product page](https://teenage.engineering/products/op-1)).

| Encoder | Manual name     | What it actually is                                                           | Evidence                                                                                                                                                                                                                                                                        |
| ------- | --------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blue    | frequency       | **Low cut** = high-pass cutoff (the screen's "LOWS" gauge, in blue)           | A spectrum test shows blue at about 10 o'clock gives an HP corner of about 95 Hz with a resonant peak ([op-forums spectrum](https://op-forums.com/t/21539)). A user calls blue the "low-freq cutoff" ([op-forums 6872](https://op-forums.com/t/effective-use-of-effects/6872)). |
| Ochre   | filter follow   | Envelope-follower amount driving the cutoffs (the "FREQ FOLLOW" cluster)      | Users describe follow animating the LP or HP needles. With follow at about 10%, a sharp attack gives a "kick" thump ([op-forums 24430](https://op-forums.com/t/24430), [6872](https://op-forums.com/t/effective-use-of-effects/6872)).                                          |
| Gray    | feedback        | **Resonance (Q)**: the "Q" gear-knob on screen; the original screen shows "R" | Original reference: Resonance. With resonance maxed, both filters self-oscillate ([Mehatronika](https://magazinmehatronika.com/en/op-1-field-review/)).                                                                                                                         |
| Orange  | frequency (2nd) | **High cut** = low-pass cutoff (the "HIGHS" gauge, in red)                    | Red at about 2 o'clock gives an LP corner of about 2.7 kHz with a resonant peak, and there is slight HF loss even with red fully clockwise ([op-forums spectrum](https://op-forums.com/t/21539))                                                                                |

**Character**

- One user lists the modes it can produce: LP, HP, BP, auto-wah, and a "sine generator" (self-oscillation). The same user hears roughly 12 dB/oct ([synthtopia/djthomaswhite](https://www.synthtopia.com/content/2012/09/14/nitro-powered-house-music-on-the-op-1-synthesizer/)).
- Another user who rebuilt it guesses 24 dB/oct ([op-forums 5668](https://op-forums.com/t/5668)). The measured slopes look steep. **[unverified slope]**
- With high follow, users call it "bubbly/underwater".
- Scratch trick: set the mic as input, nitro on master, resonance (white) full, follow (green) full, then rub the mic. Faster rubbing gives higher pitch, so the follower drives the cutoff of a self-oscillating filter ([op1tips](https://github.com/ratbag98/op1tips)).

### 1.2 Screen (field p.26): a night drive seen from the driver's seat

**Frame and top band**

- A thin dark windshield and roof line runs across the top. A small trapezoid tab at top centre is the mirror mount.

**Rear-view mirror** (x about 35–63%, y 15–31%)

- A rounded rectangle with a blue outline.
- Inside: a city skyline in navy and blue blocks, a diagonal glare stripe, and a car behind you seen from the front. It has a red bar and white light bars, which read as its lights.

**LOWS gauge** (top-left)

- The label is in dim navy (#304860).
- Below it is a shallow arc of about 17 light-gray ticks, with longer ticks at the ends.
- A tall blue vertical marker stands at 12 o'clock. A red needle sits left of centre.
- Behind it, a dark-maroon half-disc glow (#281008) bleeds in from the screen's left edge.

**HIGHS gauge** (top-right)

- It mirrors the LOWS gauge, with the label in bright red #E05030.
- In the illustration, the brighter HIGHS label goes with the H follow-LED being lit. That suggests label brightness shows how much each filter is engaged or followed **[unverified]**.

**Road** (centre, y about 36–62%)

- A perspective trapezoid made of rows of short horizontal dashes, coloured blue, light gray and dim.
- It narrows toward the horizon just under the mirror.

**Gear stick** (centre)

- A gray circular knob (#808890) carries a light "Q" letter.
- A thin shaft runs down into a rounded boot or gate, drawn in outline.

**Dashboard**

- Dark maroon and plum outline strokes sweep across the lower third.

**FREQ FOLLOW cluster** (bottom-left, x about 4–29%, y 61–84%)

- A stadium-shaped bezel holds:
  - an **L** gauge with a blue needle, sitting at about 9 o'clock (minimum), and an unlit dot;
  - a centre ladder of 10 bars: 7 light gray on top, 3 red at the bottom (lit);
  - an **H** gauge with a red needle at about 1–2 o'clock and a lit red dot.
- The caption "FREQ FOLLOW" is very dim navy.

**Indicator grid**

- To the right is a 2×4 grid of small squares: dark/dark, dark/red, red/ochre, dark/gray. They look like indicator lamps.

**Right side of the console**

- Rows of tiny ochre, blue and gray dashes, like a radio's indicator lights.
- A dark rounded slot with a dot.

**Original OP–1 version, for comparison** ([module SVG](https://teenage.engineering/products/op-1/original/modules)):

- The same scene in purple and green.
- "FREQ" gauges in blue and red.
- A knob labelled "R".
- "FF" with a gear-number row "4 5 6 7".

**[ours] Animation mapping.** Nothing in the sources documents how the screen moves.

- The LOWS and HIGHS red needles show the current cutoffs, including follow modulation. The blue marker is the set base value.
- Label brightness follows how far each filter cuts (low = dim navy, high = bright).
- The road dash rows scroll toward the viewer, with speed set by the envelope level ("nitro boost").
- The Q knob tilts and rises with resonance. Optionally, it glows when the filter self-oscillates.
- FREQ FOLLOW:
  - The L and H needles show the follow offset applied to each filter.
  - The centre ladder shows the envelope level.
  - The L and H dots light while their filter is moving.
- The mirror car's lights flash on transients.

### 1.3 DSP design

**Parameter mapping.** These curves are fitted to the forum spectrum points (HP about 100 Hz at p≈0.3; LP about 2.7 kHz at p≈0.7).

```js
fHP0 = expMap(p0, 16, 5000)          // blue LOWS
fLP0 = expMap(p3, 40, 18000)         // orange HIGHS (max < Nyquist, slight HF loss)
res  = p2                             // gray
env  = follower(max(|L|,|R|), atk=3ms, rel=120ms) → envN = clamp((dB(env)+48)/48,0,1)
oct  = p1 * 5 * envN                  // up to +5 octaves of sweep
fHP  = fHP0 * 2**oct;  fLP = min(fLP0 * 2**oct, 0.45*sr)
```

**Per channel, at 2× oversampling:**

- HP4 then LP4: two zero-delay-feedback 4-pole ladders, or two cascaded 12 dB TPT SVFs per filter.
- The shared resonance is k = 4·res^1.3·1.02, with tanh in the feedback path. That gives a bounded sine at k≥4 (the "sine generator").
- Output = y · 1/(1+0.6·res), to compensate for the resonance boost.

**[ours] Optional "turbo":** pre-drive tanh(1.5·x)/1.5 before the filters.

**Native-node fallback** (no worklet):

1. in → BiquadFilter highpass ×2 → lowpass ×2, with Q = 0.7 + 18·res² on the last stage of each pair.
2. Envelope: in → WaveShaper (abs curve) → BiquadFilter lowpass at 8 Hz → GainNode (follow × 6000 cents) → connect to the `.detune` AudioParam of all four biquads. Detune is exponential, so this gives octave-linear sweeps.

- Biquads won't self-oscillate, so use the worklet for the full version.

**Telemetry for the UI**, posted at 60 Hz: {envN, fHP, fLP, resonanceEnergy}.

---

## 2. PHONE: a granular pitch shifter with glitch

### 2.1 Identity and the four parameters

**Names**

- The original reference calls phone a "hacked telephone system", with parameters tone, phonic, baud and telematic ([reference](https://teenage.engineering/guides/op-1/original/reference)).
- The field renames them tone, gsm, baud and telemetry.
- A field tutorial describes it in one line as a granular pitch shifter. Its chapters are TELEMETRY, TONE, GSM, BAUD ([Son Wu video](https://www.youtube.com/watch?v=-zk_C5LRs7k)).
- Mehatronika: it chops audio into grains and pitches them up or down, from light detuning to broken sounds ([review](https://magazinmehatronika.com/en/op-1-field-review/)).
- Wikipedia lists it only as a "bit crusher". That is weaker evidence.

| Encoder | Name                  | Behaviour                                                                                                                                                                                                 | Evidence                                                                                                                                                               |
| ------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blue    | tone                  | **Pitch shift of the grains.** Shift gives fine tuning. Unison sits between the 2nd and 3rd gauge ticks (about 11 o'clock). +1 octave sits at about 1 o'clock. Slight detune with a 50% mix gives chorus. | [op-forums 2350](https://op-forums.com/t/alternative-effects-op1/2350), [op-forums 6083](https://op-forums.com/t/6083), [op1tips](https://github.com/ratbag98/op1tips) |
| Ochre   | gsm (phonic)          | **Grain length / character.** 0 suits drums and percussive material; 100 suits softer material such as speech. "Pitching samples" recipe: phonic 99, baud 0, telematic 99.                                | [op-forums 6083](https://op-forums.com/t/6083), [op1tips](https://github.com/ratbag98/op1tips)                                                                         |
| Gray    | baud                  | **Glitch amount.** Users call white "the glitch" and turn it off for clean shifting. It gives stutter and sample-and-hold dial-up-modem sounds, and "stereo glitch" on master.                            | [op-forums 6872](https://op-forums.com/t/effective-use-of-effects/6872), [2350](https://op-forums.com/t/alternative-effects-op1/2350)                                  |
| Orange  | telemetry (telematic) | **Dry/wet blend.** 99 is fully wet; about 50 gives doubling.                                                                                                                                              | [op1tips](https://github.com/ratbag98/op1tips), [opFlux via search](https://midirus.com/audio/opFlux)                                                                  |

**Notable quirks**

- Stereo glitch only happens when the tape tracks are not panned dead centre ([op-forums 2350](https://op-forums.com/t/alternative-effects-op1/2350)).
  - This implies the glitch decisions are driven by the signal itself, not by a free-running random generator per channel. Identical L and R inputs give identical glitches **[inference]**.
- "Tune it to one of five resonant frequencies" refers to the original's 5-tick tone gauge **[unverified]**.
- There is no evidence of a fixed 300–3400 Hz telephone band-limit. It is a pitch and grain effect, not a phone-line EQ.

### 2.2 Screen (field p.26): an isometric bag or field telephone

**Centre illustration** (x about 30–72%), isometric line art in gray-blue on black:

- A boxy portable phone body with a cylindrical carry handle on two posts on top, and ribbed side vents.
- A front panel with a window, two small ovals, and a small switch/LED cluster. Some of its LEDs are red.
- A handset leaning on the left side, with:
  - a grid of round keys (about 12–16 in perspective);
  - a small red seven-segment display at the top reading "031";
  - a **red coiled cord** hanging from its base.

**Callout tags.** These are small filled squares with leader lines:

| Tag   | Colour | Points to                                  |
| ----- | ------ | ------------------------------------------ |
| "T"   | Blue   | A round port on the handset's lower body   |
| "B"   | Gray   | A vertical latch or slot on the body front |
| "T"   | Red    | The switch/LED panel on the right          |
| "GSM" | Ochre  | A label patch on the body                  |

**Readouts**

| Position     | Content                                                                                                                                 |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Top-left     | **TONE** (blue label) over a semicircular tick gauge (about 9–11 ticks over about 150°), with a blue needle and a blue filled pivot dot |
| Bottom-left  | **GSM** (ochre) "59"                                                                                                                    |
| Top-right    | **BAUD** (gray) "12"                                                                                                                    |
| Bottom-right | **TELEMETRY** (red) "48"                                                                                                                |

**Original OP–1 version, for comparison**

- An exploded handset: a battery, a blue potentiometer (tone), a green speaker (phonic), a red earpiece part (telematic), and falling dashes like "data rain" near BAUD.
- The TONE gauge has **5 ticks** ([module SVG](https://teenage.engineering/products/op-1/original/modules)).

**[ours] Animation mapping**

- The needle follows tone.
- The handset LCD shows the live semitone offset, or scrambles random digits while glitches fire.
- The red coiled cord wobbles with output level.
- Panel LEDs blink on each glitch event (the red "T" tag).
- The "B" latch flickers at the glitch rate.

### 2.3 DSP design

**Parameter mapping.** The tone curve is derived from the two user anchor points.

```js
semis = -12 + 36 * p0 // unison at p0=1/3 (≈11 o'clock), +12 at 2/3 (≈1 o'clock), +24 at max  [derived, unverified]
ratio = 2 ** (semis / 12) // shift = fine (encoder step /10)
G = expMap(p1, 0.004, 0.12) * sr // gsm: 4 ms (buzzy, percussive) → 120 ms (smooth, speech)
glitch = p2
wet = p3
```

**Per channel:**

- A 2^17 ring buffer.
- 2 grain voices offset by G/2, each with a Hann window. The read head advances by `ratio` per sample, and the start delay keeps the reader behind the writer (D ≥ G·max(1, ratio) + 64).

**On each grain boundary:**

```js
h = hash(quantize(x[n], 64), quantize(x[n - 17], 64)) // signal-derived → mono input = mono glitch
if (h1 < glitch ** 1.5) start = prevStart // stutter/repeat ("packet repeat")
start -= h2 * glitch * G * 6 // S&H position jitter
if (glitch > 0.6) ratioG = ratio * 2 ** (round(((h3 - 0.5) * 24 * (glitch - 0.6)) / 0.4) / 12) // modem-ish S&H pitch hops
```

**Baud colour (optional)**

- Hold the grain output every n = 1 + round(glitch³·31) samples, which is data-rate reduction.
- Optionally reduce to 8-bit μ-law above glitch 0.5, as a "gsm" codec flavour **[ours]**.

**Output:** out = (1−wet)·dry + wet·grains.

**Telemetry for the UI:** {semis, grainEvents, glitchFired}.

---

## 3. PUNCH: a "hard hitting" multi-pole low-pass with resonance

### 3.1 Identity and the four parameters

**Sources**

- The original reference calls it a "hard hitting low pass filter" ([reference](https://teenage.engineering/guides/op-1/original/reference)).
- The original manual exercise uses it as a multi-purpose resonance filter, with these settings:
  - blue (frequency) at the middle;
  - green (punch) at 50–65;
  - white (rounds) at 24;
  - orange (power) at 99.
- Sweeping blue in that setup opens the filter (manual p.39).
- Sonic State calls it a kind of LowPass filter with a resonance effect ([Sonic State](https://sonicstate.com/news/2011/08/18/sonic-lab-teenage-engineering-op-1-review/)).
- Mehatronika says it has adjustable slope and self-oscillates.

| Encoder | Name      | Behaviour                                                                                                                    | Evidence                                                                                                                                      |
| ------- | --------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Blue    | frequency | LP cutoff. The screen shows it as the FREQ needle gauge.                                                                     | manual p.39, [op-forums 5235](https://op-forums.com/t/5235)                                                                                   |
| Ochre   | punch     | **Resonance / feedback amount.** "80+ punch with ~20 rounds self-oscillates." Users say turning green moves the level meter. | [op-forums 5235](https://op-forums.com/t/5235), [6872](https://op-forums.com/t/effective-use-of-effects/6872)                                 |
| Gray    | rounds    | **Slope / number of poles.** Readout is 01–24 (24 = max). One user hears "0–6 poles".                                        | [op-forums 21539](https://op-forums.com/t/21539), [6872](https://op-forums.com/t/effective-use-of-effects/6872), manual p.39                  |
| Orange  | power     | **Wet/dry mix.** Lowering it gives phasing and EQ bumps (dry mixed with a phase-shifted filtered signal).                    | [op-forums 6872](https://op-forums.com/t/effective-use-of-effects/6872), [5415](https://op-forums.com/t/is-punch-an-hpf-or-a-compressor/5415) |

**Measured behaviour, which fits an N-stage feedback cascade** ([op-forums spectrum](https://op-forums.com/t/21539)):

- With freq low and rounds 24 there is a big sub-bass resonance.
- Lowering rounds to 12 moves the resonant peak up and makes it weaker.
- With freq max and rounds 1 the treble is boosted; rounds 12 cuts the treble.
- Rounds 24 sounds "crunched/bitcrushed".

**Why this means N stages.** For N cascaded one-pole low-passes inside inverting feedback:

- The resonance sits at f = fc·tan(π/N), which drops as N grows.
- The critical gain is k = 1/cos(π/N)^N, which also drops as N grows, so high N self-oscillates easily.
- For N = 2 the resonance moves toward Nyquist, which matches the treble boost at low rounds.
- I therefore model **rounds as the pole count N** **[strong inference, unverified]**.

**Uses**

- 808-style kicks from a click via self-oscillation, and LPG-like sounds with an envelope LFO ([op-forums 5415](https://op-forums.com/t/is-punch-an-hpf-or-a-compressor/5415)).
- An "SP-303 vinyl sim" master recipe: power 99, punch 0, rounds 5, with drive at max ([op1tips](https://github.com/ratbag98/op1tips)).

### 3.2 Screen (field p.27; also the master-effect example on p.44)

**Centre: a line-art boxer** (x about 31–69%)

- The body outline is ochre (#907048), with gray eye slits.
- **Red filled gloves** (#E05030): a large one punching toward the viewer at lower centre, and a smaller guard glove by the cheek with a small lace "x".
- Gray and navy shorts and leg lines.
- Four short gray impact or "stars" strokes radiate above the head.
- A long dark navy horizontal ring-rope line crosses at about 82% height.

**Level ladder** (right of the head, x about 64%, y 21–46%)

- 10 horizontal bars: about 6 light-gray on top and 4 red lit at the bottom.

**Readouts**

| Position     | Content                               |
| ------------ | ------------------------------------- |
| Top-left     | **FREQ** (blue) over the needle gauge |
| Bottom-left  | **PUNCH** (ochre) "48"                |
| Top-right    | **ROUNDS** (gray) "05"                |
| Bottom-right | **POWER** (red) "30"                  |

**Original OP–1 version, for comparison:** leader lines run from FREQ to the boxer's head and from PUNCH to the front glove, and there is a small "FX" box.

**[ours] Animation mapping**

- The ladder shows output or feedback energy, so it moves with punch, as users noted.
- On onsets (an input transient detector), the front glove scales or extends and the impact strokes flash.
- The head shakes when the filter self-oscillates.
- The guard glove lifts as power rises.

### 3.3 DSP design

**Parameter mapping**

```js
fc = expMap(p0, 30, 16000)
N = 1 + Math.round(23 * p2) // rounds 01..24 (display zero-padded)
kc = N >= 3 ? 1 / Math.cos(Math.PI / N) ** N : 4 // critical loop gain
k = p1 * 1.15 * kc // self-osc above ≈87% punch for any N
```

**At 2× oversampling, per channel:**

```js
u = tanh(x - k*y_prev)
for i in 0..N-1: s[i] += g*(tanh(u) - s[i]); u = s[i]   // TPT/naive one-pole, g = 1-exp(-2π fc/(2sr))
y = u * (1 + 0.5*k)                                   // partial make-up → "hits harder" in the bass
out = (1-p3)*x + p3*y                                 // power = wet
```

**Cost.** 24 one-poles at 2× is cheap in a worklet. Per-stage tanh gives the "crunch" at high N.

**Telemetry for the UI:** {outRMS, feedbackRMS, onset}.

---

## 4. SPRING: the "mathematic reverb"

### 4.1 Identity and the four parameters

**Names**

- The original reference calls it a "mathematic reverb", with parameters tone, turns, damping and **send** ([reference](https://teenage.engineering/guides/op-1/original/reference)).
- The original manual exercise calls the 4th parameter "LEVEL" and asks for "TONE to bright (white color)". That implies the tone indicator changes colour from blue (dark) to white (bright) (manual p.40).
- The field calls the 4th parameter **mix**.

| Encoder | Name    | Behaviour (community)                                                                                                                                                                                                                                                                                                      |
| ------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blue    | tone    | Darker to brighter. Higher blue gives a big stereo image on the master ([op-forums 6872](https://op-forums.com/t/effective-use-of-effects/6872)).                                                                                                                                                                          |
| Ochre   | turns   | Coil turns, i.e. spring length, delay and chirp density. "Turns up and mix up, tone and damp down" suits drum and percussive noise ([op-forums search result](https://op-forums.com/t/1337)).                                                                                                                              |
| Gray    | damping | Decay damping. Max damping is used for short "singing birds" ambience (manual p.40).                                                                                                                                                                                                                                       |
| Orange  | mix     | Behaves like a **send**: wet is added on top of dry. Turning everything down except red makes a patch louder. High values distort ([op-forums 6872](https://op-forums.com/t/effective-use-of-effects/6872); the [Son Wu tutorial](https://www.youtube.com/watch?v=AuUzrugGXwY) has an "avoiding distortion hack" chapter). |

**Sound**

- Reviewers call it noisy and metallic ([Sine Squares](https://www.sinesquares.net/musicgear/teenage-engineerin-op-1-field-6-month-review)), and "relatively clean digital, can sound metallic or slightly distorted" ([Mehatronika](https://magazinmehatronika.com/en/op-1-field-review/)).
- It cannot make long tails without wrecking the sound ([op-forums 6872](https://op-forums.com/t/effective-use-of-effects/6872)).
- Popular as a subtle master widener.

### 4.2 Screen (field p.27)

**Springs**

- Two horizontal coil springs, one above the other (x about 21–78%; top at y 34–48%, bottom at y 52–66%).
- Each is drawn as one continuous looping light-gray line (#A8A8A8) with about 17 loops, like a coiled cable seen from the side.
- Each ends in short straight leads and **filled square anchors**: **ochre** for the top spring, **red** for the bottom.
- Small gray letters **L** (top) and **R** (bottom) sit beside the right-hand anchors.

**Labels.** There are no numeric readouts.

| Position      | Label       | Colour |
| ------------- | ----------- | ------ |
| Top centre    | **TURNS**   | Ochre  |
| Left middle   | **TONE**    | Blue   |
| Right middle  | **MIX**     | Red    |
| Bottom centre | **DAMPING** | Gray   |

**Original OP–1 version, for comparison:**

- One spring of about 10 loops.
- A big "T" glyph for tone.
- "DAMP" label.
- A **red dotted vertical line with end dots**, apparently for send ([module SVG](https://teenage.engineering/products/op-1/original/modules)).

**[ours] Animation mapping**

- Turns sets the drawn loop count (about 8 to about 28).
- Each loop's height is displaced by the wet signal delayed in proportion to its position along the coil. A travelling wave moves anchor to anchor, which makes the delay visible.
- Damping attenuates the wave along the coil.
- Tone shifts the coil colour from blue-gray (#486888) toward white, as in the original manual.
- Mix brightens the anchors and thickens the stroke, and flashes red on clipping.
- L and R move independently, since the input is stereo.

### 4.3 DSP design: a dispersive spring per channel

This follows the parametric spring model of Välimäki, Parker and Abel (JAES 2010): a stretched-allpass chirp chain inside a delay loop **[ours]**.

**Parameter mapping**

```js
turns = 8 + Math.round(24*p1)
D     = (14 + 2.0*turns) ms ; DR = 1.07*D        // L/R springs slightly different
M     = 24 + 2*turns  first-order allpass stages, stretched: A(z) = (a + z^-K)/(1 + a z^-K), a=0.62, K=2..3
                                                      // low-frequency "boing" chirps; more turns → denser/longer chirps
g     = 0.88 - 0.38*p2                               // damping → loop gain (cap decay ≈ 2–3 s)
lpDamp= expMap(1-p2, 1500, 9000)                     // in-loop one-pole LP
```

**Signal flow**

```js
loop: v = send*x + g * LP(lpDamp, AP_chain(delay(v, D)))
tone = p0: post tilt/LP  expMap(p0, 1800, 12000) + small spread (L/R decorrelation ↑ with tone)
send = 1.6*p3 ; out = x + tanh(wet*send)               // dry stays at unity → louder; tanh = the "distorts at high mix"
```

**Native fallback:** ConvolverNode with a synthetic spring IR (a chirped noise burst with exponential decay, rebuilt when turns or damping change). Mix is a send GainNode summed with dry.

**Telemetry for the UI:** {wetL, wetR} downsampled to about 64 points per frame, for the coil wave.

---

## 5. TERMINAL: a bit and sample-rate crusher with an anti-aliasing filter (new in 1.5.0)

### 5.1 Identity and the four parameters

**TE's description**

- Release 1.5.0 (2023-12-15) added "new effect: terminal". TE describes a bit crusher with an anti-aliasing filter.
- The launch video says it lets you **"travel seamlessly through the bit and sample rate ages"** ([video](https://www.youtube.com/watch?v=UbSAUYS8nIY); [Elektronauts](https://www.elektronauts.com/t/op-1-field/172653/5872)).
- Release 1.7.0 includes "fix terminal fx chirp on startup". That implies a resonant, stateful filter, so initialise its state and parameters at their targets.

| Encoder | Name  | Range and readout                                                                                                      | Evidence                                                                                                                                                                                                        |
| ------- | ----- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blue    | rate  | **100 Hz – 20 kHz**, shown as "KHZ" with one decimal (seen: 2.6, 4.0, 6.5, 7.2, 8.1, 12.4, 14.3)                       | [op-forums 25202](https://op-forums.com/t/op1-field-os-update-1-50/25202); launch-video overlays                                                                                                                |
| Ochre   | bits  | **2–16**, fractional, shown as "BITS" with one decimal (seen: 3.5, 11.4, "12")                                         | same                                                                                                                                                                                                            |
| Gray    | model | Filter "model", a decimal index (seen: 1.4, 3.0, 5.0). By ear it sounds like resonance plus a band-pass.               | [op-forums 25202](https://op-forums.com/t/op1-field-os-update-1-50/25202), [synthanatomy](https://synthanatomy.com/2023/12/teenage-engineering-op-1-field-1-5-new-firmwarwe-adds-terminal-fx-and-bouncing.html) |
| Orange  | mix   | 0 → 100% wet by about halfway. **Above 50% it adds stereo width or a chorus-like doubling** that interacts with model. | [op-forums 25202](https://op-forums.com/t/op1-field-os-update-1-50/25202) (posts by Gambler and midnightoperator94)                                                                                             |

**What are the "models"?**

- TE has published nothing. The evidence is:
  - continuous decimal readouts;
  - the "anti-aliasing filter" description;
  - resonance and band-pass colour heard by ear;
  - the startup chirp.
- Together these suggest a continuous index that morphs between anti-alias/reconstruction filter archetypes. The cutoff tracks the chosen rate, as real AA filters do.
- The range (1.0–5.0?) is **[unverified]**.

### 5.2 Screen (field p.28 and launch-video overlays)

**Centre: an all-in-one 1977-style microcomputer** (x about 33–70%), as light-gray line art. Users and MusicRadar read it as Commodore-PET-like.

- A trapezoid CRT hood.
- A rounded screen that shows **blue horizontal text lines** of varying length, left-aligned like a code listing.
- A tiny **red power-LED dot** at the CRT's top-right.
- Two small gray rectangles under the screen. In the launch overlay, the badge reads "PTE".
- A built-in keyboard grid at the right.
- A **cassette-drive box** at the left of the keyboard.

**Readouts**

| Position    | Content                                                                |
| ----------- | ---------------------------------------------------------------------- |
| Top-left    | **KHZ** (blue) "12.4"                                                  |
| Bottom-left | **"4.2"** — see the note below                                         |
| Top-right   | **MODEL** (gray) "5.0"                                                 |
| Right       | **MIX** (red) over an 11-bar ladder lit from the bottom in red (3 lit) |

**Note on the bottom-left label.** The manual's art labels it "KHZ" in blue. The launch-video overlays read **BITS**, the 2023 thumbnail shows the label in ochre, and the four-corner layout puts ochre there. The manual label is therefore almost certainly an error. Use **BITS (ochre)**.

**Audio-reactive behaviour, as reported:**

- Incoming audio shows as a "data stream" on the CRT. Synthanatomy calls it green; the manual art shows blue.
- Notes you play light up on the drawn keyboard ([synthanatomy](https://synthanatomy.com/2023/12/teenage-engineering-op-1-field-1-5-new-firmwarwe-adds-terminal-fx-and-bouncing.html)).

**[ours] Animation mapping**

- CRT lines show the crushed waveform. Each line's length is |held sample|, new lines appear at the reduced rate, and the number of distinct line lengths is 2^bits.
- Keys light from MIDI or keyboard notes.
- The power LED blinks when the filter rings.

### 5.3 DSP design

**Parameter mapping**

```js
fsR  = expMap(p0, 100, 20000); bits = 2 + 14*p1; model = 1 + 4*p2 (display x.x); mix = p3
```

**Model archetypes [ours].** Interpolate the coefficients linearly between adjacent integer models. All cutoffs are relative to fsR/2.

| Model | Pre-filter                                                                |
| ----- | ------------------------------------------------------------------------- |
| 1     | Raw: no pre-filter, zero-order hold aliasing                              |
| 2     | 1-pole RC at 0.6·fsR/2 (soft)                                             |
| 3     | 2-pole Butterworth LP at 0.9·fsR/2 (clean AA)                             |
| 4     | Resonant 2-pole LP, Q = 4, at fsR/2 (chirpy)                              |
| 5     | Resonant band-pass, Q = 6, at fsR/4, plus post-reconstruction LP at fsR/2 |

**Per channel:**

```js
xf = preFilter(model, fsR)(x)
phase += fsR / sr
if (phase >= 1) {
  phase -= 1
  L = 2 ** (bits - 1)
  held = Math.round(xf * L) / L
} // fractional L → seamless
y = postFilter(model, fsR)(held)
```

**Mix and stereo behaviour**

```js
wetAmt = Math.min(1, 2*mix)
w = Math.max(0, 2*mix - 1)               // >50%: width
R channel: S&H phase offset +0.5*w period, fsR_R = fsR*(1 + 0.004*w)   // beating/chorus that interacts with model's resonance
out = (1 - wetAmt)*x + wetAmt*y
```

**Init:** set the smoothed parameters to their targets and zero the filter state, to avoid the startup chirp that 1.7.0 fixed.

**Telemetry for the UI:** {held samples ring, bitsEffective}.

---

## 6. Mixer master section (sound path: Σ → eq-bus → fx-bus → master → amp/headphones)

**Signal order and recording**

- The sound-path screen (shift + mixer, p.46) orders the stages MIXER → EQ → FX → MASTER (with L/R level faders) → DRIVE → speaker.
- It shows ⚠ warnings whenever a critical level is at zero.
- The master FX is not recorded to tape, but it is included in the output mixdown (p.23).

### 6.1 T2 equalizer (p.44)

**Controls**

| Encoder | Turn      | Tap                  |
| ------- | --------- | -------------------- |
| Blue    | low       | low toggle           |
| Ochre   | mid       | mid toggle           |
| Gray    | high      | high toggle          |
| Orange  | eq amount | eq toggle (whole EQ) |

- Turning the amount counter-clockwise gives a clean signal; the original manual calls it the CLEAN position.
- One user calls the amount a morph from clean to EQ'd ([op-forums 25202](https://op-forums.com/t/op1-field-os-update-1-50/25202)).
- The band frequencies are fixed, and shift is unused on this page; users have asked for adjustable bands (same thread).
- One review mentions a spectrum analyser on this page **[unverified]** ([Mehatronika](https://magazinmehatronika.com/en/op-1-field-review/)).

**Screen**

- Four equal columns separated by thin dark-navy dividers (at about 27%, 50% and 73%).
- Columns 1–3 have dim gray frequency labels at the top: **100 HZ / 1 KHZ / 10 KHZ**.
- Each band column has a vertical fader track of 18 short gray ticks (#404848), with a **longer centre tick** marking 0 dB.
- The handles are rectangles with a pale centre line (#D0D0C0):
  - **blue** LOW (raised about +6 ticks in the art);
  - **ochre** MID (about −5 ticks);
  - **gray** HIGH (about +6 ticks).
- Big light band labels at the bottom: LOW, MID, HIGH.
- A thin **plum response curve** (#583848) starts flat at the far left at the LOW handle's height, passes through all three handles, and runs flat to the right edge of the HIGH column.
- Column 4 has:
  - a filled **red "MAX EQ" badge** at the top (#B83830, dark text);
  - a filled pale **"CLEAN" pill** at the bottom;
  - a **red/orange handle** between them on the same tick track (the amount).
- The original screen used 3D primitives (cylinder, prism, pyramid) whose height showed gain, and a red arrow pointing between MAX EQ and CLEAN.

**Measured response** ([op-forums spectrum](https://op-forums.com/t/21539)). The test used pink noise over USB; it is likely an OG OP–1, so treat it as **[unverified for field]**.

- Pulling a band fully down **kills** it, by more than 20–30 dB. The EQ behaves like a 3-band DJ isolator.
- Crossovers are steep, at about **400 Hz** and about **3 kHz**. The field labels (100 Hz, 1 kHz, 10 kHz) sit at about the geometric centres of those bands.

**DSP [ours]**

**Bands.** Linkwitz-Riley LR4 crossovers at 400 Hz and 3 kHz (two cascaded 2nd-order Butterworths per split). These sum flat.

**Band gain** (p = encoder value 0–1):

- p ≥ 0.5: gain = +24·(p − 0.5) dB, up to +12 dB.
- p < 0.5: gain = (p/0.5)² in linear amplitude, which reaches a full kill at 0.

**Tap toggles:** a band toggle forces that band to 0 dB; the EQ toggle bypasses the whole stage.

**Amount** (phase-matched crossfade):

```
out = a·eq + (1−a)·AP(dry)
```

- AP(dry) is the same LR4 network with all gains at 1, i.e. an allpass. This avoids comb filtering at the crossovers while crossfading.

**Optional native alternative:** lowshelf at 100 Hz, peaking at 1 kHz (Q 0.7), highshelf at 10 kHz, ±12 dB. It is less faithful to the isolator measurement.

**UI.** The curve is the true |H(f)|, computed from the band gains and amount at 64 log-spaced points from 20 Hz to 20 kHz. Draw it from the left edge to the end of the HIGH column, centred on the 0 dB tick, so it flattens as amount → CLEAN. Optionally draw a dim AnalyserNode spectrum behind it.

### 6.2 T3 master FX (p.23 and p.44)

- Same effects and screens as the synth/drum T3 slot, applied to the main mix and processed in stereo.
- The manual's example shows **punch** with the mixer key and the T3 tab lit.
- T3 toggles it; shift + T3 opens the browser (blue scrolls).
- **Available:** cwo, delay, fazer, grid, mother, nitro, phone, punch, spring, terminal.
  - Fazer was a hidden unlock in 1.6 ([Shimmery.mp3 video](https://www.youtube.com/watch?v=T4ZhmZ2mKz4)) and is listed in the 1.7 manual. Whether it appears in the master browser is **[unverified]**.
- On the original OP–1, the M1/M2 tape keys could memorise master mixer and FX values (op1tips).
- Common uses: subtle spring or grid for space; phone for stereo glitch and octave layers; punch with high drive as a "vinyl sim"; nitro as a master band filter ([op1tips](https://github.com/ratbag98/op1tips)).

### 6.3 T4 master out (p.45)

**Controls**

| Encoder | Turn         | Shift + turn                         |
| ------- | ------------ | ------------------------------------ |
| Blue    | master left  | stereo link (moves L and R together) |
| Ochre   | master right | stereo link                          |
| Gray    | drive        | —                                    |
| Orange  | release      | —                                    |

**Manual's description of drive and release**

- Drive narrows the difference between high and low levels, making the output louder and more compact, and distorts at high levels.
- Release sets how fast that happens; mid-to-long release times give pumping.

**Community observations**

- It is a compressor/limiter; higher drive with lower release is more aggressive ([op-forums 23900](https://op-forums.com/t/23900)).
- The L/R master levels also act like a threshold for it ([op-forums 3446](https://op-forums.com/t/3446)).
- The original screen had LG/RG gain-reduction meters ([op-forums 1170](https://op-forums.com/t/1170)).
- On the field, one user saw a small black meter indicator appear only at high drive ([op-forums 22941](https://op-forums.com/t/22941)).
- The original showed release as "1300" in one illustration and "30" in another; the field shows "23". Units are **[unverified]**.

**Screen**

_Left column_

- A gray **MASTER** label.
- Two vertical tick tracks with a **blue (L)** and an **ochre (R)** handle.
- Boxed **L** and **R** glyphs below.

_Centre_

- Above the meters, a gray **"SHIFT LOCK"** caption sits in a plum bracket spanning both meters. It indicates the shift-linked pair.
- Two **cream analogue VU meters** (#D0D0C0 face):
  - scale marks 20, −10, −5, 0 and a red "+3";
  - a thick **red arc from 0 to +3**;
  - large "L" and "R" letters on the faces;
  - a dark semicircular hub cut-out at the bottom centre;
  - **two needles each, one black and one red**.
- Below each meter: a dim "PEAK" label and a round LED. In the art, L's LED is lit red and R's is dark.
- Small coloured captions **LEFT** (blue) and **RIGHT** (ochre) over big numerals "45" and "45".

_Right column_

- **DRIVE** (gray) "23".
- **RELEASE** (gray label) "23" in **red numerals**.

**[ours] Meter semantics**

- Red needle = output VU. Black needle = level after gain reduction, or the GR indicator.
- PEAK LED: lights when the sample peak exceeds −0.3 dBFS, with a 1.5 s hold.
- Stereo link: shift + blue/ochre applies the same delta to both levels.

**DSP [ours]**

**Levels.** The L/R gains (lvl 0–99) are applied before the drive, so they behave like a threshold:

```js
;((gL = lvlCurve(pL)), (gR = lvlCurve(pR))) // 0..99 → −∞..+6 dB, ~0 dB at 80
x = [L * gL, R * gR] * dB(30 * p_drive) // drive = input gain into the limiter
```

**Detector:** stereo-linked peak, attack 0.5 ms, release = expMap(p_rel, 20 ms, 1500 ms).

**Gain stage:** threshold −1 dBFS, soft knee 3 dB, ratio from 2:1 at drive 0 to ∞ at drive 99. Then `y = tanh(1.1·x·gr)/1.1`, which gives the "distorts at high drive" behaviour.

**Smoothing:** smooth all parameters, as in release 1.1.2.

**Native fallback:**

- GainNode L/R → GainNode(drive) → DynamicsCompressorNode with:
  - threshold −10;
  - knee 6;
  - ratio 2–20;
  - attack 0.001;
  - release = map(p_rel, 0.02, 1.0).
- Then WaveShaper(tanh, oversample "4x") → output.
- Read `compressor.reduction` for the gain-reduction needle.
- VU ballistics: 300 ms RMS-ish integration on an AnalyserNode or worklet.

---

## 7. Open questions [unverified]

**Nitro**

- What the blue marker and red needle on the LOWS/HIGHS gauges represent.
- Whether follow is unipolar.
- The exact slopes.
- The meaning of the mirror car and the 2×4 lamp grid.

**Phone**

- The exact tone range (mine is derived as −12 to +24 semitones).
- What the "031" handset LCD shows.
- The baud algorithm, beyond "signal-derived glitch".

**Punch**

- Rounds = pole count is inferred from the spectra.
- What the ladder meters exactly.

**Spring**

- The internal structure. The two-spring screen is confirmed; the turns-to-delay mapping is mine.

**Terminal**

- The model range and exact filter archetypes.
- Whether the bits display drops the decimal at 12 and above.
- CRT colour: the manual art is blue, the review says green.

**Master section**

- The field EQ crossovers and kill depth (the measurement was probably on an OG OP–1).
- Drive/release units, and the meaning of the black vs red VU needles.
- Whether fazer is available as a master FX.

**Tutorial videos.** The Son Wu tutorials for nitro, phone, punch and spring ([nitro](https://www.youtube.com/watch?v=i_31124qheE), [phone](https://www.youtube.com/watch?v=-zk_C5LRs7k), [punch](https://www.youtube.com/watch?v=-UKqo4FQCBQ), [spring](https://www.youtube.com/watch?v=AuUzrugGXwY)) were not watched. Their captions could not be fetched, so only their chapter titles were used. Watching them is the best next step to confirm the animation and parameter behaviour.
