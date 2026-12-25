# m190: threads keep their model, the update waits for them, compact keeps them

## Why
Owner (2026-12-09), after threads (m185 to m189):
1. The model chip always shows "default", and a session or thread reopens on the page's default model, not its own.
2. An automatic update restarted the console while a thread worked: the main session only waited for it, so the console looked idle.
3. The smart compact (CON-99 to CON-101) no longer worked once the real work moved to threads, and a compact or carry could lose the threads.

## Causes
1. "default" is Claude's own default: the console passes no `--model`, so Claude Code picks it (the account's plan or `~/.claude/settings.json`). The page sends its stored default when it opens an old session, and the server took it; a new session's first message ran before its id, so its model (a thread's one turn) was never recorded.
2. Idle counted only chats with a session id: a Codex chat (and Codex thread) never gets one, and a new thread has none for its first seconds.
3. An unwatched chat was closed 30 minutes after it opened, so a thread that worked was closed before `compact_idle` (25 minutes after its last turn); a carried main session lost its threads (they kept the old id), and `/compact` had no word about them.

## What changes
- CON-133 (new): a session or thread reopens on its own model; the chip shows the model Claude really runs when the pick is the default.
- CON-134 (new): a working thread (any engine, with or without its id yet) keeps the console busy; GET /api/state says what works now.
- CON-135 (new): an unwatched chat closes 30 minutes after its last turn or look; a console or manual `/compact` of a main session tells Claude to keep its threads (title, state, result); a carry lists them and moves them to the new session.

## Not changing
No new setting. The device keeps the main session's default (CON-121); threads keep theirs on the PC.
