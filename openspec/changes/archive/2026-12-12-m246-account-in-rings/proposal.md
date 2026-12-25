# m246: a chat's account lives in the header's usage rings

## Why
Owner (2026-12-12): in a chat the account picker (a small button on the chat header's grey line) is hard to see, above
all on a phone. The usage rings in the app header are always visible.

## What changes
- CON-119: inside a chat (or thread) the header's rings show that chat's own account; a tap opens its account menu
  (the same `accountMenu("chat")`), the current one marked Active, and a pick switches only that chat. Outside a chat
  the rings stay the app's default and open its usage panel (CON-182).
- The chat header's account button (`#chat-acct`) is gone.
- CON-95: the moving skeleton of a pick that waits is on the rings.
- CON-32, CON-75, CON-182: wording follows.

## Not changing
- No new setting, no server change.
