# 存档：任务 2 原「七步」版本（2026-12-15）

> 保留原因：改成四步（步骤 4-7）之前留底，防止改坏无法还原。
> 这是原 SKILL.md 的原文，**不要当现行流程用**；现行流程见 SKILL.md「三、任务 2」。

```markdown
## 三、任务 2：成片生产（七步）

**模板**：本任务用模板出片。当前默认 **模板 1**（`templates/shared-video-template/`，书单开场 + 正文慢推）。模板清单与新增模板规范见 `app/templates/TEMPLATES.md`，机器可读登记在 `app/templates/template-registry.json`；`brief.json` 可指定模板编号，不指定走 `registry.default`。

**时长**：由字幕稿/口播决定，**不是固定 60 秒**。有口播取静音边界真实时长，无口播按 `汉字数 ÷ 4.5` 估算；`MAX_FINAL_SECONDS`（默认 900 秒）只是防呆上限。

| 步骤 | 动作 | 命令 |
|---|---|---|
| 1 选书 | 搜索候选，**全量写盘**再推荐五本、标出首选 | `node scripts/record-book-candidates.mjs <candidates.json>` |
| 2 定稿 | 写 `brief.json` + 临时 `script.csv`，先校验再给用户看 | `node scripts/validate-script.mjs "<书名>"` |
| 3 批准 | 用户确认后落批准记录 | `node scripts/workflow-state.mjs approve "<书名>"` |
| 4 生图 | 1 张 `result-bridge.png` + `K=ceil(N/5)` 张 `atmosphere-K.png` | 由宿主生图工具产出，提示词记进 `prompts.csv` |
| 5 配音 | 选定声线 → 豆包克隆（一次成段）或剪映导出 → 规范化 | `node scripts/finalize-generated-voiceover.mjs "<书名>" [--source jianying]` |
| 6 时间轴 | FFmpeg 静音边界出字幕时间轴 | `node scripts/create-body-timings.mjs "<书名>" [script-version]` |
| 7 成片 | 先纯画面预览，再合成 BGM 出终版 | `node scripts/create-episode-preview.mjs "<书名>"` → `node scripts/render-episode-final.mjs "<书名>" [version] [bgm]` |

状态与排障：

```bash
node scripts/workflow-state.mjs status "<书名>"    # 看产物状态
node scripts/workflow-state.mjs next "<书名>"      # 看下一步
node scripts/workflow-state.mjs repair "<书名>"    # 按产物重建状态
node scripts/workflow-state.mjs deliver "<书名>"   # 嵌入对话后收尾
npm run check                                      # 发布前整仓自检
```
```
