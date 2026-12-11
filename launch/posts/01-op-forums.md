# 01 · op-forums.com（锚点）

- **发在哪里**：https://op-forums.com/c/op-1-field/33 （OP–1 field 分类，新建 topic）。只发这一帖，之后的更新都回复在同一帖里
- **建议时间**：发布日 T，北京时间 21:00（= 欧洲中部 14:00、美东 08:00）。发完守 2 小时
- **发布前还缺**：
  - 注册 op-forums 账号并**等管理员审批**（站点开启了人工审批，时间未知，所以要最先做）
  - 审批后先在别人的帖子里留几条真实的评论，不要让第一帖就是自己的项目
  - 把下面的草稿改成你自己的口吻，并填好 [需你确认]
- **规则核实（2026-12-11）**：
  - https://op-forums.com/guidelines 只要求"不要发垃圾内容"，没有专门的自我推广条款；https://op-forums.com/tos 禁止发广告或拉客。所以写成"我做了个东西、想听真机用户的意见"，不要写成推销
  - 新账号（TL0）每帖最多 **1 张**图或 1 个视频、不能传附件；链接数上限未公开（**未核实**），所以正文只放 2 个链接
  - 论坛没有禁止 AI 内容的条款，但社区态度要看下一条
- **最大风险（2026-12-11 读过帖子）**：同分类 2026-11-16 的 "Omage-1"（作者说明是让 AI 照手册做的浏览器复刻）反响冷淡：7 帖、230 次浏览，有人问"做这个有什么意义"，今天还有人回帖嘲讽 vibe coding。另一方面，2026-04 的 "OP-1 Origin Emulator" 作者公开说用了 vibe coding，15 帖、2479 次浏览，反响偏正面。差别在于给了真机用户实际用处。所以：
  - **在正文里主动说明用了 AI 工具**（第一个提交的署名里就有 Claude，藏不住，被别人翻出来更糟）
  - 重点放在对真机用户有用的地方：Web MIDI 控制真机、逐条对照手册、请真机用户核对 15 条推断行为
- **可以诚实关联的时事**：12-10 到 12-17 有 OP–1 field 打折（gearnews 报道，只提到 Thomann；TE 官方店是否参加**未核实**），会有新机主；12-01 发布了固件 1.7.6（本项目对照的是 1.7.0，正文里如实写）

---

**标题**

field laboratory: an open-source OP–1 field you can play in the browser, and that plays your real one over MIDI

**正文**

Hi all. I've been building a browser version of the field for a while and it is finally in a state I'm happy to share.

**Try it:** https://iweslie.github.io/field-laboratory/ (Chrome or Edge on a computer for MIDI; everything else works in any browser)
**Code:** https://github.com/iWeslie/field-laboratory (MIT)

![the 3D device](https://raw.githubusercontent.com/iWeslie/field-laboratory/main/docs/media/screens/02-home-3d-zoom.png)

What it is:

- **The device itself**, rebuilt row by row from the fw 1.7.0 guide: synth engines, 7 sequencers, 6 LFOs, 14 drum kits, 4-track tape with lift / drop / split and undo, mixer, master, sampling, FM radio, vocoder, tuner. I kept a table of every gesture in the manual and what the virtual device does: all 329 rows a browser can do work (23 hardware-only rows, like Bluetooth clock and USB disk mode, are marked n/a). The table is `docs/parity.md` in the repo.
- **A bridge to the real one.** Plug your field in over USB and the same key presses, encoder turns and songs go out as MIDI notes, CC and clock. It also follows the field's clock and plays notes coming from it.
- **A composer and a show mode.** Pick a style (lo-fi tape, boom bap, deep house, city pop, ambient…), it writes a 4-track song laid out like the field's tape (T1 drums, T2 bass, T3 chords, T4 lead), and show mode "performs" it on the virtual device: mode switches, encoder moves, tape tricks.

How it differs from the other browser fields people have shared here (Omage-1, te-op1-field): those are lovely to play with; this one is meant to behave like the manual says, is covered by tests, and talks to the hardware. It is not an emulator: no TE firmware, samples or artwork, the engines are written from the manual and by ear, so it will not sound identical.

Where I'd really value this forum's help: 15 behaviours the manual leaves open are marked _(inferred)_ in the parity table. If you have a field next to you and a minute, telling me "the real one does X here" is the most useful feedback I can get. Also: I checked against the 1.7.0 guide, so anything 1.7.x changed is not in yet.

[需你确认：一两句如实说明你怎么用了 AI 工具、自己做了什么。例如你自己定方向、对照手册、拿真机核对、审代码。]

Not affiliated with teenage engineering, just a fan.
