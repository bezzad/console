## Why
Three owner reports on the console's AI accounts (2026-12-03):
1. Picking another account in a chat leaves ⚙︎ Settings' default account on the old one.
2. An account's name and note cannot be edited, and "Add account" does not take the display name and note.
3. The Add account form closes while typing and when the focus leaves it: the card is rebuilt every 20 s by the usage refresh, and a rebuild hides the form.

## What changes
- CON-32 (modified): the account picked in a chat also becomes the default account of new sessions. Other open chats keep their own.
- CON-45 (new): add and edit an account's display name and note; the add form keeps its state across refreshes.

## Impact
`agent/Dalan.Agent/Console` (Accounts.cs, Api.cs, Chat.cs, Program.cs, web/settings.js, web/i18n.js), `docs/CONSOLE.md`, tests.
