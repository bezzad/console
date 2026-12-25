# m170: the account menu says why it has no usage numbers

## Why
Owner (2026-12-07): on a friend's Android phone, console 2.33.0, the header usage button showed `– · –` for good, even
after refresh, while sessions worked. The reason was only in a tooltip, and a phone has no hover; some failures (an
HTTP error from Claude) gave no reason at all.

## What changes
- CON-91: an account with no usage numbers shows the reason as a small line under "No usage data", in the menu and in
  ⚙︎ Settings. "This PC is not signed in to Claude" tells the owner to pick the token account.
- The reads name the failure: no answer (network or proxy), or the HTTP code with Claude's own message.

## Not changing
- No new setting.
