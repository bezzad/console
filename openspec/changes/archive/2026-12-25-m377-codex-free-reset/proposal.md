## Why

A provider sometimes gives an account a free reset of its usage limits, with an expiry. The console already asks Codex for the quota and drops that part of the answer, so the owner loses resets without ever seeing them.

## What Changes

- The Codex quota read keeps the number of free resets and the earliest known expiry (CON-460).
- A Codex account's card shows them in one line (CON-461).
- The console shows a notice before a reset expires, once per reset; the lead time is a setting (CON-462).
- A button on the card uses one free reset, only after the owner's press and a question, and never twice for one press (CON-463).
- A Claude account's card gets a button that opens Claude's own usage page (CON-464). The console reads no offer of Claude.

## Capabilities

### New Capabilities

### Modified Capabilities

- `console`: free resets of an AI account (CON-460 to CON-464).

## Impact

The agent's console, its tests and docs. New settings: `codex_reset_notice` (24 hours), `codex_reset_check` (900 seconds), `usage_page_claude` (`https://claude.ai/settings/usage`).
