# 预写回复

发布日按评论的实际措辞改写后再发。英文渠道用英文，中文渠道照意思改成中文。标 [需你确认] 的地方必须由你按事实填写。

## 1. "Was this written by AI?" / "是不是 AI 写的？"

仓库第一个提交带 `Co-Authored-By: Claude`，这个问题几乎一定会出现。如实回答，不回避。

> [需你确认，按实际情况改写] Yes, I used Claude Code heavily for the implementation. What I did myself: [例如：turned the manual into the 329-row parity table, decided the architecture, checked every row against the guide and my own field, reviewed the code]. The parity table and the tests are there so you don't have to take either of our words for it.

## 2. "How is this different from Omage-1 / te-op1-field / op1emu?"

> They're all worth a look. op1emu runs the original OP–1's real firmware, so it's the most faithful, but you need a NAND dump from your own OP–1 and it's the original, not the field. Omage-1 and te-op1-field are fun playable recreations. This one aims to behave like the manual says (every gesture tracked in docs/parity.md, with tests), and it can drive a real field over Web MIDI and write and perform songs for it.

## 3. "Does it sound like the real thing?"

> No, and I don't want to oversell it: there's no TE firmware or sample data in it, the engines are written from the manual and by ear. It behaves like the field; it doesn't sound identical. If you can point at a specific engine or effect that's far off, I'd love an issue with a recording.

## 4. "Isn't this a trademark / legal problem?" / "TE 会不会找你？"

> It's an unaffiliated fan project: no firmware, samples or artwork from teenage engineering, all screens are drawn from my own vectors, and the README says so up front. If TE ever asks me to change something, I will.

## 5. "Doesn't work in Safari / Firefox / on my phone"

> Web MIDI is the part that needs Chrome or Edge on a computer. In Safari, Firefox and on phones it runs in preview mode (play, compose, perform through Web Audio). If something beyond MIDI is broken there, could you open an issue with the browser version? I'll fix it.

## 6. "My field behaves differently when …"

> Thank you, this is exactly the feedback I need. Which firmware are you on? I checked against the 1.7.0 guide. I'll add it to the parity table; an issue with the steps helps me not lose it.

修好后回到原评论回复"fixed in <commit>"。

## 7. "Why React / why not WASM / why three.js?"

> The device logic is plain TypeScript, React is only the page shell. Audio runs in AudioWorklets, which were fast enough for everything here, so there was no need for WASM yet. three.js is only for the 3D view; the SVG device works without it.

## 8. "What's the point of the auto-composer?" / 质疑作曲功能

> Mostly two things: it gives you a full 4-track song to explore the tape and mixer with immediately, and it's the source for show mode, which choreographs the device to it. It's a seeded generator, not an AI model, so the same seed gives the same song.

## 9. 不友好的评论

只回应其中的事实部分；没有事实部分就不回。不争辩，不解释动机。
