# OP–1 field: photoreal render reference (te.com renders, measured)

The numbers below were measured by pixel sampling of teenage engineering's official renders. They are the target for
`src/device3d` (model + look). The images are **references only**: they live in the session scratchpad and never ship in
the app.

## 0. Sources and method

Reference folder (scratchpad, not in the repo):
(a local scratch folder, not in the repo)

| file                            | te asset                                      | px        | what it is                                                                                                 |
| ------------------------------- | --------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------- |
| `hw-top-original.png`           | `_img/6509496bb045b1bd68c0375b_original.png`  | 4096²     | **the product top shot**: orthographic top view, lossless, baked on flat `#D9D9D9`. The master reference   |
| `product-top.png`               | `_img/627cab620e44b900044f3c11_original.png`  | 4096²     | the same render with an alpha background (the products page)                                               |
| `store-1.png` (+`.webp`)        | store gallery 1/5                             | 4096²     | the same render again, lossy webp with alpha. The store shows it on a `#F5F5F5` tile                       |
| `store-2.png`                   | store gallery 2/5                             | 4096²     | bottom view (cream panel, velcro rings, feet, passive-radiator grille)                                     |
| `store-3.png`                   | store gallery 3/5                             | 4096²     | front elevation (keyboard edge), orthographic, lossy                                                       |
| `store-4.png`                   | store gallery 4/5                             | 4096²     | right-side elevation (ports), orthographic, 22.82 px/mm                                                    |
| `store-5.png`                   | store gallery 5/5                             | 4096²     | packaging (not used)                                                                                       |
| `product-front-elevation.png`   | `_img/627ca75d0e44b900044f3bf8_original.png`  | 4096²     | front elevation, lossless, same 12.12 px/mm scale as the top shot                                          |
| `product-bottom.png`            | `_img/627ca7bc0e44b900044f3c00_original.png`  | 4096²     | bottom view, lossless                                                                                      |
| `product-back.png`              | `_img/6272adbd9197f70004e0c884_original.png`  | 4096²     | top view with a cream lid over the deck; only the five knob caps poke through (context only)               |
| `product-angled-closeup.png`    | `_img/627ca7d20e44b900044f3c04_original.png`  | 4096×3072 | **angled light shot**: 3/4 view from the front-left, perspective, alpha background                         |
| `product-encoders-lowangle.jpg` | `_img/627ca82d0e44b900044f3c08_original.jpeg` | 4096×3072 | **low table-level shot** of the encoders, knurl, keys, on a cool grey sweep                                |
| `product-dark-studio.jpg`       | `_img/67fe45e8ce5ea7342517c1ef_original.jpeg` | 5880×4752 | **the dark studio shot**: angled, black background, raking key light                                       |
| `product-hero-vertical-top.png` | `_img/627ca7d80e44b900044f3c06_original.png`  | 4096×6750 | "the beauty of evolution": the same top view rotated portrait, with a **moody low key light** and lit LEDs |
| `product-family.png`            | `_img/645b863538efc47f2e72a045_original.png`  | 4096²     | field system family (context only)                                                                         |

How to get the best files: te's `_img/<id>_<size>.png` urls return **lossy webp** whatever the extension, at most 4096
px. `_img/<id>_original.png` or `_original.jpeg` returns the lossless master; the other extension variants give 403.
Store images (`_img/store/<hash>.webp`) only come as webp.

**Scale and mapping for side-by-side checks.** The top shot (`hw-top-original.png` and its twins) is orthographic:

- body width 3490 px = 288 mm → **12.12 px/mm**
- body bbox x 303–3793, y 1423–2672
- pixel of a device point (X mm from the left end, Y mm from the back edge): `px = 303 + 12.12·X`, `py = 1423 + 12.12·Y`
- `product-front-elevation.png` uses the same x mapping. Its aluminium deck top is at y = 2028

Render our product preset into a 4096² canvas with the same framing, and the crops in §7 can be compared pixel for pixel.

**Probe tool.** `scratchpad/render-ref-scripts/img` is a compiled Swift tool (source `img.swift`, next to it) that
measures any PNG or JPEG in sRGB. Usage is in the header comment of `img.swift`. It has these sub-commands:

| command                        | what it does                            |
| ------------------------------ | --------------------------------------- |
| `px`                           | sample a box of pixels                  |
| `pts`                          | sample many points in one call          |
| `row`, `col`                   | profile along a line                    |
| `runs`                         | find dark runs (gaps, holes)            |
| `stats`                        | mean, s.d., min and max (grain)         |
| `rad`                          | radial profile, e.g. to measure shadows |
| `cen`                          | colour centroid                         |
| `bbox`, `sil`, `hsil`, `spans` | silhouettes on alpha renders            |
| `crop`                         | crop an image                           |

The camera fits came from `pose.py` (homography) and `ortho.py` (elevation, azimuth and roll from two projected axes).
Use the tool to measure our own renders the same way.

