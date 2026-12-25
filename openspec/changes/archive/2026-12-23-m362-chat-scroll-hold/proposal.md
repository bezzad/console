## Why
While an answer runs, a reader who scrolls up in the console chat is pulled back to the last line (owner, iPhone app,
2.208.0). The page scrolled to the end from five places. Two of them only asked "is the reader within 120 or 200 px of the
end?" on every piece of text, so a slow scroll up never got away; three never asked (a thread's report, showing the chat
again, the transcript read again after a gap). iPhone Safari also has no scroll anchoring, so a card that changed above
the view moved it.

## What Changes
- One helper (`scroll.js`) is the only code that scrolls the chat. It follows the end until the reader scrolls up, then holds
  the view for the rest of that answer.
- The next answer, a sent message, or the reader's own return to the end follows again.

## Capabilities
### Modified Capabilities
- `console` adds the chat's following and holding (CON-441)

## Impact
`agent/Dalan.Agent/Console/web` (chat), browser tests and docs. No new setting, no server change. There is no jump-to-end
button and none is added. The chat has no paged history, so nothing loads at the top.
