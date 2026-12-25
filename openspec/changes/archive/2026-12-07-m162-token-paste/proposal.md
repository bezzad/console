# m162: a pasted Claude token with invisible marks is accepted

## Why
Owner (2026-12-07): on a friend's Android phone, "Add account" refused a good `claude setup-token` token. The copied
text started with an invisible zero-width joiner (U+200D) that the chat app added; only spaces were removed.

## What changes
- CON-86: before the check, the console removes spaces and invisible format marks (zero-width space and joiner, BOM,
  direction marks) and turns Unicode dashes into `-`.

## Not changing
- The token format check itself.
