# field laboratory 发布计划

生成日期：2026-12-11 · 仓库：iWeslie/field-laboratory · 状态：未发布（仓库已公开，0 star；在线 Demo https://iweslie.github.io/field-laboratory/）

> 假设：本次没有询问你的目标和受众，按默认处理：目标是"作品集 + 真实用户"，受众"中英两边"，"没有现成受众"。如果你在某个平台已有粉丝，把该平台提到首发第一位。

## 1. 结论

这是一个小众但有明确人群的视觉型网页应用：OP–1 field 用户和写 Web Audio 的开发者。原来最大的短板是没有在线 Demo（两个同类浏览器复刻都有，Show HN 规则也要求能直接试用），**现已上线：https://iweslie.github.io/field-laboratory/**。首发波是 **op-forums.com 的 OP–1 field 版块** 和 **Show HN**，第二天 **r/OP1**，然后是中文渠道。建议发布日 **2026-12-15（周二）**，你需要当晚 21:00 到次日 00:30（北京时间）在线。最大的风险是"又一个浏览器 OP–1"的观感（同版块 11 月已有 Omage-1），以及"是不是 AI 写的"这个问题，两者的回答都已预写。

- **一句话卖点（英文）**：A playable OP–1 field in the browser, rebuilt from the manual, that can also drive the real one over Web MIDI.
  - 备选 1（技术向，HN / r/WebAudio）：An OP–1 field re-implemented in Web Audio and three.js, with every gesture in the manual tracked and tested.
  - 备选 2（玩家向，Reddit / X）：Play an OP–1 field in any browser, and plug in yours to play along.
- **一句话卖点（中文）**：在浏览器里复刻了一台能弹的 OP–1 field，还能用 Web MIDI 直接控制真机。
- **数字或对比画面**：**329 / 329**：官方手册（固件 1.7.0）的 329 个操作全部实现。复现方法：看 [`docs/parity.md`](../docs/parity.md) 的对照表（每行写了手册页码和实现方式），`npm test` 跑 14 个测试文件。其中 15 行标了 _(inferred)_（手册没写清，按推断实现），帖子里如实写明。另一个可复现数字：运行时依赖 7 个（`package.json`）。
- **项目类型**：T1 视觉应用（兼有 T3 的技术读者）· **受众**：两边 · **目标**：两者
- **预期**：一周内**几十到一两百 star**（小众领域、没有现成受众、发布顺利时的常见区间）；如果 Show HN 上了首页，**几百到一千左右**；帖子没人看到时个位数，这是最常见的结果，不代表项目不行。依据：HN 上 TE 相关话题历来有分（"OP-1 field" 289 分、"TX-6" 434 分、2026-03 "PO-32 acoustic modem" 148 分），但 Show HN 方差极大；同类浏览器复刻 te-op1-field 目前 9 star，op1emu 61 star。

## 2. 只有你能做的事

按先后顺序：

- [x] **同意开启 GitHub Pages 并修改仓库 About**：2026-12-11 已同意并执行完毕
- [ ] **上传分享预览图**（2 分钟）：仓库 Settings → General → Social preview → 上传 `launch/social-preview.png`（只能网页操作）
- [ ] **填写帖子里的 [需你确认]**（20 分钟）：起因、个人经历、`replies.md` 第 1 条"是不是 AI 写的"的如实回答。这些只有你知道，我不替你编
- [ ] **发布前给 3 到 5 个真实的人试用**（12-12 到 12-14，各 10 分钟）：最好有一两个有 OP–1 field 的朋友。只请他们试用和提意见，不请他们 star 或去任何平台点赞
- [ ] **发布前一天拿真机过一遍连接流程**（20 分钟）：按 README 的 "Connect an OP–1 field" 走一遍，确认在线 Demo 上 MIDI 能连（截图里的 MIDI 端口是模拟的，真机这一步只有你能验证）
- [ ] **发布前在 Reddit 上读 r/OP1、r/synthesizers、r/WebAudio 的规则**（10 分钟）：工具读不到 Reddit，规则未核实
- [ ] **发布日按第 5 节顺序发帖并守帖**（12-15 21:00 到 00:30 北京时间，约 3.5 小时）
- [ ] **T+1 到 T+3 发跟进波**（每天约 1 小时）
- [ ] **小红书竖版图组**（30 分钟）：按 `launch/demo-script.md` 的表把横图放进 3:4 画布加大字

