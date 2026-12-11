# OP-1 field MIDI implementation (firmware 1.7.x, checked 2026-10-14)

**Main source:** the official "midi reference" table on the web guide at https://teenage.engineering/guides/op-1#midi-reference. It was added with firmware 1.7.0 (2026-04-29) and is still current at **1.7.3 (2026-05-26)** per https://teenage.engineering/downloads/op-1/field. This table is only on the web page. It is not in the PDF guide (1.7.0 REV 10: https://assets.teenage.engineering/_img/69f248938d433104c4dd1846_original.pdf). Facts marked **[unverified]** come from community reports, from code reading, or from my own inference.

---

## 1. Port names (USB / BLE)

- **USB:** The field is a class-compliant USB MIDI device and also a USB MIDI host. It enumerates as **"OP-1"**, the same name as the original OP-1:
  - A macOS Audio MIDI Setup screenshot of the field shows the device as "OP-1": https://www.elektronauts.com/t/op-1-field/172653/3050
  - The README of a field-specific Ableton Live script says to pick input **'OP-1'**: https://github.com/tacoe/OP1field
  - On Linux/ALSA the original OP-1 shows up as "OP-1 IN 1" in Zynthian: https://github.com/zynthian/zynthian-ui/pull/552
  - **[unverified]** Whether Windows or Linux add a suffix for the field. Match on `/OP[-–]?1/i`.
- **Telling a field apart from an original OP-1 by name:** you can't. Both are "OP-1". Use the SysEx Identity Request (section 5) and check for SKU **TE002AS002**. That model number is printed in the field guide.
- **BLE MIDI:** Turn on "advertise BLE MIDI" in the COM screen (shift + output key, then press the **blue** encoder) (1.7.0 guide, p.57).
  - **[unverified]** The advertised BLE name. Nothing I found states it.
  - On macOS a BLE device has to be paired in Audio MIDI Setup → Bluetooth before Chrome can see it.

## 2. Notes, channels, tracks, ranges

**What the official table says:**

| Message        | Channel | Function                                                    |
| -------------- | ------- | ----------------------------------------------------------- |
| Note on        | 1–16    | Plays the synth or drum note; velocity 1–127 is honoured    |
| Note off       | 1–16    | Releases the note                                           |
| Pitch bend     | 1–16    | Synth pitch bend, 0–16383 (bend range not documented)       |
| Program change | 1–16    | 0–7 = synth slots 1–8; 8–15 = drum slots 1–8 (new in 1.7.0) |

**No per-track note channels.** The field plays one instrument at a time. Notes always play the currently active synth or drum sound. The four tape tracks are audio only.

