# m284: A message's actions with a mouse, and Delete

## Why
The owner: on a computer a chat message has no actions, like Claude Desktop has. Reply exists only as a pull on a phone or a
double click. A message sent while the account is at its usage limit cannot be taken back before it runs.

## What changes
- CON-276: with a mouse, hovering a chat message (the owner's or the answer) shows a small toolbar at its top end corner:
  Reply, Copy message, More. A right click, or More, opens the message menu: Reply, Copy message (the words as read),
  Copy as Markdown (the text as written), then, after a line, Delete message in red. No Edit. The toolbar is one row, so a
  reactions button can go first later. A touch screen never shows them; it keeps the pull to reply (CON-155).
- CON-277: a message the owner sends while the chat's account is at its limit (with a known reset) is held by the console,
  shown with a muted "Queued" line, and sent by itself when the limit resets (or another account takes the chat). Delete on
  a held message asks first and takes it out of the queue: Claude never gets it. Delete on a message that already ran asks
  first, says it stays in the session's history, and only hides it from this chat in this browser.

New: one page message `unqueue` (its answer `unqueued`) on the chat's stream (`POST /api/stream`). No new setting.
