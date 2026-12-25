## Why

The owner pays for several Claude and Codex plans and renews them by hand. The console shows each account's limits, but not when its plan ends, so a plan can end without notice.

## What Changes

- Each named Claude and Codex account keeps a plan end date and a repeat (none, monthly, yearly), typed by the owner in the account's edit form (CON-447).
- Its card shows the date and the days left, in the page's language, digits and calendar (CON-448).
- The card warns from `plan_warn_days` before the end; the owner changes it in AI accounts, and 0 turns it off (CON-449).

No date is read from any provider: only what the owner types.

## Capabilities

### New Capabilities

### Modified Capabilities

- `console`: the plan end of an AI account (CON-447 to CON-449).

## Impact

The agent's console and its tests. New setting: `plan_warn_days` (7). The PC's own sign-in has no card (CON-302), so it has no plan date.
