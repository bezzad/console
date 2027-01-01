## Why

Send holds the box until an acknowledgement. On a slow connection the owner cannot type the next message.
A message may also be missing when the owner opens the chat before its transcript catches up.

## What Changes

Show outgoing messages in their chat immediately. Keep them through reconnects and reloads. Show refusals beside
the affected message. Cover the gap between the last page of history and the events on join for both engines.

## Capabilities

### Modified Capabilities

- `console` — change CON-61, CON-113, CON-273, CON-317, CON-465, CON-492 and the suspension prompt in CON-499 together.

## Impact

The chat page, stream events, delivery and history, settings, docs and tests. Keep the current browser keys,
the store version and the connection checks. No change to Dalan.
