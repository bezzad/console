# m197: Console v2: the threads panel and the task checklist

## Why
Step 4 of the Console v2 plan (owner-approved 2026-12-10; plan, audit and decisions in `design.md` and `tasks.md`
here, carried on from m196). The parent's queue (CON-143 to CON-147) works, but the owner sees it only as a flat
threads list. Spec 07 asks for a compact queue snapshot in the threads panel; the owner asked (2026-12-10, with a
screenshot of the Claude app) for the task list as a checklist card like Claude's to-do card.

## What changes
- CON-150 (planned): the threads panel shows the parent's tasks as a checklist card: done struck through with a tick,
  running with a turning ring, queued dotted, blocked with a lock and what it waits for, the priority; Show more and
  Show less. The owner's controls (stop, continue, cancel, priority) on each row use `POST /api/threads/control`.
- CON-151 (planned): a folded copy of the checklist above the main session's message box, with an "N threads" chip
  that opens the panel.

## Kept as shipped
The approved arrows and reference cards (CON-148), the production colours (green brand), everything in `design.md`'s
"Kept as is" row.
