# 02 · Show HN

- **发在哪里**：https://news.ycombinator.com/submit
- **建议时间**：发布日 T（2026-12-15 周二）22:30 北京时间（= 06:30 美西）。发完后两小时必须在线（到 00:30）
- **发布前还缺**：**在线 Demo 必须已上线**（Show HN 规则要求别人能直接试用，"easy for users to try your thing out, ideally without barriers"）；链接填 Demo 地址还是仓库地址二选一，建议填 Demo，第一条评论里放仓库
- **规则核实（2026-12-11 读过 https://news.ycombinator.com/showhn.html）**：必须是本人做的、本人在场讨论；不能是落地页；不要请朋友点赞或评论；标题以 "Show HN" 开头
- **依据**：HN 上 TE 相关话题历来不错（"OP-1 field" 289 分、"TX-6" 434 分、2026-03 "PO-32 acoustic modem and synth implementation" 148 分）；同类 "Show HN: I built a WebMIDI sequencer to control my hardware synths"（2025-12）43 分。Show HN 方差很大，多数帖子没人看到
- **风险**：首个提交带 "Co-Authored-By: Claude"，评论很可能问"是不是 AI 写的"。回复见 `replies.md` 第 1 条，**措辞需要你按实际情况确认**

---

**标题**（80 字符以内）

Show HN: Field Laboratory – a playable OP-1 field in the browser, with Web MIDI

**链接**

https://iweslie.github.io/field-laboratory/

**第一条评论（你自己发）**

Hi HN. Field Laboratory is a browser re-implementation of teenage engineering's OP–1 field (a portable synth / 4-track tape machine), plus an auto-composer and a "show mode" that performs songs on the virtual device. Code: https://github.com/iWeslie/field-laboratory (MIT, React + three.js + Web Audio, no backend).

[需你确认：一两句真实的起因，例如 "I own a field and wanted …"]

A few things that were interesting to build:

- **Parity as a spec.** I turned the official manual into a table of 329 gestures and tracked each one to done, with tests for the tape, sequencers, LFOs, mixer and MIDI sync. The table is in docs/parity.md; rows the manual leaves ambiguous are marked "inferred".
- **One action type for everything.** A key press on the SVG device, a click on the three.js device and a cue in a scripted performance are the same `DeviceAction`. The dispatcher draws it, and a lookahead scheduler sends it to the Web Audio engine and, if a real OP–1 field is plugged in, out over Web MIDI. That is what lets the same song play on screen and on the hardware in sync.
- **The 3D screen is live.** The device display is a canvas drawn every frame and used as a texture on the three.js model.
- **Offline render.** Tape takes render on an OfflineAudioContext and export as per-track WAV stems.

Limitations: it's a re-implementation, not an emulator (no firmware or samples), so it won't sound identical to the hardware; Web MIDI needs Chrome or Edge on a computer; it is checked against the fw 1.7.0 manual. Not affiliated with teenage engineering.

I'd love feedback on the architecture (the single-action dispatcher), and from anyone with a field: where does it behave differently from yours?
