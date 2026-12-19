#!/usr/bin/env node
/**
 * 模板 2 · 把封面拼到成片最前面 N 帧（默认 5 帧 = 30fps 下 0.167s），方便平台用首帧当封面。
 *
 * 用法（在 app 根目录跑）：
 *   node scripts/prepend-cover.mjs "<episode名称>" [--frames 5] [--cover episodes/<名>/images/cover.png] [--output <mp4>]
 *
 * 行为：
 *   - 源成片取 production-report.json 的 output；封面默认 images/cover.png，需为 9:16（会自动缩到 720x1280 撑满裁切）
 *   - 前 N 帧画面=封面；原片视频整体后移 N 帧
 *   - 原片口播/BGM 音频整体后移 N/fps 秒（adelay），保证字幕/口型/音乐关系不漂
 *   - 输出默认 renders/<原成片名>-cover<N>f.mp4，不改原成片与 production-report.json
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = process.cwd();
const [episodeName, ...rest] = process.argv.slice(2);

function usage(msg) {
  if (msg) console.error(msg);
  console.error("Usage: node scripts/prepend-cover.mjs <episode-name> [--frames 5] [--cover path] [--output path]");
  process.exit(2);
}

function parseArgs(values) {
  const out = { frames: 5, cover: "", output: "" };
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (v === "--frames") out.frames = Number(values[++i]);
    else if (v.startsWith("--frames=")) out.frames = Number(v.slice("--frames=".length));
    else if (v === "--cover") out.cover = values[++i] || "";
    else if (v.startsWith("--cover=")) out.cover = v.slice("--cover=".length);
    else if (v === "--output") out.output = values[++i] || "";
    else if (v.startsWith("--output=")) out.output = v.slice("--output=".length);
    else usage(`Unknown argument: ${v}`);
  }
  return out;
}

if (!episodeName) usage();
const opts = parseArgs(rest);
if (!Number.isInteger(opts.frames) || opts.frames < 1 || opts.frames > 300) {
  usage("--frames must be an integer between 1 and 300");
}
const FPS = 30;
const episodeDir = path.join(ROOT, "episodes", episodeName);
if (!fs.existsSync(episodeDir)) usage(`Episode not found: ${episodeDir}`);

const reportPath = path.join(episodeDir, "production-report.json");
if (!fs.existsSync(reportPath)) usage(`Missing production-report.json: ${reportPath}`);
const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
if (!report.output) usage("production-report.json has no output field");
const sourceVideo = path.resolve(episodeDir, report.output);
if (!fs.existsSync(sourceVideo)) usage(`Source render not found: ${sourceVideo}`);

const coverPath = opts.cover
  ? path.resolve(ROOT, opts.cover)
  : path.join(episodeDir, "images", "cover.png");
if (!fs.existsSync(coverPath)) usage(`Cover image not found: ${coverPath}`);

const stem = path.basename(sourceVideo, path.extname(sourceVideo));
const outputPath = opts.output
  ? path.resolve(ROOT, opts.output)
  : path.join(episodeDir, "renders", `${stem}-cover${opts.frames}f.mp4`);
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
if (path.resolve(outputPath) === path.resolve(sourceVideo)) {
  usage("Refusing to overwrite the source render; pass a different --output.");
}

const delayMs = Math.round((opts.frames / FPS) * 1000);
const filter = [
  `[0:v]scale=720:1280:force_original_aspect_ratio=increase:flags=lanczos,crop=720:1280,setsar=1,format=yuv420p,trim=end_frame=${opts.frames},setpts=PTS-STARTPTS[cv]`,
  "[1:v]setpts=PTS-STARTPTS[mv]",
  "[cv][mv]concat=n=2:v=1:a=0[v]",
  `[1:a]adelay=${delayMs}|${delayMs},asetpts=PTS-STARTPTS[a]`,
].join(";");

const args = [
  "-hide_banner", "-loglevel", "error", "-y",
  "-loop", "1", "-framerate", String(FPS), "-t", "1", "-i", coverPath,
  "-i", sourceVideo,
  "-filter_complex", filter,
  "-map", "[v]", "-map", "[a]",
  "-r", String(FPS), "-fps_mode", "cfr",
  "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p",
  "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
  outputPath,
];
const res = spawnSync("ffmpeg", args, { cwd: ROOT, encoding: "utf8", shell: false });
if (res.status !== 0) {
  console.error(res.stderr || res.stdout || `ffmpeg failed with status ${res.status}`);
  process.exit(1);
}

const probe = spawnSync("ffprobe", [
  "-v", "error",
  "-show_entries", "format=duration,size:stream=codec_name,width,height,avg_frame_rate,nb_frames",
  "-of", "json", outputPath,
], { cwd: ROOT, encoding: "utf8", shell: false });
let info = null;
if (probe.status === 0) {
  try { info = JSON.parse(probe.stdout); } catch {}
}
console.log(JSON.stringify({
  output: outputPath,
  sourceVideo,
  cover: coverPath,
  frames: opts.frames,
  fps: FPS,
  coverSeconds: Number((opts.frames / FPS).toFixed(4)),
  audioDelayMs: delayMs,
  probe: info,
}, null, 2));
