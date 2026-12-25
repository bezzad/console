# m209: Console v2: the header and the message box

## Why
Step 4 of the m206 plan: the chat header and the message box must look like the approved prototype. m207 left the
phone's threads as a small popover; the prototype shows them as a page of their own.

## What changes
- CON-163 (added): the chat header is one row (Back, the project's tile, the title and its grey line, Threads, the
  project's gear, ⋯); the message box has the text on top and the tools, the context ring, the model and Send under it;
  a message's code block has a head with its language and Copy; on a phone the threads are a page; the app header reads
  left to right in both languages.
- CON-68, CON-120, CON-31 (modified): the model is in the message box; End, Archive and New session are in ⋯; the
  project names the header's grey line.

## Kept as shipped
All behaviour of the header's buttons, the model and account pickers and the threads list. `docs/UI.md`, `ui/*` are
not changed.
