# teenage engineering website: design language research

**Method.** I downloaded the real HTML and all 19 CSS bundles from teenage.engineering on 2026-10-14. I also checked the rendered pages in a browser at 1280px wide and read computed styles. Every number below comes from their CSS or markup unless it is marked _inferred_ or _uncertain_. The CSS files have hashed names that change with each deploy. The core values are in `/assets/root.NRW9iUxr.css`, `layout.B4ksf3_z.css`, `te013.DofY7zec.css`, `button.B8x4Racb.css`, `form.DWmR17wv.css`, `grid.BPtO4oiR.css`, `app-context.BmQEkhCy.css` and `store-slug.BSK-E858.css`, all under https://teenage.engineering/assets/.

---

## 0. The scaling rule everything depends on

- **The whole site is drawn at a 980px design width and scales with the viewport.** Every size is written as `calc(N * var(--client-width))`, with `--client-width: 100vw` and `--base-design-width: 980` (root.css).
  - So 1 design px equals `100vw/980`. At 1280px wide, `fs-15` (13px in the design) renders at 16.98px. I confirmed this in the browser.
- **Below 768px, the values double.** The phone layout behaves like a 490px design width.
- **Breakpoints:** `480px` (`:sm`), `768px` (`:md`, the main desktop/mobile switch), `1200px` (`:lg`).
- **Page grid class** `ls-12-980-45-10-10`:
  - 12 columns, 980px width, 45px outer margin, 65px columns, 10px gutters.
  - Check: 2×45 + 12×65 + 11×10 = 980.
  - As fluid values: column 6.6327vw, gutter 1.0204vw, margin 4.5918vw (inline `<style>` on every CMS page).
- **Vertical rhythm** comes from a 10px "block height" unit (`--layout-bh:10px`). Every line height is a multiple of 10.

```css
:root {
  --u: calc(100vw / 980);
} /* 1 design px (desktop ≥768) */
@media (max-width: 767px) {
  :root {
    --u: calc(100vw / 490);
  }
}
```

---

## 1. Typography

**Font families** (root.css `@font-face`):

| token                                             | family                                                                                 | weights / files                          | used for                                     |
| ------------------------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------- | -------------------------------------------- |
| `--te-20`                                         | `"te-20", "Unicode", sans-serif`                                                       | 100 → `TE20T.woff2`, 300 → `TE20L.woff2` | body and UI (default)                        |
| `--te-40`                                         | `"te-40", "Unicode", sans-serif`                                                       | 100 → `TE40T`, 300 → `TE40L`             | display sizes (`fs-30`, `fs-40`, CMS `.te4`) |
| `Unicode`                                         | `local()` Hiragino Sans W1/W3 → Hiragino Kaku Gothic Pro → Osaka → Meiryo → MS PGothic | —                                        | Japanese and other non-Latin fallback        |
| `TechnoType`                                      | 400 / 500 / 700                                                                        | —                                        | EP-series guides (`.tt`)                     |
| `franxurter`, `swingus`, `riddim`, `riddimscript` | —                                                                                      | —                                        | campaign display faces                       |

- **te-20 and te-40 are custom cuts of Univers.** The same CSS aliases them as `UniversTE20T` and `UniversTE40L`. The header SVG's leftover style declares `font-family:UniversNextPro-Thin; font-weight:200`.
  - _Inferred:_ they are Univers Next Pro cuts numbered by Univers weight (20 = thin, 40 = light).
  - The woff2 files are licensed. For a homage, license Univers Next Pro, or use a thin grotesk such as Inter or IBM Plex Sans at weights 100/300. That substitution is my recommendation, not something the site does.
- **Weights:** only `100` (`--fw-thin`) and `300` (`--fw-light`), plus 700 in CMS `.wb`, which is rarely used. Body text is 300. The header and footer links are 100. **No bold UI anywhere.**
- **Letter-spacing:** `normal` everywhere (computed). Exceptions: Japanese large text uses −0.5 design px, and the cart-count SVG text uses 1.2px.
- **Font features:** `"kern" 1, "liga" 1, "dlig" 0`; `-webkit-font-smoothing: antialiased`; `text-rendering: optimizelegibility`.

**Type scale.** Values are in design px at 980. Desktop sizes are fluid: multiply by `100vw/980`.

