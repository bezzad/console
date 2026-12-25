# m174: a session keeps its own engine

## Why
Owner (2026-12-08): every console session went to Codex and did not come back to Claude. The account chip of a Codex
chat listed only the Codex account "This PC", and ⚙︎ Settings did not help.

Causes:
- The page kept the engine of the last chat it showed: a session opened from the list after a Codex chat opened on Codex.
- A pick in ⚙︎ Settings → Chat inside an open chat also changed the app's default, so new sessions started on Codex too.
- A Codex chat's account menu had no way back to Claude.

## What changes
- CON-97: the console remembers each session's engine and reopens it on it, whatever the page shows; a session never
  switched runs on Claude. The session list says each session's engine.
- A pick in an open chat changes only that chat, never the default of new sessions (as CON-75 says for accounts).
- A Codex chat's account menu lists the Claude accounts under "Back to Claude": a tap brings the chat back to Claude
  on that account.

## New setting
None.
