## Why
To update the agent now, the owner opens the console's terminal, types `dalan update`, then restarts the service by hand (owner, 2026-12-04). The agent also updates itself when idle, but a forced update should be one press in the console.

## What changes
CON-53 (new): ⚙︎ Settings → Console gets **Check for update** beside Restart and Hard refresh, only when the agent's launcher runs the console (`dalan start`, the service). It runs the same signed and hashed download as `dalan update` (AGT-26, AGT-32), shows each step on the button (checking, downloading with its percent, verifying, old → new version), then the launcher switches with its health check (AGT-30) and the page loads again and says the version now running. A newer version already downloaded but not running only restarts.

## Impact
`agent/Dalan.Agent` (Updater steps, ConsoleUpdate, Program; Console Api, Update, web settings, i18n, app.css), `tests/Dalan.Sites.Tests/AutoUpdateTests.cs`, `tests/client-e2e/console.spec.ts`, `tests/console`, `docs/CONSOLE.md`. Only the console's owner reaches it (gateway or passkey, CSRF), and it is in the audit log. No new setting: the new version's health time is the same 60 s as after a required update.
