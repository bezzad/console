# m260: Console alignment and overlap fixes

## Why
The owner (2026-12-13): words in buttons look off the middle, and long names must never collide with buttons. A check in a real browser (Persian and English, 320 to 1280 px, light and dark) found four causes.

## What changes
- CON-229: English words in controls sit on the middle of their box. The console has no Inter, so Vazirmatn's Latin glyphs set the line metrics, and capitals sat about .11em high. The English page uses the same font file with centred Latin metrics.
- CON-230: the chat list and the project list keep their column. A long project name made the list wider than the screen and pushed the row's buttons away.
- CON-231: Search keeps room for its icon on both sides, an empty Search box follows the page's direction, the app filter shows its words at 320 px, and the model chip label follows the direction of its words.

No new setting.
