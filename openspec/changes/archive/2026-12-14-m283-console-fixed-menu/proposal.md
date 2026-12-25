# m283: The console's menus stay in place while the page scrolls

## Why
The owner: on a computer, when the page content scrolls, the console's menu scrolls away with it. In Settings the side menu is sticky, but its page (a flex item whose second grid row is `minmax(0, 1fr)`) shrinks to the screen, so the long section overflows it and the menu has no room to stick: it leaves with the content. `main` was `overflow: hidden`, so a `focus()` or `scrollIntoView()` could still scroll it and take a view's own header away.

## What changes
- CON-275: on a computer the dock, the header and the Settings side menu keep their place while the content scrolls; only the content area scrolls. The Settings page grows with its section (no shrink), the side menu is exactly the visible height of the view (container units, so a banner or a taller header is counted), and `main` clips (`overflow: clip`), so nothing can scroll it. A phone keeps its bottom bar and one-column Settings.

No new setting. No backend change.
