# 模板清单（Templates Registry）

任务 2（成片生产）用模板出片。**一套模板上线即锁定结构**，要换视觉形态就新增编号，不要就地改。

挑选规则：先读 `template-registry.json` 里 `status: active` 的条目，把「编号 + 名字 + 一句话差异」列给用户选，选定写进 `brief.json.template`。

---

## 模板 1 · 灯火慢叙（`template-01`）

| 项 | 值 |
|---|---|
| 名字 | **灯火慢叙** |
| 适合 | 感悟 / 温情 / 共鸣 / 感情类题材（读书分享、人生道理、亲情回忆、处世随笔） |
| 编号 | `template-01` |
| 目录 | `templates/shared-video-template/` |
| 画幅 | 720×960（3:4） |
| 开场 | 黑屏碎片拼接 → 六本书滚动（`intro/default-book-list.json`）→ 短黑场 → 结果页定格 |
| 正文 | 每张图覆盖 3-5 行，慢推近 + 交叉淡入，顶部常驻书名作者 |
| 字幕 | 白色得意黑 + 纯黑文字阴影，无底板、无卡片 UI |
| 图数 | `ceil(正文行数 / 5)`，不复用 |
| **时长** | **由字幕稿/口播决定**：有音频取静音边界真实时长；无音频按 `汉字数 / 4.5` 估算。**60 秒不再是上限**（防呆上限 `MAX_FINAL_SECONDS`，默认 900 秒） |
| 适用 | 书单带货、读书分享、长口播（1-15 分钟均可；短到 30 秒、长到 7 分钟用同一套结构） |

### 名字怎么来的

- **灯火**：暖光、家常、有人味儿。观众第一眼看到的是灯光和旧书，不是冷冰冰的封面。
- **慢叙**：节奏慢下来。正文一张图停 15 秒上下、慢推近，不讲快梗，适合"讲一件事、落一个理"。
- 合起来是「灯下有人慢慢讲」的感觉，不是"爆款开箱"，也不是"知识速讲"。

**什么题材用它**：抒情、温情、感悟、共鸣、感情类。人物故事讲道理（历史人物/长辈/身边人）、读书感悟、亲情回忆、处世随笔——都吃这一套。
**什么题材别用**：需要大字报式冲击的促销片、要在一条视频里塞很多具体史实和器物细节的历史讲解。那些用模板 2。

**目录名为什么不改**：`create-episode-preview.mjs` 等脚本里仍有 `templates/shared-video-template` 的默认引用（经 `template-registry.json` 解析，模板 1 的目录就是它）。改名要同步改代码 + 所有文档引用，容易漏。**对外一律称「模板 1」**，路径保持原样。

---

## 模板 2 · 长卷慢移（`template-02`）

| 项 | 值 |
|---|---|
| 名字 | **长卷慢移** |
| 适合 | 历史 / 典籍 / 人物 / 处世 / 文化科普（参考片：《资治通鉴》十句真言、处世七则） |
| 编号 | `template-02` |
| 目录 | `templates/template-02-changjuan/` |
| 画幅 | 720×1280（9:16），30fps |
| 开场 | **无开场**：正片第 0 秒就是顶部书名 + 图带 + 第一句字幕；不出封面页、不念「今天分享的是」 |
| 版式 | 顶部三层标题（书名金色 / 系列米色 / 要点灰色）+ **中间横图带 720×528** + 底部黑场 + 极淡水印 |
| 正文 | **一张 1872×528 的长卷**在图带里全程匀速左移（linear，不停顿不回摆），字幕逐句淡入淡出 |
| 字幕 | 图带内居中，白字 + 重阴影 + 一条横向软压暗（像云影，**不是黑底承托条**） |
| 素材 | `images/scroll.png`（1872×528 长卷，唯一必需素材） |
| 时长 | `from-script`，跟口播静音边界；无音频按字数估；最短 20s |
| 声线 | 默认 `yunze-male`（历史讲述男声），参考音 `assets/template-audio/template-02-yunze/reference-10s.mp3`；**配音从第一行书名开始，不要念「今天分享的是」** |
| 和模板 1 差在哪 | **模板 1 是满屏一张图慢慢推近；模板 2 是一条横幅长卷横向流过**，上下留黑，栏目感更强 |
| 拆解与实现口径 | `docs/template-02-changjuan.md` |

### 名字怎么来的

- **长卷**：观众看到的是"一条横幅画"嵌在竖屏里，像展开的手卷。
- **慢移**：整条片子只做一件事——把这张画卷往左推，约 1.7px/s（参考片实测），慢到不抢字幕。
- 合起来是「一幅画在缓缓流过，人站在旁边念给你听」。

**什么题材用它**：历史典故、典籍金句、人物评传、朝代事件、文化常识、处世格言。凡是"有画面感、能配一幅水墨长卷"的题材都合适。
**什么题材别用**：现代都市、情感共鸣、职场焦虑——那些用模板 1。

### 怎么生产（多一步拼图）

1. 生图：1 张竖版封面（1024×1536）+ 3 张横版长卷段（1536×1024），同一纸感、同一墨色；
   第一张定调，后两张用 `image` 参考 + `input_fidelity: high`，提示词写明"同一幅长卷的中段/右端"。
2. 拼图：`python templates/template-02-changjuan/tools/build-scroll.py episodes/<书名>/images`
   - 自动裁掉生成水印（底部 80px）、1:1 裁 690×528、590px 步进拼接、100px 交叉淡化、统一压成暮色；
   - 输出 `intro-cover.png` 与 `scroll.png`。
