# m208: Console v2: the desktop workspace

## Why
Step 3 of the m206 plan: the console must look like the approved prototype, whose desktop is three columns: the list
(Projects or Chat), the conversation and the parent's threads.

## What changes
- CON-162 (added): over 900 px the list is a column beside the conversation; from 1100 px the threads are a column at
  the end side; both hide and resize, each scrolls on its own; a phone keeps one view at a time.

## Kept as shipped
CON-153 (a thread beside its parent, owner-asked) takes the list's room. `docs/UI.md`, `ui/*` are not changed.
