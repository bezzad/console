# m276: Console header hover, thread box and header, thread PRs, stopped threads

## Why
The owner (Ubuntu desktop app, 2.135.0): the whole app header hovers and turns the logo; a thread beside its main session has its message box lower than the main one; the thread's title sits at the top of its header with its PR badges under it; the threads panel still lists stopped threads that will never go on.

## What changes
- CON-256: only the logo and "Dalan Console vX.Y.Z" hover, turn the logo and open the chat; the link is as wide as its words.
- CON-257: a thread's pane (narrow, but on a computer) keeps its main session's header and message box sizes, so both boxes share top, bottom and height; a thread on a phone keeps the same box and header as its main session.
- CON-258: a thread's pull requests sit on the line above its message box (clickable), never in its header; its title alone is on the header's middle.
- CON-222 changes: "its own header" becomes "the line above its message box".
- CON-259: a stopped thread whose PRs are all merged or closed, whose checklist is all done, or that has no stopped or failed task to continue leaves the threads panel; Stopped is folded at first and has "Close all stopped" (closes each chat on the console; this browser keeps them out until they change). No new backend.

No new setting.