| class   | size / line-height (px) | family                    | as vw (≥768)            |
| ------- | ----------------------- | ------------------------- | ----------------------- |
| `fs-10` | 9 / 10                  | te-20                     | `.918367vw / 1.02041vw` |
| `fs-15` | 13 / 15                 | te-20                     | `1.32653vw / 1.53061vw` |
| `fs-20` | 18 / 20                 | te-20                     | `1.83673vw / 2.04082vw` |
| `fs-25` | 23 / 30                 | te-20                     | `2.34694vw / 3.06122vw` |
| `fs-30` | 27 / 30                 | te-40 (te-20 in root.css) | `2.7551vw / 3.06122vw`  |
| `fs-40` | 36 / 40                 | te-40                     | `3.67347vw / 4.08163vw` |

- The CMS text classes (`te013.css`) use the same scale: `.s` 9/10, `.m` 13/15, default 18/20, `.l` 27/30, `.xl` 36/40.
- Each size is the line height minus 1–4px. Default weight is 100; `.wl` gives 300.
- Text is nudged down 1–7 units (`top: calc(px * n)`) so its baseline sits on the 10px grid.
- Fixed-px equivalents at 1440 wide (×1.469): 13.2/14.7, 19.1/22, 26.4/29.4, 39.7/44, 52.9/58.8.

**Text-transform**

- Utilities: `.uppercase`, `.lowercase`, CMS `.cu` and `.cl`.
- Form labels, selects and the country picker are forced lowercase.
- Small 9px labels are often UPPERCASE: "EXPLORE FIELD SYSTEM™ COMPONENTS:", "NEW! HARDENED GLASS", version "V.1.7.0".

**How they write copy**

- **Everything is lowercase, including the first word of a sentence.** Examples: "add to cart", "sold out", "back to store", "details", "explore", "buy now", "131 products", "free shipping over $120*", "notice. read this first."
- **Model codes are uppercase and use an en dash, not a hyphen:** OP–1, TX–6, EP–133 K.O. II, K.O.–SIDEKICK. Mixed forms appear too: "OP–1 field", "computer–1".
- The OP–1 field "field" mark is a private-use glyph (U+E001) in their font. It renders as a tiny outlined "field" tag.
- Tone is terse and dry: "louder, thinner and 100 times better.", "if it feels thinner. it is.", "the beauty of evolution."
- Prices are shown as "59 €". Versions are written "v.1.7.0" or "1.1.2".

---

## 2. Colour palette

**Tokens from root.css:**

```css
--white:#fff;           --te-white:#f5f5f5;      --te-black:#0f0e12;
--te-grey-100:#e5e5e5;  --te-grey-200:#ccc;      --te-grey-300:#b2b2b2;
--te-grey-500:#a1a7af;  --te-grey-600:#767676;   --te-grey-700:#7f7f7f;
--te-grey-900:#4d4d4d;  --te-grey-1000:#272727;
--te-blue:#0071bb;      --te-green:#006837;      --te-orange:#f05a24;
--te-red:#b81d13;       --te-yellow:#fab413;     --error:#c0262c;  --success:var(--te-green);
--product-background-color:#f5f5f5;
/* elsewhere */ badge purple #9a01a6; consent triangle #fdb92f; header SVG ink #121114; outline icons #c5c6cd
```

- `--te-grey-400` is referenced on input focus but never defined, which is a bug on their side. Use about `#bfbfbf`.

**Where each accent is used**

- **Blue `#0071bb`:** inline links ("visit the guide", "back to store", "update utility"), link-style buttons, toggle "on" state, and a 2px inset focus ring on search-result images.
- **Green `#006837`:** success toasts, "added" button state, the bag fill animation, and CMS inline pill buttons.
- **Orange `#f05a24`:** hover fill on guide table-of-contents rows (EP–133 guide).
- **Yellow `#fab413`:** the mobile "buy" button. The cookie-consent warning triangle uses `#fdb92f`.
- **Red `#b81d13`:** discounts, "no returns", restricted items.

**Neutrals in use**

- Pure-red `rgb(255,0,0)` spans exist on the OP–1 page, but they are empty. Treat them as leftovers, not part of the palette.
- Body text greys: `#4d4d4d` (most common on the product and guide pages), `#7f7f7f` (secondary paragraphs), `#b2b2b2` and `#e5e5e5` (on dark backgrounds).
- Dark pill buttons: `#272727`.

**Each page sets its own background and header colour.** An inline `:root{--theme-…}` block on each page sets the variables:

