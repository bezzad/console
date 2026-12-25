## Why
Two photos sent at once in the console chat failed with a toast: "bad csrf token" or "HTTP 502". Each page load gave
a new cookie with a new nonce, so the csrf token of a page already open (the main page when the thread pane's frame or
a second tab loaded) went bad. The refusal was sent before the upload body was read, so the line was reset and the
relay showed HTTP 502 in place of the 403.

## What Changes
- A page load by the same user keeps the nonce of its cookie: open pages keep a good csrf token.
- A request refused for its csrf token is read first (up to the upload limit), so the answer arrives.

## Impact
- `agent/Dalan.Agent/Console/` (Api.cs, Auth.cs).
- Test: CON-199 in tests/console.
