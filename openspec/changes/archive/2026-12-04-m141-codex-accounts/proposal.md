## Why
The owner has more than one Codex (ChatGPT) subscription and wants to add them in the console and pick the default one
for new Codex chats, as with Claude accounts (2026-12-04). Today Codex runs only on the PC's own `codex login`.

## What changes
- CON-62 (new): Codex accounts: "This PC" (the PC's own `codex login`) and named accounts, each with its own folder.
  Every other Codex file (sessions, history, settings) stays shared, so a thread goes on on any account.
- CON-63 (new): add a Codex account from ⚙︎ Settings or the CLI: sign in with ChatGPT (device code) or an API key.
- CON-64 (new): the default Codex account of new chats, and a switch for one chat (the default follows it).
- CON-65 (new): edit a Codex account's display name and note; remove it (its own folder only).

## New concept (owner OK, 2026-12-04)
Codex refreshes its token itself, so a named account's `auth.json` stays as Codex writes it (0600, in a 0700 folder
of the console's folder), not in the sealed store.

## Impact
`agent/Dalan.Agent/Console` (CodexAccounts.cs, Api.cs, Chat.cs, Program.cs, Store.cs, web/settings.js, web/chat.js,
web/i18n.js, web/index.html), `docs/CONSOLE.md`, tests.