**Coordinates used below.** X runs along the long side from the left end. Y runs from the back (encoder) edge toward
the keyboard. H is height above the **aluminium deck**, the flat top face of the frame. In three.js (types.ts):
x = X − 144, z = Y − 51.55, y = H plus the deck height above the root origin.

---

## 1. The five things that make or break the match

1. **Shading scale and shape language of the caps.**
   - Every key is a separate square **plinth** standing 2.0 mm proud of the aluminium deck. Dark, almost black 0.6 mm
     gaps separate them.
   - On each plinth sits a 2.0 mm **"cupcake" button**: a flat top, a small convex round at the top edge, and a wide
     concave flare into the plinth.
   - The key light is soft and comes from the **upper-left of the frame**. It gives each dome a bright crescent on its
     upper-left flank and a soft cast shadow toward the lower-right.
   - Get the flare and the soft shadow right and the render reads as te's. Get them wrong and it reads as CG.
2. **The aluminium is bead-blasted, not brushed.**
   - Use a neutral grey metal, roughness of about 0.4, with **isotropic per-pixel sparkle**: luminance s.d. about 9–14
     (sRGB) at 0.08 mm scale.
   - Add a **large diagonal gradient** across the deck, bright at the top-left (L≈223) and dark at the bottom-right
     (L≈148).
   - The fillets carry a 0.3–0.5 mm **bright edge on the left/top** and a **dark edge on the right/bottom**.
3. **The cameras.**
   - The product shot is **orthographic**: no measurable parallax on 15 mm-tall knobs.
   - The studio shot is a ~65–75 mm-equivalent perspective looking down at about 55–58°.
   - No drop shadow and no ground plane appear in either.
4. **Contact shadows and gap darkness.**
   - The gaps read as **bluish black** (`#0C1319`–`#171B20`), so they are deep.
   - The 15 mm knobs throw a soft shadow about 11 mm long. Its umbra next to the shaft is about 12% of the lit
     irradiance, and it is still about 30% at 10 mm.
   - This needs a real shadow map (PCSS or VSM, a large light size) plus SSAO/GTAO at a 2–4 mm radius.
5. **Colours and finishes.**
   - Key plastic: warm off-white `#E8E4E1`, satin, with a fine grain.
   - Icon ink: cool dark slate `#30363C`, about 0.25 mm strokes.
   - Encoder caps are **glossy** with a broad sheen on their upper-left: blue `#1A1F35`, ochre `#9A714B`, gray `#7A7878`,
     orange `#D4481F`.
   - Black keys: matte `#19191A` discs inside a 0.5 mm off-white lip.
   - Screen: a near-mirror black glass slab (`#06080A`) that reflects the softbox as a soft upper-left gradient.

---

## 2. Cameras

### 2.1 product: the te store / products-page top shot

Source: `hw-top-original.png`, `product-top.png`, `store-1.png`.

**Projection: effectively orthographic.** Encoder-cap centroids against their grid centres:

| encoder | lateral distance from the image centre | cap offset                                                                   |
| ------- | -------------------------------------- | ---------------------------------------------------------------------------- |
| blue    | 0 mm                                   | +3.3 / +2.4 px (this is the specular moving the dark centroid, not parallax) |
| ochre   | 31 mm                                  | +1.0 / +0.7 px                                                               |
| orange  | 95 mm                                  | +0.8 / +0.5 px (0.07 mm)                                                     |

The cap tops are 15.3 mm above the deck, so the camera is at least about 20 m away, i.e. orthographic. The knob sides are
never visible, and neither are the outer walls of the body.

- **Pose:** straight down. Elevation 90°, azimuth 0, roll 0. The long axis is exactly horizontal and the keyboard is at
  the bottom.
- **Framing:**
  - square 4096 frame
  - body width = **85.2% of the frame width**: left margin 303 px, right margin 303 px (7.4% each, measured to the
    aluminium; the power nub sticks out 37 px further right)
  - body vertically centred: 1423 px above, 1424 px below
  - the framing centre is the **body** centre, not counting the nub
- **three.js:** the contract fixes a `PerspectiveCamera`, so use `fov` ≈ 1.5–2°.
  - Distance = (288 / 0.852) / 2 / tan(hfov / 2). That is about 9.6 m at 2°.
  - Set `near` about 0.5·D and `far` about 1.5·D to keep depth precision.
  - Parallax at 2° is at most 0.15 mm, under 2 px at 4096.
- **Backgrounds:**
  - The render has **no drop shadow and no ground**: alpha is 0 outside the body and the edge pixels are hard.
  - te composites it on flat colours: `#F5F5F5` (store gallery tile), `#D9D9D9` (products page lossless master),
    `#D0D1D2` (the products-page hero box).
  - Our product preset should render the body over a flat `scene.background`, with no shadow catcher.
  - If a catcher is ever wanted, keep its shadow under 4% darkening. te's `#D9D9D9` master drops to `#D5D5D5` only in
    the first ~18 px under the bottom edge, and that is most likely AA.

### 2.2 studio: te's dark angled shot

