# m263: Console v2 Settings frame as the approved prototype (m235 sections H and I)

## Why
The m235 checklist, H1 to H4 and I1: a phone's Settings list is one boxed card with values at the end; the desktop menu
cannot fold; the back row's line does not reach the screen's edges; rows in a box have no lines between them. I1 (Manage project
as a small filled button) came with m236 and only needs a test.

## What changes
- CON-236: the desktop menu's head holds a fold button; folded, a button at the page's start brings it back (kept in this
  browser). Sign out stays in the menu.
- CON-237: on a phone the list is flat rows over lines (58 px, no box, no value at the end); a page's back row is full width.
- CON-238: rows in a box have 1 px lines between them; Manage project is a small (32 px) filled button.

Not built: I2 (start with the computer, push notifications) needs a console backend that does not exist.
