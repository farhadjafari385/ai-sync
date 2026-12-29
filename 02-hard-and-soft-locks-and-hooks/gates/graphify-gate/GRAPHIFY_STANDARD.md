# Mandatory Graph-First Navigation Standard (`graphify` 0.9.132)

Applies across every AI CLI, model, provider, account, and T3 Code project on this machine.

## Core Goal: Lower Token Burn, Zero Quality Loss

Whenever a workspace (or its parent directory) contains `graphify-out/graph.json`, **consult the knowledge graph first** before running broad `grep`/`rg`/`find`/`fd` searches or browsing multiple raw source files.

### 1. Choose the Cheapest Exact Lookup First

**Via MCP (`graphify` server — auto-scoped to cwd, parent workspace, or `~/.graphify/global-graph.json`, and accepts `project_path` on every tool):**
- Broad cross-file questions: `query_graph` (start with `token_budget: 1500`–`2000`, `depth: 2`, `mode: "bfs"` or `"dfs"`).
- Focused symbol/node lookup: `get_node`, `get_neighbors`.
- Relationships between two symbols: `shortest_path`.
- Blast radius before editing/refactoring shared code: `affected`.
- Markdown doc sections (without reading the whole `.md` file): `get_section`.
- Architectural overview & health: `god_nodes`, `get_community`, `graph_stats`, `import_cycles`.
- PR context: `list_prs`, `get_pr_impact`, `triage_prs`.

**Via CLI (terse `file:line` lookups read `graph.json` only and burn far fewer tokens than broad `grep` or full reads):**
- Definition site: `graphify def NAME`
- Callers (includes `rg` cross-check — do NOT re-grep to confirm): `graphify callers NAME` (add `--depth 3` for transitive callers)
- Callees: `graphify callees NAME`
- Shortest call chain: `graphify chain FROM TO`
- Importers: `graphify importers FILE_OR_MODULE`
- Related tests: `graphify tests NAME`
- File symbol outline: `graphify outline FILE`
- Markdown heading text: `graphify section "<heading>"`
- Broad scoped subgraph: `graphify query "<question>" --budget 2000 --depth 2`
- Reverse impact analysis: `graphify affected "X"`
- Concept explanation / path: `graphify explain "<concept>"` / `graphify path "<A>" "<B>"`
- Architecture hubs / cycles: `graphify god-nodes` / `graphify cycles`

Pass `--graph /abs/path/to/graphify-out/graph.json` when querying a parent workspace or another project from a different cwd.

### 2. Zero Quality Loss (Mandatory Verification)
- **Never guess code from graph summaries alone.** Once Graphify pinpoints the exact file, symbol, and line numbers, read the targeted line slice (`StartLine`/`EndLine` or equivalent) before editing.
- **Check blast radius before refactoring.** Run `graphify affected` / `get_neighbors` / `graphify callers` before changing shared functions, contracts, or types.
- **Trust disk over stale entries.** If a source file was modified after `graph.json` (or `graphify-out/needs_update` exists), read the target lines on disk and refresh with `graphify update .` (AST-only, zero LLM cost).
- **Read `GRAPH_REPORT.md` sparingly:** only for broad architecture reviews or when targeted lookups do not surface enough context.
- **Dirty `graphify-out/` files are normal** after hooks or incremental updates — never use dirty graph files as an excuse to skip Graphify. Only skip if the task is specifically fixing a broken graph or the user explicitly asks to skip it.
- **After modifying code:** if git hooks didn't already run, run `graphify update .` to keep the index accurate (AST-only, zero API cost).

### 3. Escape Hatch
- Emergency bypass for hooks (debugging only): `GRAPHIFY_GATE_DISABLE=1`.
- Skip git post-hook rebuild for one command: `GRAPHIFY_SKIP_HOOK=1`.