Source: `product-dark-studio.jpg`, 5880×4752.

**How the shot is composed.**

- te's frame is portrait-like with the device's long axis **vertical**:
  - left end (speaker) at the top
  - keyboard edge at the left
  - back (encoder) edge at the right
  - roughly the left 60% of the device in frame, cut at the blue encoder
- The legends read rotated 90°. We must stay **horizontal**, so this pose cannot be copied 1:1; see the analogue below.

**Measured from the screen-glass rectangle and the plate corners.** This used a homography and two vanishing points with
the principal point taken at the image centre.

- Elevation of the view axis over the top face: **≈ 56–58°**.
- The camera sits **beyond the back edge**: about 150 mm behind it and about 320 mm above the deck, roughly over X ≈ 80
  mm, looking down and forward toward the keyboard.
  - Evidence: the back wall's outer face (laser-etched text and a QR code) is visible on the right of the frame.
  - The volume knob leans toward the upper-left of the frame, so its axis projects "up".
- Focal length: f ≈ 10–12k px on the 5880 frame. That is a horizontal FOV of about 28–33° and a vertical FOV of about
  22–27°, roughly a **65–75 mm full-frame equivalent**.
- Distance to the framed part: about 350–400 mm.
- Nearest point: the **back edge around X 60–100 mm**, the part of the frame that sits mid-right.
- Farthest point: the **front-left corner**, at the top-left of the frame.
- The top end (left end) is visibly farther: the frame's top edge recedes and slopes about −14° across the frame.

**Horizontal analogue for our 'studio' preset.** Keep te's relation to the **frame**:

- key light from the upper-left of the frame
- the far part brightly lit, with a hot rim on the far edge
- the near part falling into black
- a 65–75 mm lens looking down at about 55°

Starting pose (device centred at the origin; +x right end, +z keyboard, +y up):

- target `(0, 6, -4)` mm
- elevation **52–56°**
- azimuth **+15…+20°**: the camera swings toward the right end, so the **front-right corner is nearest** and the left end
  recedes toward the upper-left of the frame, where the light is
- roll 0
- vertical fov **20–22°** in a 16:9 frame (horizontal ≈ 35–38°)
- distance ≈ 560–620 mm, so the whole 288 mm body fills about 85–92% of the frame width
- te crops harder. A tighter "detail" variant at about 400 mm, with the right third out of frame, is the closest copy of
  their shot

### 2.3 te's light angled close-up (optional third framing)

Source: `product-angled-closeup.png`.

- Fitted from the screen-glass edges: **elevation ≈ 41°, azimuth ≈ −26°** (camera to the front-left; the left end is
  nearest), roll ≈ −2°.
- Close perspective: the camera is about 250 mm from the volume knob. The scale changes about 15% across 110 mm of
  device.
- Horizontal FOV ≈ 28° (a ~70 mm equivalent).
- Alpha background, no ground, no shadow catcher.
- Lighting is the same studio key as the product shot. The knob shadows fall toward the front-right.

### 2.4 stage (perform page)

There is no single te source. Combine the **moody top hero** (`product-hero-vertical-top.png`) and the dark shot:

- same camera as studio (or a slightly lower elevation, about 45°)
- black background
- exposure about 0.5× product
- low raking key
- screen and LED bloom

The hero is rotated portrait too. Its shadows also fall to the lower-right **of the frame**, which in device terms means
the light comes from the front-left. So te places the key at the frame's upper-left whatever the device orientation.

---

## 3. Lighting

### 3.1 product (top shot)

**Key light**

|             | value                                                                                                                                                        | how it was measured                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| direction   | from the frame's **upper-left**, i.e. device back-left. Azimuth ≈ 220° in image terms; cast shadows point to the lower-right at **38–45°** below the +x axis | radial sampling round the blue, orange and volume knobs                                       |
| constancy   | the angle is the **same at every knob**, 95 mm apart                                                                                                         | so the source is effectively distant or very large                                            |
| elevation   | about **50°**                                                                                                                                                | the shadow of the 13.3 mm-tall knob (above the plinth) fades out 10–11 mm from the shaft edge |
| softness    | **very soft**; the penumbra spans about 8 mm                                                                                                                 | from the shadow profile below                                                                 |
| source size | subtends about **20°** from the device (a large softbox)                                                                                                     |                                                                                               |

Shadow profile at 45° from the blue encoder axis (sRGB luma, lit reference about 215–230):

| distance from axis | 5.8 mm | 7.4 mm | 10.7 mm | 13.2 mm | 15 mm | 16.5 mm |
| ------------------ | ------ | ------ | ------- | ------- | ----- | ------- |
| luma               | 87     | 98     | 125     | 160     | 180   | ≈ lit   |

**Fill and ambient**

- Umbra next to the shaft: about **12%** of the lit irradiance in linear terms. This includes contact AO.
- Away from the contact, inside the shadow: about **25–30%**.
- So key : fill ≈ **3–3.5 : 1**, and darker in creases.
- Use a soft hemisphere or environment fill (RoomEnvironment-like, neutral, no colour cast) at about 0.3× the key.

