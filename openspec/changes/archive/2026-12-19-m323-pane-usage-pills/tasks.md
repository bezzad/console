## 1. Console
- [x] 1.1 `chat.js`: `placeUsage()` moves `#usage-anchor` into the pane's `.chat-actions` in the split (CON-329)
- [x] 1.2 `chat.js`: `chatLimit()` and `limitPill()`; no title limit or limit-only badge on the pill's header (CON-330, CON-98)
- [x] 1.3 `chat.js`: `shareUsage()` / `takeUsage()` between the two panes after a refresh (CON-331)
- [x] 1.4 `app.css`: the pill on the header's line and height; `.usage-btn.limited` (CON-329, CON-330)
- [x] 1.5 Gallery: the pill and the limited pill
- [x] 1.6 Tests: `consoleThreadPane.spec.ts` (both languages and themes, 1180 and 1440 px, different engines and accounts, limit, switch, phone)
- [x] 1.7 `ui.js`, `chat.js`, `i18n.js`, `app.css`: the percent used on every engine, `leftPct` and `.remain` gone (CON-332)
- [x] 1.8 Tests: CON-301, CON-312, CON-239 updated; CON-332 with 11/45 used, 0, 100, no data, no limits, Claude unchanged
- [x] 1.9 docs/CONSOLE-UI.md, docs/UI.md
