# m167: a session card shows its account; two even rows; actions apart

## Why
Owner (2026-12-07): the Sessions page does not say which AI account a session runs on. A Persian title sits on the
right while its states sit on the left. Archive and Delete are not centred on the card and are so close that a touch
can hit the wrong one.

## What changes
- CON-88: a session card shows its Claude account as a badge, like the project badge: the account's name (the default
  account's when the session has none of its own; "This PC" for the PC's own sign-in), its label in the tooltip. A session whose last answer came from a local model shows that model, in blue (owner,
  2026-12-07: it showed `personal`).
- CON-89: a card has two rows: the title, then the states. Both start at the same side, the page's start, in both languages;
  the title keeps its own reading order.
- Archive and Delete are centred on the card's height, with a wider gap between them.
- `docs/CONSOLE-UI.md`. Test: e2e on the Sessions page in both languages.

## Not changing
- No new setting. The list gets `local`: the last answer's model when it is not a Claude model.
