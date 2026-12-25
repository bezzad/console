# m281: Codex accounts in a Claude chat's account menu

## Why
The owner: the chat's account menu ("This session's account") lists only the Claude accounts and the local models. The Codex accounts added in Settings › Accounts are not there, so a chat cannot move to one.

## What changes
- CON-271: in a Claude chat the account menu lists the Codex accounts last, under "Codex (GPT)": the code icon, the name, one grey line (no usage data for Codex, or "not signed in"); This PC only while it is the chat's Codex account; only while Codex is on. A pick moves the open chat to Codex (Codex's default model) on that account, waiting with the CON-95 skeleton until the console's state says Codex and that account; while Claude answers it asks to stop first. A new chat only keeps the pick. "Back to Claude" (CON-97) brings it back.

No new backend: the console already switches a chat's engine (`config`) and its Codex account (`codex_account`) and gives Codex the chat so far (CON-63). Codex has no usage numbers, so its rows have no 5-hour or weekly bars. No new setting.
