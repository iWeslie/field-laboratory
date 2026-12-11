# 06 · Reddit r/WebAudio（或 r/webdev 的 Showoff Saturday）

- **发在哪里**：https://www.reddit.com/r/WebAudio/ ；r/webdev 只在周六的 Showoff Saturday 允许展示作品（**未核实，发前看规则**），最近的周六是 2026-12-19
- **建议时间**：T+3（2026-12-18 周五）或 2026-12-19 周六 22:00 北京时间
- **规则核实：未核实**（Reddit 拒绝自动抓取）
- **角度**：技术实现，面向写 Web Audio / three.js 的开发者

---

**标题**

Field Laboratory: a full OP-1 field re-implementation in Web Audio + three.js (open source)

**正文**

I've been building a browser version of teenage engineering's OP–1 field and open-sourced it (MIT). Some Web Audio bits that might interest this sub:

- ten effects written as AudioWorklets (a BBD-style delay, a phaser, a spring reverb, a granular "phone" pitch shifter…), each with its own animated device screen
- a lookahead scheduler that feeds the same events to the Web Audio engine and to Web MIDI, so the virtual device and a connected hardware unit stay in sync
- offline rendering of the 4-track tape on an OfflineAudioContext, exported as per-track WAV stems
- the device screen is a 2D canvas used as a live texture on a three.js model

Play: https://iweslie.github.io/field-laboratory/
Code: https://github.com/iWeslie/field-laboratory — architecture notes in docs/ARCHITECTURE.md

Happy to go into any of it. I'd especially like opinions on worklet parameter smoothing; I'm not sure I got it right.

[需你确认：最后一句是否属实，不属实就换一个你真想问的问题]
