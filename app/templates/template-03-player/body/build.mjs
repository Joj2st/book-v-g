import fs from "node:fs";
import path from "node:path";

function esc(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function splitCaption(text, maxChars) {
  const chars = Array.from(String(text || "").trim());
  if (chars.length <= maxChars) return [chars.join("")];
  const lines = [];
  for (let i = 0; i < chars.length; i += maxChars) {
    lines.push(chars.slice(i, i + maxChars).join(""));
  }
  return lines;
}

function fmtTime(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(Math.floor(s % 60)).padStart(2, "0");
  const ff = String(Math.floor((s * 100) % 100)).padStart(2, "0");
  return `${mm}:${ss}.${ff}`;
}

/**
 * 模板 3 · 黑胶听书
 * 满屏氛围图 + 顶部唱片卡（书封 + 黑胶旋转）+ 书名/作者 + 逐句字幕 + 底部播放器 UI。
 * 整片不换背景、不出开场页，动效只有：背景极缓推近、黑胶自转、唱片中心图分组轮播、字幕淡入、进度条匀速。
 */
export function buildBody({
  brief,
  template,
  rows,
  captionTimings,
  duration,
  bodyDir,
  imagesDir,
}) {
  const { width, height } = template.size;
  const L = template.layout;
  const P = template.palette;
  const type = template.typography || {};

  const bgPath = path.join(imagesDir, template.images.background);
  const coverPath = path.join(imagesDir, template.images.cover);
  for (const [label, p] of [["background", bgPath], ["cover", coverPath]]) {
    if (!fs.existsSync(p)) throw new Error(`播放器模板缺少 ${label}：${p}`);
  }

  const bodyRows = rows.filter((row) => Number(row.order) !== 1);
  const perScene = Number(brief.max_rows_per_scene) || Number(template.images.maxRowsPerScene) || 5;
  const sceneCount = Math.max(1, Math.ceil(bodyRows.length / perScene));
  const recordFiles = Array.from({ length: sceneCount }, (_, i) => path.join(imagesDir, `${template.images.recordPrefix}-${i + 1}.png`));
  const missingRecords = recordFiles.filter((file) => !fs.existsSync(file));
  if (missingRecords.length) {
    throw new Error(`播放器模板需要 ${sceneCount} 张唱片图（每 5 行一张），缺：${missingRecords.map((f) => path.basename(f)).join(", ")}`);
  }

  const mediaDir = path.join(bodyDir, "media");
  const fontDir = path.join(bodyDir, "fonts");
  const vendorDir = path.join(bodyDir, "vendor");
  for (const dir of [mediaDir, fontDir, vendorDir]) fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(bgPath, path.join(mediaDir, template.images.background));
  fs.copyFileSync(coverPath, path.join(mediaDir, template.images.cover));
  recordFiles.forEach((file, i) => fs.copyFileSync(file, path.join(mediaDir, `${template.images.recordPrefix}-${i + 1}.png`)));
  for (const font of ["TitleFont.ttf", "HandFont.ttf", "MonoFont.ttf", "HeiTi.ttf"]) {
    fs.copyFileSync(path.join(template.dirAbs, "intro", "fonts", font), path.join(fontDir, font));
  }
  fs.copyFileSync(path.join(template.dirAbs, "vendor", "gsap.min.js"), path.join(vendorDir, "gsap.min.js"));

  // 字幕按行分页（模板 3 单句最多 2 行）
  const maxChars = Math.min(Number(template.script?.maxCaptionChars) || 36, Math.max(10, Math.floor((width - 96) / Number(L.caption.size))));
  const captionHtml = bodyRows
    .map((row) => {
      const lines = splitCaption(row.text, maxChars).slice(0, 2);
      return `      <div class="caption c${row.order}"><span>${lines.map(esc).join("<br />")}</span></div>`;
    })
    .join("\n");

  const captionTl = captionTimings
    .map(({ order, start, hold }) => [
      `      tl.fromTo(".c${order}", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.22, ease: "power2.out" }, ${start});`,
      `      tl.to(".c${order}", { opacity: 0, y: -8, duration: 0.18, ease: "power1.in" }, ${Number((start + hold - 0.18).toFixed(2))});`,
    ].join("\n"))
    .join("\n");

  // 唱片中心图：按字幕分组轮播
  const recordTimeline = [];
  for (let i = 1; i < sceneCount; i += 1) {
    const firstRowIndex = i * perScene;
    const boundaryOrder = bodyRows[firstRowIndex]?.order;
    const timing = captionTimings.find((t) => Number(t.order) === Number(boundaryOrder));
    const at = timing ? Math.max(0, timing.start - 0.3) : (duration / sceneCount) * i;
    recordTimeline.push(`      tl.to(".rec-img-${i - 1}", { opacity: 0, duration: 0.5, ease: "sine.inOut" }, ${Number(at.toFixed(2))});`);
    recordTimeline.push(`      tl.fromTo(".rec-img-${i}", { opacity: 0 }, { opacity: 1, duration: 0.7, ease: "sine.inOut" }, ${Number(at.toFixed(2))});`);
  }

  const spin = Number(L.record.spinSeconds) || 26;
  const totalTurns = Math.max(1, Math.round(duration / spin));

  const html = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <script src="vendor/gsap.min.js"></script>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      @font-face { font-family: "TitleFont"; src: url("fonts/TitleFont.ttf") format("truetype"); font-display: block; }
      @font-face { font-family: "HandFont"; src: url("fonts/HandFont.ttf") format("truetype"); font-display: block; }
      @font-face { font-family: "MonoFont"; src: url("fonts/MonoFont.ttf") format("truetype"); font-display: block; }
      @font-face { font-family: "HeiTi"; src: url("fonts/HeiTi.ttf") format("truetype"); font-display: block; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${P.bg}; }
      body { font-family: "HeiTi", sans-serif; color: #fff; }
      #root { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; }

      .bg { position: absolute; inset: 0; background-image: url("media/${esc(template.images.background)}");
        background-size: cover; background-position: 50% 50%; transform-origin: 50% 46%; will-change: transform; }
      .bg-veil { position: absolute; inset: 0;
        background:
          linear-gradient(180deg, rgba(0,0,0,0.34) 0%, rgba(0,0,0,0.06) 22%, rgba(0,0,0,0.02) 46%, rgba(0,0,0,0.18) 76%, rgba(0,0,0,0.42) 100%); }

      .rec { position: absolute; left: ${L.rec.left}px; top: ${L.rec.top}px; font-family: "MonoFont", monospace;
        font-size: ${L.rec.size}px; letter-spacing: 0.18em; color: ${P.rec}; text-shadow: 0 2px 6px rgba(0,0,0,0.7); }

      /* ---------- 唱片卡 ---------- */
      .card { position: absolute; left: ${L.card.left}px; top: ${L.card.top}px; width: ${L.card.width}px; z-index: 3;
        border-radius: ${L.card.radius}px; overflow: hidden; box-shadow: 0 18px 42px rgba(0,0,0,0.55); }
      .cover { position: relative; width: 100%; height: ${L.card.coverHeight}px; overflow: hidden;
        background-image: url("media/${esc(template.images.cover)}"); background-size: cover; background-position: 50% 50%; }
      .cover::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,0.20) 0%, rgba(0,0,0,0.02) 40%, rgba(0,0,0,0.28) 100%); }
      .cover-title { position: absolute; left: 0; right: 0; top: 28px; text-align: center; z-index: 2;
        font-family: "TitleFont", serif; font-size: 66px; line-height: 1.02; letter-spacing: 0.14em; color: #f2ead8;
        text-shadow: 0 3px 12px rgba(0,0,0,0.65); }
      .cover-author { position: absolute; left: 0; right: 0; bottom: 14px; text-align: center; z-index: 2;
        font-size: 15px; letter-spacing: 0.22em; color: rgba(242,234,216,0.92); }
      .strip { height: ${L.card.stripHeight}px; padding: 9px 16px 8px; background: ${P.strip}; color: ${P.stripText}; }
      .handle { font-size: 14px; font-weight: 700; color: ${P.handle}; letter-spacing: 0.02em; }
      .quote { margin-top: 4px; font-size: 11px; line-height: 1.42; color: ${P.stripText}; opacity: 0.9;
        display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

      /* ---------- 黑胶 ---------- */
      .record { position: absolute; left: ${L.record.centerX - L.record.diameter / 2}px; top: ${L.record.centerY - L.record.diameter / 2}px;
        width: ${L.record.diameter}px; height: ${L.record.diameter}px; border-radius: 50%; z-index: 4;
        box-shadow: 0 14px 34px rgba(0,0,0,0.6); will-change: transform; }
      .disc { position: absolute; inset: 0; border-radius: 50%;
        background:
          repeating-radial-gradient(circle at 50% 50%, rgba(255,255,255,0.07) 0 1px, rgba(0,0,0,0) 1px 3px),
          radial-gradient(circle at 38% 32%, #26262a 0%, #131315 42%, #050506 100%); }
      .disc::after { content: ""; position: absolute; inset: 0; border-radius: 50%;
        background: linear-gradient(126deg, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0) 24%, rgba(255,255,255,0) 66%, rgba(255,255,255,0.10) 100%); }
      .rec-imgs { position: absolute; left: 50%; top: 50%; width: 62%; height: 62%; transform: translate(-50%, -50%);
        border-radius: 50%; overflow: hidden; }
      .rec-imgs img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; filter: brightness(1.08) contrast(1.06) saturate(1.05); }
      .rec-img-0 { opacity: 1; }
      .rec-img-1, .rec-img-2 { opacity: 0; }
      .spindle { position: absolute; left: 50%; top: 50%; width: 8px; height: 8px; margin: -4px 0 0 -4px;
        border-radius: 50%; background: #d9d4c7; z-index: 2; }

      /* ---------- 书名区 ---------- */
      .title-line { position: absolute; left: 24px; right: 24px; top: ${L.title.top}px; z-index: 5; text-align: center; }
      .title { font-family: "TitleFont", serif; font-size: ${L.title.size}px; line-height: 1.04; letter-spacing: 0.03em;
        color: ${P.title};
        -webkit-text-stroke: 4px ${P.titleStroke}; paint-order: stroke fill;
        text-shadow: 0 0 18px rgba(120,190,255,0.35), 0 6px 16px rgba(0,0,0,0.6); }
      .subtitle { margin-left: 14px; font-family: "HeiTi", sans-serif; font-size: ${L.subtitle.size}px; letter-spacing: 0.06em;
        color: ${P.title}; -webkit-text-stroke: 3px ${P.titleStroke}; paint-order: stroke fill; }
      .author { position: absolute; left: 24px; right: 24px; top: ${L.author.top}px; z-index: 5; text-align: center;
        font-size: ${L.author.size}px; letter-spacing: 0.24em; color: ${P.author}; text-shadow: 0 2px 10px rgba(0,0,0,0.8); }
      .english { position: absolute; left: 24px; right: 24px; top: ${L.english.top}px; z-index: 5; text-align: center;
        font-family: "HandFont", cursive; font-size: ${L.english.size}px; letter-spacing: 0.06em; color: ${P.english};
        opacity: 0.94; text-shadow: 0 2px 10px rgba(0,0,0,0.75); }

      /* ---------- 字幕 ---------- */
      .caption { position: absolute; left: 48px; right: 48px; top: ${L.caption.top}px; z-index: 6; text-align: center;
        font-family: "HeiTi", sans-serif; font-size: ${L.caption.size}px; line-height: 1.28; letter-spacing: 0.02em;
        color: ${P.caption}; opacity: 0;
        -webkit-text-stroke: ${L.caption.stroke}px ${P.captionStroke}; paint-order: stroke fill;
        text-shadow: 0 2px 6px rgba(0,0,0,0.96), 0 0 16px rgba(0,0,0,0.82); will-change: opacity, transform; }

      /* ---------- 播放器 ---------- */
      .player { position: absolute; left: ${L.player.left}px; right: ${L.player.right}px; top: ${L.player.timeTop}px; z-index: 6; }
      .time { position: absolute; top: 0; font-family: "MonoFont", monospace; font-size: ${L.player.timeSize}px;
        letter-spacing: 0.02em; color: ${P.player}; }
      .time-now { left: 0; }
      .time-total { right: 0; }
      .bar { position: absolute; left: 0; right: 0; top: ${L.player.barTop - L.player.timeTop}px; height: 2px;
        background: ${P.progressTrack}; border-radius: 1px; }
      .bar-fill { height: 100%; width: 100%; background: ${P.progressFill}; border-radius: 1px;
        transform-origin: 0 50%; transform: scaleX(0); }
      .controls { position: absolute; left: 0; right: 0; top: ${L.player.ctrlTop - L.player.timeTop}px;
        display: flex; align-items: center; justify-content: space-between; }
      .side { display: flex; align-items: center; gap: 6px; color: ${P.player}; }
      .mid { position: absolute; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 44px; }
      .ctrl { display: block; }
      .vol-bar { width: 26px; height: 1px; background: rgba(255,255,255,0.4); }
      .footer { position: absolute; left: 0; right: 0; top: ${L.footer.top}px; z-index: 6; text-align: center;
        font-family: "MonoFont", monospace; font-size: ${L.footer.size}px; letter-spacing: 0.22em;
        color: rgba(255,255,255,0.48); }
    </style>
  </head>
  <body>
    <main id="root" data-composition-id="main" data-start="0" data-duration="${duration}" data-width="${width}" data-height="${height}">
      <div class="bg"></div>
      <div class="bg-veil"></div>
      <div class="rec">REC</div>

      <div class="card">
        <div class="cover">
          <div class="cover-title">${esc(brief.cover_title || brief.display_title || brief.title)}</div>
          <div class="cover-author">${esc(brief.author || "")}</div>
        </div>
        <div class="strip">
          <div class="handle">${esc(brief.handle || "@听书频道")}</div>
          <div class="quote">${esc(brief.card_quote || brief.kicker || "")}</div>
        </div>
      </div>

      <div class="record">
        <div class="disc"></div>
        <div class="rec-imgs">
${recordFiles.map((_, i) => `          <img class="rec-img-${i}" src="media/${template.images.recordPrefix}-${i + 1}.png" alt="" />`).join("\n")}
        </div>
        <div class="spindle"></div>
      </div>

      <div class="title-line">
        <span class="title">《${esc(brief.display_title || brief.title)}》</span>${brief.subtitle ? `<span class="subtitle">${esc(brief.subtitle)}</span>` : ""}
      </div>
      <div class="author">${esc(brief.author || "")}</div>
      <div class="english">${esc(brief.author_en || "")}</div>

${captionHtml}

      <div class="player">
        <span class="time time-now">00:00.00</span>
        <span class="time time-total">${fmtTime(duration)}</span>
        <div class="bar"><div class="bar-fill"></div></div>
        <div class="controls">
          <div class="side">
            <svg class="ctrl" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 10v4M8 7v10M12 5v14M16 8v8M20 11v2"/></svg>
            <span class="vol-bar"></span>
          </div>
          <div class="mid">
            <svg class="ctrl" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9z"/></svg>
            <svg class="ctrl" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="12" cy="12" r="9.2"/><path d="M10.2 9v6M13.8 9v6"/></svg>
            <svg class="ctrl" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M6 5.5l8 6.5-8 6.5z"/><path d="M17 5.5v13"/></svg>
          </div>
          <div class="side">
            <svg class="ctrl" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 9.5a4 4 0 0 1 0 5"/></svg>
            <span class="vol-bar"></span>
          </div>
        </div>
      </div>

      <div class="footer">${esc(brief.footer || "ORIGINAL AUDIO · 听书")}</div>
    </main>
    <script>
      window.__timelines = window.__timelines || {};
      var tl = gsap.timeline({ paused: true });
      var DURATION = ${duration};

      // 背景极缓推近（整片不变的图，靠位移给一点呼吸）
      tl.fromTo(".bg", { scale: 1.04, y: 0 }, { scale: 1.095, y: -10, duration: DURATION, ease: "none" }, 0);
      // 卡片入场
      tl.fromTo(".card", { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.7, ease: "power2.out" }, 0.05);
      tl.fromTo(".rec", { opacity: 0 }, { opacity: 1, duration: 0.5, ease: "sine.out" }, 0.1);
      // 黑胶自转（整片匀速，不回头）
      tl.fromTo(".record", { rotation: 0 }, { rotation: ${360 * totalTurns}, duration: ${(spin * totalTurns).toFixed(3)}, ease: "none" }, 0);
      // 书名/作者入场
      tl.fromTo(".title-line, .author, .english", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.75, stagger: 0.1, ease: "power2.out" }, 0.18);
      tl.fromTo(".player, .footer", { opacity: 0 }, { opacity: 1, duration: 0.8, ease: "sine.out" }, 0.4);
      // 进度条匀速走满
      tl.fromTo(".bar-fill", { scaleX: 0 }, { scaleX: 1, duration: DURATION, ease: "none" }, 0);
      // 左侧时间码跟着走
      var clock = { t: 0 };
      tl.to(clock, {
        t: DURATION,
        duration: DURATION,
        ease: "none",
        onUpdate: function () {
          var s = Math.max(0, clock.t);
          var mm = String(Math.floor(s / 60)).padStart(2, "0");
          var ss = String(Math.floor(s % 60)).padStart(2, "0");
          var ff = String(Math.floor((s * 100) % 100)).padStart(2, "0");
          document.querySelector(".time-now").textContent = mm + ":" + ss + "." + ff;
        },
      }, 0);
${captionTl}
${recordTimeline.join("\n")}

      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
`;

  fs.writeFileSync(path.join(bodyDir, "index.html"), html);
  fs.writeFileSync(
    path.join(bodyDir, "package.json"),
    JSON.stringify(
      {
        name: "template-03-player-body",
        private: true,
        type: "module",
        scripts: {
          check: "npx --yes hyperframes@0.7.33 lint && npx --yes hyperframes@0.7.33 validate && npx --yes hyperframes@0.7.33 inspect",
          render: "npx --yes hyperframes@0.7.33 render --quality standard --output renders/body.mp4",
        },
      },
      null,
      2,
    ),
  );

  return { recordCount: sceneCount, captionCount: bodyRows.length, maxChars, duration };
}
