# The AI Gateway needs no token

## Why

The owner decided on 2026-12-28: any app on this computer can connect to the AI Gateway with no token. The token only made it
harder to connect an app.

## What Changes

- A call needs no `Authorization` header. One that comes is not looked at and not logged.
- The token, its file, its 401 and 503 answers, its limit `gateway_fail_max`, its rows in Settings, its route and
  `console gateway token` go. The old file is deleted at the start.
- Every other check of the door stays: loopback only, the exact `Host`, no web page, no proxy or tunnel, JSON only.
- Settings and the guide say who can use the gateway.

## Capabilities

### New Capabilities

### Modified Capabilities

- `console`: CON-544 takes the place of CON-501; CON-467, CON-500, CON-502, CON-503, CON-516, CON-517 and CON-542 change.

## Impact

While the gateway is on, every program and every user of this computer can use the accounts through it, and the projects when the
owner allows project chats. Both stay off after an install. The lock of the console's own page does not change. The store keeps
its version. A `gateway_fail_max` in an old store is ignored.
