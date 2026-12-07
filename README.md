# ui-mods

This is where I keep all of the mods I've made for Claude Code, OpenCode and Orca. I run my own LLMs at home (Qwen and Gemma on a box called tesla, plus ComfyUI and a few smaller models on the CPU), and I wanted to see what they're doing without leaving the chat: are they loaded, are they generating, how fast, how much context is used, how hot the GPUs are running. Each app only shows its own kind of add-on, so I ended up making a version for each one. Along the way I made a few others that just make day-to-day use better, like fun visuals like The Matrix code rain whenever the model is doing something, Pac-Man eating tokens as they are used, saving notes before the context gets compacted, and nudging a model to keep going when it says it'll do something and then stops. They were spread out across a bunch of folders, so now they're all in one place.

Mods for three AI coding front ends, in one repo:

| Folder | For | What's in it |
|---|---|---|
| [`claude-code/`](claude-code) | Claude Code (CLI, desktop app, IDE) | `llm-dashboard`, `compact-nudge`, `token-meter`, `matrix-rain` |
| [`opencode/`](opencode) | OpenCode | `llm-dashboard` (TUI row), `agents-panel`, `compaction-anchor`, `follow-through` |
| [`orca/`](orca) | Orca | `llm-dashboard` (sidebar panel), `matrix-rain` (sidebar panel), `gpu-status` (status bar) |

## The mods

![llm-dashboard in Orca's sidebar, Classic and guiHTOP skins](docs/llm-dashboard-orca.png)

| Mod | What it does |
|---|---|
| [llm-dashboard](claude-code/llm-dashboard) | Live dashboard for local LLM servers (llama.cpp): a card per model with GPU %, temps, VRAM, and each slot's context and tok/s; ComfyUI ports and CPU-hosted models. In Claude Code: `/show-dashboard` (pane) and `/show-row` (row above the prompt). In Orca: a sidebar panel with a Classic or guiHTOP skin. In OpenCode: a row in the TUI. |
| [compact-nudge](claude-code/compact-nudge) | At 90% of the auto-compact point, asks Claude to save its working notes to a pinned file before compaction. |
| [token-meter](claude-code/token-meter) | This session's tokens, Claude and local LLMs side by side, with a Pac-Man context maze (`/tokens`). |
| [matrix-rain](claude-code/matrix-rain) | Matrix digital rain: a `/matrix` pane and rain above the prompt while Claude works. |
| [matrix-rain (Orca)](orca/matrix-rain) | Matrix rain in Orca's sidebar: heavy while an agent works, a drizzle while idle. Orca's chat view doesn't draw Claude Code mods' panes or bands, so this is the Orca version. |
| [gpu-status](orca/gpu-status) | Each LLM box's GPU state in Orca's status bar. |
| [agents-panel](opencode) | Tracks OpenCode subagents; `/agents` prints them. |
| [compaction-anchor](opencode) | On compaction, re-injects instructions, plan files, pinned notes and git state into the OpenCode session. |
| [follow-through](opencode) | When a model announces an action but ends its turn without taking it, sends one auto-continue prompt. |

## Install

### Claude Code

```
/plugin marketplace add an80sPWNstar/ui-mods
/plugin install llm-dashboard@ui-mods
/plugin install compact-nudge@ui-mods
/plugin install token-meter@ui-mods
/plugin install matrix-rain@ui-mods
```

Install any of them. Mods need Claude Code 2.1.287 or newer.

### Orca

Clone the repo, then for each plugin:

```
orca plugin install orca/llm-dashboard
orca plugin install orca/matrix-rain
orca plugin install orca/gpu-status
```

Orca prints a fingerprint; run the same command again with `--approve <fingerprint>`.

### OpenCode

See [opencode/README.md](opencode/README.md).

## Before you use llm-dashboard or gpu-status

They read live numbers from a small GPU stats agent on each LLM box, from llama.cpp's `/slots`, and from a ComfyUI gallery status endpoint. The addresses are set for the author's LAN (boxes `tesla` and `rtx`). Change them in one place per front end before use:

- Claude Code: `AGENTS`, `COMFY_URL` and `CPU_SERVICES` in `claude-code/llm-dashboard/hooks/dashboard-core.ts`
- Orca: the same names in `orca/llm-dashboard/src/dashboard-core.ts`, and `orca/gpu-status/src/worker.ts`
- OpenCode: `BOXES` and `DEFAULT_HOSTS` in `opencode/llm-dashboard/llm-dashboard-core.js`

## Development

```
claude plugin test claude-code/<mod>      # Claude Code mods
orca plugin test orca/<plugin>            # Orca plugins
cd opencode && npm install && npm test    # OpenCode plugins
```

Type-check a Claude Code mod with `tsc -p claude-code/<mod>` after Claude Code has loaded it once (it writes `.claude-plugin/types/`, which is git-ignored).

## License

MIT
