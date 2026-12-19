export const MAX_BODY_SCRIPT_LINES = 21;
export const MAX_BODY_SCRIPT_CHARS = 220;

// 长稿模式（模板 1 走任务 1 的字幕稿时用）：一句一行、可带标点，行数上限按字幕稿量级给
export const LONG_BODY_SCRIPT_LINES = 1200;
export const LONG_BODY_SCRIPT_CHARS = 20000;

// Body rows are short spoken subtitle chunks without punctuation or whitespace.
// The order-1 book-title row is spoken but shown only in the top visual, not as
// a bottom subtitle, and is therefore exempt from this body-caption rule.
const BODY_PUNCTUATION_PATTERN = /[\p{P}\s]/u;

function normalizeTitle(value) {
  return Array.from(String(value || "").normalize("NFKC").toLocaleLowerCase("zh-CN"))
    .filter((character) => /[\p{Script=Han}\p{L}\p{N}]/u.test(character))
    .join("");
}

/**
 * 决定这一期用短文案还是长稿口径。
 * 短文案（默认）：21 行 / 220 字 / 正文不带标点 —— 原模板 1 的带货短片形态
 * 长稿（任务 1 字幕稿）：行数按字幕一行一句，允许标点（字幕稿本来就有）
 *
 * brief.json 可显式指定：
 *   "script_mode": "longform"      → 启用长稿口径
 *   "max_body_lines": 200          → 覆盖行数上限
 *   "max_body_chars": 12000        → 覆盖字数上限
 */
export function resolveScriptLimits(brief = {}) {
  const explicitLines = Number(brief.max_body_lines);
  const explicitChars = Number(brief.max_body_chars);
  const longform =
    String(brief.script_mode || "").toLowerCase() === "longform" ||
    (Number.isFinite(explicitChars) && explicitChars > MAX_BODY_SCRIPT_CHARS) ||
    (Number.isFinite(explicitLines) && explicitLines > MAX_BODY_SCRIPT_LINES);

  const defaults = longform
    ? { maxLines: LONG_BODY_SCRIPT_LINES, maxChars: LONG_BODY_SCRIPT_CHARS, allowPunctuation: true }
    : { maxLines: MAX_BODY_SCRIPT_LINES, maxChars: MAX_BODY_SCRIPT_CHARS, allowPunctuation: false };

  return {
    mode: longform ? "longform" : "short",
    maxLines: Number.isFinite(explicitLines) && explicitLines > 0 ? explicitLines : defaults.maxLines,
    maxChars: Number.isFinite(explicitChars) && explicitChars > 0 ? explicitChars : defaults.maxChars,
    allowPunctuation:
      typeof brief.allow_body_punctuation === "boolean"
        ? brief.allow_body_punctuation
        : defaults.allowPunctuation,
  };
}

export function validateBodyScript(rows, { episodeTitle = "", limits } = {}) {
  const policy = limits || { mode: "short", maxLines: MAX_BODY_SCRIPT_LINES, maxChars: MAX_BODY_SCRIPT_CHARS, allowPunctuation: false };
  const lines = rows.length;
  const hasTitleRow = Boolean(String(episodeTitle).trim());
  const bodyRows = hasTitleRow ? rows.slice(1) : rows;
  const bodyLines = bodyRows.length;
  const chars = Array.from(bodyRows.map((row) => String(row.text || "")).join("")).length;
  const errors = [];
  const rawOrders = rows.map((row) => String(row.order ?? "").trim());
  const orders = rawOrders.map(Number);
  const validOrderSequence = rawOrders.every((order) => /^\d+$/u.test(order))
    && orders.every(Number.isSafeInteger)
    && new Set(orders).size === lines
    && [...orders].sort((left, right) => left - right)
      .every((order, index) => order === index + 1);
  if (hasTitleRow && !rows.length) errors.push("script.csv 必须以书名口播行开头");
  if (hasTitleRow && normalizeTitle(rows[0]?.text) !== normalizeTitle(episodeTitle)) {
    errors.push(`script.csv 第一行必须是书名《${episodeTitle}》`);
  }
  if (hasTitleRow && bodyLines === 0) errors.push("书名行之后至少需要一行正文口播");
  if (bodyLines > policy.maxLines) errors.push(`正文最多 ${policy.maxLines} 行（${policy.mode} 口径），当前 ${bodyLines} 行`);
  if (hasTitleRow && lines > policy.maxLines + 1) {
    errors.push(`口播总行数最多 ${policy.maxLines + 1} 行（含书名，${policy.mode} 口径），当前 ${lines} 行`);
  }
  if (!policy.allowPunctuation) {
    const bodyRowsWithPunctuation = bodyRows.filter((row) => BODY_PUNCTUATION_PATTERN.test(String(row.text || "")));
    if (bodyRowsWithPunctuation.length) {
      errors.push(`正文字幕行不能包含标点或空白，当前违规行：${bodyRowsWithPunctuation.map((row) => row.order).join("、")}`);
    }
  }
  if (chars > policy.maxChars) errors.push(`正文最多 ${policy.maxChars} 个字符（${policy.mode} 口径），当前 ${chars} 个字符`);
  if (!validOrderSequence) errors.push(`正文 order 必须唯一且连续为 1..${lines}`);
  return { lines, chars, mode: policy.mode, limits: policy, errors };
}
