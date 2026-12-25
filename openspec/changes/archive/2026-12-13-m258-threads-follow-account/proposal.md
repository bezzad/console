# m258: The threads follow their main chat's account switch

## Why
The owner (2026-12-13): when the account of a project's main chat is switched, its threads stayed on the old account.

## What changes
- CON-224: after the main chat's switch is confirmed (CON-95), each thread moves to the new account, one at a time,
  `thread_follow_gap` seconds apart (setting, 2). An idle thread switches at once; a working thread, or one with a
  question or permission open, after its turn. A thread keeps its permission mode (CON-204) and model. A thread whose
  account the owner picked by hand keeps it. The card's account badge updates, one info toast says it, and each switch is
  one audit event. It stops when the new account is at its usage limit.
