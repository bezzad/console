## Why

A person who opens Dalan Console for the first time has no AI account. The home page looks ready, the header shows empty rings, and the first message ends in a raw error. Nothing says how to add an account, and the add form expects a token the person has never heard of.

## What Changes

- The console knows whether an AI account can be used, the computer's own Claude or Codex sign-in included (CON-452).
- With none, the home page asks one thing: add a Claude or a Codex account (CON-453). It can be skipped, and the skip is kept.
- With none, the header's usage button says "Add account" and opens the guide (CON-454), and a message that has no account to run on opens a clear question, not an error (CON-455).
- The add form becomes numbered steps: for Claude the one-year token of `claude setup-token` (CON-456, CON-457), for Codex the sign-in in the browser (CON-458). It is the same form and the same calls for the first and for every later account (CON-241).
- The end says "The account is ready" and starts the first chat; the first account becomes the default only when no usable default exists (CON-459).

No new sign-in method, no reading of the token from the terminal, no change to this computer's own sign-ins, no other tour.

## Capabilities

### New Capabilities

### Modified Capabilities

- `console`: the first account (CON-452 to CON-459), the add form as steps (CON-241).

## Impact

The console's page (new `first.js`), its state (`signed_in`), the program list (`on_path`), the default account after the first add. One new setting: `sign_in_ttl` (60 s).
