# m218: Terminal: no command history; a password is never shown or kept

## Why
Security bug in m215 (PR 478, CON-169). The new command box kept every line typed in it in this browser
(`ac.term.hist`) and showed the last ones as chips above the box and in a history dialog. A `sudo` password typed in
the box appeared there in plain text. The owner asked only for a new look of the terminal, not a new flow.

## What changes
- CON-169 (modified): no Command history button, no quick command chips. The rest of the card stays.
- CON-172 (added): the command box is only a way to type into the shown shell. Enter sends the box's text exactly
  as written (spaces kept, an empty box too) and Enter after it, the same as typing in the screen. Nothing typed is kept
  (no localStorage, no server, no log) or shown elsewhere. The old `ac.term.hist` is removed on load.
  While the shell waits for a password (canonical input with echo off, read from the pty's line settings by the
  console), the console tells the page (`{"t":"secret","on":true}`) and the box shows dots only. Windows (ConPTY)
  cannot tell, so the box stays as it is there.

## Not changed
The real shell, tabs, key bar, rename, search, copy, clear and the status line.

## New settings
None.
