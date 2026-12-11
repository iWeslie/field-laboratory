<div align="center">

# field laboratory

**在浏览器里就能弹的 OP–1 field，外加自动作曲、现场演出模式，以及通往真机的 Web MIDI 桥。**

[English](README.md) · [简体中文](README.zh-CN.md)

[![license: MIT](https://img.shields.io/badge/license-MIT-1f1f1d.svg)](LICENSE)
[![ci](https://github.com/iWeslie/field-laboratory/actions/workflows/ci.yml/badge.svg)](https://github.com/iWeslie/field-laboratory/actions/workflows/ci.yml)
[![manual parity: 329 done, 0 missing](https://img.shields.io/badge/manual%20parity-329%20done%20%C2%B7%200%20missing-e55337.svg)](docs/parity.md)
![no backend](https://img.shields.io/badge/backend-none-4d6d8b.svg)

<img src="docs/media/screens/01-home-3d-device.png" alt="field laboratory：首页的 3D OP–1 field" width="100%">

<sub>独立的爱好者项目，与 teenage engineering 无关。React 19 · three.js · Web Audio · Web MIDI。</sub>

</div>

<sub>状态：早期（v0.1），MIT 许可。电脑上的现代浏览器都能玩；要通过 Web MIDI 连接真机 OP–1 field，需要电脑上的 Chrome 或 Edge。本地开发需要 Node 22。</sub>

**[▶ 在浏览器里直接玩](https://iweslie.github.io/field-laboratory/)**：不用安装，也不需要 OP–1。或者在本地运行：

```bash
git clone https://github.com/iWeslie/field-laboratory.git && cd field-laboratory
npm install && npm run dev        # → http://localhost:5178 · 不需要 OP–1
```

---

## 亮点

- **照着手册重建了一整台乐器。** 官方 OP–1 field 手册（固件 1.7.0）里的每个操作都逐条对照过：浏览器能做到的 **329 条全部可用**（另有 23 条只有硬件能做，标为 n/a）。
  包括合成引擎、7 种 sequencer、6 种 LFO、14 套鼓组、带 lift / drop / split 和撤销的 4 轨 tape、mixer、master、
  采样、FM 收音机、vocoder、amp、调音器、MIDI ctrl 模式。
- **两台设备，一个大脑。** 清晰的 SVG 版和实时 three.js 3D 版共用同一套输入层和分发器。可以缩放、旋转、按键、拧旋钮，
  屏幕是贴在 3D 机身上的实时纹理。
- **会作曲。** 选一种风格（lo-fi tape、boom bap、synthwave、deep house、techno、ambient drift、city pop、
  drum & bass、chiptune、glitch），带种子的确定性生成器会写出一首 4 轨歌曲，正好对应 OP–1 的 tape：
  T1 鼓 · T2 贝斯 · T3 和弦 · T4 主旋律。
- **会演出。** 演出模式把歌曲变成一份编排好的 cue 脚本：屏幕上的设备跟着音乐切模式、拧旋钮、玩 tape 技巧，
  配旁白字幕，还有十个一键宏（tape stop、滤波扫频、stutter、riser、drop……）。
- **能驱动真机。** 用 USB 连上 OP–1 field，同样的动作会以 MIDI 音符、CC、program change 和时钟发出去；
  也能跟随外部时钟，接收音符直接发声。
- **能渲染导出。** tape 上的 take 在 `OfflineAudioContext` 里离线渲染，导出为每轨 WAV 分轨加一条总混音，打包成 zip。
- **小而干净。** 运行时只有 7 个依赖，没有后端，没有追踪，所有数据都留在你的浏览器里。

## 和同类项目的区别

喜欢这台乐器的人不少，下面这些项目也值得了解：

- **[op1emu](https://github.com/op1emu/op1emu)** 直接运行初代 OP–1 的原厂固件（本地运行，或编译成 WebAssembly 在浏览器里跑）。
  它最忠实于原机，但需要你从自己的 OP–1 导出 NAND 镜像，而且模拟的是初代 OP–1，不是 field。
- **浏览器里的复刻作品**，比如 [te-op1-field](https://github.com/mitchivin/te-op1-field)，是很好玩的 field 交互习作：
  琴键、音源、磁带都能用。

field laboratory 的目标不一样：它是一份**有测试、有文档的行为复刻**（手册里每一条都记在
[`docs/parity.md`](docs/parity.md)，14 个测试套件），同时能**通过 Web MIDI 驱动真机 OP–1 field**，还会**为它作曲和演出**。
不使用也不需要 teenage engineering 的固件、采样或美术素材。

## 截图

<table>
<tr><td width="50%"><img src="docs/media/screens/02-home-3d-zoom.png" alt="放大后的 3D 设备：可旋转、缩放、直接弹奏"><br><sub>放大后的 3D 设备：可旋转、缩放、直接弹奏</sub></td><td width="50%"><img src="docs/media/screens/03-home-3d-screen-closeup.png" alt="合成引擎页面实时显示在 3D 屏幕上"><br><sub>合成引擎页面实时显示在 3D 屏幕上</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/07-screen-tape.png" alt="tape 模式播放中：磁带轮、时间码、四条轨道"><br><sub>tape 模式播放中：磁带轮、时间码、四条轨道</sub></td><td width="50%"><img src="docs/media/screens/08-screen-mixer.png" alt="mixer：四路实时电平表"><br><sub>mixer：四路实时电平表</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/11-compose-generator.png" alt="作曲：风格、速度、能量、复杂度、swing、调、种子"><br><sub>作曲：风格、速度、能量、复杂度、swing、调、种子</sub></td><td width="50%"><img src="docs/media/screens/14-song-detail.png" alt="歌曲页：自动生成的封面、参数、试听、导出 .mid"><br><sub>歌曲页：自动生成的封面、参数、试听、导出 .mid</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/16-perform-show-running.png" alt="演出进行中：设备自己在弹，下方是旁白字幕"><br><sub>演出进行中：设备自己在弹，下方是旁白字幕</sub></td><td width="50%"><img src="docs/media/screens/18-perform-macros-automation.png" alt="十个宏（按键 1–0）和自动化曲线"><br><sub>十个宏（按键 1–0）和自动化曲线</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/20-fx-cwo.png" alt="效果器工作台：cwo，四个旋钮，a / b 对比"><br><sub>效果器工作台：cwo，四个旋钮，a / b 对比</sub></td><td width="50%"><img src="docs/media/screens/23-device-midi-monitor.png" alt="device 页面：MIDI 监视器，收发的每条消息"><br><sub>device 页面：MIDI 监视器，收发的每条消息</sub></td></tr>
</table>

<details>
<summary>另外 14 张截图：覆盖全部页面</summary>

<table>
<tr><td width="50%"><img src="docs/media/screens/04-home-intro.png" alt="首页：十种风格、四条轨道、一键生成"><br><sub>首页：十种风格、四条轨道、一键生成</sub></td><td width="50%"><img src="docs/media/screens/05-screen-synth.png" alt="synth 模式"><br><sub>synth 模式</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/06-screen-drum.png" alt="drum 模式"><br><sub>drum 模式</sub></td><td width="50%"><img src="docs/media/screens/09-screen-tempo.png" alt="tempo 页面：bpm、同步、tape 速度"><br><sub>tempo 页面：bpm、同步、tape 速度</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/10-compose-styles.png" alt="作曲：十种风格"><br><sub>作曲：十种风格</sub></td><td width="50%"><img src="docs/media/screens/12-compose-your-song.png" alt="刚生成的一首歌"><br><sub>刚生成的一首歌</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/13-library-grid.png" alt="曲库网格"><br><sub>曲库网格</sub></td><td width="50%"><img src="docs/media/screens/15-perform-stage.png" alt="演出舞台，待机中"><br><sub>演出舞台，待机中</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/17-perform-show-mode.png" alt="全屏演出模式（f）"><br><sub>全屏演出模式（f）</sub></td><td width="50%"><img src="docs/media/screens/19-fx-index.png" alt="十个效果器"><br><sub>十个效果器</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/21-fx-terminal.png" alt="效果器工作台：terminal"><br><sub>效果器工作台：terminal</sub></td><td width="50%"><img src="docs/media/screens/22-device.png" alt="device 页面：线稿设备"><br><sub>device 页面：线稿设备</sub></td></tr>
<tr><td width="50%"><img src="docs/media/screens/24-guide.png" alt="应用内使用指南"><br><sub>应用内使用指南</sub></td><td width="50%"><img src="docs/media/screens/25-not-found.png" alt="404 页面"><br><sub>404 页面</sub></td></tr>
</table>

</details>

<sub>截图清单：[`docs/media/MANIFEST.md`](docs/media/MANIFEST.md)。用 `npm run media` 可以重新截取。截图里的 MIDI 端口是模拟的，不是真机。</sub>

## 工作原理

![field laboratory 数据流](docs/media/dataflow.svg)

<sub>动画 SVG（纯 CSS，14 秒一循环）。静态图：[`docs/media/dataflow.png`](docs/media/dataflow.png)。
Mermaid 版本和按一个键的完整时序图：[`docs/media/dataflow.md`](docs/media/dataflow.md)。</sub>

整个项目靠一条规则串起来：**在虚拟设备上的一个手势，和演出脚本里的一个 cue，是同一个 `DeviceAction`。**
分发器先把它画到设备上（`applyDeviceAction`），再交给每个 transport sink（`transport.cue`）：预览引擎负责发声，
MIDI out 把它发给连着的 OP–1 field。歌曲和演出走 transport 的前瞻调度器，调度器在声音真正响起的那一刻把音符、
步进和 cue 发到事件总线上，设备状态跟着总线走。

```
输入（svg · 3d · 电脑键盘 · 触控）
  → device/input.ts      手势：按 · 按住 · 旋转 · 组合键
  → device/dispatch.ts   一个 DeviceAction
      ├→ device/state.ts         屏幕和 3D 纹理重绘
      └→ audio/transport.ts      前瞻调度器
            ├→ audio/engine.ts   声部 → 轨道效果 → mixer → master → 扬声器
            ├→ midi/midi.ts      USB MIDI → OP–1 field
            └→ core/bus.ts       音符 · 步进 · cue 事件 → 设备状态
```

## 快速开始

需要 **Node 22**（见 [`.nvmrc`](.nvmrc)，≥ 20 也可以），以及电脑上的 Chrome 或 Edge（Web MIDI 需要）。

```bash
git clone https://github.com/iWeslie/field-laboratory.git
cd field-laboratory
npm install
npm run dev
```

打开 **http://localhost:5178**。没有 OP–1 也能用：这时应用运行在**预览模式**，用内置的 Web Audio 引擎发声。

### 连接 OP–1 field

1. 用 USB-C **数据线**连上 field 并开机。它免驱，系统里显示为 “OP-1”。
2. 在 field 上：`shift + com` → T1 **sys** → **midi**：clock **in**、notes **in**、other **in**，channel 和控制台
   （device 页面）一致。要同步速度，按 **tempo** 键，把 ochre 旋钮转到 **midi sync**。
3. 在应用里点 **connect device** 并允许 MIDI 权限。之后歌曲、虚拟设备和演出模式都会同时驱动真机。
   应用内的 **guide** 第 7 章逐项讲了每个设置。

OP–1 field 通过 MIDI 只能单音色接收：音符走一个设备通道，由 device 页面上的 routing 设置决定哪一轨发到真机。
详见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)。

### 浏览器支持

| 浏览器                  | 可用功能 | 说明                              |
| ----------------------- | -------- | --------------------------------- |
| Chrome / Edge（桌面版） | 全部     | Web MIDI + AudioWorklet           |
| Firefox                 | 预览模式 | Web MIDI 需要额外的站点权限插件   |
| Safari                  | 预览模式 | 没有 Web MIDI；作曲和预览照常可用 |

## 使用

| 页面        | 能做什么                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------ |
| **home**    | 乐器本体，一键生成并演出                                                                   |
| **compose** | 选风格、速度、调、长度、种子 → 生成 → 试听 → 存进曲库                                      |
| **library** | 曲库网格，收藏；歌曲详情页有参数表，可导出 `.mid`                                          |
| **perform** | 演出模式：虚拟设备现场弹奏，旁白，宏 `1`–`0`，按 `f` 全屏                                  |
| **fx**      | 十个复刻的效果器（cwo、delay、fazer、grid、mother、nitro、phone、punch、spring、terminal） |
| **device**  | 完整的虚拟 OP–1 field（svg / 3d）、MIDI 监视器、路由、连接                                 |
| **guide**   | 设置说明、每个模式的讲解、MIDI 对照表、全部快捷键                                          |

### 快捷键

| 按键                  | 作用                                   | 在哪里用         |
| --------------------- | -------------------------------------- | ---------------- |
| `space`               | 播放 / 停止                            | 加载了歌曲的页面 |
| `esc`                 | 全部停止 / 释放键盘                    | 任意页面         |
| `g`                   | 生成                                   | compose          |
| `p`                   | 生成并演出 · 试听 / 停止               | home · 歌曲页    |
| `←` `→`               | 上一首 / 下一首，或上一个 / 下一个效果 | 歌曲页 · fx      |
| `1` … `0`             | 宏                                     | 歌曲播放时       |
| `f`                   | 全屏演出                               | perform          |
| `q w e r` / `a s d f` | 四个旋钮加 / 减（按住 shift 微调）     | fx               |
| `b`                   | 旁通效果                               | fx               |

点一下设备，电脑键盘就能弹它：

| 按键                    | 对应设备上的                |
| ----------------------- | --------------------------- |
| `a s d f g h j k l ; '` | 白键                        |
| `w e r y u o p [`       | 黑键                        |
| `z x c v`               | synth · drum · tape · mixer |
| `b n m ,`               | T1 – T4                     |
| `1` … `8`               | 音色键                      |
| `9` `0` `-`             | lift · drop · split         |
| `.` `/`                 | 节拍器 · sequencer          |
| `shift`                 | shift（点一下可锁定）       |
| 右键点一个键            | 按住不放，用于双键操作      |
| 在旋钮上 `alt` + 拖动   | 微调                        |

## 项目结构

```
src/
  pages/      路由页面：home、compose、library、歌曲页、perform、fx、device、guide
  music/      作曲器：风格 + 选项 + 种子 → 4 轨歌曲（纯函数、确定性）
  perform/    演出模式：歌曲 → cue 脚本、宏、引导式 tape 录音
  device/     虚拟 OP–1 field：输入、分发器、模型、状态、屏幕
    tape/ seq/ mixer/ presets/ lfo/ drum/ amp/ io/
  device3d/   three.js 设备：模型、材质、交互、实时屏幕纹理
  audio/      transport、调度器、预览引擎、master、离线渲染
  fx/         十个效果器：AudioWorklet、参数、屏幕
  midi/       Web MIDI：端口、定时队列、OP–1 路由和 CC 表、输入解析、.mid 导出
  core/       公共契约：数据模型、transport sink、类型化事件总线
  state/      应用状态（zustand，存进 localStorage）
  ui/         TE 风格组件和设计 token
tests/        node 测试（tsx + node:assert），每个文件一个进程
scripts/      测试运行器、截图脚本
docs/         架构、对照表、调研笔记、图片
```

## 脚本

| 命令              | 作用                                                |
| ----------------- | --------------------------------------------------- |
| `npm run dev`     | 开发服务器 http://localhost:5178                    |
| `npm run build`   | 类型检查 + 生产构建，输出到 `dist/`                 |
| `npm run preview` | 本地预览生产构建                                    |
| `npm test`        | 跑全部测试（`npm test -- tape` 只跑名字匹配的文件） |
| `npm run lint`    | ESLint（`lint:fix` 自动修复）                       |
| `npm run format`  | Prettier（CI 里用 `format:check`）                  |
| `npm run check`   | 类型检查 + lint + 格式检查 + 测试                   |

CI（[`.github/workflows/ci.yml`](.github/workflows/ci.yml)）每次推送都会跑 `check` 和 `build`。

## 与真机的一致性

[`docs/parity.md`](docs/parity.md) 把官方手册里的每个操作和虚拟设备的行为逐条并列：**完成 329 · 部分 0 · 缺失 0**；
另有 23 条是浏览器做不到的（蓝牙时钟、USB 磁盘模式……），标为 n/a 并写明原因。手册没写清楚的少数行为是按现有证据推断实现的，
标了 _(inferred)_，这些最值得拿真机核对。

## 现状和限制

- **早期版本（v0.1）。** 对照表里的条目在虚拟设备上都能用，但目前用的人还很少。
- **对照的是固件 1.7.0 的手册。** 标了 _(inferred)_ 的条目是根据现有资料推断的，还需要在真机上验证；更新固件的新行为暂未跟进。
- **这是行为复刻，不是模拟器。** 音源是照着手册和听感写的，声音不会和真机一模一样。
- **Web MIDI 需要电脑上的 Chrome 或 Edge。** 其他浏览器和手机进入预览模式；主要在桌面版 Chrome 上开发和测试。

## 路线图

- 在真机上核对 _(inferred)_ 的条目。
- 让 tape 能保存到浏览器之外（整个工程的文件导入 / 导出）。
- 重新验证 3D 视图后，升级到 TypeScript 7 和新版 three.js。

## 参与贡献

欢迎提 issue 和 PR，请先读 [`CONTRIBUTING.md`](CONTRIBUTING.md)。简单说：`npm run check` 必须通过，测试放在 `tests/`，
提交信息遵循 Conventional Commits，屏幕画面对照手册用我们自己的矢量图绘制，绝不描摹 TE 的原图。历史见
[`CHANGELOG.md`](CHANGELOG.md)。

## 许可证

[MIT](LICENSE) © 2026 Weslie Chen

**本项目与 teenage engineering 无关。** OP–1 和 OP–1 field 是 teenage engineering AB 的商标。这是一个独立的爱好者项目，
不包含 teenage engineering 的任何固件、采样或美术素材。