| page                        | page bg                        | header/nav colour                             |
| --------------------------- | ------------------------------ | --------------------------------------------- |
| home (current hero)         | `#000`                         | `#f1f2f2`                                     |
| /store                      | `#fff`                         | `#000`                                        |
| /store/<item>               | `#fff`                         | header bg `#000`, text `#fff`                 |
| /products                   | `#f5f5f5` (`rgb(245,245,245)`) | `#0f0e12`                                     |
| /products/op-1 (OP–1 field) | `#f0f0ef`                      | `#77777b`, icons `#737373`; hero bg `#d0d1d2` |
| /guides/op-1                | `#f0efea`                      | `#4d4d4d`                                     |
| /guides                     | `#4d4d4d`                      | `#b2b2b2`                                     |
| /guides/ep-133              | `#f1f2f2`                      | `#0f0e12`                                     |

**Guide rows use product colours** (from /guides; useful as a "device colour" palette):

| product                                      | colour    |
| -------------------------------------------- | --------- |
| EP–40                                        | `#00503a` |
| EP–1320                                      | `#bab496` |
| OP–XY / OB–4 / OD–11 / OR–1                  | `#0f0e12` |
| field system (TP–7, CM–15, TX–6, OP–1 field) | `#f0efea` |
| PO–80                                        | `#ff5000` |
| OP–Z                                         | `#c8c8c8` |
| PO–12                                        | `#005037` |
| PO–14                                        | `#006093` |
| PO–16                                        | `#bb3d13` |
| PO–20                                        | `#7832b4` |
| PO–24                                        | `#ff9637` |
| PO–28                                        | `#df2230` |
| PO–32                                        | `#976c3b` |
| PO–35                                        | `#a85a38` |
| PO–128                                       | `#0095dd` |
| PO–133                                       | `#c0272d` |
| M–1                                          | `#f05a24` |
| modular                                      | `#cc996c` |
| computer–1                                   | `#b2b2b2` |
| computer–2                                   | `#d5d8db` |

**OP–1 encoder colours (blue, green, white, orange) are not published anywhere.** Web searches turned up nothing authoritative. _Inferred:_ `--te-blue #0071bb`, `--te-green #006837`, `--te-white #f5f5f5` and `--te-orange #f05a24` are the brand's own versions of those four hues. Sample a photo of your own unit if you need exact values.

---

## 3. Layout

### Header (desktop)

- It is **one inline SVG**, `viewBox="0 0 980 80"`, full width. Height is 80px at 980 (`--header-height: 8.16327vw`).
- It is **`position:absolute`, not sticky**, so it scrolls away with the page. Its background is transparent by default (`--theme-bc`).
- Colour comes from `--theme-mc`, with per-icon overrides `--theme-c1…c11`.
- Variants: `data-theme-variant="fill|outline"` (outline draws icon strokes only), and a "minimode" that hides everything except the logo, which scales to 0.4.

**Header structure.** Columns sit on a 150px pitch (2 grid columns). Headings are 19.5px Thin at y≈25. Sub-links are 9px at y = 48 / 58 / 68 (10px leading).

| x   | heading                                                  | sub-links                             | icon                                                                              |
| --- | -------------------------------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------- |
| 45  | "teenage / engineering" (two-line wordmark, 19.5px thin) | —                                     | —                                                                                 |
| 195 | products                                                 | instruments / audio / designs         | pinwheel on a stick, at x≈165                                                     |
| 345 | store                                                    | visit store / cart & checkout / deals | bag with the cart count inside, x≈307                                             |
| 495 | latest                                                   | newsletter / instagram / now          | hollow 57×57 square with a 4px stroke, x≈431                                      |
| 645 | finder                                                   | guides & downloads / support / search | 2×2 cluster: download arrow, document, magnifier, dotted contact ring (x≈581–639) |

- After the columns: a block of tiny Japanese text, then the TE logo (x 817–943) with ® at x 936.
- **Hover:** the CSS has no per-link hover style. Hovering the nav spins the pinwheel with simple physics in `layout.js`: +160°/s kick, 900°/s² acceleration, 820°/s cap, exponential decay e^(−1.55t) after the pointer leaves, stopping below 4°/s. It also spins while an item is being added to the cart.

### Header (mobile, <768px)

- Fixed, black background, padding 22.5 design px.
- Cart icon on the left, menu (hamburger) icon on the right, logo centred at 10.2vw tall.
- Drop shadow `0 var(--space-xs) var(--space-xs) var(--te-black)`.
- The menu opens as a full-screen black overlay.

### Footer (desktop)

