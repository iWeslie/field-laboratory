# 05 · Reddit r/synthesizers

- **发在哪里**：https://www.reddit.com/r/synthesizers/
- **建议时间**：T+2（2026-12-17 周四）22:00 北京时间
- **发布前还缺**：发帖前读版块规则（很多大版块有每周自我推广帖或要求 flair）；如果规则只允许在指定帖里发，就改发到那个帖里，正文压缩成三行
- **规则核实：未核实**（Reddit 拒绝自动抓取）
- **角度**：这个版块的人不一定有 OP–1，讲"浏览器里能弹的完整合成器 + 能当 MIDI 控制器驱动硬件"

---

**标题**

I made a free browser recreation of the OP-1 field, including the 4-track tape, and it doubles as a MIDI bridge to the real one

**正文**

It's a re-implementation in Web Audio, built from the official manual (every gesture tracked in a public table: 329/329). You can play it with the computer keyboard, record to the 4-track tape, use the sequencers and LFOs, and export the tape as WAV stems.

If you own a field: connect it over USB and the browser version sends notes, CC and clock to it, or follows its clock.

There's also a generator that writes 4-track songs in ten styles and a show mode that performs them on the virtual device, which is mostly just fun to watch.

Play: https://iweslie.github.io/field-laboratory/
Code (MIT): https://github.com/iWeslie/field-laboratory

Not an emulator and not affiliated with TE; it won't sound exactly like the hardware. Feedback on how the engines sound compared to the real thing is very welcome.

[图 `02-home-3d-zoom.png`]
