# Proposal

## Why

A worker can disappear while its parent keeps saying it runs. A Codex quota rejection currently looks like a generic failure and recovery after a restart is silent.

## What Changes

- Report stops, errors, usage limits, waits and long gaps in engine output to the main session.
- Use the actual turn and process in queue messages, task rows and thread cards.
- Give both main engines the same instructions for reporting a problem to the owner.

## Capabilities

### Modified Capabilities

- `console` — thread reports and queue state (CON-139, CON-333 to CON-335).

## Impact

Embedded agent, console settings, thread API and web console. Existing store and scheduler. No server change.
