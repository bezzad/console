## Why

The owner types each account's plan end date by hand (CON-447), and has to look for the page that shows it: the provider's own billing settings.

## What Changes

- The card of each Claude and Codex account with a subscription plan, and its edit form beside the plan end date, get a button that opens the provider's own plan page in a new tab (CON-450).
- The two addresses are settings with the providers' documented pages as defaults (CON-451).

The console reads nothing from these pages.

## Capabilities

### New Capabilities

### Modified Capabilities

- `console`: the provider's plan page of an AI account (CON-450, CON-451).

## Impact

The agent's console, its tests and docs. New settings: `plan_page_claude` (`https://claude.ai/settings/billing`) and `plan_page_codex` (`https://chatgpt.com/#settings/Billing`).
