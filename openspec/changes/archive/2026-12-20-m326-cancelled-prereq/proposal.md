# m326: A cancelled prerequisite no longer blocks the queue

## Why
A task handed with `after` waited for good when its prerequisite was cancelled (CON-144). The owner's queue had a thread
blocked on a cancelled one that would never start, and nobody noticed.

## What changes
- CON-144 (modified): a failed or stopped prerequisite keeps its task blocked; a cancelled one does not.
- CON-337 (new): a cancel drops a task for good, so the tasks that waited for it start; the cancel's result tells the
  main session.

## Impact
`Threads.cs` (queue readiness, the cancel's result), `docs/CONSOLE.md`, one console black-box test. No new setting.
