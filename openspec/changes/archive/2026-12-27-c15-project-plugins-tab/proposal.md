## Why
The owner wants to see and fix a project's plugins from that project's own settings, and to run codebase-memory's index
of the project by hand from there.

## What Changes
- Project settings has a Plugins tab, between Folders and Usage (CON-520, CON-168): one row for each plugin with its
  state for this project; install and turn on with one press; on and off.
- The same tab runs Reindex and says when the console last built the index (CON-521).
- No new endpoint takes a path or a command; no new limit or setting; nothing removes a plugin.

## Impact
`Plugins.cs` (the list says `installed` and `can_install` of a project's tool, and `at` of Reindex), `web/project.js`,
`web/settings.js`, `web/app.css`, `web/i18n.js`, tests, `docs/CONSOLE-UI.md`, `docs/UI.md`.
