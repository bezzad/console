# m235: Console v2: every difference from the approved prototype

## Why
The owner (2026-12-12, on console 2.102.0) still sees many differences between the app and
`DALAN_CONSOLE_V2_BUSINESS_COMPLETE_HANDOFF/prototype/dalan-console-v2-APPROVED.html`: alignment, the desktop menu without
labels, the menu's side marker, the brand mark that turns into Dalan's, the Projects page and New project, the chat page.
A full comparison was made: every hash route, dialog and popover of the prototype against the same screen of the app with
full sample data, at 1366×960 and 390×844, fa/en, light/dark, plus computed styles of each control.

## What changes
The checklist in `tasks.md`: one numbered line per difference, grouped by screen, with what the prototype has, what the
app has, and its state. Each fix is its own small change (m236 and on), archived in its own PR, and ticks its lines here.

## Kept as shipped (business flows the owner did not ask to change)
Terminal has no command history and Enter sends straight to the shell; the Chat tab lists general chats only; Sign out;
`dalan passkey link`; the console's real data (no demo badges, sample models, example cost or fake progress).

## Not built: needs a backend that does not exist (listed for the owner)
Push notifications (General, Devices), Start with your computer (no OS autostart switch in the console), GitHub
repository as a project source, plugin Uninstall and Reindex, an example cost in Token history, a running thread's percent.
`docs/UI.md`, `ui/tokens.css`, `ui/controls.css` are not changed.