- Height 65 design px (6.63vw), padding `22.5px 45px`, transparent background, text colour `--theme-fct`.
- 12-column grid: empty span-3 | centred span-6 links | right-aligned span-3.
- Links: newsletter · retailers · store · terms · press · contact · returns, at `fs-15 thin`, with 15px gaps. They underline on hover.
- Right side: "©2026 teenage engineering".

### Footer (mobile)

- Black background with centred `fs-30` lines: "free shipping over $120*" and "14 day return policy".
- A grey-300 "join our newsletter" button.
- A link list: rows 52.5px tall with a chevron, divided by 1.5px `#272727` lines.
- Logo, then a 3-column info row at `.dim` (opacity .7): copyright / Japanese mark / "textilgatan 31, 120 30 stockholm, sweden".

### Spacing and containers

- Space tokens (desktop, design px): xs 5 · sm 10 · md 15 · lg 22.5 · xl 45. On mobile the vw values double.
- Container side padding is xl (45px) on desktop and lg on mobile. `.narrow` is 50vw max.

### Store index (/store)

- A row of lowercase category links at `fs-15`, 10px gap. Inactive links are `#767676`; the active one is `#0f0e12`. A "131 products" count sits at the far right.
- 12-column grid with 10px column gap and 22.5px row gap. **Tile sizes are mixed:** some span 6 (2 per row) and some span 3 (4 per row).
- Each tile:
  - Image well: `#f5f5f5`, height 26.53vw (260px at 980), `object-fit:contain`, radius 0 on desktop (2.55vw on mobile). No shadow.
  - Below it: name and price at 13px, left-aligned.
  - A thin "+" icon (20-unit viewBox, 1px stroke) on the right. It scales ×1.5 on hover, with a .25s transition.
- Badges are pills pinned top-right (e.g. "reduced price").

### Store product page (/store/op-1-field)

- Grid: gallery span 6 | spacer 1 | info span 4 | spacer 1.
- **Gallery:** `#f5f5f5`, square slides, thin 0.8px chevron arrows in grey-700, 5px dot pager (grey-300; active is black).
- **Info:**
  - h1 at `fs-30`, price at `fs-30`.
  - Stock line at `fs-15`, lowercase, with an 8px status dot (green or red).
  - Full-width black "add to cart" button.
  - Description at `fs-15 light` in `#4d4d4d`.
  - Bullet list of details, e.g. "dimensions: 288 x 102 x 29 mm | 11.4 x 4 x 1.2 in".
  - Links in blue: "explore", "OP–1 field guide".
- Then "accessories" and "related" sections: centred `fs-30` headings over 4-up cards. Each card is `#f5f5f5` with 22.5px padding, centred name and price, and a blue text "add to cart".

### Marketing product page (/products/op-1 = OP–1 field)

- A free-form CMS made of absolutely sized `.box` elements.
- Running order:
  - Full-bleed hero on `#d0d1d2`.
  - Centred `.xl` te-40 headline (36/40): "the beauty of evolution."
  - Model name with the field glyph.
  - Centred 18px light paragraph with hand-placed line breaks.
  - A tall centred 13px ALL-CAPS feature list.
  - Alternating full-bleed photos with 9px uppercase captions.
  - Blue discreet links: "available now. visit store".
  - A dark "certified for space." section in `#e5e5e5` and `#b2b2b2` text.
  - A 9px uppercase label bar on `#e5e5e5`.
- **Shop grid:** 3 squares per row (32.65vw each) on `#e5e5e5`, separated by hairlines `#7f7f7f`.
  - Product name: 9px `#4d4d4d`.
  - Price: right-aligned.
  - "buy now" dark pill: `#272727`, 62×24 design px, radius 14px, text 9px `#e5e5e5`.
- **Tech-specs section:** 4 columns, each 3 grid columns (215px), with a hairline `#7f7f7f` underneath.
  - Column 1: "OP–1 specifications" at `.l` te-40 (27/30).
  - Columns 2–4: `.m` light (13/15). `•` bullet lists and "key: value" lines, e.g. "impedance: 13 kOhm", "SNR: 98 dBA (typical)".

### Products index (/products)

- A vertical stack of full-bleed product photos.
- Each has only a tiny 9px label at the bottom left, coloured `#0f0e12`, `#e5e5e5` or `#b2b2b2` for contrast with the photo.

### Guides index (/guides)

