## Why

A thread ended its task while it waited for CI. The PR watch woke it, that turn hit the account's usage limit, and the
console said "paused". No task was paused, so nothing went on after the reset, and `continue` was refused. The main
session's own reminder was lost too: the console closes a chat nobody watches after 30 minutes.

## What Changes

- A turn that hits the limit after the thread's task was done becomes a new paused task of the thread, with the swallowed
  messages (CON-446). The existing resume, `continue` and `setup` work on it.
- `continue` also takes a task a limit paused (CON-324).
- The limit line says what really happens next (CON-327).
- The main session is told not to wait with session timers (CON-323).

## Capabilities

### New Capabilities

### Modified Capabilities

- `console`: CON-446 added; CON-323, CON-324, CON-327 changed.

## Impact

`agent/Dalan.Agent/Console` (Chat, Threads), its tests and docs. No new setting, no new UI.
