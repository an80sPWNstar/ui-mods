# llm-dashboard (Orca)

The llm-dashboard as a panel in Orca's right sidebar (tab **LLM**), so it shows beside every Orca chat, Claude Code and OpenCode alike.

![Classic (left) and guiHTOP (right)](../../docs/llm-dashboard-orca.png)

- A host card: CPU %, CPU temperature, RAM, cores and load.
- A card per serving model: VRAM, temperatures, each GPU, activity, and one row per slot with context use and tok/s at the far right (red at 19 or less, yellow 20-49, silver 50 or more).
- ComfyUI ports (with Scan) and CPU-hosted models, each with a dot: red off, orange idle, green working.
- Two skins, switched at the top: **Classic** and **guiHTOP** (glassy cards with history graphs). The choice is saved.

A worker polls every 3 seconds and pushes each snapshot to the panel. Set the addresses in `src/dashboard-core.ts` first; see the main README.

## Install

```
orca plugin install .
```

Orca prints a fingerprint; run it again with `--approve <fingerprint>`. While developing: `orca plugin dev load . --approve <fingerprint>`, and `orca plugin shot <id> --panel dashboard --out shot.png` for a screenshot.
