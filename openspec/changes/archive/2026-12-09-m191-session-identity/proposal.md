# m191: a session keeps its title and who it is; limit notices are not chat

## Why
Owner (2026-12-09):
1. After a while a session's title changes by itself, most after an account switch or a usage limit; the session seems
   not to know who it is and starts from zero.
2. The usage-limit text ("You've hit your 5-hour limit · resets 10:10pm") and other error texts are kept as chat content:
   a thread's limit came back to its main session as its "last reply", and the text went into compacts and carries.

## Causes
1. A title belonged to a Claude session id. A carry (CON-101) makes a new id, so the new id got a new title, asked from
   its first message: the placeholder "[the chat so far, carried from another account]" or a console notice.
   A message from the console to a closed session (a thread's report, a new task) opened the old id of a carried
   chain, the copy from before the carry, which knows nothing newer.
2. Claude Code writes a limit or API error as a `<synthetic>` assistant message (`isApiErrorMessage`, `error`). The
   console showed it as Claude's answer, kept it as the turn's reply, a thread's result, and in the carried text; the
   thread report ("stopped with an error. Its last reply: You've hit...") went to the main Claude as a user message.

## What changes
- CON-136 (new): a session's title is set once, at its start; compact, account switch, carry, threads, model change,
  resume and a new session id keep it. Only `/rename <name>` (typed in the chat) changes it.
- CON-137 (new): a carried chain is one session: its first session's title; a message or open of an old id goes to its
  newest id.
- CON-138 (new): a usage-limit or error notice from Claude is a notice, not content: shown as a red note, never as
  Claude's answer, never in a carried text, a thread's result or the other engine's context; `/compact` is told to
  leave them out.
- CON-139 (new): a thread stopped by the usage limit says "Usage limit · resets 14:30" on its card; its main session
  is not sent the limit text; a thread that failed tells its main session only a real reply.

## Not changing
No new setting. `/rename` uses Claude Code's own `custom-title` line, so the CLI shows the same name.