**Falloff across the device**

- Diffuse: key-cap plinths are about 10% brighter (linear) at the left than at the right end. For example, the
  C2/R3 plinth is 226 against 203 at C15/R3. The key is a local, finite light, not a pure directional.
- Specular, on the aluminium deck, is much stronger: sRGB 223 (top-left) → 200 (top centre) → 177 (top-right) →
  148 (bottom-right). The right strip runs 171 at the top to 148 at the bottom.
- So the big softbox at the back-left is **reflected** in the deck: a 2.4× linear sheen gradient.
- In three.js, reproduce it with a large `RectAreaLight` (about 600 × 400 mm, about 400–500 mm away at the back-left,
  above, facing the device) **in addition** to the shadow-casting key and the environment. Alternatively, use a custom
  environment map that holds one big bright softbox at that position. A plain `RoomEnvironment` gives a far flatter
  deck.

**Speculars**

- **Aluminium fillets:**
  - a bright 0.3–0.4 mm line just inside the left and top outer edges (`#ECECEB`–`#F8F8F8`)
  - a dark AA edge on the very outside (`#ACADAD`)
  - the right and bottom fillets are dark (`#939393`, `#707171`)
  - the inner edge of the frame against the plate gap is a dark line
  - the LED slot has a bright right wall (`#C4C2C0`)
- **Key caps:**
  - a soft bright crescent on the upper-left flank of every dome and pill (peaks `#F6F3F1`–`#FCF9F8`, L 240–250)
  - the flat tops of domes and pills render about 5% darker than the lit plinth beside them (pill top L≈211–216,
    falling slightly left → right, against plinth L≈225–230). The tops are flat to faintly convex, not dished. The
    lit plinth probably gets extra bounce off the neighbouring flank, so do not model a dish to fake it
  - the lower-right flank goes down to L≈145–157 (cast shadow + self-shadow, about 2 mm wide)
- **Encoder caps:** a broad sheen on the upper-left third of each cap.

  | cap    | sheen     | body      |
  | ------ | --------- | --------- |
  | blue   | `#6D7282` | `#181C31` |
  | ochre  | `#C9A586` | `#9A714B` |
  | gray   | `#ADACAD` | `#797777` |
  | orange | `#F37E5B` | `#D44920` |

  Caps are lacquered: glossy with a gently domed top (see the low-angle shot).

- **Screen glass:**
  - a soft reflection gradient: upper-left border L≈45 (`#2C2D2E`), lower-right L≈8 (`#06080A`)
  - a crisp 1–2 px polished bevel line round the slab (`#414243`)

**Occlusion**

- Gaps between cells are a 0.45 mm dark core (L 20–32, slightly blue `#0C1319`–`#171B20`) with 1–2 px AA on each side.
  Treat them as **deep, nearly black slots**. GTAO/SSAO with a 2–4 mm radius and intensity about 1 helps.
- Domes and pills: a faint crease ring at the foot (−20 L on the lit side). The strong darkening is cast shadow on the
  lower-right side only.
- Speaker holes: L≈26–32 (`#181D24`), dark bluish.

**Exposure and tone**

| surface                 | sRGB                                        |
| ----------------------- | ------------------------------------------- |
| key-cap flat tops (lit) | `#E4E1DF`–`#EAE5E4`                         |
| aluminium deck          | `#D6D6D6` (left) … `#ABABAB` (bottom-right) |

- Nothing large clips, and the brightest highlights reach about 250.
- Use ACES Filmic or AgX with exposure set so that a lambertian `#E8E4E1` plate facing the key renders about L 228.

**Background:** flat (§2.1). No vignette.

### 3.2 studio (dark shot)

- **Background:** pure black (`#000000`–`#010101`), no visible floor, no shadow catcher.
- **Key:** a large soft light just **beyond the far end and slightly to the upper-left of the frame**, raking at a low
  elevation (about 25–35° over the deck):
  - it gives a hot **rim line** along the far aluminium edge (near white, with sparkle)
  - it gives a bright upper-left crescent on every dome and pill
  - it lights the far plinths at L≈150–185 (`#BDB8B5` at the brightest)
- **Falloff into black down the frame:**

  | position               | luma    |
  | ---------------------- | ------- |
  | top of frame (far end) | 150–185 |
  | middle                 | 115–135 |
  | 80% height             | 60–75   |
  | 86%                    | ≈25     |
  | 95% and below          | < 3     |

  Use a spot-like key with a strong distance falloff (or a `RectAreaLight` aimed at the far end) plus a vignette-free
  black world. The fill is almost nil (shadow cores L≈8–15, warm black `#100B08`).

- **Bead-blast sparkle** on the aluminium is very visible in the rim (`crops/dark-03-corner-rim-sparkle.png`). A fine
  normal noise is mandatory here.
