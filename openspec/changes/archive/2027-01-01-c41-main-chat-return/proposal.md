# Proposal

## Why

- A chat that moved to another account more than ten times opened without its oldest part, and an old id led to a session in the
  middle of the chain. The walk stopped at the number ten in four places.
- On the way back from a thread the page emptied the list and waited for the whole answer of the history, so the last message
  came late and all at once.

## What Changes

- The chain of a carried chat is followed to both of its ends. No number bounds it; a loop ends it.
- The page keeps the main chat's list in its memory while one of its threads is open in its place. On the way back it shows at
  once at the last message, and the history is read again behind it.

## Capabilities

### Modified Capabilities

- `console` changes CON-137 and gets CON-624 and CON-625.

## Impact

`Sessions.cs`, `Sessions.Page.cs`, `Chat.cs`, and the chat of the page. No new setting, endpoint, store key or contract change, and
no change of the look.
