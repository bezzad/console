# m300: an upload that goes quiet is dropped

## Why
CON-304 sends an upload in pieces and goes on from the console's offset. But the console reads a piece's body with no
time limit: when a phone loses its network in the middle of a piece, the line can stay open with no bytes, and the
console waits for it forever (one thread held, the piece never answered).

## What changes
- CON-306 (new): the console waits at most `upload_read_timeout` seconds (30) for the next bytes of an upload's body (a
  piece or a whole upload), then drops the line with HTTP 400 "upload cut short"; nothing of that piece counts, so the
  page's next try goes on from the last byte the console has (CON-304). Settable in `/api/settings` (1 to 3600).

New setting: `upload_read_timeout` (30 s).