- **Screen:** emissive with **bloom**. The red bar and the blue scope lines glow; there is a halo of about 1–2 mm around
  bright pixels. Use `UnrealBloomPass` with a high threshold so that only the screen and LEDs bloom.
- Overall cast: neutral to slightly warm, with key plastic reading `#9E9894`–`#A8A9AB`.

### 3.3 stage (perform)

Use `product-hero-vertical-top.png` as the reference for "moody but still top-down".

- Exposure is about half the product shot:
  - key caps `#B8B0AE`–`#8D8582`
  - aluminium `#7E7A79` at the far end, `#2C2B2A` at the near end
- Key light is **low** (about 30–35° elevation), from the frame's upper-left. Shadows are long: the encoder shadow is
  still at 50% at 13 mm.
- Lit VU LEDs: near-white warm segments (`#FFFDF9`) with a warm halo (`#7D6E62`) about 0.5 mm wide.
- For our perform page: a black background, the studio camera, this lighting at about 0.5–0.6× product exposure, and
  screen and LED bloom.

---

## 4. Materials, by `MatKey` slot

How to read this section:

- "Rendered" is the sRGB value te's product render shows (lit side / shade side).
- "Base" is a suggested `MeshPhysicalMaterial` starting colour (sRGB) under the §3.1 lighting.
- Grain is per-pixel luma s.d. at 0.08 mm per pixel.

### Aluminium

**body, bodyEdge, strip**

- Rendered: deck `#D7D7D7` at the left, `#C8C8C8` at the top centre, `#9B9C9C` on the right strip. Exactly neutral
  (R = G = B).
- Grain: s.d. 9–14, i.e. **strong sparkle**.
- Base: metalness 1, colour `#D2D2D2`, roughness 0.38–0.45. Natural anodised and **bead-blasted**: isotropic, with no
  brushing direction and no anisotropy.
- Add a 0.05–0.1 mm-scale normal noise (strength about 0.15) and ±0.06 roughness noise, so it sparkles like the dark
  shot's rim.

**bodyEdge**

- The same material on the 0.5 mm top and bottom fillets and the 5.1 mm corner radius. The highlights come from
  geometry; there is no separate chamfer colour.

**Antenna insert**

- Rendered: `#BFBCBB` on the deck, `#D7D5CF` on the front face. A 1.1 mm-wide cream plastic strip through the front rim
  at X 145.4 mm (under the D–E boundary), running across both the deck and the front face.
- Base: use the `keycap` material.

### The plate and the gaps

**gap, plate**

- Rendered: core `#0C1319`–`#171B20`, L 20–32, faintly blue.
- Base: a near-black rough plastic `#0E1216`, roughness 0.8, sitting about 3 mm below the plinth tops, plus AO.

### Key caps

**keycap: plinths, pills, speaker plate**

- Rendered: lit `#E4E1DF`–`#EAE5E4`, mid `#D9D6D4`, shade `#B4AEAC`.
- The cap tone is a **warm** off-white: R > G > B by 4–6 levels.
- Grain: s.d. about 3.5.
- Base: `#E8E4E1`, roughness 0.55–0.65 (satin; no visible clearcoat), with a fine 0.05 mm bump of strength about 0.05.
- No visible subsurface; the shading is opaque and soft. Optionally add `sheen` 0.1 to soften grazing angles.

**button: function domes, black-key bases, blank key**

- Rendered: the same as `keycap`; top `#E4E0DE`, top-left crescent `#F6F3F1`.
- Base: the same material as `keycap`.

**icon (printed ink)**

- Rendered: core `#383F45`–`#434A50` on the 2 px strokes, so the true ink is darker.
- Base: `#2E343A` (cool dark slate), matte (roughness 0.7).
- Strokes are about 0.25 mm. The numerals 1–4 are larger thin outlines. "shift" and "COM" are set in te's light sans.

**recordDot, mic icon**

- Rendered: `#F64E04` (centre).
- Base: `#F04E0A` → `#F2500A`, matte.
- The input-key mic icon uses the same orange-red.

### Black keys

**blackKeyDisc**

- Rendered: `#19191A`, L 25, s.d. 3.
- Base: `#151516`, roughness 0.55, with a fine grain.
- The photo shows a faint sheen ring at the disc rim, so it is not glossy.

**blackKeyBase**

- Base: the same as `button`. Only a 0.5–0.6 mm lip shows round the disc.

### Encoders and volume knob

**encoderShaft, volumeKnob**

- Rendered (top): `#EDE8E5`. Elevation, lit side: `#F4F0EA`. Knurl valleys: `#CDC7C0`.
- Base: `#ECE7E2`, roughness 0.45–0.5.
- The knurl is a normal or displacement map (§5).
- The volume knob's off-white cap carries a 0.8 mm dimple.

**encoderWell**

- Base: the same as `keycap`. It is a 0.5 mm groove ring. Its walls render at L≈135 on the far side and at 250 on the
  lit inner edge.

**Encoder caps**

