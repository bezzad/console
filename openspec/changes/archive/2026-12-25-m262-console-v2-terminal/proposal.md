# m262: Console v2 terminal as the approved prototype (m235 section G)

## Why
The m235 checklist (G1 to G3): the Terminal tab still has bordered pill tabs, the folder row shows the shell's name, and the
phone keys have round arrow keys in a block on the right. The approved prototype has raised tabs joined to the toolbar, the
working folder, and an even grid of keys.

## What changes
- CON-233: raised tabs joined to the row under them, a status dot and ×, a square + at the start.
- CON-234: the folder row shows the shells' folder (`~`), not the shell's name; rename, search, copy and clear stay.
- CON-235: twelve phone keys in an even 6-column grid; ↑ ↓ on the first row, ← → on the second.

Not changed: G4 (no command chips or history, owner 2026-12-11). The shell's live folder is not tracked by the console, so
the row shows where every shell starts (the user's own folder); it does not follow `cd`.
