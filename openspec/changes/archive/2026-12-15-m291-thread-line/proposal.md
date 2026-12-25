# m291: The current thread's line above the message box

## Why
The owner: in a project's main session the line of the current thread above the message box was as wide as the page,
not mirrored in Persian, opened the threads list instead of the thread, and could stay while no thread was at work.

## What changes
- CON-289: the line sits inside the composer zone, so it is exactly as wide as the message box. Its mark, title,
  "and N more" and a `next` arrow use logical properties, so Persian mirrors it. A tap opens that thread (beside the main
  session on a wide screen); only the Threads chip opens the list. A thread that is not at work (done, stopped, failed,
  cancelled) has no line; with none at work the line is gone and the chip stays alone (CON-216).
- CON-151: changed to match: the folded line opens its thread, the chip the panel.

No new setting.
