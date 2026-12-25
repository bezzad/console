## Decisions

Keep the existing outside state and capacity accounting. Persist the notice and its acknowledgement together. Resume through the scheduler so pins, limits, aging, path conflicts and leases still apply. The session keeps its checklist and gets the notice once.

A look (CON-485) is a wake-up like the others: queued, one short message, one turn. It keeps the start of the wait, so `thread_wait_max` ends it. A thread whose own pull request, run or background task is open gets none: the watch wakes it.

`ready` (CON-486) is no state of the store: a queued task with `wake_at`.
