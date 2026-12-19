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
  const clauses = [];
  let current = "";
  for (const char of chars) {
    current += char;
    if (/[，。！？；：、,.!?;:]/u.test(char)) {
      clauses.push(current);
      current = "";
    }
  }
  if (current) clauses.push(current);

  const lines = [];
  let line = "";
  for (const clause of clauses) {
    const clauseChars = Array.from(clause);
    if (Array.from(line + clause).length <= maxChars) {
      line += clause;
      continue;
    }
    if (line) lines.push(line);
    if (clauseChars.length <= maxChars) {
      line = clause;
    } else {
      for (let i = 0; i < clauseChars.length; i += maxChars) {
        const chunk = clauseChars.slice(i, i + maxChars).join("");
        if (Array.from(chunk).length === maxChars) lines.push(chunk);
        else line = chunk;
      }
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * 模板 2 · 长卷慢移
 * 竖屏 9:16，顶部书名系统 + 中间横屏图带（一张长卷匀速左移）+ 图带内单句字幕。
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
  const band = template.band;
  const palette = template.palette;
  const type = template.typography;
  const layout = template.layout;
  const scrollWidth = Math.round(width * band.scrollScale);
  const scrollAsset = path.join(imagesDir, "scroll.jpg");
  const scrollPng = path.join(imagesDir, "scroll.png");
  const scrollSource = fs.existsSync(scrollAsset) ? scrollAsset : scrollPng;
  if (!fs.existsSync(scrollSource)) {
    throw new Error(`Long-scroll template needs images/scroll.jpg (wide horizontal scroll), missing: ${scrollAsset}`);
  }

  const mediaDir = path.join(bodyDir, "media");
  const fontDir = path.join(bodyDir, "fonts");
  fs.mkdirSync(mediaDir, { recursive: true });
  fs.mkdirSync(fontDir, { recursive: true });
  fs.copyFileSync(scrollSource, path.join(mediaDir, `scroll${path.extname(scrollSource)}`));
  for (const font of ["HeiSong.ttf", "HeiTi.ttf"]) {
    fs.copyFileSync(
      path.join(template.dirAbs, "intro", "fonts", font),
      path.join(fontDir, font),
    );
  }
  const vendorDir = path.join(bodyDir, "vendor");
  fs.mkdirSync(vendorDir, { recursive: true });
  fs.copyFileSync(path.join(template.dirAbs, "vendor", "gsap.min.js"), path.join(vendorDir, "gsap.min.js"));

  const bodyRows = rows.filter((row) => Number(row.order) !== 1);
  const maxChars = Math.min(
    Number(type.captionMaxCharsPerLine) || 15,
    Math.max(8, Math.floor((width - 80) / Number(type.captionSize))),
  );

  const captionHtml = bodyRows
    .map((row) => {
      const lines = splitCaption(row.text, maxChars).slice(0, Number(type.captionMaxLines) || 2);
      const isSmall = lines.length > 1 || Array.from(row.text).length > maxChars;
      const size = isSmall ? type.captionSizeSmall : type.captionSize;
      return `      <div class="caption c${row.order}" style="font-size: ${size}px"><span>${lines.map(esc).join("<br />")}</span></div>`;
    })
    .join("\n");

  const captionTl = captionTimings
    .map(({ order, start, hold }) => [
      `      tl.fromTo(".c${order}", { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.26, ease: "power2.out" }, ${start});`,
      `      tl.to(".c${order}", { opacity: 0, y: -6, duration: 0.2, ease: "power1.in" }, ${Number((start + hold - 0.2).toFixed(2))});`,
    ].join("\n"))
    .join("\n");

  const firstStart = captionTimings.length ? captionTimings[0].start : 0;
  const bandFadeIn = 0.4;
  const travel = scrollWidth - width;

  const html = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <script src="vendor/gsap.min.js"></script>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      @font-face { font-family: "HeiSong"; src: url("fonts/HeiSong.ttf") format("truetype"); font-display: block; }
      @font-face { font-family: "HeiTi"; src: url("fonts/HeiTi.ttf") format("truetype"); font-display: block; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${palette.bg}; }
      body { font-family: "HeiTi", "HeiSong", sans-serif; color: #fff; }
      #root { position: relative; width: ${width}px; height: ${height}px; overflow: hidden;
        background: radial-gradient(120% 70% at 50% 0%, ${palette.bgGlow} 0%, ${palette.bg} 62%, #000 100%); }

      .band { position: absolute; left: 0; top: ${band.top}px; width: ${width}px; height: ${band.height}px; overflow: hidden; }
      .scroll { position: absolute; left: 0; top: 0; width: ${scrollWidth}px; height: ${band.height}px; will-change: transform; }
      .scroll img { display: block; width: ${scrollWidth}px; height: ${band.height}px; object-fit: cover; }
      .band::after { content: ""; position: absolute; inset: 0;
        background: radial-gradient(80% 70% at 50% 50%, rgba(0,0,0,0.26) 0%, rgba(0,0,0,0.12) 58%, rgba(0,0,0,0.36) 100%); }
      /* 字幕安全区：一条横向软压暗，像画面里的云影，不做底板 */
      .caption-veil { position: absolute; left: 0; right: 0; top: ${band.top + Math.round(band.height * layout.captionCenter - 105)}px;
        height: 210px; z-index: 5; pointer-events: none;
        background: linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.42) 32%, rgba(0,0,0,0.42) 68%, rgba(0,0,0,0) 100%); }
      .rule { position: absolute; left: 0; width: ${width}px; height: 1px; background: ${palette.ruleLine}; }
      .rule.top { top: ${band.top}px; }
      .rule.bottom { top: ${band.top + band.height}px; }

      .title-block { position: absolute; left: 0; right: 0; top: ${layout.titleTop}px; text-align: center; }
      .book-title { font-family: "HeiSong", serif; font-size: ${type.titleSize}px; line-height: 1.06; letter-spacing: 0.06em;
        color: ${palette.gold}; text-shadow: 0 0 22px rgba(201,164,104,0.22), 0 4px 14px rgba(0,0,0,0.9); }
      .series { margin-top: 14px; font-family: "HeiSong", serif; font-size: ${type.seriesSize}px; letter-spacing: 0.14em;
        color: ${palette.cream}; opacity: 0.92; text-shadow: 0 3px 10px rgba(0,0,0,0.85); }
      .kicker { position: absolute; left: 0; right: 0; top: ${layout.kickerTop}px; text-align: center;
        font-family: "HeiTi", sans-serif; font-size: ${type.kickerSize}px; letter-spacing: 0.10em; color: ${palette.muted};
        text-shadow: 0 2px 8px rgba(0,0,0,0.8); }

      .caption { position: absolute; left: 40px; right: 40px; top: ${band.top + Math.round(band.height * layout.captionCenter)}px;
        transform: translateY(-50%); z-index: 6; text-align: center; color: ${palette.caption};
        font-family: "HeiTi", sans-serif; line-height: 1.42; letter-spacing: 0.04em; opacity: 0;
        text-shadow: 0 2px 6px ${palette.captionShadow}, 0 6px 22px ${palette.captionShadow}; will-change: opacity, transform; }
      .caption span { display: block; }

      .watermark { position: absolute; left: 0; right: 0; top: ${layout.watermarkTop}px; text-align: center;
        font-family: "HeiSong", serif; font-size: ${type.watermarkSize}px; letter-spacing: 0.3em; color: ${palette.watermark}; }
      .grade { position: absolute; inset: 0; z-index: 9; pointer-events: none;
        background: radial-gradient(105% 78% at 50% 45%, rgba(0,0,0,0) 42%, rgba(0,0,0,0.55) 100%); }
    </style>
  </head>
  <body>
    <main id="root" data-composition-id="main" data-start="0" data-duration="${duration}" data-width="${width}" data-height="${height}">
      <section class="band">
        <div class="scroll"><img src="media/scroll${path.extname(scrollSource)}" alt="" /></div>
      </section>
      <div class="caption-veil"></div>
      <div class="rule top"></div>
      <div class="rule bottom"></div>
      <div class="title-block">
        <div class="book-title">《${esc(brief.display_title || brief.title)}》</div>
        <div class="series">${esc(brief.series || "")}</div>
      </div>
      <div class="kicker">${esc(brief.kicker || "")}</div>
${captionHtml}
      <div class="watermark">${esc(brief.watermark || `${brief.display_title || brief.title} · 经典读物`)}</div>
      <div class="grade"></div>
    </main>
    <script>
      window.__timelines = window.__timelines || {};
      var tl = gsap.timeline({ paused: true });
      tl.fromTo(".band", { opacity: 0 }, { opacity: 1, duration: ${bandFadeIn.toFixed(2)}, ease: "sine.out" }, 0);
      tl.fromTo(".title-block, .kicker", { opacity: 0 }, { opacity: 1, duration: 1.1, ease: "sine.out" }, 0.2);
      tl.fromTo(".watermark", { opacity: 0 }, { opacity: 1, duration: 1.6, ease: "sine.out" }, 1.2);
      // 一张长卷，全程匀速左移（不回头、不停顿）
      tl.fromTo(".scroll", { x: 0 }, { x: ${-travel}, duration: ${duration}, ease: "none" }, 0);
${captionTl}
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
        name: "template-02-changjuan-body",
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

  return { scrollWidth, maxChars, captionCount: bodyRows.length };
}
