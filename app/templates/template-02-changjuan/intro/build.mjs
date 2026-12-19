import fs from "node:fs";
import path from "node:path";

function esc(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * 模板 2 · 开场封面页
 * 满屏画面 + 上下压暗 + 书名/系列/要点居中，5 秒缓慢推近（终版按 intro 声线 trim 到约 3.03s）。
 */
export function buildIntro({ brief, template, introDir, imagesDir }) {
  const { width, height } = template.size;
  const palette = template.palette;
  const type = template.typography;
  const coverPath = ["intro-cover.png", "intro-cover.jpg"]
    .map((name) => path.join(imagesDir, name))
    .find((file) => fs.existsSync(file));
  if (!coverPath) {
    throw new Error(`Long-scroll template needs images/intro-cover.png (vertical cover), missing in ${imagesDir}`);
  }

  const mediaDir = path.join(introDir, "media");
  const fontDir = path.join(introDir, "fonts");
  fs.mkdirSync(mediaDir, { recursive: true });
  fs.mkdirSync(fontDir, { recursive: true });
  fs.copyFileSync(coverPath, path.join(mediaDir, `cover${path.extname(coverPath)}`));
  for (const font of ["HeiSong.ttf", "HeiTi.ttf"]) {
    fs.copyFileSync(path.join(template.dirAbs, "intro", "fonts", font), path.join(fontDir, font));
  }
  const vendorDir = path.join(introDir, "vendor");
  fs.mkdirSync(vendorDir, { recursive: true });
  fs.copyFileSync(path.join(template.dirAbs, "vendor", "gsap.min.js"), path.join(vendorDir, "gsap.min.js"));

  const introSeconds = Number(template.intro?.seconds) || 5;
  const titleSize = Math.min(
    Number(type.titleSize) + 12,
    Math.floor(600 / Math.max(1, Array.from(brief.display_title || brief.title).length + 2)),
  );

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
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: #000; }
      body { font-family: "HeiTi", "HeiSong", sans-serif; color: #fff; }
      #root { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; background: #000; }
      .cover { position: absolute; inset: 0; background-image: url("media/cover${path.extname(coverPath)}");
        background-size: cover; background-position: 50% 46%; transform-origin: 50% 46%; will-change: transform; }
      .shade { position: absolute; inset: 0;
        background:
          linear-gradient(180deg, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.24) 26%, rgba(0,0,0,0.20) 48%, rgba(0,0,0,0.72) 78%, rgba(0,0,0,0.9) 100%); }
      .frame { position: absolute; inset: 46px 40px; border: 1px solid rgba(201,164,104,0.26); }
      .center { position: absolute; left: 0; right: 0; top: 50%; transform: translateY(-52%); text-align: center; padding: 0 44px; }
      .book-title { font-family: "HeiSong", serif; font-size: ${titleSize}px; line-height: 1.1; letter-spacing: 0.08em;
        color: ${palette.gold}; text-shadow: 0 0 30px rgba(201,164,104,0.28), 0 6px 20px rgba(0,0,0,0.92); }
      .divider { margin: 26px auto 22px; width: 96px; height: 1px; background: rgba(201,164,104,0.55); }
      .series { font-family: "HeiSong", serif; font-size: ${type.seriesSize + 4}px; letter-spacing: 0.18em; color: ${palette.cream};
        text-shadow: 0 4px 14px rgba(0,0,0,0.9); }
      .kicker { margin-top: 18px; font-family: "HeiTi", sans-serif; font-size: ${type.kickerSize + 3}px; letter-spacing: 0.12em;
        color: rgba(232,220,200,0.88); text-shadow: 0 3px 12px rgba(0,0,0,0.9); }
    </style>
  </head>
  <body>
    <main id="root" data-composition-id="main" data-start="0" data-duration="${introSeconds}" data-width="${width}" data-height="${height}">
      <div class="cover"></div>
      <div class="shade"></div>
      <div class="frame"></div>
      <div class="center">
        <div class="book-title">《${esc(brief.display_title || brief.title)}》</div>
        <div class="divider"></div>
        <div class="series">${esc(brief.series || "")}</div>
        <div class="kicker">${esc(brief.kicker || "")}</div>
      </div>
    </main>
    <script>
      window.__timelines = window.__timelines || {};
      var tl = gsap.timeline({ paused: true });
      tl.fromTo(".cover", { scale: 1.02, x: 0 }, { scale: 1.09, x: -12, duration: ${introSeconds}, ease: "sine.inOut" }, 0);
      tl.fromTo(".center", { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 1.05, ease: "power2.out" }, 0.16);
      tl.fromTo(".frame", { opacity: 0 }, { opacity: 1, duration: 1.2, ease: "sine.out" }, 0.5);
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
`;

  fs.writeFileSync(path.join(introDir, "index.html"), html);
  fs.writeFileSync(
    path.join(introDir, "package.json"),
    JSON.stringify(
      {
        name: "template-02-changjuan-intro",
        private: true,
        type: "module",
        scripts: {
          check: "npx --yes hyperframes@0.7.33 lint && npx --yes hyperframes@0.7.33 validate && npx --yes hyperframes@0.7.33 inspect",
          render: "npx --yes hyperframes@0.7.33 render --quality standard --output renders/intro.mp4",
        },
      },
      null,
      2,
    ),
  );

  return { introSeconds };
}
