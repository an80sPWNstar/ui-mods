# OpenCode plugins

| File | What it does |
|---|---|
| `llm-dashboard/llm-dashboard.js` | TUI plugin: a row with the local LLM box's state (generating with tok/s, GPU %, temperature, VRAM, context) and what the agent is doing. Set the addresses in `llm-dashboard-core.js`. |
| `plugins/agents-panel.js` | Tracks every subagent (`task` tool) in a session and adds an `agents` tool; `commands/agents.md` adds `/agents` to print it. |
| `plugins/compaction-anchor.js` | On compaction, re-injects supervisor instructions, plan files, pinned notes and git state, and keeps a snapshot. Turn it off by creating `~/.config/opencode/compaction-anchor.off`. |
| `plugins/follow-through.js` | When a model ends its turn having announced an action it never took, or while an overnight job runs, sends one auto-continue prompt (logic in `lib/follow-through-core.mjs`). |

## Install

```
cd opencode
npm install
```

Then point OpenCode at the files:

- Server plugins: in `~/.config/opencode/plugins/`, add a one-line file per plugin that re-exports it, for example `agents-panel.js`:
  `export { AgentsPanelPlugin } from "file:///<repo>/opencode/plugins/agents-panel.js"`
  (`CompactionAnchorPlugin`, `FollowThroughPlugin` for the others). Copy `commands/agents.md` to `~/.config/opencode/commands/`.
- TUI plugin: add `"file:///<repo>/opencode/llm-dashboard/llm-dashboard.js"` to the `plugin` list in `~/.config/opencode/tui.json`.

Restart OpenCode.

## Tests

```
npm test
```
