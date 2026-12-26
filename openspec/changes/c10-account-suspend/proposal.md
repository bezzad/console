## Why

The owner wants to stop an account for a while without removing it and signing in again.

## What Changes

- Settings › AI accounts: Suspend and Resume on each account card.
- A suspended account gets no new work and its usage is not read; the server enforces it.
- A chat on it asks for another account or Resume.

## Capabilities

### Modified Capabilities

- `console` (CON-497, CON-498, CON-499)

## Impact

Store: one optional field `suspended` of an account; the version stays. New routes `/api/accounts/suspend` and
`/api/codex-accounts/suspend`. No new setting.
