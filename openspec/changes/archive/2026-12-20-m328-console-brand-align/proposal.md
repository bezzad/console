# m328: Console header logo and name on one line

## Why
The owner (2026-12-20, v2.182.0): on a computer the app header's words ("Dalan Console v2.182.0") and the usage pill sit lower than the C logo above the dock. The installed app (`display-mode: standalone`) gives the header a 22 px top padding instead of 10 px, so its content box moves 6 px down, but the logo (absolute, outside the header's left edge) was placed at `50% + safe area / 2`, which assumes 10 px.

## What changes
- CON-342: the logo's centre is the centre of the header's content box for any top padding (`--top-pad` on `.top`), so the logo, the name, the version and the usage pill share one centre line in a browser tab and in the installed app, in both languages, on a phone and a computer.

No new setting.
