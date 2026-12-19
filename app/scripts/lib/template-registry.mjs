import fs from "node:fs";
import path from "node:path";
import { getAtmosphereImageNames } from "./body-scenes.mjs";

const REGISTRY_PATH = path.join("templates", "template-registry.json");

export function loadTemplateRegistry(root) {
  const filePath = path.join(root, REGISTRY_PATH);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing template registry: ${filePath}`);
  }
  const registry = JSON.parse(fs.readFileSync(filePath, "utf8"));
  if (!Array.isArray(registry.templates) || registry.templates.length === 0) {
    throw new Error("Template registry must declare at least one template");
  }
  return registry;
}

function normalizeId(value) {
  return String(value || "").trim().toLowerCase();
}

/**
 * brief.json 的 template 字段可写 "template-02"、"2" 或模板中文名。
 * 未指定时用 registry.default；只允许 status=active 的模板。
 */
export function resolveTemplate(root, brief = {}) {
  const registry = loadTemplateRegistry(root);
  const requested = normalizeId(brief.template || brief.template_id || "");
  const wanted = requested
    ? registry.templates.find((entry) =>
      normalizeId(entry.id) === requested
      || normalizeId(entry.id).replace(/^template-0*/, "") === requested.replace(/^template-0*/, "")
      || normalizeId(entry.name) === requested)
    : registry.templates.find((entry) => entry.id === registry.default);

  if (!wanted) {
    throw new Error(`未知模板 "${brief.template}"，请在 brief.json 里写 ${registry.templates.filter((t) => t.status === "active").map((t) => t.id).join(" / ")}`);
  }
  if (wanted.status !== "active") {
    throw new Error(`模板 ${wanted.id} 当前状态是 ${wanted.status}，不能出片`);
  }

  const dirAbs = path.join(root, wanted.dir);
  const manifestPath = path.join(dirAbs, "template.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`模板清单缺失：${manifestPath}`);
  }
  const config = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const size = config.size || { width: 720, height: 960 };
  return {
    ...wanted,
    ...config,
    id: wanted.id,
    name: config.name || wanted.name,
    dir: wanted.dir,
    dirAbs,
    size,
    config,
  };
}

/**
 * 每个模板要哪些图，交给模板自己声明；模板 1 仍按正文行数算场景数。
 */
export function requiredImageNamesFor(template, bodyRowCount, brief = {}) {
  if (Array.isArray(template.requiredImages) && template.requiredImages.length) {
    return template.requiredImages.map(String);
  }
  if (template.kind === "changjuan") {
    return ["scroll.png"];
  }
  if (template.kind === "player") {
    return [
      "player-background.png",
      "book-cover.png",
      ...getAtmosphereImageNames(bodyRowCount, Number(brief.max_rows_per_scene) || 5)
        .map((name) => name.replace("atmosphere", "record")),
    ];
  }
  return ["result-bridge.png", ...getAtmosphereImageNames(bodyRowCount, Number(brief.max_rows_per_scene) || 5)];
}
