# Proposal

## Why
The owner needs Claude Code, Codex and their quota checks to use a separate connection while a company VPN and other programs keep their routes.

## What Changes
- Add Network in Settings with Off, System proxy, V2Ray import and SSH setup.
- Offer a verified user-local sing-box install or update on request.
- Show connection health and recover automatically or on demand.

## Capabilities

### New Capabilities

### Modified Capabilities
- `console` adds private per-engine routing, connection status and confirmed setup.

## Impact
The embedded agent, Settings, the header, usage readers and tests change. SSH setup uses OpenSSH and a dedicated service on a user-approved Debian or Ubuntu server.
