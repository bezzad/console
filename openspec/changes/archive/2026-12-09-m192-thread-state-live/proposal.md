# m192: a thread's card shows its real state

## Why
Owner (2026-12-09): a thread works, but its card in the main chat (and the Threads sheet and the header count) says
"Stopped". It happens when the thread got a new task after it had ended (an error, the usage limit, an idle close or a
restart).

## Cause
The card asked only the thread's first chat whether it runs. A new task (CON-122), the owner's tap on the card or a
reopen opens the thread's session in a new chat, which the thread never knew, so a working thread showed "stopped". The
kept state "working" also sent no new card when a run started again, and a chat that closed sent none either.

## What changes
- CON-140 (new): a thread is working while any chat of its session runs; every new run sends its card as working, and
  a closed chat sends it at once (stopped mid-turn, else its last state). No reload.

## Not changing
No new setting, no UI change: the same card, sheet and count.
