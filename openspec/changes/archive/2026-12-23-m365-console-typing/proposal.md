## Why

The owner sees messages jump while typing. A draft can change the space for the chat, but a key that leaves the box the same height should leave the messages still.

## What Changes

- Measure message positions while editing a draft, both at the end and while reading earlier messages.
- Keep the end visible as the box changes height. Preserve the reader's place and the existing follow rules (CON-441).

## Capabilities

### New Capabilities

### Modified Capabilities

- `console` — Stable chat while typing (CON-445).

## Impact

Embedded console and browser tests only. No new settings.
