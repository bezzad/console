# Proposal

## Why

A gateway request can wait for a place and then lose it to a quota refusal before any work starts. A saved notice can still look current after reset.

## What Changes

- Prefer known room. Keep an untouched request in the same queue on a usage refusal.
- Date the limit notice and soften it after its reset.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `console` changes the gateway's one-run rule and chat notices.

## Impact

Both gateway paths, the shared account pool, chat events, history and the page. No new settings or client fields.
