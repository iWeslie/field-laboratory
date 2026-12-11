# OP–1 field control geometry

measured from the line drawing at the top of te's OP–1 field user guide (inline svg, viewBox `0 0 890 332`).
use these as the coordinate system for `src/device/layout.ts` (draw our own art on this grid — do not
copy te's svg). the device is a 17 × 6 grid of ~47-unit cells.

## frame

- outer body: x 8, y 11, w 866, h 310, rx 15 (the aluminium unibody outline)
- inner control plate: x 22, y 25, w 801, h 283, rx 4
- right of the plate (x ≈ 823–874) is the side area: a thin "+"-ish crosshair mark at mid height and a
  small usb-c/port nub on the right edge (rect x 837, y 286, w 23, h 11, rx 2 — the "field" tag).
- unit cell: 47 × 47, cells drawn with rx 4 and 1px stroke.
- column x origins (17 cols): 22, 69, 116, 163, 210, 257, 304, 351, 398, 445, 492, 540, 587, 634, 681, 728, 775
- row y origins (6 rows): 25, 72, 119, 166, 213, 260 (plate bottom 307)

## row a+b (y 25–119, two rows tall)

| control                        | rect          | notes                                                                                        |
| ------------------------------ | ------------- | -------------------------------------------------------------------------------------------- |
| speaker grille                 | 22,25 94×94   | dot matrix (~10×10 dots)                                                                     |
| volume knob + small square key | 116,25 94×47  | black filled circle (volume) at left half, rounded square (x171 y33 30×30 rx8) at right half |
| row b small key 1              | 116,72 47×47  | speech-bubble / lasso icon (help)                                                            |
| row b small key 2              | 163,72 47×47  | metronome icon                                                                               |
| screen                         | 210,25 188×94 | black oled, 2:1                                                                              |
| encoder 1 (blue)               | 398,25 94×94  | big round knob centred in cell, two concentric rings + dark centre                           |
| encoder 2 (green)              | 492,25 94×94  |                                                                                              |
| encoder 3 (white)              | 587,25 94×94  |                                                                                              |
| encoder 4 (orange)             | 681,25 94×94  |                                                                                              |
| top-right key 1                | 775,25 47×47  | pen/mic icon                                                                                 |
| top-right key 2                | 775,72 47×47  | "COM"                                                                                        |

## row c (y 119, h 47) — 17 keys

x: 22 synth (waveform "∿") · 69 drum (circle w/ dot) · 116 tape (two reels "oo") · 163 mixer ("M"/faders) ·
210 T1 ("1" large numeral) · 257 T2 · 304 T3 · 351 T4 ·
398 key 1 (sub "IN") · 445 key 2 ("OUT") · 492 key 3 · 540 key 4 · 587 key 5 · 634 key 6 ·
681 key 7 ("M1") · 728 key 8 ("M2") · 775 sequencer ("∴" dots)

## row d (y 166, h 47)

- 22 lift (↑ arrow into tray) · 69 drop (↓) · 116 split (scissors)
- black-key strip from x 163 to 822. segments (w): 163 (71), 233 (47), 281 (71), 351 (71), 422 (71), 492 (71),
  563 (47), 610 (71), 681 (71), 751 (71). each black key is a raised filled circle in the strip.
  10 black keys in groups 3 · 2 · 3 · 2 → the keyboard starts on F.

## rows e+f (y 213–307)

- left column, row e (y 213): 22 record (●) · 69 play (▶) · 116 stop (■)
- left column, row f (y 260): 22 left/octave-down (←) · 69 right/octave-up (→) · 116 shift
- white keys: 14 keys, each 47 × 94, x = 163, 210, 257, 304, 351, 398, 445, 492, 540, 587, 634, 681, 728, 775
  (white keys are tall pill-shaped key caps inside the cell).
- keyboard: 24 keys F → E (two octaves). key index 0 = lowest F.
