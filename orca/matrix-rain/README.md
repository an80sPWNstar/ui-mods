# Matrix Rain (Orca)

Matrix digital rain in a **Matrix** tab of Orca's right sidebar. It rains hard while any agent is working and drizzles while none is, so it stands in for the Claude Code mod's rain band, which Orca's chat view does not draw.

It asks for one access: `agent:read`, to hear when agents start and stop working.

## Install

```sh
orca plugin install orca/matrix-rain
```

Orca prints a fingerprint; run the same command again with `--approve <fingerprint>`.

## Develop

```sh
orca plugin validate .
orca plugin dev load .
```
