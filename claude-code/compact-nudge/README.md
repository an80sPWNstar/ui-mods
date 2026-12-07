# compact-nudge

When this session's context reaches 90% of the auto-compact point, compact-nudge asks Claude to update a pinned notes file for the session (what is done, decisions made, open items, the next step; under 40 lines) before compaction. The notes survive the compaction, so work picks up where it left off.

- The request rides on the next tool result, or is sent as a prompt when the turn ends.
- It asks once, and asks again only after the context has dropped below 50% (a compaction happened).
- It never blocks or skips a compaction.

## Setting

`folder` (in `/config`): the folder holding `pinned/<session-id>.md` and `logs/compact-nudge.log`. Empty means `<home>/.claude-shared`.

What it touches: reads the session's token use; appends lines to its log file. No network, no processes.

## Development

```
claude plugin validate .
claude plugin test .
```
