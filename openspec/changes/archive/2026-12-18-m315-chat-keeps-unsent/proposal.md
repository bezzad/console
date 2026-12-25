# m315: a message sent while Claude works, or before its ack, never goes missing

## Why
The owner (iPhone, v2.168.0, a slow line) sent a message with a photo to the Dalan main session while the console was
compacting it (idle compact, CON-100), opened a thread and came back: the chat showed the compact line and Claude's
answer, but not the message. The message was never lost: Claude got it and answered it. Two holes hid it:
- Claude Code writes a message it gets mid-turn (or mid-compact) to its transcript only when it reads it, as a
  `queued_command` attachment row (or a user row after the compact). The history read only user rows, so a message sent
  while Claude worked never showed again after a reload (46 such messages in the owner's transcripts).
- A chat opened again before Claude wrote it (back from a thread) follows the live events after the transcript's end,
  so the message's own live event was skipped too.
- In the page, a message waiting for its ack was dropped when another chat (a thread) opened: its ack never came.

## What changes
- CON-317 (new): the history shows a message Claude read mid-turn (queued_command, its text and photos), and a message
  the console took that the transcript does not show yet. The page keeps a message waiting for its ack while another
  chat is open, and on the way back sends it again (same id, taken once), unless the chat already shows it.

## Impact
- `agent/Dalan.Agent/Console/Sessions.cs` (Items, Image, Recorded), `Chat.cs` (unrecorded), `Api.cs` (/api/history),
  `web/chat.js` (parked message).
- Tests: `tests/console/test_dalan_console.py`, `tests/console/fake-claude`, `tests/client-e2e/console.spec.ts` (CON-317).
