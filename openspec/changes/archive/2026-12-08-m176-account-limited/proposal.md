# m176: a chat shows when its account hit its limit

## Why
Owner (2026-12-07): when an account hits its usage limit, nothing on the page shows it until a message fails.

## What changes
- CON-98: the console marks a chat limited when Claude says its account is full (a rejected `rate_limit_event`, or a
  usage-limit error), with the reset time (`resetsAt`, else the full window's reset from the usage numbers).
- The chat's state dot turns red and the title says "Usage limit reached · resets 14:30" (page digits); the session's
  card on the Sessions page says the same in red. At the reset time, a new message, or a manual account switch, it clears.
- No automatic account switch; no new setting.
