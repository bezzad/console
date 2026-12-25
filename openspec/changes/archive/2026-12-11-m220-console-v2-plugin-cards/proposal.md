# m220: Console v2: plugins as cards

## Why
Difference 5 of the final audit (`console-v2/m213/audit.md`): the approved prototype shows plugins as a grid of cards
(icon, name, state, one line, a footer with buttons). The app showed a plain list of rows.

## What changes
- CON-174 (added): Settings > Plugins is a two-column grid (one column on a phone) of plugin cards. A card has the plugin's
  icon, its name with "Token saving · on this PC", the Installed / Not installed pill, one line about it, and a footer
  with GitHub and Install (or "Linux and macOS only").
- CON-102 stays as it is: the same plugins, the same installers, nothing installs without a tap.

## Not changed
The plugin list, installers, jobs and per-project toggles (project settings). Not copied from the prototype because the
console has no such flow: the switches on this page, Uninstall, Reindex and "Add custom plugin".

## New settings
None.