- Sound On Sound: "only one instrument can be active at a time" (https://www.soundonsound.com/reviews/teenage-engineering-op-1-field).
- Users have asked for per-track MIDI channels and been told it doesn't fit the device's tape-based design (https://www.elektronauts.com/t/op-1-field/172653?page=269).
- **The only per-channel track addressing is the mixer:** CC 7, 9 and 10 on **channels 1–4 = tracks 1–4**.
- **No firmware version has added per-track note channels.**

**Channel setting:**

- **Before 1.7:** COM → T1 "midi" page. Blue = midi channel (in and out), ochre = clock, gray = notes, orange = "other" (modwheel and other CC). Source: 1.6.0 guide p.61, https://assets.teenage.engineering/_img/69414b094b4b8519058eaf0b_original.pdf
- **1.7.0 and later:** moved to COM → T1 sys → midi. The guide calls it "outgoing midi channel".
- **Is the input channel filtered or omni? [unverified]**
  - The 1.7 table lists notes on "1–16".
  - But a user ran two OP-1Fs from Logic, each set to a different channel, and they responded separately (https://op-forums.com/t/31706). That suggests incoming notes are filtered to the configured channel.
  - Older user reports also say "make sure tx and rx channels are the same" (https://op-forums.com/t/24075, https://op-forums.com/t/25571).
  - **Safest approach:** set the field to channel 1. Send notes, program changes and the "any channel" CCs on channel 1. Use channels 1–4 only for CC 7/9/10, and channels 1–8 only for CC 102.

**Drum note mapping:**

- A drum kit has 24 slots, one per key (https://support.teenage.engineering/hc/en-us/articles/22915841113244).
- The keyboard runs F to E over two octaves.
- TE's own drum-utility code maps an incoming note to a slot as `slot = (note − 5) % 24` (https://teenage.engineering/apps/drum-utility, assets/index.js). So **note 53 = slot 1 and 76 = slot 24**, which fits the default octave being **53–76** (F3–E5 when middle C = C4 = 60).
- **[unverified on hardware]**:
  - Only the "middle octaves" trigger the field's drums from external MIDI, and the octave shift doesn't apply to external notes (https://op-forums.com/t/23378).
  - A user mapped Launchkey pads starting at "F2". In Novation/Ableton naming (C3 = 60) that is 53 (https://op-forums.com/t/23082).
  - Treat 53–76 as the drum window and confirm with a sweep.

**Synth range:**

- The keyboard is 24 keys F–E. At octave 0 it plays 53–76 **[inferred]**.
- External notes are accepted over a wide range. One original-OP-1 user says it is limited to about ±4 octaves **[unverified]** (https://op-forums.com/t/1786).
- 1.2.7 added "support full external midi range in arpeggio sequencer".

**Polyphony:** not officially documented.

- Spec sheets say 6 voices, carried over from the original OP-1.
- A user hit voice stealing in the drum sampler at the 9th note (about 8 voices) (https://op-forums.com/t/22632/26).
- **[uncertain]** Plan for 6 or fewer.

## 3. Clock and transport

**Tempo sync modes** (tempo screen, ochre encoder; 1.7.0 guide p.52–53):

- **free:** no sync sent or received.
- **beat match:** internal master clock; the field _sends_ clock.
- **midi sync:** follows external clock "if detected".
- **PO sync / 1/16 sync:** sync pulse on the audio output.

**Following external clock:**

- Use **midi sync**. When the "link" indicator is orange and clock-in is enabled, tape speed follows the external clock (added in 1.3.2).
- Incoming **Start** = start tape playback, **Continue** = continue, **Stop** = stop tape, **Song Position** = set sequencer position (official table).
- Transport only responds in midi sync mode. One user's "Start not working" after 1.7.0 turned out to be the unit sitting in beat match (https://op-forums.com/t/31619).
- 1.4.2: an **armed** tape recording starts on external MIDI Start.

**SPP (1.7.0):**

- New "SPP ORIGIN" setting: **tape** (the pre-1.7 behaviour) or **loop in**.
- The field sends SPP when you jump with shift + arrows.
- Expect external Start/record to reset the tape to its origin (https://op-forums.com/t/31635, https://op-forums.com/t/31691).

**Built-in sequencers:** they start and stop on incoming **note on/off**, not on MIDI Start. An external note behaves like a key press and triggers the active sequencer. This was reported on the original OP-1 and very likely still applies (https://op-forums.com/t/1786).

- **Disable the field's sequencer** if you are sending raw notes.

**Clock over BLE:**

- Outgoing clock over BLE since 1.6.0; "clock out" allowed for BLE devices since 1.6.7.
- 1.7.0 "improve[d] support for incoming MIDI transport over BLE".
- Incoming BLE MIDI is still reported to drop out after about a minute and leave notes hanging (https://op-forums.com/t/31604). **Use USB.**

## 4. CC

### 4a. CCs the field receives (1.7.0 and later; older firmware ignores them, see https://op-forums.com/t/31623)

| CC           | Ch              | Function                                                                            | Value                     |
| ------------ | --------------- | ----------------------------------------------------------------------------------- | ------------------------- |
| 7 / 9 / 10   | 1–4 = track 1–4 | mixer volume / mute / pan                                                           | 0–127 / ≥64 muted / 0–127 |
| 46–49        | any             | synth: engine params 1–4 (T1). Drum: active key pitch, loop in, loop out, play mode | 0–127                     |
| 50–53        | any             | synth envelope A/D/S/R. Drum: attack, gain, release, smooth                         | 0–127                     |
| 54–57        | any             | patch FX params 1–4                                                                 | 0–127                     |
| 58–61        | any             | patch LFO params 1–4                                                                | 0–127                     |
| 62 / 63      | any             | randomize / reset active patch                                                      | ≥64                       |
| 64           | any             | sustain pedal (works for locally played notes too since 1.7.3)                      | ≥64 down                  |
| 70–73        | any             | master FX params 1–4                                                                | 0–127                     |
| 74–77        | any             | master compressor params 1–4                                                        | 0–127                     |
| 78           | any             | tape record level                                                                   | 0–127                     |
| 79           | any             | octave                                                                              | <64 down, ≥64 up          |
| 80           | any             | tempo                                                                               | see formula below         |
| 81           | any             | metronome level                                                                     | 0–127                     |
| 82 / 83      | any             | tape previous / next bar                                                            | ≥64                       |
| 84 / 85      | any             | tape jump to start / end                                                            | ≥64                       |
| 86 / 87 / 88 | any             | set loop in / set loop out / toggle loop                                            | ≥64                       |
| 90 / 91 / 92 | any             | master EQ low / mid / high                                                          | 0–127                     |
| 93           | any             | mode select                                                                         | <64 synth, ≥64 drum       |
| 102          | 1–8 = slot 1–8  | sound slot select                                                                   | ≥64                       |
| 104 / 105    | any             | tape stop / tape play                                                               | ≥64                       |
| 123          | any             | all notes off                                                                       | –                         |

**CC 80 tempo values:**

- 0–5 → 40–50 BPM (2-BPM steps: `40 + 2v`)
- 6–120 → 52–166 BPM (`v + 46`)
- 121–127 → 168–180 BPM (`168 + 2(v − 121)`)

**Not on the list:**

- tape **record**, track select (T1–T4), rewind / fast-forward, solo
- which encoder or page the UI is showing

FF/RW confirmed missing: https://op-forums.com/t/31706.

**CC 1–4:** still only reach the instrument through the **MIDI LFO**. Press shift + T4 on a patch and assign 4 destinations (1.7.0 guide p.31). The MIDI LFO takes over that patch's LFO slot. Mod wheel = CC 1 through it.

**Encoders cannot be turned remotely:** there is no "remote encoder" CC. Use 46–61 and 70–77 instead.

### 4b. CCs the field sends

**Normal (OP-1) mode:** sends notes (with velocity since keyboard velocity arrived in 1.3.2), sequencer notes, clock, Start/Stop and SPP.

- **[unverified]** CC output from the encoders in this mode. None is documented, and users found nothing in the manual (https://op-forums.com/t/22798).

**CTRL mode** (COM, T2 = "makes your OP-1 field a midi controller keyboard"):

- Shift + encoders set the channel (1–16), encoders relative/absolute, and whether the arrow keys send CC or shift octave (1.7.0 guide p.57, p.61).
- Relative encoders send **1 = clockwise, 127 = counter-clockwise**. Absolute sends 0–127.

**Original OP-1 CTRL-mode CC table** (channel 1). Source: TE/Imaginando 2012 Live script, https://github.com/pcppcp/op1/blob/live-9/op1/consts.py. The last column checks it against the 2025 field script https://github.com/tacoe/OP1field.

| Control                                             | CC                | Same on field?                                                 |
| --------------------------------------------------- | ----------------- | -------------------------------------------------------------- |
| Encoders blue / green(ochre) / white(gray) / orange | 1 / 2 / 3 / 4     | yes                                                            |
| Encoder push                                        | 64 / 65 / 66 / 67 | **conflict:** field script uses 66–69 (0x42–0x45) **[verify]** |
| Help (speech bubble) / metronome                    | 5 / 6             | yes                                                            |
| Mode keys synth / drum / tape / mixer               | 7 / 8 / 9 / 10    | yes                                                            |
| T1–T4                                               | 11–14             | **[unverified on field]**                                      |
| Up arrow (lift) / down arrow (drop) / scissors      | 15 / 16 / 17      | yes                                                            |
| Sound keys 1–3                                      | 50 / 51 / 52      | 52 confirmed                                                   |
| Sound keys 4–8                                      | 21–25             | **[unverified on field]**                                      |
| Sequencer key                                       | 26                | yes (field script calls it "ARP")                              |
| Rec / play / stop                                   | 38 / 39 / 40      | yes                                                            |
| Left / right arrow                                  | 41 / 42           | **[unverified on field]**                                      |
| Shift                                               | 43                | **[unverified on field]**                                      |
| Mic (input) / COM                                   | 48 / 49           | yes                                                            |

Buttons send 127 on press and 0 on release.

**Original OP-1 receive implementation** (https://support.teenage.engineering/hc/en-us/articles/360023510434-OP-1-original-and-midi):

- Note on/off and pitch bend: sent and received.
- Velocity: received; sent fixed at 127.
- CC 1–4: received only, through the MIDI LFO.
- Clock, SPP, transport: sent and received.
- Default channel 1 (https://teenage.engineering/guides/op-1/original/song-rendering-and-connectivity).
- No MIDI thru.

**What carries over to the field:** all of the above, plus BLE, USB host, the 1.7 CC/PC table and SPP origin.

## 5. SysEx and other remote control

**No documented SysEx for remote control.** The firmware does answer the **Universal Identity Request** `F0 7E 7F 06 01 F7`. TE's web updater, which works with the device running normally, relies on it (https://teenage.engineering/apps/update, assets/index-*.js). The reply is 17 bytes:

- `F0 7E <id> 06 02 00 20 76 …`
- TE manufacturer ID is `00 20 76`.
- SKU is built as `TE{b8|b9<<7:3d}AS{b10|b11<<7:3d}`. For the field that gives **TE002AS002**.

**TE's proprietary SysEx** frame is `F0 00 20 76 <id> 40 <flags|reqId> <reqId> <cmd> … F7`. Commands are GREET = 1 (returns metadata such as `os_version`, `serial`, `sku`), ECHO = 2 and DFU = 3. **This is the firmware-update protocol. Don't send DFU commands.** Web MIDI needs `{sysex:true}` for any of this.

**MIDI settings menu (1.7.0+):**

- **COM → T1 sys → midi:** outgoing channel; clock, notes and "other" filters (in / out / both / off); SPP origin.
- **COM → T1 sys → monitor:** MIDI monitor, new in 1.7.0. The guide describes it for connected USB devices; whether it shows traffic from a computer host is **[unverified]**.
- **COM → T3 list:** per-device clock / notes / other settings.
- **COM → T2:** CTRL mode.
- **COM → T4:** MTP / disk mode.
- **COM screen, orange encoder:** turns USB charging on/off (helps with USB noise).
- **Before 1.7:** settings were shift + metronome, and MIDI was COM → T1 (https://op-forums.com/t/31619).

Since 1.6.9, transport messages are grouped with "clock", not "other". CCs and program changes need "other" set to **in** or **both**.

## 6. Gotchas for an auto-performance app

1. **Monotimbral.** The field can't play drums and synth at the same time over MIDI. To build a song, switch with CC 93 or program change (0–7 synth, 8–15 drum) and layer onto tape tracks one after another.
2. **No MIDI record-arm or track-select CC.** The user has to arm the track and select T1–T4 on the device. MIDI Start then begins an armed recording (1.4.2). An automated multi-track flow needs a manual step per layer.
3. **Settings needed:** firmware **1.7.0 or later** for the CC/PC table; MIDI notes and "other" set to in/both; clock in plus **midi sync** mode if the browser is the clock master.
4. **Avoid feedback loops.** If both directions are set to "both", the field echoes messages back. A user's sync failures were a MIDI loop (https://op-forums.com/t/31691). Set "out" or "off" on whatever you don't need.
5. **Don't flood it.** 1.6.9 fixed a freeze from large amounts of incoming USB MIDI. Throttle CC streams to roughly 100 msgs/s or less per parameter **[my heuristic]**.
6. **Turn off the field's sequencer** when sending raw notes; otherwise incoming notes trigger it. Users also report the arpeggiator and endless sequencer misbehaving with external MIDI on 1.7.3 (https://op-forums.com/t/31691).
7. **Velocity** is honoured on input (1.2.5 tweaked the drum velocity response). Velocity 0 = note off.
8. **Timing:** clock jitter and offsets have been reported in the past. 1.2.5, 1.2.7 and 1.7.0 all list sync fixes. Use USB (not BLE), send SPP before Continue, and expect Start to reset to the SPP origin.
9. **Browser:** Web MIDI works in Chrome and Edge. Safari has no Web MIDI.

## Recommended Web MIDI recipe

1. Find the port by name `/OP[-–]?1/i`. Optionally confirm with the Identity Request (SKU TE002AS002).
2. Set the field to channel 1, clock in, notes in, other in, and midi sync mode.
3. Per section: send PC (or CC 93) to pick the sound, then sound-design CCs 46–61 and 70–77/90–92.
4. Use CC 7/9/10 on channels 1–4 for the mixer and CC 80 for tempo, or send clock directly.
5. Drive tape with CC 84/105/104, or with SPP + Start/Stop/Continue.
6. Play drum notes in 53–76.
