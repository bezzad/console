# m182: a sent message stays until it arrives; messages show their time

## Why
Owner (2026-12-08): the message box cleared at once on send. When the stream to the console was half dead, the
message never arrived and the text was gone, with nothing in the chat. And the chat did not say when the last message
or answer was sent, as the Claude app does ("Thursday 01:30").

## What changes
- CON-113: each send carries an id; the console answers it with an `ack` (taken or refused) and takes one id only once.
  The box keeps the text and photos, and the send button shows it waits, until the ack. No ack in `send_wait`
  seconds: a fresh stream and the same message once more, then the text stays with a note. Unsent text is kept in the
  browser and comes back when the session opens again, unless the chat already has it.
- CON-114: user messages, answers and the end of a turn carry their time (`at`), live and from the transcript. A muted
  centered line with the day and hour shows above the first message and after a gap of `time_gap` minutes; each bubble
  has its full time in a tooltip; the ✓ line of a turn says the hour it ended. Digits and calendar follow the page.
- CON-61 now says the message is kept by CON-113 too.
- New settings: `send_wait` (10 s), `time_gap` (10 minutes).
- Docs: `docs/CONSOLE.md`, `docs/UI.md`.

## Not changing
- The transport (SSE and POST), the backlog and CON-77 stay as they are.
