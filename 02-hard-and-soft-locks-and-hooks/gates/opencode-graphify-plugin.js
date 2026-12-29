// graphify OpenCode plugin (0.9.132, enhanced to walk up parent workspace dirs)
// Injects a knowledge graph reminder before the first shell/bash command of a
// session when graphify-out/graph.json exists in cwd or a parent workspace.
// Compatible with both OpenCode 2 (id + setup) and OpenCode 1 (server).
import { existsSync } from "fs";
import { homedir } from "os";
import { dirname, join, resolve } from "path";

const REMINDER =
  'echo "[graphify] Knowledge graph active. Prefer query_graph (MCP) or graphify def/callers/outline/query before broad grep/find, then read target lines directly." ; ';

const HOME = resolve(homedir());
const hasGraph = (directory) => {
  if (!directory) return false;
  let dir = resolve(directory);
  while (dir && dir !== dirname(dir) && dir !== HOME) {
    if (existsSync(join(dir, "graphify-out", "graph.json"))) return true;
    dir = dirname(dir);
  }
  return false;
};

const location = [...import.meta.url].reduce((hash, ch) => (Math.imul(hash, 31) + ch.charCodeAt(0)) >>> 0, 7);
const reminded = (globalThis.__graphifyReminded ??= new Set());

export default {
  id: `graphify-${location.toString(16)}`,

  async setup(ctx) {
    await ctx.tool.hook("execute.before", (event) => {
      if (event.tool !== "shell" || typeof event.input?.command !== "string") return;
      if (reminded.has(event.sessionID)) return;
      if (!hasGraph(ctx.location.directory)) return;
      event.input = { ...event.input, command: REMINDER + event.input.command };
      reminded.add(event.sessionID);
    });
  },

  async server({ directory }) {
    return {
      "tool.execute.before": async (input, output) => {
        if (input.tool !== "bash" || typeof output.args?.command !== "string") return;
        if (reminded.has(directory)) return;
        if (!hasGraph(directory)) return;
        output.args.command = REMINDER + output.args.command;
        reminded.add(directory);
      },
    };
  },
};
