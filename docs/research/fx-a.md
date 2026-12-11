# OP–1 field effects, part A: cwo, delay, fazer, grid and mother

The firmware is closed and I used none of it. Every behaviour below comes from four sources:

- the official 1.7.0 guide PDF (rendered pages 23, 24, 25 and 44);
- the original OP–1 guide and product pages;
- auto-captions of YouTube tutorials (pulled through the browser);
- my own colour sampling of the rendered manual and of video frames.

Anything I worked out myself is marked **[inferred]**. Claims I could not check are marked **[unverified]**.

All drawings must be our own reinterpretation. The layout numbers below describe proportions only.

Files I produced, all in (a local scratch folder, not in the repo):

- `png/cwo_screen.png`, `png/delay_screen.png`, `png/fazer_screen.png`, `png/grid_screen.png`, `png/mother_screen.png`: 10× crops of the manual screens.
- `png/p22.png` to `png/p26.png`, `png/p43.png`, `png/p44.png`: full manual pages.
- `png/orig_*.png`: the original OP–1 effect illustrations from TE's modules page.
- `png/fazer_shot_crop.png`: the fazer screen, cropped from a Synth Anatomy photo.

---

## 0. Things common to all effect screens

**How effects are used** ([manual p.23](https://assets.teenage.engineering/_img/69f248938d433104c4dd1846_original.pdf))

- T3 adds an effect to a sound. Only one effect can be active at a time.
- **shift+T3** opens the effect browser. Blue scrolls the list and T3 confirms.
- Pressing **T3 again** turns the effect on or off.
- Effects behave the same in synth mode and drum mode.

**Master effect** ([manual p.23 and p.44](https://assets.teenage.engineering/_img/69f248938d433104c4dd1846_original.pdf))

- Press mixer, then T3.
- It uses the same set of effects, applied to the main mix.
- It is **not recorded to tape**, but it **is** included in the output mixdown.
- Signal path: … Σ → eq-bus → **fx-bus** → master.
- On p.44 the master screen is pixel-identical to the track version of the same effect (punch is the example). No extra on-screen chrome is visible.
- In the guide's page header, T3 is drawn highlighted (white) and T1, T2 and T4 are gray.
- So a web version can reuse the same effect component and only change the context header.

**Stereo**

- On the **original** OP–1, cwo and spring were stereo only as master effects.
- On the **field**, cwo, grid and spring are stereo on tracks too, **"not the delay oddly"** ([loopop review, 2022, ≈8:40 and 19:44](https://www.youtube.com/watch?v=eR9dbJ5DreM)).
- The 1.7 manual says "10 stereo effects", so the delay may since have become stereo **[unverified]**.

**Fine tuning:** the original guide says "press and hold shift while turning encoders for fine tuning of effects parameters" ([original reference §18.2](https://teenage.engineering/guides/op-1/original/reference)). I could not confirm this for the field **[unverified]**.

**Values:** the readouts are two-digit 00–99. Exceptions:

- delay **range**, shown in ms (250 / 500 / 1000 MS);
- cwo **freq**, shown only as a gauge;
- the orange-encoder ladders, shown only as bars.

**Screen palette (sampled from the rendered manual vectors; sRGB)**

| Token       | Hex                              | Used for                                                            |
| ----------- | -------------------------------- | ------------------------------------------------------------------- |
| bg          | `#0A0B08`                        | all screens                                                         |
| blue        | `#4D6D8B`                        | blue-encoder labels, needle, highlighted delay ring, mother figures |
| blue-dark   | `#344C64`                        | delay "RANGE" label, grid X box, cwo blue circle                    |
| ochre       | `#91724D`                        | ochre-encoder labels, boxes, door frame                             |
| gray-label  | `#697377`                        | FEEDBACK labels, cow outline, Z bar                                 |
| value       | `#A9ACAA`                        | big numerals, ladder "off" bars, small cube, COLOR label            |
| orange      | `#E55337`                        | orange-encoder labels, ladder "on" bars, red dots and arrows        |
| deep-red    | `#BC3837` / `#C83D38`            | mother's ear dots and rays                                          |
| cream       | `#D3D4C6`                        | cwo eye, pills, dots                                                |
| maroon      | `#342429`                        | cwo dim particles, grid back wall                                   |
| slate       | `#152024`                        | delay panel, grid floor                                             |
| tunnel      | `#242B2D` (wall panel `#434849`) | mother's room lines                                                 |
| violet-gray | `#74737F`                        | cwo rumen circle and neck tubes                                     |
| brown-gray  | `#686055`                        | cwo striped circle                                                  |
| teal        | `#205153`                        | cwo ground ticks                                                    |
| salmon      | `#EC908B`                        | fazer text                                                          |

On the real device (video frames) the same scheme looks much more saturated: blue becomes cyan, ochre becomes yellow, orange stays orange-red, and gray becomes near-white. Keep these as tokens and add a "device" boost variant.

**Layout convention**

- **Top-left:** blue parameter (label in its colour, value below).
- **Bottom-left:** ochre parameter.
- **Top-right:** gray parameter, with an uppercase label and a large thin numeral.
- **Bottom-right:** orange parameter, drawn as a ladder of horizontal bars that fill red from the bottom: 10 bars (cwo, delay) or 12 bars (grid, mother).
- **Grid swaps the left side:** Y (ochre) is top-left and X (blue) is bottom-left.
- **Mother** puts GATE and COLOR inside the scene.
- **Type:** labels are thin geometric uppercase. Numerals are very light weight, built from squarish rounded strokes (a "4" with an open top, an "8" made of two stacked rounded rectangles).

All coordinates below are for a **320×160** screen frame.

---

## 1. cwo ("the cow")

### 1.1 Sound

**What it is**

- A frequency-shifting delay designed by **Magnus Lidström (Sonic Charge)**. It shipped on the original OP–1 in 2013 and was "inspired by Magnus' own Echobode… a frequency shifting delay with a twist" ([TE news](https://now.teenageengineering.com/post/51638816069/op-1-os-update-13585); [CDM](https://cdm.link/2023/04/a-free-frequency-shifter-delay-with-a-cow-for-max-for-live-and-other-shifter-delays/)).
- Echobode is a delay with a Bode-style frequency shifter **inside the feedback loop** ([soniccharge.com/echobode](https://soniccharge.com/echobode)), so every repeat is shifted again.
- The original guide calls it a "pitch shifting delay"; the product page calls it a "rhythmic delay" ([modules page](https://teenage.engineering/products/op-1/original/modules)).
- Lidström: the four knobs were optimised so "each one produces a drastic change in sound on its own". It covers phaser, flanger, tremolo and dub echo, and is good on drums.
- One forum user hears an "underlying pumping compression" ([op-forums](https://op-forums.com/t/op-1-cwo-valhalla-freq-echo-plugin/19573)) **[unverified]**.

**Per encoder.** The behaviours come from [Son Wu, "What is the CWO effect?" (field)](https://www.youtube.com/watch?v=INzzjy-GiMY), transcript at the times shown.

- **blue = frequency**
  - Sets how far the sidebands are shifted, in Hz. It is unipolar; **sideband** picks the direction.
  - There is **no anti-reflection filter**. As the down-shift grows, content crosses 0 Hz and folds back, so the pitch _rises_ again at the extreme (2:47–4:30).
  - Shown only as a gauge (11 ticks over about 140° and a needle). There is no number.
- **ochre = delay**
  - The delay time, shown as 00–99.
  - **0 is not zero**: about 0.02 ms remains (Echobode's minimum), which is audible once feedback is up (7:15).
  - Low delay plus low frequency gives phaser and flanger sounds.
- **gray = feedback** (shown 00–99)
  - **Doubles as wet/dry.** At 0 you hear **only the processed signal**. Raising it brings in the original and lengthens the repeats, but the dry only rises "to a certain point" (4:30–6:00).
- **orange = sideband** (10-bar ladder)
  - Crossfades **sideband A** (down-shifted) to **sideband B** (up-shifted).
  - The middle mixes both, which gives ring-mod or bit-crusher sounds (8:20–8:50).
  - Echobode's "sideband mix" works the same way: less suppression moves it towards AM or ring modulation ([Echobode docs via search](https://www.reasonstudios.com/shop/rack-extension/echobode-frequency-shifter/)).
  - Video frames show the ladder empty at A and fully lit at B.

**Other notes**

- There is no LFO, sync or mix control inside cwo. Users drive it with the T4 LFO.
- I found no evidence of tempo sync.

### 1.2 Screen

From [manual p.23](https://assets.teenage.engineering/_img/69f248938d433104c4dd1846_original.pdf) and video frames of the real field.

**Parameter readouts**

- **FREQ label** (blue) at x22–49, y15–23.
- **Gauge**: pivot dot (blue, r≈2) at (37, 50). Eleven short radial ticks on an arc of r≈19, running from about 200° to 340° (left to right over the top), in the value colour. The needle is a 1.5 px blue line from the pivot.
- **DELAY label** (ochre) at x22–53, y87–95. Value "12" at x24–50, y101–126, light gray.
- **FEEDBACK label** (gray-label) at x251–303, y15–23. Value "48" at x261–303, y29–53.
- **SIDEBAND label** (orange) at x253–303, y87–95. Ladder of 10 bars, about 9 px wide, at x273–282, y102–141 (pitch about 4.2 px). The fill is red from the bottom (3 of 10 in the manual).

**The cow**

- **Outline:** a single-weight line (gray-label in the manual; near-white on the device), standing in profile facing left. It occupies x68–237, y25–149.
  - The head is at upper left, with an ear and horn stubs.
  - A cream **eye** (a small almond with a dark pupil) sits at about (100, 38).
  - Four legs; the hind legs are at the right.
  - The tail hangs down the rear right edge to about y108.
  - A small **udder** with 2–3 teats sits under the belly at about x195–205, y115.
- **Throat:** two parallel violet-gray tubes curve from the throat down and right into the belly. Between them a **blue dashed arrow** points into the stomach. On the device this dashed arrow **animates**, flowing inward: it is visible in one frame and gone a second later.
- **The "four stomach compartments"** (TE's own metaphor, [TE news](https://now.teenageengineering.com/post/51638816069/op-1-os-update-13585)):
  1. **Ochre ring** (r≈9) at (143, 63). It holds a cream horizontal pill, like a minus sign, and connects downward by a short double stem.
  2. **Blue ring** (r≈9) at (143, 85). It holds four dots (blue, ochre, cream, red) arranged like a little rotor. On the device this disc **rotates**.
  3. **Large violet-gray ring** (r≈24) at (169, 74), the rumen. It is full of short rounded dashes in cream, ochre, red and dim maroon. On the device they **tumble**, changing angle and position from frame to frame, like churning.
  4. **Striped disc** (r≈9) at (205, 82): about 7 horizontal brown-gray stripes on a maroon ring, like the omasum's "book" leaves. It attaches to the big ring by a short double stem. It shows orange stripes on the device.
- **Red square-wave squiggle** (orange) leaves the top-right of the big ring, from (190, 66) to (227, 53). It is three humps, like an intestine.
- **Ground:** a row of short teal vertical ticks of varied heights along y≈142–148 across the full width. They look like grass and are probably an **audio level or spectrum strip [inferred]**.

**What moves with each encoder (frames)**

- Blue rotates the needle.
- Ochre and gray change the numbers.
- Orange fills the ladder.
- The rumen particles, the dashed throat arrow and the blue rotor animate continuously. Their speed or density likely follows the signal **[inferred]**.

**Original OP–1 version, for reference.** The cow is the same, plus a hay sheaf near the head, a FREQ needle, DELAY and FDBACK numbers, a boxed **SIDEBAND** label, and a violet-and-red ladder (`orig_54aea241…a4.png`).

### 1.3 Web Audio design: AudioWorklet `cwo`

**Signal flow, per channel**

```
x ──┬─────────────────────────────── dry(fb) ───────────┐
    └─(+)──► DelayLine(D, allpass/cubic interp) ──► FS(f, s) ──► softclip ──► y ─┴─► out = y + dry(fb)·x
      ▲                                                    │
      └───────────────────── g(fb) ◄───────────────────────┘
```

**Frequency shifter FS**

- An IIR Hilbert pair of allpass chains, using Niemitalo's coefficients. Each stage is `y = a²(x + y[n-2]) − x[n-2]`:
  - Path I: a² = 0.6923878, 0.9360654323, 0.9882295227, 0.9987488453.
  - Path Q: a² = 0.4021921162, 0.8561710882, 0.9722909546, 0.9952884791, with one extra sample of delay.
- Then:
  - `up = I·cosφ − Q·sinφ`
  - `dn = I·cosφ + Q·sinφ`
  - `y = (1−s)·dn + s·up`. At s=0.5 this equals `I·cosφ`, which is ring modulation, as observed.
- **Do not** add an anti-reflection high-pass. The fold-back is part of the character.

**Mappings [inferred; tune by ear]** (p ∈ 0..1, i.e. the readout/99)

- **f** = (5001^p − 1) Hz → 0 / 7 / 70 / 595 / 5000 Hz at p = 0 / .25 / .5 / .75 / 1.
- **D** = 0.02 ms × 50000^p → 0.02 ms … 1 s (about 4.5 ms at p=.5). Smooth with a 50 ms one-pole so changes give tape-like glides.
- **g(fb)** = 0.97·fb^0.8. **dry(fb)** = 0.75·min(1, 2·fb), which reproduces "dry comes in with feedback and then plateaus".
- **softclip** = tanh, plus a slow RMS-driven gain reduction of about 2:1 at the output for the reported "pumping" **[unverified]**.

**Stereo:** process L and R independently with the R oscillator at φ+π/2. Optionally add Echobode's "cross" (swap L/R in the feedback) **[inferred]**.

**CPU:** about 8 allpass stages, one sin/cos (or a recursive oscillator) and one fractional read per sample per channel. That is very light.

```js
// per sample, ch loop
const d = readFrac(buf[ch], w - Dsm)
const [I, Q] = hil[ch].process(d)
const c = Math.cos(ph + ch * HALF_PI),
  sn = Math.sin(ph + ch * HALF_PI)
let y = (1 - s) * (I * c + Q * sn) + s * (I * c - Q * sn)
y = Math.tanh(y)
buf[ch][w] = x[ch] + g * y
out[ch] = y + dry * x[ch]
```

---

## 2. delay

### 2.1 Sound

**What it is**

- The original guide calls it a "solid state delay" with size, speed, feedback and mix ([reference](https://teenage.engineering/guides/op-1/original/reference)).
- The 1.7 field manual names the encoders **range, speed, feedback, level** (p.24). A 2022 field firmware labelled orange **INPUT** on screen.

**Per encoder.** From [Son Wu, "How the DELAY works!"](https://www.youtube.com/watch?v=jU0upSQLuuY):

- **orange = level / input**
  - Sets how much of the input is **sent into** the delay loop. The dry signal is always passed through, so at 0 you hear dry only (0:40–1:10).
  - Shown as a 10-bar ladder.
- **gray = feedback** (00–99)
  - Controls the number of repeats. At maximum it gives a very long chain.
  - Grid is said to be the only OP–1 delay that self-oscillates, so this one presumably does not (grid video, 1:39).
- **ochre = speed** (00–99)
  - Sets the delay time **as a percentage of range**. Speed at maximum gives the shortest delay; speed at minimum gives the full range (2:16).
- **blue = range** (shown in ms)
  - Sets the buffer length in doubling steps. **250 → 500 → 1000 ms** were observed (3:19–3:36); changing range doubles the delay time.
  - **Key sonic trait:** a short range with low speed is lo-fi, "bit crushed / sample rate reduced", with the highs cut. A long range with high speed at the same time is clean (4:13–6:10). That is a **variable-clock, fixed-size buffer**, the way a BBD works.
  - Changing speed while it runs pitch-bends the buffer like tape. A large range works as a rudimentary tape loop (6:22–7:30).

**Other notes**

- An old tip, "switch delay blue parameter from inner to outer circles" ([esem.name tips](https://esem.name/?p=292)), confirms that blue moves the circle highlight.
- **No tempo sync:** users could not find a way to set dotted or synced times ([Elektronauts](https://www.elektronauts.com/t/teenage-engineering-op-1/30505?page=41)).
- **Mono wet** in 2022 per loopop **[unverified for 1.7]**.

### 2.2 Screen

From manual p.24 and frames from the same video.

**Parameter readouts**

- **RANGE label** (blue-dark) at x21–54, y15–23. Directly under it, "250 MS" in the same small size in blue, at y25–33. The range is shown as small text, not a big numeral.
- **SPEED label** (ochre) at y87–95. Big value "48" at x16–58, y101–126.
- **FEEDBACK** at top right, as in cwo.
- **LEVEL** (orange) with a 10-bar ladder at x285–295, y102–141.

**Centre panel and rings**

- **Panel:** a rounded square in slate `#152024`, x98–230, y12–148, corner radius about 4 px.
- **Rings:** about five circle outlines drawn in the background black (`#0A0B08`, about 1.5 px) on the slate panel. In the manual they are **nested and eccentric**, all tangent near the lower right:
  - r≈64 at (164, 79)
  - r≈52 at (173, 86): this one is **highlighted blue**
  - r≈41 at (182, 94)
  - r≈22 at (184, 96)
  - r≈9 at (184, 96)
- **Orange dot** (r≈3.3) at (184, 96).

**What moves with each encoder (frames)**

- **Range moves the blue highlight to a different ring.** In the video, 250 ms is the 3rd-largest ring, 500 ms the 2nd and 1000 ms the outermost. That suggests 5 ranges, perhaps 62.5 / 125 / 250 / 500 / 1000 ms **[inferred]**.
- The **number of rings follows feedback**: about 5 rings at feedback 40, about 8 at feedback 80 **[inferred from frames]**.
- The rings were **concentric** at 500 and 1000 ms but **eccentric** at 250 ms.
- **Suggested animation [inferred]:** emit a ring from the dot on each input transient. Space the rings by delay time. Let older rings fade with the feedback decay, and let the dot drift for the "Doppler" offset.

**Original OP–1 version:** the same nested tangent circles inside a square with crosshair lines, an "R" in the corner, a red INPUT line running from the left to the centre dot, and FDB and SPEED numbers (`orig_54aea242…cd.png`).

### 2.3 Web Audio design: AudioWorklet `bbdDelay`

**Structure:** a fixed-size "bucket" buffer of N cells, clocked at a rate `r·fs`.

- **Sizing:**
  - `N = round(range_s · fs / 8)`
  - `r = 2^(3·speed) / 8`, which runs from 1/8 to 1.
  - Delay = N/(r·fs). That gives `range` at speed 0 and `range/8` at speed 99 **[inferred ratio]**.
  - Effective sample rate is `r·fs`, so a low speed means a narrower bandwidth, matching the observed lo-fi behaviour.
- **Per sample:**
  - `pre = LP2(x_mono, 0.45·r·fs/2)`, the anti-alias filter.
  - `phase += r`
  - On each clock tick: `v = tanh(level·pre + fb·post)`, then `out = bucket[i]`, `bucket[i] = v`, `i = (i+1) % N`.
  - `post = LP2(hold(out))`, the reconstruction filter. Darker repeats are natural here.
- **Mappings:**
  - `fb = 0.93·p^0.9`. Cap it below 1 so it never self-oscillates.
  - `level = p²` (send).
  - Output = `dry + post`, with the dry signal untouched.
- **Range change:** reallocate N. Briefly crossfade the old and new reads (30 ms), or allow the glitch the device appears to have **[unverified]**.
- **Speed change:** it needs no smoothing. The clock change bends pitch, like tape, by itself.
- **Stereo:** sum to mono into the buckets and send the wet to both outputs, to match the device. Optionally offer true stereo with two bucket chains, R at 1.07×.
- **CPU:** trivial. The buffer is at most fs × 1 s / 8 = 6000 samples (48k).

---

## 3. fazer (hidden phaser, 1.6+)

### 3.1 Sound

**How it appears**

- Added in 1.6 (Dec 2025) as a "Christmas egg". It appears in the manual (p.24) but in **no menu** until it is unlocked by playing the five-note _Close Encounters_ motif.
- Reported note orders conflict:
  - "G, A, next G, next A, D" ([Synth Anatomy](https://synthanatomy.com/2025/12/teenage-engineering-op-1-field-1-6-amp-synth-engine-multi-channel-usb-audio-and-more.html); [Shimmery.mp3 9:44](https://www.youtube.com/watch?v=T4ZhmZ2mKz4));
  - "G, A, G (lower), G, E" ([wrdtunes](https://wrdtunes.com/blogs/news/teenage-engineering-drops-massive-free-update-for-op-1-field)).
  - Treat the sequence as **[unverified]**.
- After unlocking, a "lovely alien animation" plays.
- The teaser can only be replayed after a factory reset ([Elektronauts p.383](https://www.elektronauts.com/t/op-1-field/172653?page=383)).
- 1.7.3 fixed "fazer graphics drawing outside the screen" ([release notes](https://teenage.engineering/downloads/op-1/field)).

**Parameters:** **blue frequency, ochre feedback, gray speed, orange depth** (manual p.24). The manual gives no ranges.

**What users say**

- "rich, swirling phaser" ([Sean Kim](https://blog.imseankim.com/teenage-engineering-op-1-field-firmware-1-6-amp-synth-engine-update/)).
- It "really kicks in when you change the rate… can get pretty extreme" (Shimmery). His own encoder guesses were rate, wet/dry, intensity/feedback and frequency region, and he was unsure of them.
- "fazer can lock its frequency to incoming audio" (Johngone) **[unverified]**.
- It "seems to sum the source to mono, or at least reduce the stereo width" (Python) **[unverified]** (both on [Elektronauts p.383](https://www.elektronauts.com/t/op-1-field/172653?page=383)).

### 3.2 Screen

**Teaser text in the manual:** the page shows only glitch text, **"D?O?? U? ?BE?LI?VE"**, on two centred lines in salmon `#EC908B`, in the same thin uppercase face. Forum users call this the "Do U Believe" section.

**Live screen** (from the Synth Anatomy photo and Shimmery frames, low resolution; colours are cyan or teal, magenta, salmon, orange and dark navy on black). It is a three-zone line-drawing scene:

- **Top-left:** a salmon two-digit readout plus a short tag. The digits changed 38 → 35 → 50 while turning; I could not resolve the tag letters **[unverified]**.
- **Left zone:** a cyan seated figure on a chair or stool, with a round head and long nose, one arm raised holding a salmon-and-white toy plane or craft. A diagonal salmon stick sits by the chair, on a ground line.
- **Top-centre:** a horizontal ray-gun or "phaser" device: a dark navy body, cyan outline, white display blocks and an angled grip. It fires a magenta beam ending in a ring and then a **salmon sine squiggle**. The squiggle gets denser over time, so it probably shows the LFO rate or frequency **[inferred]**.
- **Below the gun:** an orange dot, then a vertical cyan line with dots dropping to a cyan **adult and child** pair, the _Close Encounters_ nod.
- **Right:** a thin gray box with three tiny readouts (green, magenta and cyan "???"-style glitch glyphs over small icons) and an orange glyph above. These are likely the parameter values in "alien" glyphs **[inferred]**.
- **Bottom right:** a cyan **flying saucer** with a salmon or orange dome. A salmon **tractor beam** appears and disappears. Users describe a UFO "landing" animation that follows the audio modulation.

### 3.3 Web Audio design: AudioWorklet `fazer`

A phaser needs per-sample feedback, so a node graph does not work (a feedback cycle needs at least 128 samples of DelayNode).

- **Allpass cascade:** 8 first-order stages, `a = (t−1)/(t+1)` with `t = tan(π·fc/fs)`, and `y = a·u + u1 − a·y1`.
- **Mappings [inferred]:**
  - **frequency** = 80·60^p Hz → 80 Hz … 4.8 kHz (centre).
  - **speed** = 0.02·500^p Hz → 0.02 … 10 Hz, sine LFO.
  - **depth** = sweep of ±(4·p) octaves around the centre.
  - **feedback** = 0.95·p, from the last stage back to the input with a tanh in the loop.
  - `fc(t) = fcentre·2^(depthOct·sin(2π·rate·t))`
  - Output = `0.5·(x + apOut)` for the classic notches.
- **Stereo:** offset the R LFO by +90°. Offer a "device" switch that sums the input to mono, per the forum report.
- **Optional "lock to audio":** follow the input's envelope or pitch (zero-crossing estimate) to bias `fcentre` **[unverified feature]**.
- **CPU:** 8 stages × 2 channels plus one tan per sample. Use a polynomial approximation or update the coefficients every 16 samples.

---

## 4. grid

### 4.1 Sound

**What it is**

- TE calls it a "three dimensional feedback plate" ([original reference](https://teenage.engineering/guides/op-1/original/reference)) and a "grid based echo" ([modules page](https://teenage.engineering/products/op-1/original/modules)).
- The evidence says it is a **delay or echo with a gritty modulator, not a lush reverb**.

**Per encoder.** From [Son Wu, "the GRID effect explained"](https://www.youtube.com/watch?v=pD4NNvIfLvE); he calls his analysis speculative.

- **orange = mix**
  - A dry/wet crossfade: 0 is dry only, maximum is wet only.
  - Users advise "mix the wet signal quietly" ([esem.name](https://esem.name/?p=292)).
- **gray = z feedback**
  - Sets the length of the repeat trail. **At maximum it self-oscillates**, which "none of the other delay effects in the OP–1 can do" (1:39).
- **ochre = y size**
  - Changes the delay length **without a pitch change**, by cutting or extending the end of the loop rather than stretching it.
  - Material cut off by shortening does not come back when you lengthen it again (2:50–4:30).
- **blue = x size**, which does two things:
  - It puts periodic **"indents" (amplitude dips)** in the waveform **before the delay**. They are ring-mod or sample-rate-reduction-like and apparently not in the feedback path. They get **fewer when x is turned up** and more when it is turned down.
  - It also changes the delay time **with a pitch change**, stretching or compressing the loop.
  - At x minimum there is almost no delay, just grit (4:37–8:30).
- Son Wu's review sums it up as "some kind of a bit crusher with a delay" ([review 14:12](https://www.youtube.com/watch?v=lF_oH4fB_3I)).
- **Stereo** on the field ([loopop](https://www.youtube.com/watch?v=eR9dbJ5DreM)).
- **No sync.**

### 4.2 Screen

From manual p.25 and video frames.

**Parameter readouts**

- **Y label** (ochre glyph) at x15–23, y15–26, with "48" below at x17–59, y29–53.
- **X label** (blue) at y100–111, with "48" at y118–141.
- On 2022 firmware, frames show only the X and Y glyphs, with the **number replacing the glyph while turning**. The 1.7 manual shows both.
- **FEEDBACK** at top right.
- **MIX** (orange) at x286–303, y75–82, with a 12-bar ladder at x290–299, y93–141.

**The isometric scene** (centre, about x95–230, y12–150)

- **Back wall:** a vertical grid of about 14×14 cells in maroon `#342429`, rising from the left.
- **Floor:** a grid of about 16×16 isometric cells in slate `#152024`.
- **Blue wireframe box** (`#344C64`, about 1.5 px): a long, low slab lying along the floor's depth axis. This is **X**.
- **Ochre wireframe box** (`#91724D`): taller, overlapping the front part of the blue slab. This is **Y**.
- **Small light-gray cube:** a little isometric cube at the front-left corner of the slab.
- **Ochre dot** on the top edge of the ochre box, with an **ochre arrow** shooting up and right.
- **Red dot** on the floor inside the boxes, with a **red arrow** pointing down and right.
- **Z bar:** a vertical gray line with round end-caps at x≈224, y≈75–104, and a "Z" glyph to its right, both in the value colour.

**What moves with each encoder (frames)**

- **X** grows the blue slab's footprint. At high X it covers most of the floor.
- **Y** grows or shrinks the ochre box. At minimum it is a tiny cube at the back-left corner.
- A small **dot travels along the slab**, probably the read head **[inferred]**.
- Feedback shows as the number. The Z bar is probably a feedback indicator **[inferred]**.

**Original OP–1 version:** a single floor grid with a blue X slab, a green Y box, a "Z FDB" box with a prism gauge, and a MIX ladder (`orig_54aea241…87.png`).

### 4.3 Web Audio design: AudioWorklet `grid` (raster delay)

The idea is that the delay memory is read as a raster of **rows × rowLen**.

- **Sizing [inferred]:**
  - `rowLen_target = 48·2^(7.5·x)` samples, about 1 ms to 180 ms at 48 kHz.
  - Smooth it with a 120 ms one-pole into `rowLen`. Changing it moves the read point smoothly, which bends pitch (observed).
  - `rows = 1 + round(15·y)` applies **instantly**, with no smoothing (or a 2 ms crossfade only), so content is cut off as observed.
  - `D = min(rows·rowLen, Dmax ≈ 2 s)`.
- **Seam dips** (input only, not in the feedback):
  - `segPh += 1/rowLen`; `u = frac(segPh)`
  - `amp = u < 0.15 ? 0.5 − 0.5·cos(2π·u/0.15) : 1`
  - `xin = x·amp`
  - With a small rowLen these become audio-rate AM sidebands, the "ring-mod or SRR" grit.
- **Loop:**
  - `wet = B[w − D]` (cubic interpolation)
  - `B[w] = xin + g·tanh(wet)`
  - `g = 1.08·z^0.7`, which goes above 1 near the top so it self-oscillates, bounded by the tanh.
- **Stereo, the "3-D" part [inferred]:** rotate the L/R feedback pair by θ = 0.2π·z before writing back, and give R `rowLen×1.06`.
- **Output:** equal-power mix, `cos(π·m/2)·x + sin(π·m/2)·wet`.
- **Optional plate mode:** if a more reverb-like "plate" is wanted, replace the single line with a 4-line FDN (Householder mixing) whose lengths come from the lattice, `L_ij = rowLen·(i + j·1.618)`. Keep it off by default, because the evidence points to an echo.

---

## 5. mother (reverb)

### 5.1 Sound

**What it is**

- New on the field: "NEW REVERB EFFECT: MOTHER… new great sounding reverb" ([product page](https://teenage.engineering/products/op-1)).
- It is stereo and "suitably lush" ([Sound On Sound](https://www.soundonsound.com/reviews/teenage-engineering-op-1-field)).
- "Sounds fabulous on almost everything" ([Elektronauts](https://www.elektronauts.com/t/op-1-field/172653?page=211)).

**Per encoder**

- **blue = distance** (00–99)
  - "At zero… a small studio proximity, while at 99… a much larger space" ([MusicRadar](https://www.musicradar.com/news/8-things-op-1-field)).
- **ochre = gate**
  - MusicRadar: "simulates the sound passing through a door before reaching the listener".
  - loopop: "a gate if you want a gated reverb" ([loopop 12:52](https://www.youtube.com/watch?v=eR9dbJ5DreM)).
  - I treat it as a **gated reverb**, with the door as the metaphor **[inferred]**.
- **gray = color**
  - "frequency control over the reverb" (loopop).
  - "a filter here… just the deep frequencies or low and high frequencies" ([Son Wu review 11:12](https://www.youtube.com/watch?v=lF_oH4fB_3I)). That means a low end of the range that leaves only the lows, opening up to full range.
- **orange = mix**
  - Dry/wet (loopop). Shown as a 12-bar ladder.

### 5.2 Screen

From manual p.25 and frames from Son Wu and loopop.

**Parameter readouts**

- **DISTANCE label** (blue) at x17–63, y15–23. "48" at x18–59, y30–54.
- **MIX** (orange) with a 12-bar ladder at x293–302, y93–141.
- **COLOR label** (value colour) at x201–232, y135–142.

**The room**

- A one-point-perspective **room/tunnel** in `#242B2D`.
- Back wall rectangle at x89–187, y51–101, covered in a fine square grid.
- The floor, ceiling and side walls carry receding gridlines out to the screen edges.
- The lines are faint in the manual but visible in loopop's frames.

**Figures**

- **Mother:** a large blue line figure (`#4D6D8B`; cyan on the device) seen from the front, centred at x≈160. She has a chin-length bob with a fringe, a long neck, shoulders spanning x137–183, and arms at her sides. A vertical blue line runs between the legs at the bottom.
- **Two deep-red dots** (r≈3) at ear height on either side of her head, at x140 and x180, y33. They read as ears or speakers.
- **Child:** a small blue figure at x93–108, y66–113, standing far back.
- **Gate:** an ochre outlined door rectangle at x72–101, y62–116 that **overlaps the child**. The **GATE** label (ochre) sits under it at x77–101, y121–128.

**Right wall**

- A gray-outlined trapezoid panel (`#434849`) at x198–273, y32–137.
- **Three deep-red rays** start at x≈196, y≈25 / 33 / 41 and converge to a point at (263, 68), like reflections.

**What moves with each encoder (frames)**

- **Distance scales and moves the mother figure toward the viewer.**
  - At 09 she is small, full-body, mid-room.
  - At 37 she is mid-size and full-body.
  - At 64 she is cropped at the waist.
  - At 92–99 only her head and shoulders show, filling the height.
  - My reading: she moves away from the child (the listener; Happymag notes the child is "most likely you") **[inferred]**.
  - Happymag says the **mix** moves her forward ([Happymag](https://happymag.tv/teenage-engineering-op-1-field)). The frames clearly tie size to **distance**, so mix probably only drives the ladder.
- **Gate:**
  - When active, the **ochre door frame encloses the child** and the GATE label is ochre.
  - With no gate, the frame is gone and the label turns pale.
  - Happymag: "a gate closing in the small child".
  - The door probably slides over the child as the value rises **[inferred]**.
- **Color changes the right-wall element.** It switches between a large perspective **mesh panel** (about 6×5 cells) with the red rays, and a few **scattered small tilted tiles** with a short red line. This reads as reflective versus absorptive **[inferred]**.
- The red ear dots stay in place. Pulsing them with the wet level is a reasonable addition **[inferred]**.

### 5.3 Web Audio design: AudioWorklet `mother` (8-line FDN)

- **Predelay:** `2 + 80·d²` ms (d = distance, 0–1).
- **Input diffusion:** 4 series allpasses, g=0.7, lengths 142 / 107 / 379 / 277 samples × size.
- **FDN:**
  - 8 lines, base lengths [1031, 1327, 1523, 1811, 2053, 2399, 2741, 3163] at 48 kHz × `size = 0.3 + 1.7·d`, rounded to primes.
  - Householder mix: `y = v − (2/8)·Σv`.
  - Per-line gain `g_i = 10^(−3·L_i/(fs·T60))`, with `T60 = 0.3·33^d` s (0.3 to about 10 s).
- **Lushness:** modulate each line's length by ±(0.3 + 0.7·d) ms with sines at 0.1–0.9 Hz in different phases, using a cubic read.
- **Color:**
  - One-pole low-pass in each loop, `fc = 250·72^c` Hz (250 Hz to 18 kHz), so c=0 leaves "just the deep frequencies".
  - Plus a gentle wet tilt: a +3 dB high shelf at c>0.8.
- **Stereo:** L takes lines 0, 2, 4, 6 with signs (+ − + −); R takes 1, 3, 5, 7 (+ + − −). Feed the dry stereo into the lines alternately.
- **Gate [inferred]:**
  - Envelope follower on the dry input, 1 ms attack and 80 ms release.
  - The gate opens above −45 dBFS.
  - `hold = 1200·(1−gate)² + 40` ms.
  - On close, ramp the wet gain to 0 over 20 ms.
  - gate=0 bypasses the gate.
  - Optionally add a mild low-pass on the tail as the gate rises, to cover the "through a door" reading.
- **Output:** equal-power mix.
- **CPU:** about 8 delay reads with interpolation, 8 one-poles, 4 allpasses and 8 LFO updates per sample. About 1–2% of a core at 48 kHz.
- **Alternative:** a ConvolverNode with an impulse response regenerated when distance or color changes, crossfading two convolvers. This is cheaper per sample but less lively, and it is not recommended.

---

## 6. Gaps to watch

- **Delay:** the exact list of range steps and the speed-to-time curve; whether the delay is stereo in 1.7.
- **cwo:** the frequency range and the exact way feedback brings in the dry.
- **grid:** the internal topology. Son Wu's model is speculative.
- **mother:** whether gate is a gated tail or a door-filter.
- **fazer:** all parameter ranges, the unlock notes and the meaning of the readout tag.
- **Video caveat:** the frames show 2022–2025 firmware. Some labels differ from 1.7, for example delay INPUT versus LEVEL, and grid values that only show while turning.
