# m352: A thread's file always arrives, or its task is not done

## Why
Seen live on 2.203.0 (2026-12-22): a Codex thread had to give `test.txt`. The console refused it ("outside the allowed
folders"), and the thread still ended as done.

Proven from the thread's own transcript and the code:
- The thread wrote the file in its git worktree in `/tmp`, removed the worktree in the same command (as its task and
  CON-328 say), and gave the file in its last answer. The console reads a file when the answer ends, so the file and the
  worktree were gone, and a folder that is no worktree any more is "outside". Nothing told the thread a place that stays.
- After a refusal the thread got one receipt that forbids another attachment line, so it could not fix it. Its answer to
  the receipt was not judged, and its `[[console:blocked]]` line had the reason on the next line, which was not read.

## What changes
- CON-429 (new): every thread, Claude or Codex, has its own folder for the files it hands over, inside the console's files
  folder (CON-381), which both engines may already write. Each task names it. Another chat cannot give a file from it.
- CON-430 (new): a refused file goes back to its thread with the reason, at most `attach_retries` (new setting, start 2)
  times; still refused, the task fails with that reason. A blocker's reason on the next line counts too.
- CON-382 (changed): the answer to a receipt may hold an attachment line when the console asked for a fix.
- `/tmp` as a whole stays refused.
