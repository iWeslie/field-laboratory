# 03 · Reddit r/OP1

- **发在哪里**：https://www.reddit.com/r/OP1/
- **建议时间**：T+1（2026-12-16 周三）22:00 北京时间（= 09:00 美东）
- **发布前还缺**：Demo 已上线；发帖前**在 Reddit 网页上读一遍 r/OP1 侧边栏规则和置顶帖**，看是否要求 flair、是否限制自我推广
- **规则核实：未核实。** 2026-12-11 用工具读取 Reddit 失败（Reddit 拒绝自动抓取），规则需要你发帖前亲自看
- **形式**：图片帖（3 到 4 张截图）+ 正文；链接放正文
- **注意**：和 op-forums 那篇受众重叠，文字要重写，不要原样复制

---

**标题**

I rebuilt the OP-1 field in the browser from the manual, and it can play my real one over USB MIDI (free, open source)

**图片**（按顺序）

1. `docs/media/screens/02-home-3d-zoom.png`（3D 设备特写）
2. `docs/media/screens/07-screen-tape.png`（tape 模式）
3. `docs/media/screens/16-perform-show-running.png`（演出模式）
4. `docs/media/screens/23-device-midi-monitor.png`（MIDI 监视器）

**正文**

I wanted a field I could poke at from any computer, so I went through the 1.7.0 guide gesture by gesture and rebuilt it in the browser. 329 of the manual's 329 behaviours work: tape with lift/drop/split, the sequencers, LFOs, drum kits, mixer, sampling, radio.

Two extras:

- plug in your field and the virtual one drives it over MIDI (notes, CC, clock), or follows its clock
- a composer that writes 4-track songs laid out like the tape (T1 drums … T4 lead) and a show mode that performs them on the virtual device

Try it: https://iweslie.github.io/field-laboratory/
Code (MIT): https://github.com/iWeslie/field-laboratory

What it's not: an emulator. No TE firmware or samples, so it won't sound identical. Not affiliated with TE.

If you have a field handy, I'd really like to hear where it behaves differently from yours. The rows I'm least sure about are marked "inferred" in the parity table.