- Rendered: centre / shade / sheen in the top shot; side faces from the low-angle photo.
- Base: `MeshPhysicalMaterial` with roughness 0.18–0.25 and clearcoat 0.6–1 (clearcoatRoughness 0.1). The caps are
  **glossy lacquer**: the low-angle photo shows crisp window reflections.

| slot      | centre    | shade     | sheen     | side faces (low-angle photo)                         | base      |
| --------- | --------- | --------- | --------- | ---------------------------------------------------- | --------- |
| capBlue   | `#181C31` | `#0F1323` | `#6D7282` | `#121217`–`#222326`, near black                      | `#1A1F38` |
| capOchre  | `#99714A` | `#805C3A` | `#C9A586` | `#8B5634` / `#4F2915`, a more saturated brown-orange | `#A07448` |
| capGray   | `#797777` | `#656363` | `#ADACAD` | `#77787D` / `#383637`                                | `#7C7A7A` |
| capOrange | `#D44920` | `#BF3A15` | `#F37E5B` | `#DA3709` / `#A71B01`                                | `#D9471C` |

### Speaker

**speaker, speakerHole**

- Plate: the `keycap` material.
- Holes: rendered `#181D24`. Use about 1.5 mm deep holes onto a `#101418` backing.

### Screen

**screenGlass**

- Rendered: black level `#06080A`, the reflection up to `#2C2D2E`, the bevel `#414243`.
- Base: `#050607`, roughness 0.05, clearcoat 1, ior 1.5 (a near mirror).
- It is a separate slab with a 1.0 mm corner radius and a polished 0.3 mm bevel edge.

**screen (emissive)**

- The display content is drawn on black. Measured in the top shot:

  | element                    | sRGB                            |
  | -------------------------- | ------------------------------- |
  | white reel discs and lines | `#E8E4DC`–`#EDEAE6`, warm white |
  | red tape bar (peak)        | `#ED230D`                       |
  | blue bar (peak)            | `#3471AB`                       |

- The whites are a little dimmer than the paper-white key tops, so emissive intensity ≈ 1.0× key white in the product
  shot. Bloom only in studio and stage.

### Right strip

**led**

- Unlit: `#555555`–`#666563` segments in a recessed slot.
- Lit: `#FFFDF9` with a warm halo (from the hero).

**Strip marking ink: "OP–1" logotype, crosshair, "field" tag outline**

- Rendered: `#141719`–`#1C1F21`.
- Base: `#16191B`, matte, about 0.4 mm strokes on the logotype and 0.15–0.2 mm on the lines.

### Outside the deck

**tag**

- Base: the same ink as the strip marking, as an outline only. The tag is printed, not raised.

**port: right-side port panel, power switch**

- Rendered: panel `#DCD8D5`–`#E2DEDA`, switch `#D8D2CC`. Both are a light warm-grey plastic.
- Base: `#DED9D5`, roughness 0.6.
- Jack holes and the USB-C opening are black.
- The charge LED is mint green (rendered `#64F39D`, emissive; Ø ≈ 0.8 mm).

**bodyBottom: cream back panel**

- Rendered: `#EEE9E2`, warmer than the keys; soft-touch.
- Base: `#ECE6DE`, roughness 0.85.

**Velcro rings**

- Rendered: near-black `#1E1E1E`–`#141414`, fuzzy.
- Base: roughness 1, `sheen` 0.3.

**foot**

- Rendered: `#E9E6E0`.
- Base: the cream panel colour, roughness 0.7.

---

## 5. Geometry (mm), complementing research/hardware.md

Measured on the orthographic top shot (12.12 px/mm), the front elevation (12.12 px/mm) and the right elevation (22.82
px/mm). Expect about ±0.1 mm on flat edges and about ±0.3 mm on soft shapes. **H = height above the aluminium deck.**

### Body

- **Plan size:** 288 × **103.1** measured, pixel ratio 2.792. te states 288 × 102 × 29.
  - Use 288 × 103 so the 15.66 mm grid keeps equal rims, or 288 × 102 with 4.0 mm top and bottom rims.
- **Plan corner radius:** 5.1.
- **Aluminium shell:** H 0 → −10.0, with a top-edge fillet of about 0.5 and a bottom-edge fillet of about 0.5.
  - The deck is a flat ring: left rim 4.50, top rim 4.58, bottom rim 4.55, measured to the gap centre lines.
  - The right strip is 17.3 wide.
- **Cream bottom panel:** H −10.0 → −12.1, inset 4.3–4.7 from every outer edge, with rounded lower edges.
- **Feet:** 4, Ø ≈ 15, H −12.1 → −14.1. Centres are about 36 from each end and about 14.5 from the front and back edges.
- **Velcro rings:** 2, outer Ø ≈ 50.5, hole Ø ≈ 14–16, about 1.4 thick. Centres X 80.5 / 207.5, Y 51.5.
- **Stack totals:**
  - feet → key tops = **18.1**
  - feet → knob tops = **29.4** (te: 29)
  - shell + panel = 12.1
