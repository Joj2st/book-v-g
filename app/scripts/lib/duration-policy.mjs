// 时长策略：模板 1 的成片时长由字幕稿/口播决定，不再固定 60 秒
//
// 三层口径（优先级从高到低）：
//   1. 有口播音频 → 用 create-body-timings 从音频静音边界得到的真实时长
//   2. 只有字幕稿（任务 1 产物，还没配音）→ 按汉字数估算
//   3. 兜底 → 最小 8 秒
//
// 60 秒不再是硬限制。改为 MAX_FINAL_SECONDS 防呆上限（默认 900 秒 = 15 分钟），
// 防止素材挂错（比如把整场直播音轨塞进来）导致渲染出几小时的片子。

export const CHARS_PER_SECOND = 4.5;
export const MIN_FINAL_SECONDS = 8;
export const DEFAULT_MAX_FINAL_SECONDS = 900;

export function resolveDurationLimit(env = process.env) {
  // 兼容旧开关：显式设 ALLOW_OVER_60_SECONDS=0 时退回 60 秒上限（老行为）
  const legacyLock = env.ALLOW_OVER_60_SECONDS === "0";
  const parsed = Number(env.MAX_FINAL_SECONDS);
  const maxSeconds = Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_FINAL_SECONDS;
  return {
    seconds: legacyLock ? 60 : maxSeconds,
    reason: legacyLock ? "ALLOW_OVER_60_SECONDS=0 显式回退 60 秒" : `MAX_FINAL_SECONDS=${maxSeconds}`,
    fromScript: !legacyLock,
  };
}

/** 按汉字数估算口播时长（无音频阶段用） */
export function estimateSecondsFromChars(chars, cps = CHARS_PER_SECOND) {
  const n = Number(chars);
  if (!Number.isFinite(n) || n <= 0) return MIN_FINAL_SECONDS;
  return Math.max(MIN_FINAL_SECONDS, Math.round((n / cps) * 10) / 10);
}

/**
 * 把总时长按各行字数比例分配（无音频阶段给渲染器用的兜底时间轴）
 * 返回 [{ start, end, duration }]，与 body rows 一一对应
 */
export function allocateLineDurations(lines, totalSeconds) {
  const rows = (lines || []).map((line) =>
    typeof line === "string" ? line : String(line?.text ?? ""),
  );
  const weights = rows.map((text) => Math.max(1, Array.from(text).length));
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const total = Math.max(MIN_FINAL_SECONDS, Number(totalSeconds) || 0);
  let cursor = 0;
  return weights.map((w) => {
    const duration = Number(((w / sum) * total).toFixed(3));
    const start = Number(cursor.toFixed(3));
    const end = Number((cursor + duration).toFixed(3));
    cursor = end;
    return { start, end, duration };
  });
}

/** 成片时长校验：超防呆上限才拦，60 秒以上只提示 */
export function assertFinalDuration(finalDuration, limit = resolveDurationLimit()) {
  const seconds = Number(finalDuration);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return { ok: false, message: `成片时长无效：${finalDuration}` };
  }
  if (seconds > limit.seconds) {
    return {
      ok: false,
      message:
        `Planned final duration is ${seconds.toFixed(2)}s; hard limit is ${limit.seconds}s (${limit.reason}). ` +
        `Raise MAX_FINAL_SECONDS if the script really is that long, or trim the script.`,
    };
  }
  if (seconds < MIN_FINAL_SECONDS) {
    return { ok: false, message: `Planned final duration is ${seconds.toFixed(2)}s; minimum is ${MIN_FINAL_SECONDS}s` };
  }
  const note =
    seconds > 60
      ? `成片 ${seconds.toFixed(1)}s（超过 60s，按字幕稿/口播时长走，模板 1 允许）`
      : `成片 ${seconds.toFixed(1)}s`;
  return { ok: true, note };
}

/** 写进 production-report / 日志，便于事后核对这一版为什么是这个时长 */
export function describeDurationPolicy(env = process.env) {
  const limit = resolveDurationLimit(env);
  return {
    mode: "from-script",
    charsPerSecond: CHARS_PER_SECOND,
    minSeconds: MIN_FINAL_SECONDS,
    maxSeconds: limit.seconds,
    maxSource: limit.reason,
    note: "时长优先取口播静音边界时长；无音频时按汉字数/4.5 估算；60 秒不再是上限",
  };
}
