# m207: Console v2: each thread's own checklist

## Why
Step 2 of the m206 plan. The owner (2026-12-10, after the Claude app's to-do card) wants to see where each thread
starts and ends: its real steps, how many are done, and the step it is on now; and the threads column must look like the
approved prototype (groups by state, a card per thread).

## What changes
- CON-150 (modified): the threads panel groups the threads by state as the prototype (Running, Waiting on you, Queued,
  Blocked, Stopped, Resolved, Cancelled), one card per thread; the controls stay on the card.
- CON-161 (added): each thread's checklist is read from its own to-do list (Claude's TodoWrite, Codex's todo_list):
  done of all and the percent with a meter on its card and at the top of its own chat; a thread is not done while
  steps are open (told to go on, at most twice per task, then it waits like a question).

## Kept as shipped
CON-151 (the folded line above the box), the reference cards (CON-148). `docs/UI.md`, `ui/*` are not changed.
