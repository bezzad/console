# m279: Console Plugins page as the approved prototype

## Why
The owner (iPhone, 2.135.0, Settings › Plugins): the page still does not look like the Console v2 prototype. The project picker sits on one row and under it the count and Add custom plugin fall together at one side, off the cards' edges. Turning a plugin off happens at once, with no word on what happens to the project's files.

## What changes
- CON-266: the top of the Plugins page: the project, the count and Add custom plugin on one centre line and the cards' edges; on a phone the project is a full row, the count at the start edge and the button at the end edge of the next row; RTL mirrors LTR.
- CON-267: turning a plugin off asks first in Dalan's own box and says what happens to its data, from the agent's own off steps; the button is red only when files are deleted; Cancel leaves it on.

No new setting. No new backend (no uninstall).