## 3. 审计结果

对照总清单 A 到 D。已合格的合并在最后一行。

| 编号  | 检查项                                                                                   | 状态             | 说明                                                                                                                                                                                                                                                            |
| ----- | ---------------------------------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1/D3 | 在线体验                                                                                 | 已修复           | 在线 Demo 已上线：https://iweslie.github.io/field-laboratory/。首页、子页面直链（`/compose`、`/fx/cwo`）和 10 个效果器的 AudioWorklet 都已在浏览器里验证加载。子页面直链返回 HTTP 404 但页面正常显示（GitHub Pages 单页应用的常见做法），所以帖子里只贴首页链接 |
| B2    | About 描述                                                                               | 已修复           | 改为 "A playable OP-1 field synth in your browser: …"（普通连字符，加了 "synth"）                                                                                                                                                                               |
| B3    | Topics                                                                                   | 已修复           | 14 个：去掉 `music`、`vite`，加 `webaudio`、`midi`、`audioworklet`、`sequencer`                                                                                                                                                                                 |
| B4    | 主页链接                                                                                 | 已修复           | 主页填了 https://iweslie.github.io/field-laboratory/                                                                                                                                                                                                            |
| B5    | Social preview                                                                           | 已做好，待你上传 | `launch/social-preview.png`，1280×640，用的是我们自己的 3D 渲染，右上角写了"与 TE 无关"                                                                                                                                                                         |
| B6    | Release                                                                                  | 已修复           | 已发 v0.1.0 Release，说明取自 CHANGELOG 0.1.0 一节                                                                                                                                                                                                              |
| C1    | README 首屏                                                                              | 已修复           | 徽章从 7 个减到 4 个（加了真实的 CI 状态）；首屏加了"在浏览器里直接玩"链接、两行安装命令和"与 TE 无关"声明                                                                                                                                                      |
| C4    | 为什么不用现成的                                                                         | 已修复           | 新增 "How it compares / 和同类项目的区别"：如实介绍 op1emu、te-op1-field，说明本项目的不同                                                                                                                                                                      |
| C6    | 诚实的边界                                                                               | 已修复           | 新增 "Status and limits / 现状和限制"：v0.1、对照 1.7.0 手册（真机最新固件据论坛为 1.7.6，未核实）、不是模拟器、MIDI 只支持电脑 Chrome / Edge                                                                                                                   |
| A5    | 贡献入口                                                                                 | 已修复           | 新增 issue 模板（bug、功能请求），bug 模板带"浏览器 / 是否连真机 / 手册条目"                                                                                                                                                                                    |
| A2    | 敏感信息                                                                                 | 合格             | 扫描了当前文件和历史（唯一的提交）：没有密钥、gmail、本机路径。提交邮箱是 GitHub noreply。                                                                                                                                                                      |
| A3    | 能从零跑起来                                                                             | 合格             | 2026-12-11 新克隆 → `npm ci` → `npm run build` → `npm test`（14 个文件）全部通过                                                                                                                                                                                |
| 其余  | A1 许可证 MIT、A4 整洁、A6 作者信息、B1 仓库名、C2 截图 25 张、C3 安装、C5 双语、C7 结尾 | 合格             | 仓库名已定为 field-laboratory，不改                                                                                                                                                                                                                             |

**我已经直接改好的**：

- `README.md`、`README.zh-CN.md`：首屏、对比一节、现状和限制一节、徽章精简
- `src/App.tsx`、`vite.config.ts`、`.github/workflows/pages.yml`：GitHub Pages 支持（本地开发不受影响）
- `.github/ISSUE_TEMPLATE/`：bug 和功能请求模板
- `launch/`：本计划、10 份帖子草稿、预写回复、图组顺序、分享预览图及其源文件
- `CHANGELOG.md`：记录以上改动

**你同意后已执行的**（2026-12-11，对公开仓库的修改）：

