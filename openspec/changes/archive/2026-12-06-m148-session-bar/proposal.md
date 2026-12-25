# m148: the session bar is one row, no Session details panel

## Why
Owner (2026-12-06): the ⋯ Session details panel is not needed, and inside a chat the bar took two rows (state and
account, then title and buttons), too much on a phone.

## What changes
- CON-68: one row: a state dot (no word; the state, Claude's version and the context in its tooltip), the session's
  account with the same usage ring and `5-hour · weekly` percents as the app header (CON-69; the percents hide on a
  narrow phone), the title, then End, Archive and New session as icon buttons with tooltips. A tap on the account
  still switches it (CON-32). The ⋯ button and its panel are gone. End has an exit (door) icon, not power.
- `docs/CONSOLE-UI.md`, `docs/CONSOLE.md`; e2e CON-68 checks the one row at 320×740 and 740×360.

## Not changing
- No new setting. The account panel (CON-32, CON-69) stays as it is.
