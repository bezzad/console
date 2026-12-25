# m282: Summarize and clear

## Why
The owner (2026-12-14): a project's main session grows long. The owner wants to keep the same session but start again
with a clean screen and a small context: one summary of what still matters, with every thread link kept.

## What changes
- CON-272: a round "Summarize and clear" button beside the context ring in the message box (Claude chats with an id).
  It asks first (the console's own dialog). Then the console sends Claude a `/compact` that also asks for three short
  lists, shows "Summarizing the chat…" and makes the button busy. A message sent meanwhile waits in the console and goes
  out right after, in the cleaned chat; a reload keeps it (CON-273). When done the chat's old messages leave the screen (live and
  reopened); the same session and id go on. A failed compact changes nothing.
- CON-274: the summary block at the top of the cleaned chat. Part 1, built by the console from thread data: one line
  per thread (title, state, a link that opens it, PR number and version when known); over 30 lines the old done ones
  fold. Part 2, written by Claude: open or waiting tasks, owner decisions that still apply, unanswered questions.

Reuses CON-99..CON-101 and CON-135 (the compact keeps the threads). No new setting.
