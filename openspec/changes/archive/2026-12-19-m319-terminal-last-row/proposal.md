# m319: The terminal's last row is never under the key bar

## Why
On an iPhone (agent 2.172.0 and later) the last line of the Terminal sits half under the key bar (Esc, Tab, Shift…) and
cannot be read. The cause: xterm's fit addon reads the height and width of `#term` with its padding (`box-sizing:
border-box`) and takes off only the padding of the inner `.xterm` element (none). So the shell gets one row (and two
columns) more than the screen holds, and the last row is cut at the bottom edge. Since m314 removed the command box, the
cut row is right on the key bar.

## What changes
- CON-322 (new): the console sizes the terminal itself from the screen's content box (its size minus its own padding),
  so every row and column it gives the shell is fully visible, and keeps an empty band of about one row under the last
  row, above the key bar or the status line.
- The fit addon (`vendor/addon-fit.js`) is removed; `refit()` in `term.js` measures the cell and resizes xterm.
