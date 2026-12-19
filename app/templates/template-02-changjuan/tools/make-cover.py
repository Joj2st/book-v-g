# -*- coding: utf-8 -*-
"""模板 2 · 长卷慢移 · 封面标准（9:16，1080x1920，深墨蓝金主题）

参考版式（老大 2026-12-15 给的《资治通鉴·处世七则》封面，原图 512x905）：
  1) 主书名：金笔书法，视觉宽 ~72% W，高 ~11% H
  2) 第二行（系列/栏目四字）：金笔书法，宽 ~51% W，高 ~7% H，与主书名间隔 ~1.7% H
  3) 副题（一句钩子）：奶白书法 + 1px 描边，高 ~3% H，与上行间隔 ~2.7% H
  4) 要点行：宋体小字，宽 ~71% W，高 ~2.2% H，与上行间隔 ~2.3% H
  5) 文字块整体起排位置：默认上方空 2 成（y = 20% H）；下方留给水墨插画
  6) 朱印：小巧（~92px），朱红方印，紧贴右下角

主题色固定沿用深墨蓝金：底 #03070c、金 #fcecbe→#9a682f、奶白 #f5ecdc、灰金 #d8cdb8。

用法（在 app 根目录跑，与其它脚本一致）：
  python templates/template-02-changjuan/tools/make-cover.py "<episode名称>" \
      [--bg episodes/<名>/images/cover-bg.png] [--out episodes/<名>/images/cover.png] \
      [--top-blank 0.20]

brief.json 里建议写：
  "cover": {
    "series": "识人铁律",
    "headline": "这三种人，再好也别深交",
    "tagline": "1300年历史验证 · 看完对照身边人",
    "seal": "识人"
  }
  缺省回退：title←display_title、headline←series、tagline←kicker、serious←series
底图要求：AI 生成的 9:16 竖版水墨插画（上方约 4 成浓雾暗部留白、下方山水/建筑/孤舟），
存 episodes/<名>/images/cover-bg.png；AI 水印落右下角，会被底部压黑遮掉。
"""
import argparse
import json
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

APP_ROOT = Path(__file__).resolve().parents[3]
F_BRUSH = APP_ROOT / "assets" / "fonts" / "MaShanZheng-Regular.ttf"
F_SONG = APP_ROOT / "templates" / "template-02-changjuan" / "intro" / "fonts" / "HeiSong.ttf"

W, H = 1080, 1920

CREAM = (245, 236, 220)
MUTED = (216, 205, 184)

# 版式常量（对照参考图实测比例 × 1080/1920 取整）
TITLE_TARGET_W = 775     # ~71.8% W
SERIES_TARGET_W = 555    # ~51.4% W
SUB_TARGET_W = 680       # ~63% W
TAG_MAX_W = 840          # 要点行上限宽
TAG_FONT_SIZE = 44
GAP_TITLE_SERIES = 30
GAP_SERIES_SUB = 52
GAP_SUB_TAG = 44
SEAL_SIZE = 92


def text_width(draw, text, font, tracking=0.0):
    return sum(draw.textlength(ch, font=font) for ch in text) + tracking * max(0, len(text) - 1)


def visual_bbox(text, font, tracking=0.0, stroke=0):
    """真实渲染后的视觉外框（含书法出锋），返回 (w, h)。"""
    n = max(1, len(text))
    tmp_w = int(font.size * (n + 2) * 1.6) + 400
    tmp_h = int(font.size * 2.6) + 200
    tmp = Image.new("RGBA", (tmp_w, tmp_h), (0, 0, 0, 0))
    td = ImageDraw.Draw(tmp)
    x = tmp_w / 2 - text_width(td, text, font, tracking) / 2
    for ch in text:
        td.text((x, 100), ch, font=font, fill=(255, 255, 255, 255),
                stroke_width=stroke, stroke_fill=(255, 255, 255, 255))
        x += td.textlength(ch, font=font) + tracking
    bb = tmp.getbbox()
    return (bb[2] - bb[0], bb[3] - bb[1]) if bb else (0, 0)


def fit_font(path, text, target_w, tracking=0.0, max_size=400, min_size=18, stroke=0):
    lo, hi = min_size, max_size
    best = lo
    while lo <= hi:
        mid = (lo + hi) // 2
        f = ImageFont.truetype(str(path), mid)
        w, _ = visual_bbox(text, f, tracking, stroke)
        if w <= target_w:
            best = mid
            lo = mid + 1
        else:
            hi = mid - 1
    return best


