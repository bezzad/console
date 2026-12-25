# m259: Console v2: the main session orchestrates automatic resume after a usage limit

## Why
Today (CON-168) a limited thread goes on by itself once its own `until` time has passed. Only threads, only when the reset time
is known, only one window (the first full one), no safety delay, no check of the other window, no retry, no memory of the main
session's own interrupted work, and a restart stops the limited task for good.

## What changes
- One project setting, "Automatically resume work after usage limits reset" (Project settings, General; `auto_resume`, on by
  default, per project, no global copy). The saved `auto_resume` of every project is kept as it is.
- A durable backend scheduler (`Resume.cs`) runs once a minute (`resume_tick`) inside the console process. It reads what the store
  keeps, never a browser tab or a running model: a limited thread (state `limited`, its task kept `running`) and a limited main
  session (a `resume` record per main session).
- Before it restarts anything it asks the account's usage (`Usage.Capacity`): every known window (5 hours, weekly) must have room.
  Unknown is not available: it retries with a bounded backoff and then leaves the work paused.
- The main session's own interrupted work is told to go on first; the threads go back to the queue (priority, prerequisites and
  `thread_max` as always).

## Not changed
The approved Console v2 design. Only the setting's label and description, and the thread card's limited line (the reset time it
waits for). No new provider capability: usage windows are the ones `Usage.cs` already reads (Claude `five_hour`, `seven_day`);
Codex and local models have none, so their work is never resumed by usage.
New settings (config, admin-changeable): `resume_tick` 60 s, `resume_delay` 60 s, `resume_backoff` 60 s, `resume_tries` 5.
