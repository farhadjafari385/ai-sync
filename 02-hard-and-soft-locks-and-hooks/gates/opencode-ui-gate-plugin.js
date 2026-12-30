// Universal UI-GATE v4 OpenCode plugin (Original MIT)
// Runs ~/.config/ui-gate/ui-gate.mjs --file after UI file edits so OpenCode
// enforces the same static UI/UX craft and Tailwind v4 rules as Claude/Codex/Antigravity/Cursor.
import { spawnSync } from "child_process";
import { existsSync } from "fs";
import { homedir } from "os";
import { join } from "path";

const UI_EXT_RE = /\.(?:html|htm|css|scss|sass|less|jsx|tsx|vue|svelte|astro)$/i;
const UI_GATE = join(homedir(), ".config", "ui-gate", "ui-gate.mjs");

function checkUiFile(filePath) {
  if (!filePath || !UI_EXT_RE.test(filePath)) return null;
  if (!existsSync(UI_GATE) || !existsSync(filePath)) return null;
  const res = spawnSync(process.execPath, [UI_GATE, "--file", filePath], {
    encoding: "utf8",
    timeout: 5000,
  });
  if (res.status !== 0) {
    return (res.stderr || res.stdout || "UI-GATE v4 violation").trim();
  }
  return null;
}

const location = [...import.meta.url].reduce((hash, ch) => (Math.imul(hash, 31) + ch.charCodeAt(0)) >>> 0, 11);

export default {
  id: `ui-gate-${location.toString(16)}`,

  async setup(ctx) {
    await ctx.tool.hook("execute.after", (event) => {
      const fp = event?.input?.filePath || event?.input?.path || event?.input?.file_path || "";
      const err = checkUiFile(fp);
      if (err) {
        throw new Error(err);
      }
    });
  },

  async server() {
    return {
      "tool.execute.after": async (_input, output) => {
        const fp = output?.args?.filePath || output?.args?.path || output?.args?.file_path || "";
        const err = checkUiFile(fp);
        if (err) {
          throw new Error(err);
        }
      },
    };
  },
};
