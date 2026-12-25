# m310: a Claude chat shows its Codex turns in its history

## Why
The owner moved the Downloader main chat (a Claude session) to Codex. Each message and Codex's answer showed live,
then went away when the chat was opened again (or reloaded after a lost event): the history read only Claude's
transcript, so the chat showed only the old Claude talk (about three spam emails) and looked as if Codex answered
about an email. The Codex turns were never lost: they are in Codex's own rollout file of that chat's Codex thread.

## What changes
- CON-313: a Claude session's history also reads the rollout of its Codex thread and shows both, turn by turn in time
  order.

## Impact
- `agent/Dalan.Agent/Console/Sessions.cs` (Items, InTimeOrder).
- Test: `tests/console/test_dalan_console.py` (CON-313).
