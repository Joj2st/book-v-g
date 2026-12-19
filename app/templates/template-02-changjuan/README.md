# 模板 2 · 长卷慢移（template-02）

**一句话**：模板 1 是「满屏一张图慢慢推近」，模板 2 是「一条横幅长卷横向流过」——顶部常驻书名系统，中间 720×528 的图带里放一张 1872×528 的长卷，全片匀速左移，字幕逐句在图带中央淡入淡出。

## 文件

```
template.json          版式/配色/字体/素材参数（改配色改这里，别改 build.mjs 里的硬编码）
body/build.mjs         生成正文页 index.html（create-episode-preview.mjs 按 kind=changjuan 调它）
intro/build.mjs        生成开场封面页 index.html
intro/fonts/           HeiSong.ttf（书名/系列）、HeiTi.ttf（字幕）
vendor/gsap.min.js     本地 GSAP（渲染时不要挂 CDN，会卡页面加载）
tools/build-scroll.py  3 张横图 → 拼 1872×528 长卷 + 裁水印 + 压成暮色
tools/make-cover.py    封面标准：9:16 1080×1920 深墨蓝金大字封面（参考排版，见 docs 第九节）
```

> 封面：另生成 1 张 9:16 竖版水墨底图存 `images/cover-bg.png`，`brief.json` 加 `cover:{series,headline,tagline,seal}`，跑 `python templates/template-02-changjuan/tools/make-cover.py "<书名>"` 出 `images/cover.png`；要铺在成片最前几帧跑 `node scripts/prepend-cover.mjs "<书名>" --frames 5`（口播/BGM 同步后移 0.167s）。字体 `assets/fonts/MaShanZheng-Regular.ttf`（OFL）。

## 素材要求

- `images/intro-cover.png`：竖版封面 720×1280
- `images/scroll.png`：长卷 1872×528（PNG，工作流校验只认 PNG 头）
- 一张都要暗：亮底会把白字幕吃掉，`build-scroll.py` 的 `grade()` 负责压暗，别跳过

## 与模板 1 的差异

| | 模板 1 灯火慢叙 | 模板 2 长卷慢移 |
|---|---|---|
| 画幅 | 720×960 | 720×1280 |
| 画面 | 满屏单图，一张图一个场景 | 中间 720×528 图带，上下留黑 |
| 运动 | 每张图慢推近 + 交叉淡入 | 一条长卷全程匀速左移，无切换 |
| 素材 | result-bridge + atmosphere-K | intro-cover + scroll |
| 字幕 | 底部，随场景切换 | 图带中央，逐句淡入淡出 |
| 顺序 | 图随字幕切换 | 图连续，只有字幕换 |

参考片拆解数据见 `docs/template-02-changjuan.md`。
