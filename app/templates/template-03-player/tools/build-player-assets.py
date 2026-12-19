"""模板 3 · 黑胶听书：素材整理

输入 episodes/<书名>/images/raw/*.png（ImageGen 图，右下角带生成水印）
输出：
  player-background.png  满屏背景（1024x1456，裁掉底部水印）
  book-cover.png         唱片卡封面色（906x645，302:215，居中偏上取景）
  record-1..N.png        黑胶中心图（512x512 正方，圆形裁切后使用）

顺序约定：raw 里按 mtime，第 1 张 = 背景，第 2 张 = 封面，第 3 张起 = 唱片图。
"""
import os
import sys
from PIL import Image

BOTTOM_TRIM = 80
COVER_RATIO = 302 / 215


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
    if len(files) < 2:
        raise SystemExit("需要至少 2 张图：1 张背景 + 1 张封面（再加若干唱片图）")

    # 背景
    bg = load_no_watermark(files[0])
    bg.save(os.path.join(img_dir, "player-background.png"))
    print("player-background", bg.size)

    # 封面（取中上部，保留中心留白区）
    cover = load_no_watermark(files[1])
    w, h = cover.size
    crop_h = int(w / COVER_RATIO)
    if crop_h > h:
        crop_h = h
        crop_w = int(h * COVER_RATIO)
        left = (w - crop_w) // 2
        cover = cover.crop((left, 0, left + crop_w, h))
    else:
        top = int((h - crop_h) * 0.32)
        cover = cover.crop((0, top, w, top + crop_h))
    cover = cover.resize((906, 645), Image.LANCZOS)
    cover.save(os.path.join(img_dir, "book-cover.png"))
    print("book-cover", cover.size)

    # 唱片图
    records = files[2:]
    for index, path in enumerate(records, start=1):
        im = load_no_watermark(path)
        w, h = im.size
        side = min(w, h)
        left = (w - side) // 2
        top = (h - side) // 2
        im = im.crop((left, top, left + side, top + side)).resize((512, 512), Image.LANCZOS)
        im.save(os.path.join(img_dir, f"record-{index}.png"))
        print(f"record-{index}", im.size)
    if not records:
        print("WARN: 没有唱片图，播放器中心会空")


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else "episodes/围城-城里城外/images"
    main(target)
