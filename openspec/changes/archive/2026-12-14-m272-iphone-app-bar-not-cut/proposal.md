## Why
On a real iPhone (2.133.0, home-screen app) the bottom bar is cut in half after PR 542, with a black band under it.
WebKit opens an installed app (black-translucent status bar, viewport-fit=cover) with a layout viewport the status
bar's height shorter than the screen and paints nothing under it (WebKit bugs 254868, 301994). PR 542 sized `#app`
from `screen.height`, so its bottom part fell into the part that is never painted. Measurements on iOS 18.2: at launch
`innerHeight` and `100dvh` are 873, `100vh` and `screen.height` 932; a root of `100vh` makes iOS grow the viewport to
932 within a second (github.com/LivingSparks10/ios-pwa-status-bar-gap).

## What Changes
- Remove `screenFill()`: `#app` is the layout viewport again, never larger.
- In an installed app (`display-mode: standalone` or `fullscreen`) `html, body` are `100vh`, so iOS grows the viewport.
- There the root takes the bar's colour, so a band that stays (before the viewport grows) does not look empty.
- CON-188, CON-201 say it; the browser test checks the short and the full viewport.

- CON-252 (new): every dialog (`dialog.modal`: project settings, New project, questions, threads, icon picker, photo,
  the console's own question box) starts under `--safe-top` (the top inset, 16px more in the home-screen app, CLI-128)
  and ends above the home bar and the bottom bar (`--console-tabs-h`, measured in `app.js`); one shared rule.

## Impact
- `agent/Dalan.Agent/Console/web/app.js`, `app.css`, `tests/client-e2e/console.spec.ts`, `docs/CONSOLE-UI.md`.
