# m314: Type straight into the terminal (no command box)

## Why
The owner (2026-12-18): the Terminal tab sends commands from a separate box ("Type a command…" and a Run button) under
the screen. A box sends whole lines only, so the shell's own keys do not work: history (↑), Tab completion, line editing,
Ctrl keys and full-screen programs (vim, less, top, Claude Code). The box came from CON-169 and CON-172 (m235).

## What changes
- CON-169: the terminal card has no command box; the screen itself takes the typing.
- CON-172: rewritten. Every key goes from the screen to the shown shell as it is pressed. On a phone a tap on the screen
  opens the keyboard, the key bar's Shift and Ctrl still change the next key, and the cursor's line stays above the
  keyboard (with CON-49). The field xterm types into uses 16 px text, so iOS never zooms on it. Nothing typed is kept.
- The console no longer watches the shell for a password prompt (only the box used it): the shell's own echo hides it.

Not changed: the key bar (CON-235), the tabs (CON-71, CON-233), finger scrolling (CON-298), the keyboard fit (CON-49).