- Page background `#4d4d4d`.
- Text tabs at 18px: "guides" (white, active) · "downloads" · "support portal" (`#b2b2b2`).
- Below them, a table of **full-width 30px rows, each filled with that product's colour**.
  - Columns: name (2 grid columns), small icon, "user guide" (3), language "en"/"jp" (2), version at 9px.
  - Rows are separated by hairlines `#7f7f7f`.

### Guide pages

**There is no left sidebar.** Navigation is an inline index at the top plus "back to index" links.

- **/guides/op-1:**
  - Header row: "OP–1 field" at 36px te-40 `#4d4d4d` · "portable synthesizer" · "user guide" · "ガイド" at 13px · "V.1.7.0" at 9px uppercase, right-aligned.
  - A line-drawing of the device and a "download as PDF" link.
  - "notice. read this first." centred at 36px between hairlines, then 4 columns of 9px legal text.
  - "index" at 36px with a 9px lowercase hint on the right.
  - A 2-column list of 18px discreet links.
  - Each section: a 9px right-aligned "back to index" link, then manual page spreads as images. Each spread is 37.76vw × 26.12vw, radius 10px, with a 1px `#0f0e12` border, two per row.
- **/guides/ep-133** (TechnoType):
  - The table of contents is a stack of 40px bars.
  - Chapter bars: `#231f20` background, `#e5e5e5` text at 27px, "((1)) hardware overview". TechnoType draws "((1))" as a circled numeral and the text appears in caps.
  - Sub-rows: `#d1d3d4` with a 1px `#0f0e12` bottom rule, e.g. "1.1 inputs/outputs".
  - **Hover fills the row with `#f05a24`** (`.box.hbc`, `transition: background-color .2s`).

### Borders, corners and shadows

- **Hairlines:** 1 design px (`.00102041vw`). The CMS `.bxl` border is 1px, becoming **0.5px on ≥2× screens**, and 1.5px or 0.75px on phones.
- Rule colours: `#7f7f7f` (marketing), `#e5e5e5` (store dividers and inputs), `#b2b2b2` (grid dividers).
- **Corners on desktop are almost always square (0):** buttons, fields, tiles, modals, checkboxes, swatches.
  - Exceptions: pills (9999px) for badges, "buy now" and "view cart"; search overlay 18px; toasts 10px; guide spreads 10px; CMS inline buttons 2px.
  - Mobile uses rounder tiles (2.55vw).
- **Almost no shadows.** The only ones:
  - toasts: `rgb(0 0 0/.5) 0 2px 8px`
  - mobile header and search field
  - CMS inline button: inset `0 -1px 0 rgba(0,0,0,.3)`

---

## 4. Components

**Buttons** (`button.css`)

```css
.button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: 0 1em;
  height: calc(50 / 980 * 100vw); /* md; sm=35, lg=65 design px */
  background: #0f0e12;
  color: #f5f5f5;
  border-radius: 0;
  font-size: var(--fs-20);
}
.button:hover:not(:disabled) {
  opacity: 0.7;
}
.button:disabled {
  background: #b2b2b2;
  color: #f5f5f5;
}
```

- Colour variants: black, blue, grey (`#e5e5e5` background with `#4d4d4d` text), success (green), error.
- `.as-link` variant: transparent background, blue text, underline on hover.
- Minimum click area: 48px (`.a11y-clickarea::after`).

**Links**

- Inside CMS pages, links are underlined by default.
- `.discreet` links have no underline until hover. `.inconspicuous` links never underline.
- Accent links use `#0071bb`.

**Badges**

- Pill shape, padding `.5em .75em`, `fs-10` on desktop.
- Variants: black/white, white/black, yellow `#fab413` with black text, purple `#9a01a6`, and outline (1px black).

**Forms**

- Inputs: white background, 1px `#e5e5e5` border, radius 0, padding 10px, font 13px, line-height 1.5em, placeholder `#7f7f7f`.
- The floating label shrinks to `fs-10` when focused or filled. Focus removes the outline and changes the border colour.
- Invalid state uses the error red.
- Select: lowercase text, chevron with stroke `#7f7f7f`.
- Checkbox: 20px square with a 2px `#e5e5e5` border. When checked it fills black with a `#f5f5f5` check mark.
- Toggle: 44×20 design px. Track `#ccc`, white knob. When on, the track turns blue and the knob slides 24px.
- Quantity stepper: 20px square cells; the ± buttons are `#e5e5e5`, the value cell is white.

**Option selectors**

