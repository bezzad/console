# m160: the console's app icon has no white box

## Why
Owner (2026-12-07): on Android the installed console opens with a splash screen that shows the console icon inside a
white square. The manifest had no icon made for a mask: the 512 PNG was marked "any maskable", but its picture runs
to the edges, so Android put an icon on a white plate.

## What changes
- CON-83: the console's manifest has its own maskable icon, `icon-maskable-512.png`: the console icon at half size in
  the middle of a full square of the app's dark ground (`#141716`, the manifest's `background_color`). The 192 and
  512 PNGs stay "any" only. The splash and the launcher show the console icon on dark ground.

## Not changing
- The "any" icons, the iPhone touch icon and the site's own manifest.
