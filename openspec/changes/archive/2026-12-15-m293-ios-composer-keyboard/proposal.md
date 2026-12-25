# m293: A long message with a photo stays above the iPhone keyboard

## Why
The owner (2026-12-15, v2.152.0, iPhone Safari and the home-screen app): with a photo attached and a message of many
lines, the keyboard covered the lower lines of the message box. CON-49 capped the box at 25% of the visible height, but
the header, the photo tile, the tools and the chat's padding were not counted, so on a small view the box still went
under the keyboard. Setting the height also reset the box's scroll, so the caret's line could hide.

## What changes
- CON-293: while the keyboard is open the box takes at most the room really left above it (and 25%), at least one line;
  past that it scrolls inside, and the caret's line is always in sight. A photo added or removed fits it again, and the
  box fits again on every `visualViewport` resize and scroll (iOS pans the view: `offsetTop`).