3. 剩下的和模板 1 完全一样：`create-episode-preview.mjs` → `render-episode-final.mjs`。
4. **封面标准（2026-12-15 老大定）**：另出一张 9:16 `1080×1920` 深墨蓝金大字封面，版式照《资治通鉴·处世七则》参考图：上方空 2 成（y=384）起排，金笔书法主书名（宽 72%W）→ 金笔书法四字系列（宽 51%W）→ 奶白书法副题（带描边，宽 ~680px）→ 宋体要点行 44px；下方留给插画，右下角 92px 朱印。底图 9:16 水墨存 `images/cover-bg.png`，`brief.json` 写 `"cover": {"series","headline","tagline","seal"}`，跑 `python templates/template-02-changjuan/tools/make-cover.py "<书名>"` 出 `images/cover.png`；用 `node scripts/prepend-cover.mjs "<书名>" --frames 5` 可把封面拼到成片前 5 帧（音画整体后移 0.167s）。实测比例与细节见 `docs/template-02-changjuan.md` 第九节。

**图必须暗**：亮宣纸底会把白字幕吃掉（对比度校验会掉到 3.0 以下）。`build-scroll.py` 里的 `grade()` 就是干这个的，别跳过。

---

## 模板 3 · 黑胶听书（`template-03`）

| 项 | 值 |
|---|---|
| 名字 | **黑胶听书** |
| 适合 | 名著精读 / 听书 / 书评 / 文学解读 / 长口播（参考片：《围城》《一生》《滚雪球》三条 9–13 分钟精读） |
| 编号 | `template-03` |
| 目录 | `templates/template-03-player/` |
| 画幅 | 720×960（3:4），30fps |
| 开场 | **无开场**：第 0 秒就是播放器页（REC + 唱片卡 + 书名《》），口播从书名开始，不念「今天分享的是」 |
| 版式 | 满屏暗调背景 + 左上 REC + 顶部书封卡（@账号 + 书摘）+ 自转黑胶唱片 + 大标题《书名》（白字深蓝描边）+ 作者 + 手写英文名 + 居中字幕 + 底部播放器 UI（递增时间码 / 匀速进度条 / 控制图标） |
| 运动 | 背景极缓推近、黑胶自转（26s 一圈）、唱片中心图每 6 句轮播、字幕逐句淡入淡出 |
| 素材 | `player-background.png` + `book-cover.png` + `record-1..K.png`（`K = ceil(正文行数 / 6)`） |
| 时长 | `from-script`，跟口播静音边界；最短 20s |
| 和模板 1/2 差在哪 | **模板 3 是播放器 UI**：满屏背景不动，靠唱片卡、自转黑胶和字幕撑住画面 |
| 拆解与实现口径 | `docs/template-03-player.md` |

### 名字怎么来的

- **黑胶**：画面最抓眼的是那张压着书封、一直自转的唱片。
- **听书**：底部是一整套播放器（时间码在走、进度条在追），观众一眼明白"这是听书节目"。
- 合起来是「打开一档听书节目，唱片在转，书在读」。

**什么题材用它**：名著精读、文学解读、书评、长口播（9–13 分钟那种）。**什么题材别用**：快节奏卖点、博眼球带货——那些用模板 1。

### 怎么生产

1. 生图：1 张满屏背景 + 1 张书封底纹（不生成文字）+ `ceil(行数/6)` 张唱片图；同色调、同颗粒。
2. 整理：`python templates/template-03-player/tools/build-player-assets.py episodes/<书名>/images`（按 raw mtime：第 1 张背景、第 2 张书封、第 3 张起唱片图；裁水印 + 书封裁 302:215 + 唱片图裁 512 正方）。
3. 其余与模板 1/2 一致：`create-episode-preview.mjs` → `render-episode-final.mjs`。
4. brief 额外字段：`author_en`、`cover_title`、`handle`（@账号）、`card_quote`、`footer`、可选 `subtitle`。

---

## 新增模板的流程

```bash
# 1. 建目录（不要复制模板 1 的代码去改，按新形态写）
mkdir -p templates/template-03-<slug>/intro templates/template-03-<slug>/body
# 2. 写 template.json（尺寸/版式/配色/字体/素材清单）
# 3. 写 body/build.mjs 与 intro/build.mjs，导出 buildBody / buildIntro
# 4. 登记 templates/template-registry.json，status: active + kind + requiredImages
# 5. 自检：node scripts/check.mjs
```

模板自带 builder 的约定（`scripts/create-episode-preview.mjs` 会按 `kind` 分派）：

- `body/build.mjs` 导出 `buildBody({ brief, template, rows, captionTimings, duration, bodyDir, imagesDir })`
- `intro/build.mjs` 导出 `buildIntro({ brief, template, introDir, imagesDir })`
- `captionTimings` 是 `[{ order, start, hold }]`，与模板 1 同一份口径，换模板不改节奏
- 生成的 `index.html` 用 `window.__timelines["main"]` 交出 GSAP 时间轴
- GSAP 一律 vendor 到本地（`vendor/gsap.min.js`），不要挂 CDN——渲染时会卡页面加载

**结构一旦上线就锁**：后续小改（配色、字体、间距）走 `template.json` 参数；大改（版式、节奏、开场逻辑）开新编号，别让老片子对不上模板。

## 模板与任务的关系

- 任务 1（视频 → 字幕稿 → 二创）**不涉及模板**，只产出文本
- 任务 2 选模板出片：`brief.json` 里可指定模板编号，不指定用 `registry.default`
- 同一期只用一套模板，`episodes/<书名>/` 下不并行存两套视觉资产