- **Antenna strip:** 1.1-wide cream insert at X 145.4, crossing the front rim and wrapping onto the front face.
- **Right end face:** a recessed warm-grey port panel spanning the end face from about 7 in from the front to about 7 in
  from the back. Its height is H −1.4 → −8.9.
  - From the front: power switch (slider), the charge LED (Ø 0.8), USB-C (8.5 × 3), 3.5 mm in (Ø 3.7 hole), 3.5 mm out.
- **Power switch nub:** protrudes 3.0 from the right end, Y 77.7–87.6 (9.9 long), H −3.1 → −5.3. Rounded, cream.

### Grid and cells

- **17 × 6 grid**, pitch **15.66**.
  - Gap centre lines: X = 4.50 + 15.66·k (k 0…17 → 4.50 … 270.72); Y = 4.58 + 15.66·r (r 0…6 → 4.58 … 98.54).
- **Gaps:** 0.6 wide (0.45 dark core). The floor renders black. Model it at H ≤ −1.5, or as a black plate at about −1
  with strong AO.
- **Cells (plinths):** 15.06 square, with plan corner r ≈ 0.5 and top-edge round ≈ 0.25. Top at **H +2.0**.
  - **The control plate does not sit below the rim: the plinth tops stand 2.0 above the aluminium deck.** Their side
    walls show in angled views.
- **Multi-cell plinths** (one cap each):
  - speaker C1–C2 × R1–R2
  - each encoder block (2 × 2)
  - each white key (1 × 2, R5–R6)
  - the black-key row R4, split per black key (widths 1.5 / 1 / 1.5 … cells: see device-geometry.md)
  - the screen block holds the glass slab instead of a plinth

### Buttons and keys

**Function button ("cupcake" dome)**

- Concentric on its 1 × 1 plinth.
- Top flat Ø ≈ 9.4, with a top-edge convex round r ≈ 0.5.
- The flank is a concave flare (fillet r ≈ 1.5–2) meeting the plinth at Ø ≈ 12.4.
- The visible crease in a top view is at Ø ≈ 10.0–10.2.
- Height **2.0** above the plinth, so the top is at **H +4.0**.

**White key**

- Pill (stadium) **9.9 × 25.2** at the top outline, with full-round ends (r 4.95), centred on its 15.06 × 30.72 plinth.
- Side margins 2.6; end margins 2.8.
- The same 2.0 height and flare as a dome; the foot is about 12.4 × 27.7. The top is flat.

**Black key**

- Base: the same cupcake as a function dome (Ø ≈ 10.2 crease, about 12.4 foot, 2.0 tall).
- **Black disc Ø 9.1**, recessed about 0.2–0.3 inside a 0.5–0.6 off-white lip. The lip top is at H +4.0.
- Centres: Y = **59.3**; X on the white-key boundaries.

**Blank key (C4 R1)**

- A rounded-square cap with a top of about 8.5 square (r ≈ 2.5) and a flare to about 10.1 (layout.ts BLANK_KEY).
- 2.0 tall.

### Encoders

All four use the same parts.

| part                | size                                                                                                                                             | H                 |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| centre              | X 145.44 / 176.76 / 208.08 / 239.40; Y 20.24 (block corners)                                                                                     |                   |
| well                | a groove ring, centre-line **Ø 17.8**, 0.5–0.6 wide, about 0.3 deep, cut into the block plinth. Inside and outside are at plinth level (no dish) |                   |
| neck                | Ø ≈ 8.1                                                                                                                                          | +2.0 → +3.7       |
| **shaft**           | **Ø 9.9**                                                                                                                                        | **+3.7 → +13.7**  |
| └ lower smooth band |                                                                                                                                                  | +3.7 → +6.7       |
| └ thin groove       |                                                                                                                                                  | ≈ +6.7            |
| └ knurl band        |                                                                                                                                                  | +6.7 → +12.5      |
| └ top smooth band   | 0.3 chamfer at the top edge                                                                                                                      | +12.5 → +13.7     |
| **cap**             | **Ø 7.9**, crowned about 0.3, edge round r ≈ 0.6. About a 1.0 off-white annulus of shaft top shows round it from above                           | **+13.7 → +15.3** |

**Knurl**

- Raised square-pyramid studs, a diamond knurl on an orthogonal grid.
- 11–12 rows; about 52–60 round the circumference; pitch about 0.5–0.55; relief about 0.1–0.15.
- Bake it into a normal map: a 64 × 12 tile, wrap U.

### Volume knob

- Centre X 43.65, Y 12.41 (C3 R1).
- Body Ø **9.4** by the spec sheet, but the top master reads its shaft edge at r 5.03–5.07 (Ø ≈ 10.1): the model uses Ø 10.1, with the same banding and knurl as the encoders and a soft 0.75 round on the shaft's top edge. The top is at **H +15.3**.
- Off-white cap Ø 7.4, 1.6 tall, with a Ø 0.8 indicator dimple 2.0 from the axis. In the te shot it points at about
  12:40 o'clock, i.e. toward the back edge and about 20° to the right.
