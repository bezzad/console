# m267: The threads chip counts only the threads at work

## Why
The owner (2026-12-13, iPhone): the chip above the main chat's message box said "19 threads" while only one thread
was running; the rest were done, cancelled or stopped. The chip counted every thread (CON-216), so the number told
nothing about the work going on.

## What changes
- CON-247: the chip's number is only the threads at work or waiting their turn (starting, working, waiting for a
  permission, with a question, paused by a usage limit, queued, blocked by another thread): "1 active thread",
  "4 active threads". With none at work it says just "Threads". It still shows while the parent has any thread.
- CON-124, CON-216: the threads panel and column still list every thread with its state and count them all.
- `docs/CONSOLE-UI.md` updated; a browser test with 19 threads (one at work) in both languages.
