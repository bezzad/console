# m334 · Network: more V2Ray links, automatic reconnect

## Why
A VLESS Reality link with the XHTTP transport and extra parameters was refused as "not valid". After a drop, the
connection came back only after many misses and a long, growing wait, and the page showed only "Offline".

## What Changes
- The link reader takes Reality or TLS with tcp, ws, grpc, http, httpupgrade, quic and xhttp, ignores parameters it
  does not know, and allows an empty host or flow, a punycode domain and any port 1–65535.
- A transport sing-box cannot run gets its own error that names it (XHTTP, or another transport), never only "not valid".
- A lost route is tried again by itself after 2, 5, 10, 30, then every 60 seconds. The page shows "Retrying (attempt N)".
  Stop (or choosing Off) ends the retries; Reset starts again at once.

## Capabilities
### Modified Capabilities
- `console` adds CON-358 (link forms and named transport errors) and CON-359 (automatic reconnect with visible attempts).

## New settings
- `network_retry` ("2,5,10,30,60" seconds): the waits before each new try; the last one repeats. It replaces `network_backoff`.

## Impact
The embedded console's network code, its page, docs and tests. No new service or dependency.
