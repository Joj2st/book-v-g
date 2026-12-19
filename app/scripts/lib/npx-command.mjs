// Cross-platform `npx` resolution.
// On Windows `npx` is npx.cmd, which CreateProcess cannot start with shell:false,
// so scripts would report "missing npx" even when Node/npm are installed.
// Prefer running npm's npx-cli.js through node itself (quote-safe, no shell).
import fs from "node:fs";
import path from "node:path";

function findNpxCli() {
  const nodeDir = path.dirname(process.execPath);
  const candidates = [
    path.join(nodeDir, "node_modules", "npm", "bin", "npx-cli.js"),
    path.join(nodeDir, "lib", "node_modules", "npm", "bin", "npx-cli.js"),
    path.join(nodeDir, "..", "lib", "node_modules", "npm", "bin", "npx-cli.js"),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || "";
}

export function isNpxCommand(command) {
  return /^npx(\.cmd)?$/iu.test(String(command));
}

export function resolveNpx(args = []) {
  if (process.platform !== "win32") return { command: "npx", args, shell: false };
  const cli = findNpxCli();
  if (cli) return { command: process.execPath, args: [cli, ...args], shell: false };
  return { command: "npx.cmd", args, shell: true };
}
