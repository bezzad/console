## Why

Owner, 2026-12-25: a thread showed "Done" while it still had a problem. An unfinished state must not count as finished.

A turn that ended with no error, question or limit made its task done, whatever its reply said. The thread «جداسازی کنسول ۳» ended turns with "the PR is not merged yet, I wait for CI" and "only the agent release is left". Each one was called done, so the task after it started while the pull request was open, and a release run that failed later was seen by nobody.

## What Changes

- A task is done only when its thread says so (`[[console:done]]`) and the console knows of nothing open: checklist, its own pull requests with their checks, the runs of their merge commits, background tasks (CON-478).
- A turn that ends while work waits outside gives a state of its own, "Waiting" (`[[console:waiting]] <for what>`, or what the console sees). It frees no `after`, holds no place, keeps its paths for a limited time and survives a restart (CON-479).
- A turn with neither is asked once, then the thread "Needs a look" (CON-480).
- The PR watch follows a thread's own pull request past its merge: the runs of the merge commit wake the thread, a failed one is reported (CON-481).
- One report per real change; a late notice never reopens a done task (CON-482).

## Capabilities

### New Capabilities

### Modified Capabilities

- `console`: CON-123, CON-143, CON-146, CON-161, CON-323, CON-408, CON-446, CON-478 to CON-482.

## Impact

`agent/Dalan.Agent/Console` (`Threads*.cs`, `PrWatch.cs`, `Chat.cs`, `web/`), its tests and docs. New setting `thread_wait_max` (3600 s). The store keeps its version: only optional fields. No server change. The console's code is frozen (DEL-24): this lifts it once, and the same commits go to the console's own repository.