def render_tracked(text, font, tracking, fill, top_y, stroke=0, cx=W // 2):
    """按视觉外框居中绘制带字距文本，返回 (RGBA layer, bbox=(x0,y0,x1,y1))。"""
    if not text:
        return None, (cx, top_y, cx, top_y)
    n = len(text)
    tmp_w = int(font.size * (n + 2) * 1.6) + 400
    tmp_h = int(font.size * 2.6) + 200
    tmp = Image.new("RGBA", (tmp_w, tmp_h), (0, 0, 0, 0))
    td = ImageDraw.Draw(tmp)
    total = text_width(td, text, font, tracking)
    x = tmp_w / 2 - total / 2
    sf = fill[:3] + (255,)
    for ch in text:
        td.text((x, 100), ch, font=font, fill=fill, stroke_width=stroke, stroke_fill=sf)
        x += td.textlength(ch, font=font) + tracking
    bb = tmp.getbbox()
    glyph = tmp.crop(bb)
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gx = int(round(cx - glyph.width / 2))
    gy = int(round(top_y))
    layer.alpha_composite(glyph, (gx, gy))
    return layer, (gx, gy, gx + glyph.width, gy + glyph.height)


def gold_fill(mask, y0, y1, seed=11):
    """字形 mask 填充金箔渐变 + 云斑纹理 + 斜向高光。"""
    alpha = np.asarray(mask.split()[3]).astype(np.float32) / 255.0
    h, w = alpha.shape
    yy = np.arange(h, dtype=np.float32).reshape(h, 1)
    t = np.clip((yy - y0) / max(1.0, (y1 - y0)), 0, 1)
    stops_t = [0.00, 0.30, 0.66, 1.00]
    stops_rgb = [
        (252, 236, 190),
        (235, 199, 124),
        (199, 148, 76),
        (154, 104, 48),
    ]
    tfull = np.broadcast_to(t, (h, w))
    rgb = np.zeros((h, w, 3), dtype=np.float32)
    for c in range(3):
        rgb[:, :, c] = np.interp(tfull, stops_t, [p[c] for p in stops_rgb])
    rng = np.random.default_rng(seed)
    coarse = rng.normal(0, 1, (max(2, h // 20), max(2, w // 20))).astype(np.float32)
    cim = Image.fromarray(np.uint8(np.clip(coarse * 30 + 128, 0, 255))).resize((w, h), Image.BICUBIC)
    coarse_n = (np.asarray(cim).astype(np.float32) - 128) / 128.0
    fine = rng.normal(0, 1, (h, w)).astype(np.float32)
    fim = Image.fromarray(np.uint8(np.clip(fine * 36 + 128, 0, 255))).filter(ImageFilter.GaussianBlur(0.6))
    fine_n = (np.asarray(fim).astype(np.float32) - 128) / 128.0
    texture = 1 + coarse_n * 0.10 + fine_n * 0.06
    rgb = np.clip(rgb * texture[..., None], 0, 255)
    xs = np.arange(w, dtype=np.float32).reshape(1, w)
    sheen = 0.04 * np.sin((xs * 0.9 + yy * 0.55) / 26.0 + 1.3)
    rgb = np.clip(rgb * (1 + sheen[..., None]), 0, 255)
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = rgb.astype(np.uint8)
    out[:, :, 3] = (alpha * 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def with_shadow(base, layer, blur=8, offset=(0, 4), opacity=200):
    base_rgba = base.convert("RGBA")
    alpha = layer.split()[3].point(lambda v: int(v * opacity / 255))
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sh.paste((0, 0, 0, 255), (0, 0), alpha)
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    base_rgba.alpha_composite(sh, offset)
    base_rgba.alpha_composite(layer)
    return base_rgba.convert("RGB")


def load_background(bg_path, top_blank_frac):
    im = Image.open(str(bg_path)).convert("RGB")
    w, h = im.size
    target_ratio = W / H
    ratio = w / h
    if ratio > target_ratio:
        cw = int(h * target_ratio)
        left = (w - cw) // 2
        im = im.crop((left, 0, left + cw, h))
    elif ratio < target_ratio:
        ch = int(w / target_ratio)
        top = (h - ch) // 2
        im = im.crop((0, top, w, top + ch))
    im = im.resize((W, H), Image.LANCZOS)
    im = Image.eval(im, lambda v: int(min(255, max(0, (v - 4) * 1.03))))
    # 顶部暗雾托底：文字区压暗，到 56% 高度柔和淡出
    ov = Image.new("L", (1, H), 0)
    p = ov.load()
    for y in range(H):
        t = y / H
        if t < 0.30:
            p[0, y] = 180
        elif t < 0.56:
            p[0, y] = int(180 * ((0.56 - t) / 0.26) ** 1.25)
    im = Image.composite(Image.new("RGB", (W, H), (3, 7, 12)), im, ov.resize((W, H)))
    # 底部压黑：遮 AI 水印 + 暗角
    ov2 = Image.new("L", (1, H), 0)
    p2 = ov2.load()
    for y in range(H):
        t = y / H
        if t > 0.885:
            p2[0, y] = int(min(255, 255 * ((t - 0.885) / 0.095) ** 1.05))
    im = Image.composite(Image.new("RGB", (W, H), (2, 5, 9)), im, ov2.resize((W, H)))
    return im


def main():
    parser = argparse.ArgumentParser(description="模板2 封面标准：深墨蓝金 9:16 大字封面")
    parser.add_argument("episode", help="episodes/ 下的剧集目录名")
    parser.add_argument("--bg", default="", help="9:16 竖版水墨底图（默认 episodes/<名>/images/cover-bg.png）")
    parser.add_argument("--out", default="", help="输出 PNG（默认 episodes/<名>/images/cover.png）")
    parser.add_argument("--top-blank", type=float, default=0.20, help="上方留白占比（默认 0.20）")
    args = parser.parse_args()

    episode_dir = APP_ROOT / "episodes" / args.episode
    brief_path = episode_dir / "brief.json"
    if not brief_path.exists():
        sys.exit(f"brief.json not found: {brief_path}")
    brief = json.loads(brief_path.read_text(encoding="utf-8"))
    cover = brief.get("cover") or {}

    title = str(cover.get("title") or brief.get("display_title") or brief.get("title") or "").strip()
    if not title:
        sys.exit("brief.json 缺 display_title / cover.title")
    series = str(cover.get("series") or cover.get("gold_line") or "").strip()
    headline = str(cover.get("headline") or brief.get("series") or "").strip()
    tagline = str(cover.get("tagline") or brief.get("kicker") or "").strip()
    seal = str(cover.get("seal") or title[-2:] or "识人").strip()

    bg_path = Path(args.bg) if args.bg else episode_dir / "images" / "cover-bg.png"
    out_path = Path(args.out) if args.out else episode_dir / "images" / "cover.png"
    if not bg_path.exists():
        sys.exit(f"缺底图: {bg_path}\n先生成 9:16 竖版水墨底图（上方 4 成暗雾留白、下方山水）存到这里。")
    for fp in (F_BRUSH, F_SONG):
        if not fp.exists():
            sys.exit(f"缺字体: {fp}")

    base = load_background(bg_path, args.top_blank)

    # 1) 主书名（金笔书法）
    title_size = fit_font(F_BRUSH, title, TITLE_TARGET_W, tracking=6, max_size=300, stroke=1)
    title_layer, tb = render_tracked(title, ImageFont.truetype(str(F_BRUSH), title_size), 6,
                                     (255, 255, 255, 255), top_y=round(H * args.top_blank), stroke=1)

    # 2) 第二行（金笔书法，收窄）
    series_layer, sb = None, (W // 2, tb[3], W // 2, tb[3])
    if series:
        series_size = fit_font(F_BRUSH, series, SERIES_TARGET_W, tracking=8, max_size=220, stroke=1)
        series_top = tb[3] + GAP_TITLE_SERIES
        series_layer, sb = render_tracked(series, ImageFont.truetype(str(F_BRUSH), series_size), 8,
                                          (255, 255, 255, 255), top_y=series_top, stroke=1)

    # 金色填充 + 浮雕 + 外发光 + 投影
    gold_mask = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gold_mask.alpha_composite(title_layer)
    if series_layer is not None:
        gold_mask.alpha_composite(series_layer)
    gold = gold_fill(gold_mask, tb[1], sb[3], seed=11)
    alpha = gold.split()[3]

    hi = Image.new("RGBA", (W, H), (255, 244, 208, 0))
    hi_mask = Image.new("L", (W, H), 0)
    hi_mask.paste(alpha, (-2, -2))
    edge = np.clip(np.asarray(hi_mask).astype(np.int16) - np.asarray(alpha).astype(np.int16), 0, 255).astype(np.uint8)
    hi.putalpha(Image.fromarray(edge))
    hi = hi.filter(ImageFilter.GaussianBlur(0.8))

    lo = Image.new("RGBA", (W, H), (64, 38, 14, 0))
    lo_mask = Image.new("L", (W, H), 0)
    lo_mask.paste(alpha, (2, 3))
    edge2 = np.clip(np.asarray(lo_mask).astype(np.int16) - np.asarray(alpha).astype(np.int16), 0, 255).astype(np.uint8)
    lo.putalpha(Image.fromarray(edge2))
    lo = lo.filter(ImageFilter.GaussianBlur(0.8))

    glow_l = Image.new("RGBA", (W, H), (201, 164, 104, 0))
    glow_l.putalpha(alpha.point(lambda v: int(v * 0.26)))
    glow_l = glow_l.filter(ImageFilter.GaussianBlur(11))

    base_rgba = base.convert("RGBA")
    base_rgba.alpha_composite(glow_l)
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sh.paste((0, 0, 0, 255), (0, 0), alpha.point(lambda v: int(v * 0.80)))
    sh = sh.filter(ImageFilter.GaussianBlur(12))
    base_rgba.alpha_composite(sh, (0, 10))
    base_rgba.alpha_composite(gold)
    base_rgba.alpha_composite(lo)
    base_rgba.alpha_composite(hi)
    base = base_rgba.convert("RGB")

    cursor_bottom = sb[3]
    last_layer_name = "series" if series else "title"

    # 3) 副题（奶白书法 + 淡描边；直接排在第二行下方）
    if headline:
        sub_size = fit_font(F_BRUSH, headline, SUB_TARGET_W, tracking=4, max_size=110, stroke=1)
        sub_top = cursor_bottom + (GAP_SERIES_SUB if last_layer_name == "series" else 34)
        sub_layer, sub_b = render_tracked(headline, ImageFont.truetype(str(F_BRUSH), sub_size), 4,
                                          CREAM + (255,), top_y=sub_top, stroke=1)
        base = with_shadow(base, sub_layer, 7, (0, 4), 205)
        cursor_bottom = sub_b[3]
        last_layer_name = "headline"

    # 4) 要点行（宋体小字，一行；太宽则收字号）
    if tagline:
        f_tag = ImageFont.truetype(str(F_SONG), TAG_FONT_SIZE)
        dummy = ImageDraw.Draw(Image.new("L", (10, 10)))
        tw = text_width(dummy, tagline, f_tag, 4)
        if tw > TAG_MAX_W:
            f_tag = ImageFont.truetype(str(F_SONG), max(26, int(TAG_FONT_SIZE * TAG_MAX_W / tw)))
        tag_top = cursor_bottom + GAP_SUB_TAG
        tag_layer, tag_b = render_tracked(tagline, f_tag, 4, MUTED + (245,), top_y=tag_top)
        base = with_shadow(base, tag_layer, 6, (0, 3), 200)
        cursor_bottom = tag_b[3]

    # 5) 朱印：贴右下角
    if seal:
        seal = seal[:2]
        seal_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sd = ImageDraw.Draw(seal_layer)
        sw = sh_ = SEAL_SIZE
        sx, sy = W - sw - 44, H - sh_ - 48
        sd.rounded_rectangle([sx, sy, sx + sw, sy + sh_], radius=8, fill=(155, 42, 34, 240))
        sd.rounded_rectangle([sx + 6, sy + 6, sx + sw - 6, sy + sh_ - 6], radius=4,
                             outline=(240, 220, 188, 215), width=2)
        f_seal = ImageFont.truetype(str(F_BRUSH), 42)
        if len(seal) == 1:
            sd.text((sx + sw / 2, sy + sh_ / 2), seal, font=f_seal,
                    fill=(246, 231, 208, 245), anchor="mm")
        else:
            for i, ch in enumerate(seal):
                sd.text((sx + sw / 2, sy + 30 + i * 34), ch, font=f_seal,
                        fill=(246, 231, 208, 245), anchor="mm")
        base = with_shadow(base, seal_layer, 8, (0, 3), 185)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    base.save(str(out_path), quality=95)
    print(json.dumps({
        "output": str(out_path),
        "size": [W, H],
        "title": {"text": title, "bbox": list(tb)},
        "series": {"text": series, "bbox": list(sb)} if series else None,
        "headline": headline,
        "tagline": tagline,
        "seal": seal,
        "text_block_bottom": int(cursor_bottom),
        "top_blank_ratio": args.top_blank,
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
