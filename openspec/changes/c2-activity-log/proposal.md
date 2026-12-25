## Why

The Console settings show a preview of the same audit log that has its own page. The log page needs to keep up with new events and let the owner read further back or clear the log.

## What Changes

- Keep the Activity log navigation row in Console settings. Move Export to the Activity log page.
- Show the latest events on opening and while the page is visible. Load older events in bounded pages without moving the reader's place.
- Let the signed-in owner confirm a clear. Replace the log atomically with a sealed entry naming the owner and time.

## Capabilities

### Modified Capabilities

- `console`: Console settings, live audit log browsing, and owner-authorized clearing.

## Impact

Console settings, gallery, audit storage and HTTP API, user and design guides, and browser and program tests. The existing tail API, export format and CLI remain compatible.
