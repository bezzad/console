## 1. Message box names the project (CON-220)
- [x] 1.1 Browser test: a project's main chat has "Message to ArcaneBot project…" in both languages; Models says "Main chat defaults"
- [x] 1.2 `chatBar()` uses `projectPh` with the project's name between FSI and PDI; every "parent session" text replaced in both languages

## 2. Copy only on code (CON-221)
- [x] 2.1 Browser test at 390 and 320, fa and en, light and dark: one Copy, inside the code block; no `.msg-acts`; the compact line has the database icon and no button
- [x] 2.2 Remove `msgActs()` and its CSS; the compact line uses `icon("database")`
- [x] 2.3 docs/CONSOLE-UI.md

## Sync, 2026-12-25
Merged by PR 514. Archived with `--skip-specs`: the main spec was written by hand on 2026-12-25, because newer milestones changed part of it.
CON-220, CON-221 and CON-186 went in. In CON-121, CON-181 and CON-183 only the names changed ("Main chat defaults", the box of a main chat):
the rest of CON-121 is newer (the router, CON-375 and CON-401).
