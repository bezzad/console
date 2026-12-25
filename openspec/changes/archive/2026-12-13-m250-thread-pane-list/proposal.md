# m250: A thread's card opens its thread, and the list comes back beside a thread

## Why
The owner (2026-12-13): in a project's main session a thread's card did not always open the thread, and a thread opened
beside the main session (CON-153) hid the projects list with no way to show it again. The card found its thread by
title only, and the split view hid the list column with a CSS rule that no button could undo.

## What changes
- CON-205: a card opens the thread it shows (by id, then by title). Beside a thread the list folds to make room, and
  the usual "Show the list" button brings it back; closing the thread leaves the list as the owner left it.
