# m215: Console v2: the terminal page as the approved design

## Why
Difference 1 of the final audit (`console-v2/m213/audit.md`): the prototype's terminal is one card (tabs, a tool row,
the screen, quick commands, a command box, a status line); the app was a bare dark xterm with tabs.

## What changes
- CON-169 (added): the card around the real xterm shell. Tool row: rename, command history, search, copy, clear.
  A command box with `$` that runs a command in the shown shell, quick command chips, a status line (connection,
  "Ready · N shells"). The screen is light in the light theme and dark in the dark theme (`--term-bg`, `--term-fg`).
- CON-71 / CON-49 (wording): the bars above the screen are the tab bar and its tool row.

## Not changed
The shell is the real one (xterm.js, WebSocket); the prototype's simulated output and sample commands are not copied.
The prototype's folder path is not shown: the console does not know the shell's folder, so the row shows the shell's name.

## New settings
None. The shell's name and the command history are kept in this browser (`ac.term.names`, `ac.term.hist`).
