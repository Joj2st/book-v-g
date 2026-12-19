#!/usr/bin/env node
/**
 * Edge 语音配音（只走自建口播，替代剪映导出）
 *
 *   node scripts/generate-voiceover-edge.mjs "<书名>" [--voice zh-CN-YunjianNeural] \
 *        [--rate=-8%] [--pitch=-3Hz] [--opener] [--out <path>]
 *
 * - 依赖 npm 包 `msedge-tts`（项目内 npm i msedge-tts；python 的 edge-tts 目前被服务端 403 挡住）
 * - 文本取 approved 的 script.csv：书名行 + 正文行，句间补「。」给停顿；不朗读书名号
 * - 默认输出 audio/body-voiceover.mp3，接着跑：
 *     node scripts/finalize-generated-voiceover.mjs "<书名>" A --source jianying
 *     node scripts/create-body-timings.mjs "<书名>"
 * - `--opener` 仅模板 1 用：开头先念「今天分享的是」并留 0.4s 静音；模板 2 不要这个开关
 */
import fs from "node:fs";
import path from "node:path";
import { readCsv } from "./lib/csv.mjs";
import { resolveScriptVersion } from "./lib/script-version.mjs";
import { resolveTemplate } from "./lib/template-registry.mjs";

const ROOT = process.cwd();
const argv = process.argv.slice(2);
const episodeName = argv.find((arg) => !arg.startsWith("--") && argv.indexOf(arg) === 0)
  || argv[0];

function flagValue(name, fallback = "") {
  const eq = argv.find((arg) => arg.startsWith(`${name}=`));
  if (eq) return eq.slice(name.length + 1);
  const index = argv.indexOf(name);
  if (index >= 0 && argv[index + 1] && !argv[index + 1].startsWith("--")) return argv[index + 1];
  return fallback;
}

if (!episodeName || episodeName.startsWith("--")) {
  console.error('Usage: node scripts/generate-voiceover-edge.mjs "<episode-name>" [--voice zh-CN-YunjianNeural] [--rate=-8%] [--pitch=-3Hz] [--opener]');
  process.exit(1);
}

const episodeDir = path.join(ROOT, "episodes", episodeName);
if (!fs.existsSync(episodeDir)) throw new Error(`Episode not found: ${episodeDir}`);
const brief = JSON.parse(fs.readFileSync(path.join(episodeDir, "brief.json"), "utf8"));
const template = resolveTemplate(ROOT, brief);
// 模板 1 要「今天分享的是」开场白；模板 2 不要（--opener 可强行加，--no-opener 可去掉）
const templateNeedsOpener = template.intro?.mode !== "none";
const addOpener = argv.includes("--no-opener") ? false : (templateNeedsOpener || argv.includes("--opener"));
if (!addOpener) console.log(`Template ${template.id}: no opener line`);

const voice = flagValue("--voice", "zh-CN-YunjianNeural");
const rate = flagValue("--rate", "-8%");
const pitch = flagValue("--pitch", "-3Hz");
const version = flagValue("--script-version", resolveScriptVersion(episodeDir));
const outPath = flagValue("--out", path.join(episodeDir, "audio", "body-voiceover.mp3"));

const rows = readCsv(path.join(episodeDir, "script.csv")).rows
  .filter((row) => row.version === version)
  .sort((a, b) => Number(a.order) - Number(b.order));
if (!rows.length) throw new Error(`No script rows for version ${version}`);

const title = String(rows[0].text || "").replace(/[《》]/g, "").trim();
const bodyLines = rows.slice(1).map((row) => String(row.text || "").trim()).filter(Boolean);
// script.csv 行内不带标点；朗读时补句号给停顿，不改变字幕
const speak = (addOpener ? "今天分享的是。" : "") + [title, ...bodyLines].join("。") + "。";

const { MsEdgeTTS, OUTPUT_FORMAT } = await import("msedge-tts");
const tts = new MsEdgeTTS();
await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
const stream = tts.toStream(speak, { rate, pitch }).audioStream;

const chunks = [];
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("Edge TTS timed out after 180s")), 180000);
  stream.on("data", (chunk) => chunks.push(chunk));
  stream.on("end", () => { clearTimeout(timer); resolve(); });
  stream.on("close", () => { clearTimeout(timer); resolve(); });
  stream.on("error", (error) => { clearTimeout(timer); reject(error); });
});

const buffer = Buffer.concat(chunks);
if (buffer.length < 10 * 1024) {
  throw new Error(`Edge TTS returned only ${buffer.length} bytes; check voice name / network`);
}
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, buffer);

console.log(JSON.stringify({
  out: path.relative(ROOT, outPath),
  voice,
  rate,
  pitch,
  opener: addOpener,
  lines: bodyLines.length,
  chars: Array.from(bodyLines.join("")).length,
  bytes: buffer.length,
}, null, 2));
console.log(`Next: node scripts/finalize-generated-voiceover.mjs "${episodeName}" ${version} --source jianying`);
