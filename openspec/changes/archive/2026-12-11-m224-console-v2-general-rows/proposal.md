# m224: Console v2: General rows

## Why
Difference 10 of the final audit (`console-v2/m213/audit.md`): in the approved prototype Settings → General is three
boxes of tall rows (an icon, a name, one grey line, the control at the end), with the context settings written in the page
itself. The app's rows were crowded, had no grey lines, and Token saving was a second page behind a row.

## What changes
- CON-178 (added): General draws Workspace, Navigation & history and Context & continuity as titled boxes of tall rows.
  The Token saving page is gone: its switches, its two numbers (now in tokens and minutes, with their unit) and its
  account-switch choice are rows of Context & continuity.

## Not changed
What each setting does and where it is saved (the same `/api/settings` fields); Projects, Chat and Shell rows.
The prototype's demo-only rows (start with the computer, push notifications) are not added: there is nothing behind them.

## New settings
None.
