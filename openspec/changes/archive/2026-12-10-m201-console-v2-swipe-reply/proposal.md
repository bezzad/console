# m201: Console v2: swipe a message to reply

## Why
Step 7 of the Console v2 plan (owner-approved 2026-12-10; plan and audit in `design.md` and `tasks.md` here, carried on
from m200). The approved design lets the owner pull a message sideways to reply to it, for the owner's and the AI's
messages alike, and keeps the reply with the message.

## What changes
- CON-155: a pull of a message sideways (or a double click with a mouse) puts its quote above the box; the sent text
  starts with one `> Name: words` line, so Claude reads it and the bubble shows it, also after a reload.

## Kept as shipped
Everything from m195 to m200 and `design.md`'s "Kept as is" row; the edge swipe back (CON-154) stays apart.
