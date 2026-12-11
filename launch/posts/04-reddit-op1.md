# 04 · Reddit r/OP1

- **发在哪里**：https://www.reddit.com/r/OP1/
- **时间：第二波，发布后 3 到 6 周。** 你现在没有带发言历史的 Reddit 账号；一个账号的第一个帖子就是自己的项目，几乎一定被当成垃圾信息过滤。先用账号在相关讨论里正常参与几周（真实地回答问题，只有项目正好能回答时才提到，并说明是自己做的），再发
- 建议时段：北京时间 22:00（= 美东 09:00），发完守 2 小时
- **规则核实：未核实。** 2026-12-11 Reddit 拒绝了自动读取（规则页返回登录墙）。发帖前在网页上读侧栏、规则和置顶帖，确认：是否允许自我推广、是否有每周展示帖、是否禁止 AI 生成的内容、对账号的要求
- **形式**：图片帖（3 到 4 张截图）+ 正文；链接放正文
- **注意**：和 op-forums 受众重叠，文字要重写，不要原样复制。草稿可参考，但请改成你自己的口吻；如果版块禁止 AI 生成的内容，就只把它当事实清单，自己写

---

**标题**

I rebuilt the OP-1 field in the browser from the manual, and it can play my real one over USB MIDI (free, open source)

**图片**（按顺序）

1. `docs/media/screens/02-home-3d-zoom.png`（3D 设备特写）
2. `docs/media/screens/07-screen-tape.png`（tape 模式）
3. `docs/media/screens/16-perform-show-running.png`（演出模式）
4. `docs/media/screens/23-device-midi-monitor.png`（MIDI 监视器）

**正文**

I wanted a field I could poke at from any computer, so I went through the 1.7.0 guide gesture by gesture and rebuilt it in the browser. All 329 of the manual's behaviours that a browser can do work: tape with lift/drop/split, the sequencers, LFOs, drum kits, mixer, sampling, radio.

Two extras:

- plug in your field and the virtual one drives it over MIDI (notes, CC, clock), or follows its clock
- a composer that writes 4-track songs laid out like the tape (T1 drums … T4 lead) and a show mode that performs them on the virtual device

Try it: https://iweslie.github.io/field-laboratory/
Code (MIT): https://github.com/iWeslie/field-laboratory

What it's not: an emulator. No TE firmware or samples, so it won't sound identical. Not affiliated with TE.

If you have a field handy, I'd really like to hear where it behaves differently from yours. The rows I'm least sure about are marked "inferred" in the parity table.
