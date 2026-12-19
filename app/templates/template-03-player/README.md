# 模板 3 · 黑胶听书（template-03）

**一句话**：满屏氛围背景一直不动，顶部是「书封卡 + 自转黑胶」，中间大标题《书名》+ 作者 + 英文名，逐句字幕，底部一整套音乐播放器 UI（递增时间码 / 匀速进度条 / 播放控制）。

## 文件

```
template.json            版式坐标/配色/字号/素材名（改样式改这里）
body/build.mjs           播放器页生成器（index.html + 拷贝素材/字体/GSAP）
intro/fonts/             TitleFont（书名/封面）、HeiTi（字幕）、HandFont（英文名）、MonoFont（播放器数字）
vendor/gsap.min.js       本地 GSAP（勿用 CDN）
tools/build-player-assets.py  裁水印 + 书封裁 302:215 + 唱片图裁 512 正方
```

## 素材（raw 按 mtime 排序）

1. `player-background.png` 满屏背景（720×960 竖，暗调）
2. `book-cover.png` 书封底纹（302:215 横，不要生成文字）
3. `record-1..K.png` 黑胶中心图（`K = ceil(正文行数 / 6)`，512×512）

```bash
python templates/template-03-player/tools/build-player-assets.py episodes/<书名>/images
```

## 和模板 1 / 2 的差异

| | 模板 1 灯火慢叙 | 模板 2 长卷慢移 | 模板 3 黑胶听书 |
|---|---|---|---|
| 画幅 | 720×960 | 720×1280 | 720×960 |
| 画面 | 满屏单图慢推近 | 中间横图带，长卷左移 | 满屏图不动 + 播放器 UI |
| 开场 | 书单滚动 | 无 | 无 |
| 字幕 | 底部 | 图带内居中 | 播放器上方居中（白字黑描边） |
| 节奏 | 慢叙 | 慢移 | 栏目化长口播（名著精读/听书） |

拆解数据见 `docs/template-03-player.md`。
