# 10 · V2EX 分享创造：材料包（由你本人撰写）

> V2EX 明确要求不要发 AI 生成的内容（https://www.v2ex.com/about ，2026-12-11 读过）。所以这里只给事实和结构，**标题和正文请你自己写**，不要粘贴生成的文字。

## 发帖前确认

- **发在哪里**：https://www.v2ex.com/go/create （分享创造节点，用于作品展示；2026-12-11 读过，没有额外的发帖门槛）
- **时间**：中文跟进波，op-forums 锚点帖发出后 3 到 7 天，工作日 12:00 或 20:00 北京时间
- **账号**：你目前没有 V2EX 账号。注册页（https://www.v2ex.com/signup ，2026-12-11 读过）写明 2024 年 6 月后用 Google 注册的新账号需要邀请码才能激活；用 GitHub 或 Twitter 注册是否需要邀请码，页面没说（**未核实**）。新账号能否马上发帖**未核实**
- **其他规则**：FAQ 欢迎发布自己的新作品，但反对"注册账号只为发自己网站的链接"；主题发出 5 分钟后不能再编辑，发前检查好
- **预期**：节点里普通开源工具帖常常零回复。这个渠道主要是长尾和被搜到

## 标题的写法（请自己写）

- 直白：说清是什么，可以带 [开源] 前缀
- 不用夸张词

## 正文要覆盖的几件事（用你自己的话）

1. 起因：只有你知道 <需你确认>
2. 它是什么：浏览器里能弹的 OP–1 field 复刻，能用 Web MIDI 控制真机，能自动作曲和演出
3. 对国内用户的用处：没有真机也能先在浏览器里摸清 OP–1 field 的操作；有真机的可以当 MIDI 控制器和作曲工具
4. 现状和不足（见下方事实）
5. 用了 AI 工具的事如实说明 <需你确认>

## 可以引用的事实

- 在线试用：https://iweslie.github.io/field-laboratory/ ；仓库：https://github.com/iWeslie/field-laboratory （MIT）
- 本地运行：`git clone https://github.com/iWeslie/field-laboratory.git && cd field-laboratory && npm install && npm run dev`
- 对照官方手册（固件 1.7.0）：浏览器能做到的 329 个操作全部实现，另有 23 个只有硬件能做，标为 n/a；对照表在 `docs/parity.md`
- 功能：SVG 和 three.js 3D 两种设备；合成器、鼓组、4 轨 tape（lift / drop / split / 撤销）、mixer、sequencer、LFO；Web MIDI 发音符、CC、时钟，也能跟随真机时钟；自动作曲（10 种风格）和演出模式；tape 离线渲染成每轨 WAV
- 技术：React 19 + three.js + Web Audio，没有后端，7 个运行时依赖
- 不足：v0.1，用的人还少；15 条手册没写清的行为是推断的；是行为复刻不是模拟器，声音不完全一样；MIDI 需要电脑上的 Chrome / Edge；对照的是 1.7.0，12-01 发布的 1.7.6 还没跟进
- 与 teenage engineering 无关，纯爱好者项目
