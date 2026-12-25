# m163: a session's account picker changes only that session

## Why
Owner (2026-12-07): picking an account inside a session also changed the app's default account. And the app's default
(header menu, ⚙︎ Settings) moved every open session, even one in the middle of an answer.

## What changes
- CON-32, CON-64 modified: two separate pickers.
  - Inside a session (or a new draft session): only that session. The app's default stays as it is.
  - The app's default (header usage menu, ⚙︎ Settings): new sessions, and open sessions that are idle now. A session
    that is answering keeps its account.

## Not changing
- A session still reopens on the account it last ran on.
