# 05 · Reddit r/synthesizers

- **发在哪里**：https://www.reddit.com/r/synthesizers/ 。搜索结果里提到这个版块有每周的 "Self-Promotion Roundup" 帖（二手信息，**未核实**）；如果属实，就发到那个帖里，正文压缩成三行
- **时间：第二波，发布后 3 到 6 周。** 你现在没有带发言历史的 Reddit 账号；一个账号的第一个帖子就是自己的项目，几乎一定被当成垃圾信息过滤。先用账号在相关讨论里正常参与几周（真实地回答问题，只有项目正好能回答时才提到，并说明是自己做的），再发
- **规则核实：未核实。** 2026-12-11 Reddit 拒绝了自动读取（规则页返回登录墙）。发帖前在网页上读侧栏、规则和置顶帖，确认：是否允许自我推广、是否有每周展示帖、是否禁止 AI 生成的内容、对账号的要求
- **角度**：这个版块的人不一定有 OP–1，讲"浏览器里能弹的完整合成器 + 能当 MIDI 控制器驱动硬件"

---

**标题**

I made a free browser recreation of the OP-1 field, including the 4-track tape, and it doubles as a MIDI bridge to the real one

**正文**

It's a re-implementation in Web Audio, built from the official manual (every gesture tracked in a public table; all 329 a browser can do work). You can play it with the computer keyboard, record to the 4-track tape, use the sequencers and LFOs, and export the tape as WAV stems.

If you own a field: connect it over USB and the browser version sends notes, CC and clock to it, or follows its clock.

There's also a generator that writes 4-track songs in ten styles and a show mode that performs them on the virtual device, which is mostly just fun to watch.

Play: https://iweslie.github.io/field-laboratory/
Code (MIT): https://github.com/iWeslie/field-laboratory

Not an emulator and not affiliated with TE; it won't sound exactly like the hardware. Feedback on how the engines sound compared to the real thing is very welcome.

[图 `02-home-3d-zoom.png`]
