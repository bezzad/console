# m296: The terminal scrolls with the finger on a phone

## Why
The owner (2026-12-16, iPhone): a finger drag on the console's Terminal moved it about one line, so 100 lines needed 100
drags. The touch code let the first 8 px of a drag go to the browser (no `preventDefault`), so WebKit could take the
gesture and the page kept the rest; the flick took its speed from one event only and stopped at once; a full-screen app
in mouse mode got one wheel notch per move, whatever the distance.

## What changes
- CON-298: the terminal owns a drag from its first pixel; it moves one row for each row's height the finger moves (the
  rest waits for the next move); a flick keeps going at the speed of the drag's last 100 ms and slows down by itself; a
  new touch stops it; a tap still focuses the terminal. A full-screen app gets one wheel line per row moved.
