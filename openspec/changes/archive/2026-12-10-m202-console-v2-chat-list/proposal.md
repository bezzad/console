# m202: Console v2: chat list cards

## Why
Step 8 of the Console v2 plan (owner-approved 2026-12-10; plan and audit in `design.md` and `tasks.md` here, carried on
from m201). The approved design puts Pin and Archive inside each chat card and the source filter beside Search.

## What changes
- CON-156: Pin inside each chat card (before Archive), pinned chats first in their own section, kept by the console
  (`pinned` in the sealed store, `POST /api/sessions/pin`); the app filter beside Search.

## Kept as shipped
Everything from m195 to m201 and `design.md`'s "Kept as is" row.
