# m150: a coloured icon for each project

## Why
Owner (2026-12-06): like Claude's sidebar, each project of the console should have its own coloured icon, picked by the
owner and shown before the project name everywhere, so projects are told apart at a glance.

## What changes
- CON-72 (new): each project has an icon (one of about 20 line icons drawn in the page) and a colour (one of 8). The
  owner picks them in ⚙︎ Settings (a press on the project's icon opens a picker) or with
  `dalan console projects icon NAME ICON [COLOR]`. A project with none gets the folder icon in a colour taken from its
  name, so projects differ from the start.
- The icon comes before the project's name in the project chips (new session, + menu), on each session card, in the
  chat bar's badge, in ⚙︎ Settings → Projects and on a memory rule's project chip.

## Not changing
- No new setting. Icon and colour live with the project in `projects` (config).
