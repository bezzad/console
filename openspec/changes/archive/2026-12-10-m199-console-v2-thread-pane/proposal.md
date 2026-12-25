# m199: Console v2: the thread beside its main session on a desktop

## Why
Step 6 of the Console v2 plan (owner-approved 2026-12-10; plan and audit in `design.md` and `tasks.md` here, carried on
from m198). The owner asked (2026-12-10) for the open thread beside the main session on a desktop, as in the Claude app.

## What changes
- CON-153: on a screen 1100px wide or more a thread opens in a second pane beside its main session, both live; its ✕
  closes only the pane. The pane is the console's own page, framed (`?pane=<sid>`), so the console's CSP allows
  `frame-ancestors 'self'` (still no other site).
- The projects-first navigation moves to m200.

## Kept as shipped
Everything from m195 to m198 and `design.md`'s "Kept as is" row; a phone keeps one pane with Back.
