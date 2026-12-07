# matrix-rain

Matrix digital rain in green katakana-style glyphs. Pure eye candy, no effect on Claude.

- **`/matrix`** opens a docked rain pane (asks for 48 columns); `/matrix` again closes it.
- **Band:** while Claude is working, a few rows of rain fall above the prompt and stop when the turn ends. On by default; `/matrix band` toggles it, and the choice is remembered across sessions.

What it touches: only its own plugin store (the band on/off setting). No files, no network, no processes.

## Development

```
claude plugin validate .
claude plugin test .
```