- Size/option chips have a 1px black border. Hover or checked inverts them (black background, white text).
- Swatches are square on desktop (30 design px) with a 5px centre dot when selected.
- Out-of-stock items use **diagonal hatching**: `repeating-linear-gradient(-45deg, #fff 0 2px, #b2b2b2 2px 4px)` at design-px scale.

**Spec tables** (size guide, `store-slug.css`)

- Text `#a1a7af`. Cells right-aligned, nowrap, with a hairline `#e5e5e5` top border and padding `.5em 0 .5em .75em`.
- Row headers are left-aligned in `#4d4d4d`. The selected column is shown in `#0f0e12`.

**Prices**

- `.price` is nowrap. Discounted prices are `#767676` with a line-through.
- Prices fade in from opacity 0 over .5s ease-out once loaded.

**Cart**

- Cart-item thumbnails are 75 design px on `#e5e5e5`.
- When an item is added, a fixed bag slides up at the bottom right (`transform .2s ease-in`) with a green fill. The bag icon "bulges" (scale 1 → 1.25 → 1 over .25s).
- Mobile add-to-cart toast: black, with a pill "view cart" button.

**Modal**

- White, radius 0, 50vw wide on desktop. Backdrop `rgba(0,0,0,.7)`. Close icon 14 design px.

**Search overlay**

- Background `#000000e6` with a 4px backdrop blur, 420 design px wide, radius 18px.
- Input background `rgba(255,255,255,.1)` with radius 11px.
- Results: 4-up image grid on `#f5f5f5`, radius 8px.

**Spinner**

- 15 design px ring with a 2px border, black and white, 1s linear rotation.

**Marquee**

- `--mrq-duration:12s`, linear and infinite. It respects `prefers-reduced-motion`.

**Cookie consent**

- An SVG **yellow warning triangle** (`#fdb92f`) with a black hand icon, fixed at the bottom left, 30vw tall, `aspect-ratio 1/.89`.
- Buttons: an outline pill "settings" and a black pill "accept all", with 10–13px text.
- Fades in over a `rgba(0,0,0,.3)` backdrop.

**Image treatment**

- Products are photographed on light grey (`#f5f5f5`) with `object-fit:contain`. No frames or shadows.
- Marketing pages use full-bleed, edge-to-edge photography.

**Monospace**

- None on the main site. The "technical" feel comes from tiny Univers text, version strings and spec lines. TechnoType appears only in the EP guides.

**Opacity utility**

- `.dim{opacity:.7}` is the standard secondary-text treatment.

---

## 5. What makes it look like teenage engineering

1. Huge photos next to **tiny text**: 9–13px labels, all in thin or light Univers. Never bold, no letter-spacing.
2. **Lowercase everywhere.** The only uppercase is model codes with en dashes (OP–1) and 9px label caps.
3. **The whole layout scales as one object.** Everything is in vw units based on a 980px design and a strict 12-column grid (65px columns, 10px gutters, 45px margins) with a 10px vertical rhythm.
4. **Square corners, 0.5–1px hairlines, almost no shadows,** and mostly neutral backgrounds. Each page has its own background colour.
5. The **header is a drawing**: a pinwheel that spins on hover, a bag that shows the cart count, an empty square, a technical icon cluster, Japanese text, and the ® mark.
6. **Colour comes from the products** (the coloured guide rows), with very sparing accents: blue for links, green for success, orange for hover, yellow for warnings.
7. **Technical, manual-like details:** "v.1.7.0" version strings, "key: value" spec lines, numbered chapters "((1))" and "1.1", "back to index" links, "notice. read this first.", bilingual EN/JP labels.
8. **Interactions are restrained:** hover usually means opacity .7, an underline, a 1.5× scale on the "+" icon, or a colour fill (orange on guide rows). Motion is short and functional (.15–.25s), with one playful exception: the pinwheel's physics.

**On conflicting sources:** a third-party design write-up ([blakecrosley.com](https://blakecrosley.com/guides/design/teenage-engineering)) gives a "TE-Regular / SF Mono" font stack. The site's actual CSS contradicts it, so treat that write-up as unreliable.

**Sources:**

- https://teenage.engineering/
- https://teenage.engineering/store
- https://teenage.engineering/store/op-1-field
- https://teenage.engineering/products
- https://teenage.engineering/products/op-1
- https://teenage.engineering/guides
- https://teenage.engineering/guides/op-1
- https://teenage.engineering/guides/ep-133
- CSS bundles under https://teenage.engineering/assets/ (filenames in the method note above)
