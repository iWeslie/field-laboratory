# 01 · op-forums.com（OP–1 field 版块）

- **发在哪里**：https://op-forums.com/c/op-1-field/33 （OP–1 field 分类，新建 topic）
- **建议时间**：发布日 T（2026-12-15 周二）21:00 北京时间（= 14:00 欧洲中部 / 05:00 美西），发完守 1 小时，之后每隔几小时回看
- **发布前还缺**：在线 Demo 已上线（GitHub Pages）；把 `https://iweslie.github.io/field-laboratory/` 换成真实地址
- **规则核实（2026-12-11 读过 https://op-forums.com/guidelines）**：没有禁止自我推广，没有账号门槛；要求"别发错分类""别在多个 topic 交叉发同一内容"。所以只发这一帖，后续更新都回复在同一帖里
- **注意**：同分类里 2026-11-16 有人发了 "Omage-1: an unofficial OP-1 Field homage that runs in your browser"（AI 生成的复刻），帖子里先说清楚和它的区别，语气友好

---

**标题**

field laboratory: an open-source OP–1 field you can play in the browser, and that plays your real one over MIDI

**正文**

Hi all. I've been building a browser version of the field for a while and it is finally in a state I'm happy to share.

**Try it:** https://iweslie.github.io/field-laboratory/ (Chrome or Edge on a computer for MIDI; everything else works in any browser)
**Code:** https://github.com/iWeslie/field-laboratory (MIT)

![the 3D device](https://raw.githubusercontent.com/iWeslie/field-laboratory/main/docs/media/screens/02-home-3d-zoom.png)

What it is:

- **The device itself**, rebuilt row by row from the fw 1.7.0 guide: synth engines, 7 sequencers, 6 LFOs, 14 drum kits, 4-track tape with lift / drop / split and undo, mixer, master, sampling, FM radio, vocoder, tuner. I kept a table of every gesture in the manual and what the virtual device does: 329 of 329 rows work. The table is public: https://github.com/iWeslie/field-laboratory/blob/main/docs/parity.md
- **A bridge to the real one.** Plug your field in over USB and the same key presses, encoder turns and songs go out as MIDI notes, CC and clock. It also follows the field's clock and plays notes coming from it.
- **A composer and a show mode.** Pick a style (lo-fi tape, boom bap, deep house, city pop, ambient…), it writes a 4-track song laid out like the field's tape (T1 drums, T2 bass, T3 chords, T4 lead), and show mode "performs" it on the virtual device: mode switches, encoder moves, tape tricks.

![show mode](https://raw.githubusercontent.com/iWeslie/field-laboratory/main/docs/media/screens/16-perform-show-running.png)

How it differs from the other browser fields people have shared here (Omage-1, te-op1-field): those are lovely to play with; this one is meant to behave like the manual says, is covered by tests, and talks to the hardware. It is not an emulator: no TE firmware, samples or artwork, the engines are written from the manual and by ear, so it will not sound identical.

Where I'd really value this forum's help: 15 behaviours the manual leaves open are marked _(inferred)_ in the parity table. If you have a field next to you and a minute, telling me "the real one does X here" is the most useful feedback I can get. Also: I checked against the 1.7.0 guide, so anything 1.7.x changed is not in yet.

Not affiliated with teenage engineering, just a fan.