```bash
# 1. 开启 GitHub Pages（来源：GitHub Actions），并触发第一次部署
gh api -X POST repos/iWeslie/field-laboratory/pages -f build_type=workflow
gh workflow run pages.yml -R iWeslie/field-laboratory

# 2. About：描述、主页、topics
gh repo edit iWeslie/field-laboratory \
  --description "A playable OP-1 field synth in your browser: auto-composer, live show mode and a Web MIDI bridge to the real device. React, three.js, Web Audio." \
  --homepage "https://iweslie.github.io/field-laboratory/"
gh repo edit iWeslie/field-laboratory --remove-topic music,vite --add-topic webaudio,midi,audioworklet,sequencer

# 3. 发 v0.1.0 Release，说明取自 CHANGELOG
gh release create v0.1.0 -R iWeslie/field-laboratory --title "v0.1.0" --notes-file <CHANGELOG 0.1.0 一节>

# 4.（执行时发现、你另行同意）去掉个人博客仓库 iWeslie.github.io 上已失效的自定义域名 weslie.me，
#    否则所有项目页都会跳到打不开的 weslie.me。改回：在该仓库 Settings → Pages 重新填域名
echo '{"cname": null}' | gh api -X PUT repos/iWeslie/iWeslie.github.io/pages --input -
```

## 4. 推广路线

顺序的理由：受众最精准、规则最明确的 op-forums 先发，拿到有真机的人的反馈；同一晚发 Show HN，因为 HN 是唯一可能带来大量开发者流量的地方，且美西早上是它的高峰；r/OP1 与 op-forums 受众重叠，隔一天并重写；中文渠道放第二、三天；长尾在一周后。首发控制在两个渠道，保证你守得住。

打分：受众 0–3 · 素材 0–3 · 规则 0–2 · 成本 0–2。

| 顺位 | 渠道                                                   | 波次        | 受众 | 素材 | 规则 | 成本 | 总分 | 理由                                                                                                                                                      | 规则是否已核实                             |
| ---- | ------------------------------------------------------ | ----------- | ---- | ---- | ---- | ---- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 1    | op-forums.com · OP–1 field 版块                        | 首发        | 3    | 3    | 2    | 2    | 10   | 正是目标用户；近期同类帖有人看："OP-1 Origin Emulator"（11-26）2477 次浏览，Omage-1（11-16）228 次浏览 6 回复，"OPUS" 改装套件 6066 次浏览                | 是（guidelines 页：不禁自荐，禁交叉发帖）  |
| 2    | Show HN                                                | 首发        | 2    | 2    | 2    | 2    | 8    | TE 话题在 HN 历来有分（OP-1 field 289、TX-6 434、PO-32 modem 148）；"WebMIDI sequencer for hardware synths" Show HN 43 分。素材 2 分是因为必须有在线 Demo | 是（showhn.html）                          |
| 3    | Reddit r/OP1                                           | 首发（T+1） | 3    | 3    | 1    | 2    | 9    | 受众精准，图片帖合适；规则读不到，按 1 分计                                                                                                               | **否**                                     |
| 4    | X 图片串                                               | 跟进        | 1    | 2    | 2    | 2    | 7    | 没有现成粉丝；作用是给别人一个可转发的东西                                                                                                                | 是（无特殊限制）                           |
| 5    | Reddit r/synthesizers                                  | 跟进        | 2    | 2    | 1    | 2    | 7    | 合成器玩家多，但不一定有 OP–1                                                                                                                             | **否**                                     |
| 6    | Reddit r/WebAudio / r/webdev Showoff Saturday          | 跟进        | 2    | 2    | 1    | 2    | 7    | 技术角度；r/webdev 只在周六允许展示（未核实）                                                                                                             | **否**                                     |
| 7    | V2EX 分享创造                                          | 跟进        | 1    | 2    | 2    | 2    | 7    | 中文开发者；但节点里普通开源工具帖常零回复                                                                                                                | 部分（节点存在、用于作品展示；总规则未读） |
| 8    | 即刻                                                   | 跟进        | 1    | 2    | 2    | 2    | 7    | 独立开发氛围，讲过程比讲功能好                                                                                                                            | **否**（圈子需你在 App 内确认）            |
| 9    | 小红书                                                 | 跟进        | 2    | 2    | 1    | 1    | 6    | TE 设备在小红书有设计爱好者受众（未核实）；需要做竖版图，站外链接受限                                                                                     | **否**                                     |
| 10   | awesome-te、HelloGitHub、阮一峰周刊、JavaScript Weekly | 长尾        | 2    | 1    | 2    | 2    | 7    | awesome-te 已核实无 star 门槛，OP-1 节有 "Tools & software" 且已收录多个浏览器工具                                                                        | awesome-te 是；其余否                      |

