# m210: Console v2: the memory page

## Why
Step 5 of the m206 plan: ⚙︎ Memory must look and work like the approved prototype's memory page. Until now a rule an
engine proposed could only be answered on its chat's card, and a rule showed only its first line.

## What changes
- CON-164 (added): the page's toolbar, intro, "Waiting for your approval" (the proposals of every open chat, answered
  here with a chosen scope), the folders, the budget bar, the New rule / Edit rule form and the code index row.
  `GET /api/memory` also gives `pending`; `POST /api/memory/answer {id, scope, project}` answers one (400 for a bad
  scope, 404 when it was answered or its chat closed); a page answer is audited with `via: page`.
- CON-105 (modified): an open folder shows each rule in full with Edit and Remove; the folder for all projects (and the
  project open now) starts open.
- The C mark heads the dock on a computer, and the header's words start after the dock (left over from m209).

## Kept as shipped
The sealed store, `memory_chars`, the chat's own remember card, Markdown export. The account chip stays in the app
header (CON-119): moving it into the chat header's grey line changes CON-119 and comes with a later step. The settings
frame's page heading (icon and description) is shared by every page and comes with m213. `docs/UI.md`, `ui/*` are not
changed.
