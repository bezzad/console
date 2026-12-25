# m341 · Console: the reasoning gauge before the model

## Why
On an iPhone (installed app) the reasoning gauge sat after the model chip, right against Send, and touched it.

## What Changes
- CON-374: the gauge moves to just before the model chip, after Summarize and clear. Its behaviour (CON-352 to
  CON-354) does not change. It fits 320 px, 390 px and 740×360 in both directions with no overlap and no sideways scroll.

## Capabilities
### New Capabilities
None.
### Modified Capabilities
- `console` adds CON-374.

## New settings
None.

## Impact
`index.html` (order only), `tests/client-e2e/alignment.spec.ts`, `docs/CONSOLE-UI.md`.
