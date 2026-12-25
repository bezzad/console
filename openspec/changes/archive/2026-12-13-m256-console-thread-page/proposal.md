# m256: the thread page as the approved prototype

## Why
m235 lines E1 and E2: a thread's header still had the project's gear and a line under its title, and an empty thread
was blank. The approved prototype has Back, the title, one state pill and ⋯, and an empty state with the day line.

## What changes
- CON-217 (new): an empty thread and a project's new parent session show their own empty state.
- CON-149 (modified): a thread's header has ⋯ but no gear and no line under the title.

## Not changing
- D (threads panel): the model, the time and the Blocked and Cancelled groups are already in main (CON-161). A running
  thread's percent comes from its real checklist; there is no other progress number (D3).
