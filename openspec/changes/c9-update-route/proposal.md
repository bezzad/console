## Why

Update on Claude Code failed: `claude update` got HTTP 403 from its download site. The chats go through the console's
network connection; the install and update steps did not, so they went straight out. The card then said only to read the
agent's log, which the owner cannot do on a phone.

## What Changes

- Every step of an install or update job takes the connection that is on, as Claude and Codex do. With none on, nothing
  changes. The `network_direct` hosts stay direct.
- A failed job says a short reason: refused (HTTP 401, 403, 451), another HTTP error, disk full, or the exit code, never
  only "read the log". A failed update says "was not updated".

## Capabilities

### Modified Capabilities

- `console` (CON-118, new CON-496)

## Impact

`Plugins.cs`, `settings.js`, `i18n.js`. No new setting: `install_timeout` (600 s) already ends a job that hangs.
