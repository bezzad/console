# m217: Console v2: AI accounts as cards

## Why
Difference 3 of the final audit (`console-v2/m213/audit.md`): the approved prototype shows AI accounts as a grid of cards
with 5-hour and weekly bars, Edit, Remove and "Add AI account" on top. The app showed one table card.

## What changes
- CON-171 (added): AI accounts is a Settings page with no card around it: a "Defaults for new conversations" tag, Refresh
  and Add account on one line, the grey note, then a two-column grid (one column on a phone) of account cards. A card has
  the account's icon, name and detail, the default-account radio, both limit bars with their reset times, a red "Limit
  reached" line at 100%, and a footer with a Default badge, Edit and Remove (the PC account shows "System account").
- CON-45, CON-41, CON-158 stay as they are: the same forms, default choice, folder hint and Codex accounts row.

## Not changed
Usage numbers, the add and edit forms, Codex accounts. The prototype's sample "Try limit reached" button is not copied.

## New settings
None.