- It sits in a round hole in its plinth, with a dark annular gap of about 0.4.

### Speaker

- 2 × 2 plinth.
- 13 × 13 hole grid, Ø 1.1 holes at 2.02 pitch, corners removed to a rounded outline (149 holes, as in layout.ts).
- Holes about 1.5 deep onto a dark backing.

### Screen glass

- One black slab over C5–C8 × R1–R2: 62.0 × 30.8, corner r ≈ 1.0, a 0.3 polished bevel, top at about H +2.0 (flush
  with the plinths).
- Active display about 58 × 29 (2:1), centred: about 2 side margin, about 1 top and bottom margin.

### Right strip (X 271–288)

| feature           | position                                                         | size                                                                             |
| ----------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| mic hole          | X 279.4, Y 12.3                                                  | Ø 1.1                                                                            |
| **VU / LED slot** | X 279.4, Y 34.5 → 52.8                                           | 0.6 wide, about 0.4 deep. **14 segments**, pitch 1.32 (about 1.07 lit, 0.25 web) |
| crosshair         | horizontal hairline X 275 → 284 at **Y 39.8**, crossing the slot | 0.15 wide                                                                        |
| "OP–1" logotype   | X 276.8–282.3, Y 73.6–88.4                                       | reads bottom → top (rotated 90° CCW); letter height about 5.3, stroke about 0.4  |
| "field" tag       | X 275.7–283.6, Y 91.7–95.3                                       | outline, corner r ≈ 0.6, stroke about 0.2; lowercase "field" about 2 tall        |

---

## 6. Things to watch, and open questions

- **Depth: 102 or 103.** The pixel ratio says 103.1 at 288. The difference only moves the top and bottom rims (4.55
  against 4.0).
- **Black-key cap height.** It reads the same as the domes in every view, but no silhouette isolates it.
- **Encoder well.** It reads as a groove (both walls visible, equal levels inside and outside). The angled close-up
  hints at a step of under 0.2 at most.
- **The dark shot's exact focal length** is unknown: te likely cropped the frame, so the principal point is a guess.
  The values in §2.2 are ranges.
- **Moody hero light.** It comes from the device's front-left, not the back-left. te lights for the **frame**.
- **The low-angle "table" shot** is a render with shallow depth of field (the background sweep is cool grey `#CACDCE`)
  and is useful mostly for shapes.
- **No te shot shows a drop shadow on a floor.** If the app wants one for the product preset, it is our invention:
  keep it very faint.

## 7. Crops

Crops are in `render-ref/crops/` (scratchpad). Each `top-*` crop is at 1:1 from `hw-top-original.png`, 12.12 px/mm;
the source pixel origin is given, so our renders can be cropped identically.

| crop                                                       | source origin (x, y, w, h) | shows                                                                               |
| ---------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------- |
| `top-01-corner-speaker-rim.png`                            | 290,1410 560×420           | body corner radius, rim fillet highlight, gap, speaker grille, volume knob          |
| `top-02-encoder-blue.png`                                  | 1880,1440 420×440          | blue cap sheen, shaft annulus, well groove, cast shadow toward the lower-right      |
| `top-03-encoders-all.png`                                  | 1860,1450 1560×430         | all four caps and shadows (constant direction)                                      |
| `top-04-function-keys.png`                                 | 357,1858 400×400           | domes, crescent highlight, icons, cell corners and gaps                             |
| `top-05-black-and-white-keys.png`                          | 1000,2030 760×620          | black-key lip and disc, R4 split plinths, white-key pills                           |
| `top-06-right-strip.png`                                   | 3300,1410 540×1280         | mic hole, VU slot with crosshair, OP–1 logotype, field tag, power nub, rim gradient |
| `top-07-screen-glass.png`                                  | 1100,1460 800×420          | glass slab, bevel, reflection gradient, display content                             |
| `top-08-volume-blank.png`                                  | 640,1470 420×230           | volume cap dimple, blank key                                                        |
| `top-09-bottom-rim-antenna.png`                            | 1900,2560 340×130          | antenna insert in the front rim                                                     |
| `elev-01-front-left-end.png` / `elev-02-front-encoder.png` | front elevation            | profiles: plinth, cupcake, shaft bands, knurl, shell, bottom panel, feet            |
| `elev-03-right-side-ports.png`                             | `store-4.png`              | port panel, switch, LED, jacks, knob profile                                        |
| `photo-01…03`                                              | low-angle shot             | knurl studs, glossy cap reflections, key and lip profiles                           |
| `angled-01…04`                                             | angled close-up            | encoder well and neck, volume hole, blank-key flare, glass slab edge                |
| `dark-01…03`                                               | dark shot                  | far-end rim light, sparkle, falloff into black, screen glow                         |
| `hero-01…02`                                               | moody hero                 | low raking key, long shadows, lit VU LEDs                                           |
| `bottom-01-velcro-feet.png`                                | bottom                     | velcro rings, feet, panel inset                                                     |
