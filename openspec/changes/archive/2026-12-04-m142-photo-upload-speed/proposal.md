## Why
Owner test on a phone (2026-12-04): a pasted screenshot stayed on "⏳ name" for minutes (the full PNG goes up over LTE and the tunnel), and the chip was not aligned with the bar.

## What changes
- CON-54 (modified): the browser makes a photo smaller before upload (longest side at most 1568 px, Claude's own limit; JPEG). The tile shows the photo at once, square, with the upload percent; after 90 s it fails with an error instead of waiting forever.

## Impact
`agent/Dalan.Agent/Console/web` (chat.js, net.js, app.css, i18n.js), docs/UI.md, tests/client-e2e/console.spec.ts.
