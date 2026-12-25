# m172: an account switch shows only what the server confirmed

## Why
Owner (2026-12-07, session cd22c157): he switched a chat's account twice from the chip; the toast said "switched", then
the chip went back. The audit log had no `account_switch`: the request never reached the console, but the page said it did.

## What changes
- CON-95: after a pick, the chip shows a moving skeleton with the new account until the console's state confirms it (the
  switch, or "after this answer" while Claude answers). No answer within `switch_wait` seconds: the page says so,
  reconnects and sends again once; still none: an error, and the chip shows the real account again.
- The console answers every switch at once: the session's state carries `next_account` while a switch waits for the
  end of the answer, and a pick of the account in use is answered with the state too.
- Switching an account stays manual: the console never moves a session to another account by itself.

## New setting
- `switch_wait` (seconds, 5): how long the page waits for the console to confirm a switch before it sends again.
