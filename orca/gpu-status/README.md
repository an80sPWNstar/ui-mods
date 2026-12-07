# GPU status for Orca

Shows each LLM box's GPU state in the status bar at the bottom of the Orca desktop app, in every view including the chat view. It is the Orca version of the OpenCode row in `../../opencode/llm-dashboard`.

- **tesla** is always shown: state (idle, reading, generating with tokens per second, stalled, loading, down), GPU activity, average temperature and VRAM. Hover it for the model, context used and each card.
- **rtx** shows only while its model is running.
- The colour follows the state: blue while working, amber when stalled, loading or stale, red when down.

The numbers come from the same GPU stats agents llm-dashboard uses. They are read every 2 seconds.

Orca shows status bar items only in the desktop app, not on the phone.

## Install or update

```
orca plugin install <this folder>
```

Orca prints a fingerprint; run the same command again with `--approve <fingerprint>`. Bump `version` in `orca-plugin.json` before each reinstall.

## Test

```
orca plugin test .
```
