# llm-dashboard (Claude Code)

Live dashboard for local LLM servers (llama.cpp), drawn by Claude Code.

- **`/show-dashboard`** opens a docked pane; run it again to close it. One card per serving model: state, VRAM, average temperature, each GPU's use and temperature, activity, and one row per slot with its context use and, while it generates, its tok/s at the far right (red at 19 or less, yellow 20-49, silver 50 or more). Below the cards: ComfyUI ports and CPU-hosted models, each with a dot (red off, orange idle, green working) and a Scan button for ComfyUI.
- **`/show-row`** shows or hides a one-line row above the prompt with the same models; the choice is remembered across sessions.

Numbers refresh every 3 seconds. Set the addresses in `hooks/dashboard-core.ts` (`AGENTS`, `COMFY_URL`, `CPU_SERVICES`) before use; see the main README.

What it touches: HTTP GETs to those addresses, and its own plugin store (the row on/off choice). No files, no processes.

## Development

```
claude plugin validate .
claude plugin test .
```

`hooks/dashboard-core.ts` is shared with the Orca panel (`orca/llm-dashboard/src/dashboard-core.ts`); keep the two in sync.
