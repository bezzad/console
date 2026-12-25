# m151: token history

## Why
Owner (2026-12-06): the console should show how many tokens each AI engine and each model used over time, close to the
usage view of the T3 app, and it should open from ⚙︎ Settings. Tokens only: no cost in dollars (owner chose "A").

## What changes
- CON-73 (new): a Token history page. It reads the transcripts already on the PC (Claude `~/.claude/projects`, with
  subagents; Codex `sessions` and `archived_sessions` of its home), so nothing new is stored. Each file is read once and
  then only what was added.
- GET `/api/usage/history?days=1|7|30|90&engine=all|claude|codex`: totals by kind (input, cache read, cache write,
  output), per engine, per model, per day, and a series for the chart (hours for 1 day, days otherwise).
- The page: range and engine pickers, the big total and session count, each engine's share, a line chart, the totals,
  a tokens-by-type bar, and a table by model or by day. Opened from a card in Settings and from the usage popover.

## Not changing
- No new setting, no cost, no data stored. Only this PC. The account limits stay where they are (Settings → AI accounts).
