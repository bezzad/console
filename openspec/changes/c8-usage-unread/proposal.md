## Why

After a refresh the toast said two accounts could not be read, but only one card said so. The other one was the machine's own
sign-in (`pc`), which has no card (CON-302). Also, a chat's limit event or a half answer could give old numbers a new time.

## What Changes

- The toast names the accounts that could not be read, and counts only accounts the page shows.
- "Updated" moves only after a whole read. A half, late or failed read keeps the old time, and the card says it could not be
  read, with a short safe reason when one is known.

## Capabilities

### Modified Capabilities

- `console` (CON-494, CON-495)

## Impact

The usage read of both engines and the account cards. No new setting.
