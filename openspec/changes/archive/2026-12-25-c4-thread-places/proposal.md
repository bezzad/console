## Why

A PR notice sent directly to a waiting chat can run two workers on the last place.

## What Changes

Return the notice through the existing queue and tell workers to yield while waiting for CI, a merge, server build or release. A wait the console cannot see is looked at from time to time, and a woken thread that waits for a place shows as ready.

## Capabilities

### Modified Capabilities

- `console` (CON-404, CON-479, CON-485, CON-486)

## Impact

Thread scheduling, PR watch and fake console tests. One new setting (`thread_wait_check`, 600 s) and one new state on the card.
