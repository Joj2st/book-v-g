#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
任务 1 · 步骤 1.1：把用户上传的视频/音频转成**字幕格式的纯文本稿**（一句一行，不带时间轴）

用法:
    python scripts/extract-subtitles.py <媒体文件> <输出.txt> [选项]

选项:
    --model small|medium|base    Whisper 模型，默认 small（本机缓存已有 small）
    --srt <路径>                 同时导出带时间轴的 srt（可选，默认不导）
    --fix-file <fixes.json>      额外替换表，格式 [["识错","应为"], ...]（按顺序长串优先）
    --no-simplify                跳过繁简统一
    --keep-wav                   保留临时 16k 单声道 wav

退出码: 0 成功 / 2 参数或依赖问题 / 3 转写失败

依赖（二选一）:
    A. python + faster-whisper（本机已验证：D:/python311/python.exe，离线可用）
    B. whisper-cli（whisper.cpp）+ models/ggml-*.bin，走 --engine whispercpp（未实现时用 A）

为什么默认 faster-whisper：
    400 秒音频 / small / CPU int8 / beam5 实测约 70 秒，且模型缓存可离线复用。
    whisper.cpp 需要额外二进制约 30MB + 模型 140MB，网络受限时更容易失败。
"""

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile

try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

# 常见繁体/异体 → 简体（转写模型常混入，覆盖高频字；缺失字会原样保留并告警）
T2S = {
    "來": "来", "價": "价", "儲": "储", "別": "别", "則": "则", "勢": "势", "卻": "却",
    "問": "问", "學": "学", "實": "实", "導": "导", "層": "层", "悶": "闷", "態": "态",
    "慣": "惯", "搶": "抢", "時": "时", "會": "会", "條": "条", "氣": "气", "沒": "没",
    "減": "减", "澱": "淀", "為": "为", "爭": "争", "牽": "牵", "現": "现", "穩": "稳",
    "結": "结", "緒": "绪", "總": "总", "習": "习", "職": "职", "處": "处", "裏": "里",
    "裡": "里", "見": "见", "視": "视", "評": "评", "誇": "夸", "認": "认", "讓": "让",
    "資": "资", "質": "质", "辭": "辞", "進": "进", "還": "还", "長": "长", "難": "难",
    "預": "预", "領": "领", "這": "这", "個": "个", "們": "们", "對": "对", "開": "开",
    "後": "后", "經": "经", "給": "给", "應": "应", "說": "说", "話": "话", "過": "过",
    "麼": "么", "動": "动", "體": "体", "關": "关", "業": "业", "點": "点", "電": "电",
    "車": "车", "門": "门", "間": "间", "頭": "头", "臉": "脸", "樣": "样", "與": "与",
    "從": "从", "東": "东", "樂": "乐", "愛": "爱", "買": "买", "賣": "卖", "錢": "钱",
    "銀": "银", "網": "网", "場": "场", "誰": "谁", "親": "亲", "歲": "岁", "萬": "万",
    "軍": "军", "國": "国", "無": "无", "幾": "几", "讀": "读", "書": "书", "聽": "听",
    "覺": "觉", "驚": "惊", "錯": "错", "鐵": "铁", "隻": "只", "雙": "双", "邊": "边",
    "還": "还", "隨": "随", "險": "险", "驗": "验", "齊": "齐", "擊": "击", "戰": "战",
    "權": "权", "讓": "让", "譽": "誉", "誠": "诚", "擔": "担", "掛": "挂", "輕": "轻",
}

PUNCT = {",": "，", "?": "？", "!": "！", ":": "：", ";": "；"}


def die(msg, code=2):
    print(f"[extract-subtitles] {msg}", file=sys.stderr)
    sys.exit(code)


def check_ffmpeg():
    try:
        subprocess.run(["ffmpeg", "-version"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    except Exception:
        die("找不到 ffmpeg，请先安装并加入 PATH")


def to_wav(src, dst):
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", src, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", dst],
        check=True,
    )


def transcribe(wav, model_name):
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        die(
            "缺少 faster-whisper。装法：\n"
            "  <python> -m venv .venv && .venv/bin/pip install faster-whisper\n"
            "或改用 skill 的 whisper-cli 路线（见 docs/video-to-script.md）",
            3,
        )
    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        wav,
        language="zh",
        beam_size=5,
        temperature=0,
        condition_on_previous_text=False,
        initial_prompt="以下是一段普通话口播，请加标点。",
    )
    out = []
    for s in segments:
        t = s.text.strip()
        if t:
            out.append((s.start, s.end, t))
            print(f"[{s.start:7.2f} -> {s.end:7.2f}] {t}", flush=True)
    return out, info.duration


def simplify(text):
    unknown = set()
    chars = []
    for ch in text:
        if "\u4e00" <= ch <= "\u9fa5":
            try:
                ch.encode("gb2312")
                chars.append(ch)
            except UnicodeEncodeError:
                mapped = T2S.get(ch, ch)
                chars.append(mapped)
                if mapped == ch:
                    unknown.add(ch)
        else:
            chars.append(ch)
    return "".join(chars), unknown


def normalize_punct(text):
    for a, b in PUNCT.items():
        text = text.replace(a, b)
    return text


def apply_fixes(text, fixes):
    for a, b in fixes:
        text = text.replace(a, b)
    return text


def ts(x):
    h = int(x // 3600)
    m = int((x % 3600) // 60)
    sec = int(x % 60)
    ms = int(round((x - int(x)) * 1000))
    if ms == 1000:
        sec += 1
        ms = 0
    return f"{h:02d}:{m:02d}:{sec:02d},{ms:03d}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("media")
    ap.add_argument("out_txt")
    ap.add_argument("--model", default="small")
    ap.add_argument("--srt")
    ap.add_argument("--fix-file")
    ap.add_argument("--no-simplify", action="store_true")
    ap.add_argument("--keep-wav", action="store_true")
    args = ap.parse_args()

    if not os.path.isfile(args.media):
        die(f"文件不存在: {args.media}")
    check_ffmpeg()

    fixes = []
    if args.fix_file:
        with open(args.fix_file, encoding="utf-8") as f:
            fixes = json.load(f)
        fixes.sort(key=lambda p: -len(p[0]))  # 长串优先，避免短串先吃掉

    tmpdir = tempfile.mkdtemp(prefix="subs_")
    wav = os.path.join(tmpdir, "audio.wav")
    try:
        to_wav(args.media, wav)
        print(f"[extract-subtitles] 抽音轨完成 -> {wav}", flush=True)
        segs, duration = transcribe(wav, args.model)
    finally:
        if not args.keep_wav:
            try:
                os.remove(wav)
                os.rmdir(tmpdir)
            except Exception:
                pass

    if not segs:
        die("没有识别出任何语音内容", 3)

    lines = []
    unknown_all = set()
    for _, _, text in segs:
        t = normalize_punct(text)
        t = apply_fixes(t, fixes)
        if not args.no_simplify:
            t, unknown = simplify(t)
            unknown_all |= unknown
        lines.append(t)

    with open(args.out_txt, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")

    if args.srt:
        with open(args.srt, "w", encoding="utf-8") as f:
            for i, (start, end, text) in enumerate(segs, 1):
                t = normalize_punct(text)
                t = apply_fixes(t, fixes)
                if not args.no_simplify:
                    t, _ = simplify(t)
                f.write(f"{i}\n{ts(start)} --> {ts(end)}\n{t}\n\n")

    han = len(re.findall(r"[\u4e00-\u9fa5]", "".join(lines)))
    print("", flush=True)
    print(f"[extract-subtitles] 完成  时长 {duration:.1f}s / {len(lines)} 句 / {han} 汉字", flush=True)
    print(f"[extract-subtitles] 输出  {args.out_txt}", flush=True)
    if args.srt:
        print(f"[extract-subtitles] 字幕  {args.srt}", flush=True)
    if unknown_all:
        print(
            f"[extract-subtitles] 注意：{len(unknown_all)} 个未收录字符原样保留 -> {''.join(sorted(unknown_all))}\n"
            f"  这些多为异体字或音错，请对照原音人工校正后再交付。",
            flush=True,
        )
    print(
        "[extract-subtitles] 下一步：**停下来等用户看稿**，确认后再做二创建议与改写，不要自动往下走。",
        flush=True,
    )


if __name__ == "__main__":
    main()
