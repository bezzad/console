## Why
Console 2.104.0 on Linux: every chat failed with "cannot start claude: ErrorStartingProcess, claude, <folder>, No
such file or directory". The folder was there; `claude` was not on the systemd service's short PATH (it sits in
`~/.local/bin`). Codex had a search of the usual folders (CON-81), Claude did not, and the message pointed at the
folder.

## What Changes
- `claude` is found like Codex: the setting or PATH, else `~/.local/bin`, `~/.claude/local`, npm, nvm, Homebrew, ….
- Its folder goes first on the spawned Claude's PATH (chat and terminal), so `node` of an npm install is found.
- The start error names the missing part (program or folder).
- A general chat whose own folder was removed gets it back, never an error about a folder.

## Impact
- `agent/Dalan.Agent/Console/` (Accounts.cs, Config.cs, Chat.cs, Term.cs); docs/CONSOLE.md.
- Test: CON-198 in tests/console.
