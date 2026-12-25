# m298: Accounts without "This PC", the owner's order of accounts, uploads that go on

## Why
- Every account is reached from the console itself, so "This PC" (the machine's own sign-in) only confuses: a card, a
  row in the account menu and lines like "On this PC, no usage limit".
- The owner wants to choose the order of the accounts and their usage, in Settings and in the account menu.
- Photo uploads from a phone often fail: an upload is one request, so a short network drop or a slow line (90 s limit)
  loses it all and the owner starts again from 0%.

## What changes
- CON-302 (new): the page never shows `pc` as an account; a chat still on it is named by its engine; a local model says
  "No usage limit". CON-41, CON-75, CON-239 and CON-243 lose "This PC".
- CON-303 (new): a six-dot grip on each account card and account menu row: drag (mouse, touch, iPhone) or ↑/↓ moves it.
  One setting `account_order` with one list per engine (the accounts of an engine are only ever shown together, so a list
  per engine is the simplest that means something), shared by Settings and every menu. New accounts last, removed ones
  ignored.
- CON-304 (new): an upload goes in pieces with an id and offset; the console keeps the unfinished upload in memory and
  answers 409 with its own offset, so a failed piece is tried again from the last byte the console has, with backoff.
  After the last try one `.note.bad` line. CON-54's 90 s limit is now per piece.

New settings: `account_order` ({claude: [], codex: []}), `upload_chunk_kb` (256), `upload_tries` (5), `upload_backoff`
(1 s, doubled each try), `upload_wait` (90 s, one piece), `upload_keep` (600 s, an unfinished upload).
