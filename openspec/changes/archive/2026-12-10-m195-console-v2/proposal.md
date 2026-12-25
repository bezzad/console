# m195: Console v2: the parent's orchestration engine

## Why
The owner (2026-12-10) approved a full Console v2 design ("DALAN_CONSOLE_V2_BUSINESS_COMPLETE_FOR_CLAUDE.zip"). Its
business core (spec 07): the parent session of a project is a real orchestrator. It splits work into tasks, gives them
a priority and prerequisites, starts the eligible ones in parallel up to a limit, and can stop, continue, cancel and
close its worker threads, as real console behaviour, never only UI. Before this change the parent could only start a
thread or hand it another task; every task started at once. The audit and the whole ordered plan continue in
`openspec/changes/m196-console-v2-thread-references` (`design.md`, `tasks.md`).

## What changes
- CON-143: tasks with a priority (`high`, `normal`, `low`) kept in the sealed store; a queue that starts the most
  urgent eligible tasks while fewer than `thread_max` threads work; one task at a time per thread.
- CON-144: prerequisites (`after`); a failed, stopped or cancelled prerequisite keeps the task blocked; cycles and
  unknown names refused, the main session told.
- CON-145: `[[console:control]]` stop, continue, cancel, close, priority; `POST /api/threads/control` for the page;
  audited; the main session told the real result. No pause (no engine can hold a turn half way).
- CON-146: after a restart a running task is stopped and never run again by itself; the queue goes on; a task starts
  only through one locked change.
- CON-147: every console message about threads ends with the queue; `GET /api/threads` returns the tasks.

## Decisions (owner OK, 2026-12-10)
Priority in three levels; `thread_max` 3; no pause.

## New settings (rule 4)
- `thread_max` (3, 1 to 20): threads that may work at once.
