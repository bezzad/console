## 1. Console
- [x] 1.1 Page: no `pc` card, row or "This PC" text; engine name for a chat on `pc`; local model "No usage limit" (CON-302)
- [x] 1.2 `account_order` setting (validated, in `/api/state`); grip with pointer drag and ↑/↓ in AI accounts and the account menus (CON-303)
- [x] 1.3 `POST /api/upload` pieces with id, offset and size, kept in memory, 409 with the offset; page retries with backoff, one `.note.bad` line (CON-304)
- [x] 1.4 Tests: test_dalan_console.py (pieces, 409, settings), console.spec.ts, consoleV2Accounts.spec.ts, alignment.spec.ts
- [x] 1.5 docs/CONSOLE.md, docs/CONSOLE-UI.md
