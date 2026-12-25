## Why
m235 lines B1 to B6: on a computer the Projects tab showed a general "New chat" beside the projects, New project and
Manage project opened the old unstyled projects page, and the list had no magnifier or fixed New project.

## What Changes
- A computer's Projects tab opens the picked project's main session beside the list (the last opened, else the first).
- New project is a dialog like the approved design: name, optional goal, icon and colour folded, folders (dashed box
  while empty, Add local folder), Cancel / Create project. Create saves the project and opens its main session.
- Manage project (General) opens the project's settings dialog. The old projects page has no entry left.
- A project row shows its active threads, else its goal, else "No active threads".
- New project sits at the bottom of the projects column over a line; the lists' search has a magnifier.

## Impact
- `agent/Dalan.Agent/Console/web/` (index.html, app.js, sessions.js, project.js, settings.js, i18n.js, app.css).
- Tests: CON-190; CON-154, CON-158, CON-183, CON-72 follow the dialogs.
- Not built: Add GitHub repository (the console has no repository source).
