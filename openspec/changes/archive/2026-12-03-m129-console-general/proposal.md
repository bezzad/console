## Why
Owner (2026-12-04): the console's top bar is full (usage, language, theme, settings). The language and theme buttons should leave the top bar, and every app-wide setting of the page should sit in one General card of Settings.

## What changes
- CON-47 (new): the top bar has no language or theme button. Settings starts with a General card: language, theme, names under the bottom tab icons, sessions outside the allowed folders. All kept on this device. The Display and Sessions cards are gone (their switches moved to General).

## Impact
`agent/Dalan.Agent/Console/web` (index.html, app.js, settings.js, i18n.js), `docs/CONSOLE.md`, `tests/client-e2e/console.spec.ts`.
