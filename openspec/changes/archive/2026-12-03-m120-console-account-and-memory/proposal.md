# m120: each session its own AI account, and one memory for every account and engine

## Why
Owner (2026-12-02):
- "Now we change the active AI account for all projects at the same time." They want to change it for one session:
  the session's account beside its state ("Ready"), a tap opens a list, the session stops and resumes on the new one.
- "One of my biggest issues: I said keep a rule as a guardrail in memory, but it was lost because I changed the
  account. Between Codex and Claude Code we must have shared memory."

## What changes
- CON-32 (new): one session, one account. The account chip beside the session's state switches only that session;
  it restarts on the new account with `--resume` (CON-27). ⚙︎ Settings' default account is only for new sessions and
  never changes an open one. The console remembers each session's account (`session_accounts` in the store) and
  reopens it with that account.
- CON-33 (new): the console's memory. Rules and facts in the sealed store (CON-04), each for all projects or for one
  project. Every Claude gets them in its system prompt (`--append-system-prompt`), every Codex chat before its first
  turn and after a change, whatever the account, model or engine. A change reaches an open Claude at its next message
  (it restarts with `--resume`). ⚙︎ Settings → Memory and `dalan console memory list|add|remove` show and change it;
  every change is audited.
- CON-34 (new): "remember this". When the owner asks, the engine ends its reply with `[[console:remember]] <text>`;
  the console shows a card (save for this project, save for all, no). Only the owner's tap saves it, so text Claude
  read in a file or a web page cannot plant a rule.
- CON-35 (new, owner 2026-12-03): accounts added with `dalan console accounts add` did not show on the page. ⚙︎ Settings
  gets a Console card: version, data folder, and Restart (reads the store again; under the agent's launcher the
  process restarts). The CLI prints the data folder. The terminal's Paste key pastes at once (one clipboard read, no
  box unless the browser refuses).
- `docs/CONSOLE.md` and the console `README.md` follow.

## New setting
- `memory_chars` (console setting, default 8000): the most characters the memory may hold, all rules together.
