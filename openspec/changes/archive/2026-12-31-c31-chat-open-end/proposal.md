# Proposal

## Why

Opening a long chat on a phone takes about ten seconds, then stands on an old message, and later many more messages fill in below the reader. The console parses the whole transcript for its last 300 items; a second tap during the wait draws the chat twice into one list; and what was missed on a broken line comes in one by one under a reader who stands higher up.

## What Changes

- A chat opens at its last message with about 20 messages. The console reads them from the end of the transcript, so a big chat opens as fast as a small one.
- Scrolling up loads the older pages by themselves, above, and the line being read does not move.
- Only the newest opening of a chat may draw. What was missed on a broken line comes in as one update.
- A chat that comes back shows its last message, except under a reader who reads higher up during a running answer (CON-441).

It changes only what the page shows. No transcript is written, and the engines get the same context.

## Capabilities

### New Capabilities

None: the rules join `console`.

### Modified Capabilities

- `console`: adds CON-600 to CON-605.

## Impact

- `GET /api/history`: a new optional `before=` and a new optional `older` in the answer. `hello` of the chat's stream: a new optional `back`. No part of `docs/CONSOLE-CONTRACT.md`.
- New settings: `history_messages` (20), `history_items` (200), `history_read_mb` (16).
- Touched: `Sessions.cs`, `Sessions.Codex.cs`, a new `Sessions.Page.cs`, `Api.cs`, `Chat.cs`, `Files.cs`; `chat.js`, `scroll.js`, `app.css`, `i18n.js`.
- Unchanged: the summary of a chat and what goes to the other engine still read the whole conversation.