**不建议的渠道**：

- **Product Hunt**：面向买产品的普通用户，一个需要特定硬件才能发挥全部功能的爱好者项目在那里没有受众；而且产品名里的商标容易被误读成官方产品。
- **在 TE 官方渠道或给 TE 员工发私信**：与对方没有直接关系，像蹭品牌，也可能引来不必要的商标关注。
- **同一天在多个 Reddit 版块发同一篇**：会被当成刷屏，且 op-forums 明确禁止交叉发帖。
- **视频平台（YouTube、B 站）**：你已决定不做视频。

**热点关联**：无可诚实关联的强事件。查过：TE 12-02 发布了 EP/BC-1 CD 播放器、12-08 发布 K.O.–PEDAL 固件更新，都与 OP–1 field 无关；一篇报道称 12-10 到 12-17 有 OP–1 field 七五折促销，但 TE 官网的特价页（12-11 读取）上没有 OP–1 field，不采用；论坛称 12-07 发布了 OP–1 field 固件 1.7.6（未在官网核实），这对我们是一条限制（只对照了 1.7.0），不是卖点。圣诞前后会有人收到 OP–1 field 当礼物，op-forums 可能更活跃，这是把发布日放在 12 月中旬而不是拖到 1 月的一个理由。

## 5. 发布清单

`P0` 必做，`P1` 应做，`P2` 可选。括号里是执行者。

### 发布前（12-11 到 12-14）

- [x] `P0` 开启 GitHub Pages 并部署（你同意 → agent 执行）— Show HN 和 awesome-te 都要求能直接试用；完成标准：`https://iweslie.github.io/field-laboratory/` 能打开，直接访问 `/field-laboratory/compose` 这样的子页面也能打开，效果器（AudioWorklet）能出声
- [x] `P0` Demo 链接写进 README 首屏、About 主页和全部帖子（agent）— 首屏要有"点一下就能玩"
- [x] `P0` 修改 About 描述和 topics（你同意 → agent）— 见第 3 节命令；完成标准：仓库页显示新描述和 14 个 topics
- [ ] `P1` 上传分享预览图（你）— 链接贴到任何地方时显示的就是它；完成标准：把仓库链接贴到聊天软件里能看到这张图
- [ ] `P0` 填写帖子里所有 [需你确认]（你）— 起因和"是否 AI 写的"必须是你的真话；完成标准：`grep -r "需你确认" launch/posts` 无结果
- [ ] `P1` 3 到 5 个真实用户试用（你）— 提前发现"打不开、看不懂"；完成标准：至少 3 条具体反馈，处理完
- [ ] `P0` 用真机验证在线 Demo 的 MIDI 连接（你）— 截图里的端口是模拟的；完成标准：在线 Demo 上点 connect，真机能收到音符和时钟
- [x] `P1` 打 v0.1.0 Release（你同意 → agent）— 有 Release 才显得"可以用了"；完成标准：Release 页有说明
- [ ] `P0` 读 r/OP1、r/synthesizers、r/WebAudio 的规则（你）— 工具读不到；完成标准：每个版块要不要 flair、能不能自荐都清楚，不允许的从计划里划掉

### 发布日（T = 2026-12-15 周二，北京时间）

- [ ] `P0` 21:00 发 op-forums：草稿见 `posts/01-op-forums.md`
- [ ] `P0` 22:30 发 Show HN：草稿见 `posts/02-show-hn.md`，发完立刻自己发第一条评论
- [ ] `P0` 22:30 到 00:30 守 HN 和 op-forums，回复草稿见 `posts/replies.md`；没有超过一小时未回的提问
- [ ] `P1` 评论里报的 bug 当天修掉并回复"已修复"（agent 修，你回复）

### 发布后三天（T+1 到 T+3）

- [ ] `P0` 12-16 22:00 发 r/OP1：`posts/03-reddit-op1.md`
- [ ] `P1` 12-16 23:00 发 X 图片串：`posts/04-x.md`
- [ ] `P1` 12-17 12:00 发 V2EX：`posts/07-v2ex.md`
- [ ] `P1` 12-17 20:30 发即刻：`posts/08-jike.md`
- [ ] `P1` 12-17 22:00 发 r/synthesizers：`posts/05-reddit-synthesizers.md`
- [ ] `P1` 12-18 20:00 发小红书：`posts/09-xiaohongshu.md`
- [ ] `P2` 12-18 或 12-19 发 r/WebAudio / r/webdev：`posts/06-reddit-webaudio.md`
- [ ] `P1` 每天记录 star 数和流量来源（agent）：`gh api repos/iWeslie/field-laboratory/traffic/popular/referrers`，数据只保留 14 天，记进第 8 节
- [ ] `P1` 新 issue 24 小时内回复（你，agent 可起草）

