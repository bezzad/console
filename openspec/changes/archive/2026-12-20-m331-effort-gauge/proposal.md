# m331 · Reasoning effort in chat

## Why
An owner can set effort in Settings but cannot see or change it beside the model. Reopening a chat can replace its effort with the new chat default.

## What Changes
- Give the composer a small gauge and a labeled slider with a return to the model default.
- Keep the choice with the session. A new thread takes the main chat's choice unless the owner set a thread override.
- Show the two engine defaults together in Models.

## Capabilities
### Modified Capabilities
- `console` adds CON-352 through CON-354 for the gauge, saved choices and thread inheritance.

## New settings
None: it reuses `main_effort_claude`, `main_effort_codex`, `thread_effort` and `free_models` (CON-351).

## Impact
The embedded console, its existing model catalog, encrypted session store, docs and tests. No new service or dependency.
