# m216: Console v2: token history inside Settings

## Why
Difference 2 of the final audit (`console-v2/m213/audit.md`): the prototype shows token history as a page of Settings
(range, engine and app chips, three stat cards, a chart, by app, by type, breakdown, totals). The app opened it as its own
view (`#tokens`) with no Settings menu or heading.

## What changes
- CON-170 (added): Token history is the Settings page `#settings/tokens` (menu row "Token history", page heading, one grey
  line). Same filters, then three stat cards (tokens processed, output tokens, sessions), a "Tokens per day" section with
  each engine's key and the chart, By app, Tokens by type, Breakdown (model or day) and Totals, each as a Settings section.
- CON-73 stays as it is (its numbers and filters); only where the page lives changes.

## Not changed
The numbers (`/api/usage/history`), the filters and the chart. The prototype's example cost, "Export CSV" and sample
notes are not copied: the console shows no cost (CON-73) and the data is real.

## New settings
None.