### 长尾（T+4 到 T+14）

- [ ] `P1` 提 awesome-te PR：`posts/10-long-tail.md`
- [ ] `P1` 投 HelloGitHub、阮一峰周刊：`posts/10-long-tail.md`
- [ ] `P2` 投 JavaScript Weekly / Frontend Focus：`posts/10-long-tail.md`
- [ ] `P2` 把真机验证过的 _(inferred)_ 行更新进 `docs/parity.md`，作为二次发布的素材（agent，需要你提供真机结果）
- [ ] `P1` 12-29 复盘（agent）：更新第 8 节，决定是否换角度重发

## 6. 帖子草稿索引

| 顺位 | 渠道                  | 文件                              | 语言 | 发布前还缺什么                |
| ---- | --------------------- | --------------------------------- | ---- | ----------------------------- |
| 1    | op-forums.com         | `posts/01-op-forums.md`           | 英文 | Demo 链接                     |
| 2    | Show HN               | `posts/02-show-hn.md`             | 英文 | Demo 链接；起因一句           |
| 3    | r/OP1                 | `posts/03-reddit-op1.md`          | 英文 | Demo 链接；读版块规则         |
| 4    | X                     | `posts/04-x.md`                   | 英文 | Demo 链接；起因一句           |
| 5    | r/synthesizers        | `posts/05-reddit-synthesizers.md` | 英文 | Demo 链接；读版块规则         |
| 6    | r/WebAudio / r/webdev | `posts/06-reddit-webaudio.md`     | 英文 | Demo 链接；确认结尾的问题属实 |
| 7    | V2EX                  | `posts/07-v2ex.md`                | 中文 | Demo 链接；起因一句           |
| 8    | 即刻                  | `posts/08-jike.md`                | 中文 | Demo 链接；个人经历和发现     |
| 9    | 小红书                | `posts/09-xiaohongshu.md`         | 中文 | 竖版图组；个人经历            |
| 10   | 长尾投稿              | `posts/10-long-tail.md`           | 中英 | Demo 链接；部分投稿入口需核实 |
| —    | 预写回复              | `posts/replies.md`                | 英文 | 第 1 条需你如实填写           |

## 7. 红线自查

- [x] 没有买 star、互刷、马甲、拉票的安排（试用邀请只请人提意见，不请人 star 或点赞）
- [x] 帖子里的每个数字都能复现（329/329 和 15 行 inferred 见 `docs/parity.md`；14 个测试文件见 `npm test`；7 个运行时依赖见 `package.json`）
- [x] 帖子如实说明了项目状态和限制（不是模拟器、声音不完全相同、只对照 1.7.0、MIDI 只支持电脑 Chrome / Edge）
- [ ] 每个目标社区的自我推广规则都已核实：op-forums、Show HN、awesome-te 已核实；Reddit 三个版块、即刻、小红书、V2EX 总规则、HelloGitHub 和周刊入口**未核实**，已在第 4 节标出
- [x] 所有对外动作都等你确认（帖子由你本人发；仓库设置的修改在第 3 节等你同意）
- [x] 与 teenage engineering 无关的声明在 README 首屏、结尾和每篇帖子里；所有图片是自己的渲染，不用 TE 原图

## 8. 复盘（发布后填写）

| 日期 | star | 访问量 | 主要来源 | 备注 |
| ---- | ---- | ------ | -------- | ---- |
| T    |      |        |          |      |
| T+1  |      |        |          |      |
| T+3  |      |        |          |      |
| T+7  |      |        |          |      |
| T+14 |      |        |          |      |

- 有效的：
- 无效的：
- 评论里指出的真实问题：
- 下一步：是否换角度重发。备选角度：① 技术文章"把一本手册变成 329 行的规格表"再投 HN；② 真机验证完 inferred 行后，以"现在和真机逐条对过了"为由在 op-forums 原帖更新
