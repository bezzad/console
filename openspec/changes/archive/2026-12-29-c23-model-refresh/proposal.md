# The model lists come from each account, once a day

## Why

The owner adds each new Claude or GPT model by hand. The console has a fixed Claude list and reads only a file that Codex left
behind. Both programs can give the list of a signed-in account themselves, with no call to a model.

## What Changes

- The console asks each account's own program for its models: once a day by itself, also after a day it was off, and when the
  owner presses **Refresh from server** in ⚙︎ Settings › Models. The page shows the last good read, the progress and what failed.
- New models, their names and their effort levels show in every picker and in the router.
- A model leaves the lists only after a complete, fresh answer of a signed-in account. Any other answer changes nothing.
- Models added by hand, local models, switches, ratings and sessions stay as they are.

## Capabilities

### New Capabilities

### Modified Capabilities

- `console`: CON-551 to CON-555 are new; CON-290 and CON-352 change.

## Impact

`ModelCatalog.cs` is new; `Accounts.cs`, `CodexAccounts.cs`, `Routing.cs`, `Capacity.cs`, `Config.cs`, `Api.cs` and the page's Models
settings, model menu and effort gauge change. The store gets one new part, `model_catalog`; its version stays. New settings:
`models_refresh_hours`, `models_refresh_retry`, `models_refresh_check`, `models_refresh_timeout`, `models_refresh_fresh`,
`models_refresh_pages`, `models_missing_reads`. New routes: `GET /api/models`, `POST /api/models/refresh`. The contract with `dalan`
does not change.
