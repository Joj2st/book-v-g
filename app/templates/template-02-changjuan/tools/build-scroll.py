"""模板 2 · 长卷与封面合成

输入：episodes/<书名>/images/raw/*.png（1 张竖封面 + 3 张横长卷段，ImageGen 生成，右下角带水印）
输出：episodes/<书名>/images/intro-cover.png（720x1280）
      episodes/<书名>/images/scroll.png（1872x528，可被 scrollScale 调节）
      episodes/<书名>/images/scroll-raw.jpg（未调色版，留档）

要点：
1. 一律先裁掉底部 80px，去掉生成水印；
2. 长卷每段按 1:1 像素裁 690x528（不放大，避免糊），按 590px 步进拼接，接缝 100px 交叉淡化；
3. 统一压成暮色墨青（亮度 0.40 + 提对比 + 冷偏移 + 轻暗角），否则白字幕压不住宣纸底。
"""
import os
import sys
import numpy as np
from PIL import Image

BOTTOM_TRIM = 80
BAND_W, BAND_H = 1872, 528
STEP = 590
FEATHER = 100
SEG_W = STEP + FEATHER  # 690


def grade(im, brightness=0.40, contrast=1.34, pivot=0.15, lift=0.15,
          tint=(0.035, 0.050, 0.056), tint_mix=0.06, sat=0.85, vignette=0.20):
    arr = np.asarray(im.convert("RGB")).astype(np.float32) / 255.0
    arr = np.clip((arr * brightness - pivot) * contrast + lift, 0, 1)
    arr = arr * (1 - tint_mix) + np.array(tint, dtype=np.float32) * tint_mix
    gray = arr.mean(axis=2, keepdims=True)
    arr = gray + (arr - gray) * sat
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    r = np.sqrt(((xx - w / 2) / (w * 0.62)) ** 2 + ((yy - h / 2) / (h * 0.95)) ** 2)
    v = np.clip(1 - vignette * np.clip(r - 0.62, 0, 1) / 0.38, 0, 1)[..., None]
    arr = np.clip(arr * v, 0, 1)
    return Image.fromarray((arr * 255).astype(np.uint8))


def load_no_watermark(path):
    im = Image.open(path).convert("RGB")
    w, h = im.size
    return im.crop((0, 0, w, h - BOTTOM_TRIM))


def main(img_dir):
    raw = os.path.join(img_dir, "raw")
    files = sorted(
        [os.path.join(raw, f) for f in os.listdir(raw) if f.lower().endswith(".png")],
        key=os.path.getmtime,
    )
    if len(files) < 4:
        raise SystemExit(f"需要在 {raw} 放 1 张竖封面 + 3 张横长卷段，当前只有 {len(files)} 张")
    print("sources:")
    for f in files:
        print("  ", os.path.basename(f), Image.open(f).size)

    # 1) 封面：竖版裁 9:16 → 720x1280 → 暮色调
    c = load_no_watermark(files[0])
    cw, ch = c.size
    crop_w = int(ch * 720 / 1280)
    if crop_w <= cw:
        left = (cw - crop_w) // 2
        c = c.crop((left, 0, left + crop_w, ch))
    c = c.resize((720, 1280), Image.LANCZOS)
    c = grade(c, brightness=0.42, contrast=1.30, pivot=0.13, lift=0.14, vignette=0.32)
    c.save(os.path.join(img_dir, "intro-cover.png"))
    print("intro-cover", c.size)

    # 2) 长卷：三段 1:1 裁切拼接
    piece_imgs = []
    for p in files[1:4]:
        im = load_no_watermark(p)
        w, h = im.size
        crop_w, crop_h = min(SEG_W, w), min(BAND_H, h)
        left = (w - crop_w) // 2
        top = max(0, int((h - crop_h) * 0.78))
        im2 = im.crop((left, top, left + crop_w, top + crop_h))
        if im2.size != (SEG_W, BAND_H):
            im2 = im2.resize((SEG_W, BAND_H), Image.LANCZOS)
        piece_imgs.append(im2)

    canvas = Image.new("RGB", (BAND_W, BAND_H), (232, 228, 216))
    for i, im in enumerate(piece_imgs):
        x = i * STEP
        if i == 0:
            canvas.paste(im, (x, 0))
            continue
        region = canvas.crop((x, 0, min(x + FEATHER, BAND_W), BAND_H))
        a = np.asarray(region).astype(np.float32)
        b = np.asarray(im.crop((0, 0, FEATHER, BAND_H))).astype(np.float32)
        width = min(a.shape[1], b.shape[1])
        alpha = np.linspace(0, 1, width).reshape(1, width, 1)
        blended = (a[:, :width] * (1 - alpha) + b[:, :width] * alpha).astype(np.uint8)
        canvas.paste(Image.fromarray(blended), (x, 0))
        canvas.paste(im.crop((width, 0, SEG_W, BAND_H)), (x + width, 0))

    canvas.save(os.path.join(img_dir, "scroll-raw.jpg"), quality=96)
    graded = grade(canvas)
    graded.save(os.path.join(img_dir, "scroll.png"))
    print("scroll raw", canvas.size)
    print("scroll graded", graded.size)


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else "episodes/资治通鉴-才德之辨/images"
    main(target)
