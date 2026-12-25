# m321: A thread's account follows its main chat, and the main chat hears of its limits

## Why
When the main session's account hits its limit and the owner switches it, its threads stay on the old, full account. The
account a thread follows is always the main chat's Claude account, also under a Codex main chat or for a Codex thread; a
thread a limit stopped (not only paused) never moves; and an account whose usage the console cannot read (every Codex
account) never resumes. The main session is not told that a thread hit the limit, so it waits for hours.

## What changes
- CON-325 (new): a thread follows its main chat's account only when both run the same engine (Claude under Claude, Codex
  under Codex). Under a main chat of the other engine it opens on its own engine's default account. A thread picked by hand
  keeps its account. No account is forced one to one.
- CON-326 (new): when the owner switches the main chat's account of its engine, each same-engine thread that a limit paused
  or that stopped (not by the owner or the main session) moves to the new account and is told once to continue, through the
  queue. Threads of the other engine do not change. A Claude account whose usage reads full keeps them paused.
- CON-327 (new): a thread that hits the limit tells its main session at once, in one line (thread, account, reset time),
  once per pause. Its card gets "Switch account and continue": a dialog with the accounts of its engine; the pick moves only
  that thread and queues its task to continue.
- CON-224 changes: the main chat's account of the same engine; the switch of CON-326 is the one exception to "no thread at once".
- CON-139 changes: the main session gets the line of CON-327, still never the limit text.
