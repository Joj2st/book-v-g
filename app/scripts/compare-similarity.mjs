#!/usr/bin/env node
// 任务 1 门禁：比较「视频提取的字幕稿」与「二创字幕稿」的字面重合度
//
// 用法：
//   node scripts/compare-similarity.mjs <源稿.txt> <二创稿.txt> [--max 10] [--json]
//
// 退出码：0 = 通过；1 = 超过阈值；2 = 用法/文件错误
//
// 为什么用 4-gram 而不是句子相似度：句子级字符比值对短句严重失真。
// 例："什么时候该收手" vs "什么时候该往前走" 语义相反也能算出 66%。
// 字面重合必须按「连续字数」和「n-gram 重合率」判定，与中文查重系统口径一致。

import fs from 'node:fs';

const argv = process.argv.slice(2);
if (argv.length < 2) {
  console.error('用法: node scripts/compare-similarity.mjs <源稿.txt> <二创稿.txt> [--max 10] [--json]');
  process.exit(2);
}

const asJson = argv.includes('--json');
const maxIdx = argv.indexOf('--max');
const MAX = maxIdx >= 0 ? Number(argv[maxIdx + 1]) : 10;
const pos = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--')) {
    if (a === '--max') i++;
    continue;
  }
  pos.push(a);
}
if (pos.length < 2) {
  console.error('需要两个文件路径：源稿、二创稿');
  process.exit(2);
}

const readLines = (p) => {
  try {
    return fs
      .readFileSync(p, 'utf8')
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  } catch (e) {
    console.error('读取失败:', p, e.message);
    process.exit(2);
  }
};

const clean = (s) => s.replace(/[^\u4e00-\u9fa5]/g, '');

const srcLines = readLines(pos[0]);
const newLines = readLines(pos[1]);
const A = clean(srcLines.join(''));
const B = clean(newLines.join(''));

if (!A || !B) {
  console.error('文本为空（去标点后没有汉字）');
  process.exit(2);
}

// ---------- n-gram 重合率 ----------
const ngramSet = (s, n) => {
  const set = new Set();
  for (let i = 0; i <= s.length - n; i++) set.add(s.slice(i, i + n));
  return set;
};
const overlap = (n) => {
  const SA = ngramSet(A, n);
  const SB = ngramSet(B, n);
  let hit = 0;
  for (const g of SB) if (SA.has(g)) hit++;
  return SB.size ? hit / SB.size : 0;
};
const g4 = overlap(4);
const g8 = overlap(8);
const g10 = overlap(10);

// ---------- 最长连续公共子串（滚动 DP，记录起点） ----------
function longestCommon(a, b) {
  const n = a.length;
  const m = b.length;
  let prev = new Uint32Array(m + 1);
  let cur = new Uint32Array(m + 1);
  let best = 0;
  let bestEndA = 0;
  for (let i = 1; i <= n; i++) {
    const ai = a.charCodeAt(i - 1);
    for (let j = 1; j <= m; j++) {
      if (ai === b.charCodeAt(j - 1)) {
        const v = prev[j - 1] + 1;
        cur[j] = v;
        if (v > best) {
          best = v;
          bestEndA = i;
        }
      } else {
        cur[j] = 0;
      }
    }
    [prev, cur] = [cur, prev];
    cur.fill(0);
  }
  return { len: best, text: a.slice(bestEndA - best, bestEndA) };
}

const lcs = longestCommon(A, B);

// ---------- ≥13 字连续重合块（滑动窗口去重，取极大块） ----------
const THIRTEEN = 13;
const blocks = [];
{
  const seen = new Set();
  const maxStart = Math.max(0, lcs ? 1 : 0); // 占位，真正扫描在下面
  for (let i = 0; i <= B.length - THIRTEEN; i++) {
    const win = B.slice(i, i + THIRTEEN);
    if (A.includes(win) && !seen.has(win)) {
      // 向右扩展成极大块
      let len = THIRTEEN;
      while (i + len < B.length && A.includes(B.slice(i, i + len + 1))) len++;
      const text = B.slice(i, i + len);
      if (!blocks.some((b) => b.text.includes(text) || text.includes(b.text))) {
        blocks.push({ len, text });
      }
      seen.add(win);
    }
  }
  blocks.sort((x, y) => y.len - x.len);
}

// ---------- 句级对齐（仅作定位线索，不作判定依据） ----------
const dice = (x, y) => {
  if (!x.length || !y.length) return 0;
  const { len } = longestCommon(x, y);
  return (2 * len) / (x.length + y.length);
};

const rows = [];
for (const line of newLines) {
  const cb = clean(line);
  if (cb.length < 4) continue;
  let best = { score: 0, src: '', lc: 0 };
  for (const s of srcLines) {
    const ca = clean(s);
    if (ca.length < 4) continue;
    const sc = dice(cb, ca);
    if (sc > best.score) {
      const { len } = longestCommon(cb, ca);
      best = { score: sc, src: s, lc: len };
    }
  }
  rows.push({ line, src: best.src, score: best.score, lc: best.lc });
}

const pct = (x) => Number((x * 100).toFixed(2));
const verdict = g4 * 100 < MAX && blocks.length === 0;

const result = {
  source: { file: pos[0], lines: srcLines.length, han: A.length },
  rewrite: { file: pos[1], lines: newLines.length, han: B.length },
  metrics: {
    gram4: pct(g4),
    gram8: pct(g8),
    gram10: pct(g10),
    longestRun: lcs.len,
    longestRunText: lcs.text,
    blocks13: blocks.length,
    blocks13Detail: blocks.map((b) => `${b.len}字: ${b.text}`),
  },
  sentence: {
    pairs: rows.length,
    avgScore: rows.length ? pct(rows.reduce((s, r) => s + r.score, 0) / rows.length) : 0,
    top: rows
      .slice()
      .sort((x, y) => y.score - x.score)
      .slice(0, 12)
      .map((r) => ({ rewrite: r.line, source: r.src, score: pct(r.score), run: r.lc })),
  },
  threshold: MAX,
  pass: verdict,
};

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`源稿     ${pos[0]}  ${srcLines.length} 行 / ${A.length} 汉字`);
  console.log(`二创稿   ${pos[1]}  ${newLines.length} 行 / ${B.length} 汉字`);
  console.log('');
  console.log(`4-gram 字面重合   ${pct(g4)}%   （阈值 < ${MAX}%）`);
  console.log(`8-gram 字面重合   ${pct(g8)}%`);
  console.log(`10-gram 字面重合  ${pct(g10)}%`);
  console.log(`最长连续重合      ${lcs.len} 字  ${lcs.text ? `「${lcs.text}」` : ''}`);
  console.log(`≥13 字连续重合    ${blocks.length} 处`);
  blocks.forEach((b) => console.log(`   - ${b.len} 字: ${b.text}`));
  console.log(`句级平均相似      ${result.sentence.avgScore}%（仅定位用，不作判定）`);
  console.log('');
  console.log(
    verdict
      ? `判定：通过 — 可交付（4-gram ${pct(g4)}% < ${MAX}%，无 13 字以上连续重合）`
      : `判定：不通过 — 需继续改写（4-gram ${pct(g4)}% ≥ ${MAX}% 或存在 ${blocks.length} 处 13 字以上连续重合）`,
  );
}

process.exit(verdict ? 0 : 1);
