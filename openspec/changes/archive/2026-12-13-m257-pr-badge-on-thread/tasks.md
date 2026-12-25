## 1. Pull requests of a thread (CON-222)
- [x] 1.1 Console test: a link printed by a main chat with threads is not recorded; a thread's own is; a chat with no thread keeps its own
- [x] 1.2 Browser test: the main chat's header has no badge; the thread card, the threads sheet row and the thread header have it
- [x] 1.3 `PrWatch.Scan` skips a main chat with threads; `Of` and `Check` drop old entries of it; `/api/threads` gives `prs`; cards and sheet rows show them

## 2. Header without overlap (CON-223)
- [x] 2.1 Browser test: 320, 390 and 1280 px, fa and en: the badges never meet the title or the buttons and stay on screen
- [x] 2.2 `.chat-sub` and `.chat-prs` wrap inside the title area; docs/CONSOLE-UI.md
