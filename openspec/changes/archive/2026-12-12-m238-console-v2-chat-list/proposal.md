## Why
m235 lines F1 to F7: the Chat tab did not look like the approved design. Select sat beside Search, the app filter had its
own row on a phone, the list folded into Pinned / Waiting / Active / per-app sections, a card had no chat icon and showed
the provider as a chip, New chat followed the list, the new chat showed a long explanation and a second list of chats,
a general chat had no Archive in its header, and on a computer the Chat tab could keep a project's main session beside
the chat list.

## What Changes
- Select (the check) sits on the title row beside the column's collapse button; the app filter sits beside Search, on a
  phone too.
- One small-caps label "General conversations" over all cards (pinned, waiting, live, then the rest); "Out of access" last.
  The sections that fold are gone from the Chat tab; the app filter picks an app.
- A card: the chat icon (a monitor for a local model), the title, the last message, a state word in colour (Ready,
  Working, Waiting on you, Active elsewhere, the usage limit, Archived), the model chip and the app chip, then
  "account · time"; Pin, Threads and Archive inside the card at its bottom end; the open card has a brand edge.
- New chat at the bottom of the column over a line.
- A new general chat shows Today, the chat icon, "A little room to think" and one line until its first message.
- A general chat's header has an Archive icon button (End and archive), before ⋯.
- On a computer the Chat tab opens the general chat last opened (else a new one) when a project's chat was open.
- m235 C8: an opened chat no longer ends with a "Session continues" line.

## Impact
- `agent/Dalan.Agent/Console/web/` (index.html, app.js, chat.js, sessions.js, gallery.js, i18n.js, app.css).
- Tests: CON-191; CON-107, CON-126, CON-127, CON-156, CON-175, CON-181 follow. CON-129 (folding sections) is removed.
- Not built: Restore on an archived card (CON-111 keeps "never Unarchive" on a card).
