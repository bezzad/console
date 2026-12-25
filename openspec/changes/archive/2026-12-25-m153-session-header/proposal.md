# m153: the session bar in two rows; a small account picker

## Why
Owner (2026-12-06): on a phone the one-row bar has no room for the title. The account picker is too big for a phone,
and it is not clear which account is the active one or where to tap to choose one.

## What changes
- CON-68: the session bar has two rows. Row 1: the green state dot, then the full title; the row follows the title's
  own direction (a Persian title right to left, an English title left to right). Row 2: the actions (End, Archive,
  New session) on the right and the status (the account with its usage ring, the project) on the left, in both
  languages.
- CON-69: the account picker is small. Each account is one compact row: a radio circle, the name, an "Active" tag on
  the active one, and the 5-hour and weekly windows as thin bars with their percent and reset time. A tap anywhere on
  the row picks it. Only "Manage accounts" stays under the list.
- `docs/CONSOLE-UI.md`, `docs/CONSOLE.md`; e2e CON-68 and CON-69 in both languages and themes at 320 px.
- m148 (the one-row bar) is archived here: it was merged and live.

## Not changing
- No new setting. Switching accounts works as before (CON-32).
