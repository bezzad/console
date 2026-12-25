## Why

On 2026-12-25 the owner pasted a photo on a slow phone line. After five failed tries the console showed "did not upload" in place of the photo, and the next send threw the photo away without a word. A pasted photo has no other copy.

## What Changes

- A file stays in the message box, with its tile, until it is sent or the owner presses ✕ (CON-304).
- Connection problems are retried without an end, from the console's offset, with a capped backoff, and at once when the connection is back (CON-304). While it waits, a calm line says so, with Try again.
- A slow line works: a piece is given up only when no byte moves for `upload_wait`, and pieces get smaller after a failure (CON-304).
- A file the console refuses keeps its tile with the reason, and blocks the send until it is removed (CON-304).
- A message sent while its files go up waits and goes by itself, once, with all of them; the owner can cancel the wait (CON-465).
- An expired sign-in no longer reloads a page that holds files (CON-466).

## Capabilities

### New Capabilities

### Modified Capabilities

- `console`: uploads from the message box (CON-54, CON-304, CON-306, CON-465, CON-466).

## Impact

The console's page and its upload answers, tests and docs. New setting: `upload_backoff_max` (30 seconds). `upload_tries` now counts only for a file pasted in the Terminal tab, which has no tile. `upload_wait` now means seconds with no byte moving. Files are still lost when the page is closed or reloaded.
